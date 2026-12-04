import { createHash, randomBytes } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  GoneException,
  type HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AuditActor,
  and,
  auditedChange,
  currentTime,
  desc,
  eq,
  schema,
  sql,
  type TenantTransaction,
} from '@reziproq/db';
import {
  type AcceptInvitationRequest,
  type AcceptInvitationResponse,
  type DueItem,
  type InvitationDraftContent,
  type InvitationList,
  type InvitationStatus,
  type InviteSupplierRequest,
  invitationDraftContentSchema,
  invitationListSchema,
  invitationTokenSchema,
  invitationValidDays,
  type PublicInvitation,
  publicInvitationSchema,
  type SendInvitation,
  type SupplierTeamRole,
  type UserLocale,
} from '@reziproq/shared';
import {
  type AccountOrganization,
  AccountStore,
  InvitationStore,
  TenantDatabase,
} from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import { actorOf } from '../audit/actor.js';
import { supplierInvitationAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { EmailService } from '../email/email.service.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { berlinDate } from '../today/berlin.js';
import { IDENTITY_PROVISIONER, type IdentityProvisioner } from './identity-provisioner.js';
import {
  addDays,
  addDaysTo,
  firstNameOf,
  invitationSendTool,
  mailPreview,
  reminderMessage,
  validUntilToday,
} from './invitation-content.js';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const conflict = (code: string, message: string) =>
  new ConflictException({ statusCode: 409, code, message });

/** Nur der SHA-256 des Tokens erreicht die Datenbank. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Fehler aus app_einladung_annehmen, übersetzt in Antworten der API. */
const unavailable = () =>
  new GoneException({
    statusCode: 410,
    code: 'invitation_unavailable',
    message: 'Die Einladung ist abgelaufen, zurückgezogen oder schon angenommen.',
  });
const kamTaken = () =>
  conflict('kam_taken', 'Für diese Beziehung gibt es schon einen Key Account Manager.');
const acceptErrors: Record<string, () => HttpException> = {
  invitation_not_found: notFound,
  invitation_unavailable: unavailable,
  invitation_kam_taken: kamTaken,
  invitation_user_other_org: () =>
    conflict('user_other_org', 'Diese Person gehört schon zu einer anderen Organisation.'),
  invitation_zitadel_mismatch: () =>
    conflict('zitadel_mismatch', 'Die Organisation passt nicht zum Lieferanten.'),
};

/**
 * Stand nach der Fachzeit der Organisation (in der Demo ihre Uhr), wie app_einladung_lesen
 * (K2-f.4, wie die Bestätigungslinks BL-01)
 */
function statusOf(row: {
  acceptedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
}): InvitationStatus {
  if (row.acceptedAt) return 'accepted';
  if (row.revokedAt) return 'revoked';
  if (row.expiresAt.getTime() <= currentTime().getTime()) return 'expired';
  return 'open';
}

const systemUser = 'system:invitation';

type DraftRow = {
  id: string;
  status: 'draft' | 'accepted';
  object_type: string;
  created_by: string;
  owner: string | null;
  decided_by: string | null;
  decider: string | null;
  content: string;
};

/** Gültig bis, lesbar in der Sprache der Mail. */
function formatExpiry(date: Date, locale: UserLocale) {
  return new Intl.DateTimeFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    dateStyle: 'long',
    timeZone: 'Europe/Berlin',
  }).format(date);
}

/**
 * LIF-01a: Ein Käufer lädt Personen des Lieferanten ein; die Person nimmt ohne Login an. Einladen
 * und Zurückziehen laufen in der Mandanten-Session, Lesen und Annehmen nur über die Funktionen
 * app_einladung_lesen und app_einladung_annehmen (Migration 0035, seit K2-f.4 0163).
 *
 * K2-f.4 (AK-01, E-K2-47 bis E-K2-50): Einladungen entstehen auch als Entwurf (InvitationDrafts).
 * Übernommen liegen sie bereit und gehen mit „Senden“ hinaus, nur mit Token (invitation.send).
 * Am Tag vor dem Ablauf erinnert Reziproq mit einem zweiten Link.
 */
@Injectable()
export class InvitationsService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(InvitationStore) private readonly store: InvitationStore,
    @Inject(EmailService) private readonly email: EmailService,
    @Inject(IDENTITY_PROVISIONER) private readonly identity: IdentityProvisioner,
    @Inject(AccountStore) private readonly accounts: AccountStore,
  ) {}

  private buyer(auth: AuthContext): AccountOrganization {
    if (!auth.organization?.buyer) throw forbidden();
    return auth.organization;
  }

  private run<T>(
    auth: AuthContext,
    work: (tx: TenantTransaction, org: AccountOrganization) => Promise<T>,
  ) {
    const organization = this.buyer(auth);
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, (tx) =>
      work(tx, organization),
    );
  }

  /** Beziehung des eigenen Käufers, ihr SRO und ob die Person einladen darf. */
  private async context(
    tx: TenantTransaction,
    auth: AuthContext,
    organization: AccountOrganization,
    relationshipId: string,
  ) {
    const [relationship] = (
      await tx.execute<{ status: string; supplier: string }>(sql`
        select r.status, coalesce(rs.display_name, o.name) as supplier
        from relationship r
        join organization o on o.id = r.supplier_org_id
        left join relationship_side rs on rs.relationship_id = r.id
          and rs.org_id = ${organization.id}
        where r.id = ${relationshipId} and r.buyer_org_id = ${organization.id}`)
    ).rows;
    if (!relationship) throw notFound();
    const members = await tx
      .select({
        userId: schema.relationshipMember.userId,
        teamRole: schema.relationshipMember.teamRole,
        name: schema.appUser.name,
      })
      .from(schema.relationshipMember)
      .innerJoin(schema.appUser, eq(schema.appUser.id, schema.relationshipMember.userId))
      .where(
        and(
          eq(schema.relationshipMember.relationshipId, relationshipId),
          eq(schema.relationshipMember.orgId, organization.id),
        ),
      );
    const own = members.find((member) => member.userId === auth.userId);
    const sro = members.find((member) => member.teamRole === 'sro');
    // Admin oder SRO; mit Teamrolle Leser niemand (lieferanten.einladen, notForTeamViewer).
    const allowed =
      own?.teamRole !== 'viewer' &&
      (auth.orgRole === 'admin' || (auth.orgRole === 'member' && own?.teamRole === 'sro'));
    return {
      ended: relationship.status === 'ended',
      canInvite: allowed && relationship.status !== 'ended',
      sroName: sro?.name ?? null,
      supplier: relationship.supplier,
    };
  }

  /**
   * Arbeit als einladende Person (Admin oder SRO) an einer Beziehung des eigenen Käufers; für
   * „Einladen“ im Profil-Blatt (K2-f.4)
   */
  asInviter<T>(
    auth: AuthContext,
    relationshipId: string,
    work: (
      tx: TenantTransaction,
      orgId: string,
      names: { buyer: string; supplier: string },
    ) => Promise<T>,
  ): Promise<T> {
    return this.run(auth, async (tx, organization) => {
      const context = await this.context(tx, auth, organization, relationshipId);
      if (context.ended) throw conflict('relationship_ended', 'Die Beziehung ist beendet.');
      if (!context.canInvite) throw forbidden();
      return work(tx, organization.id, { buyer: organization.name, supplier: context.supplier });
    });
  }

  list(auth: AuthContext, relationshipId: string): Promise<InvitationList> {
    return this.run(auth, async (tx, organization) => {
      const context = await this.context(tx, auth, organization, relationshipId);
      return this.read(tx, auth, organization, relationshipId, context);
    });
  }

  private async read(
    tx: TenantTransaction,
    auth: AuthContext,
    organization: AccountOrganization,
    relationshipId: string,
    context: { canInvite: boolean; sroName: string | null },
  ): Promise<InvitationList> {
    const { canInvite } = context;
    const rows = await tx
      .select({
        id: schema.invitation.id,
        email: schema.invitation.email,
        invitedBy: schema.appUser.name,
        createdAt: schema.invitation.createdAt,
        expiresAt: schema.invitation.expiresAt,
        acceptedAt: schema.invitation.acceptedAt,
        revokedAt: schema.invitation.revokedAt,
        teamRole: schema.invitation.teamRoleSuggested,
        remindedAt: schema.invitation.remindedAt,
      })
      .from(schema.invitation)
      .innerJoin(schema.appUser, eq(schema.appUser.id, schema.invitation.invitedBy))
      .where(
        and(
          eq(schema.invitation.relationshipId, relationshipId),
          eq(schema.invitation.orgId, organization.id),
        ),
      )
      .orderBy(desc(schema.invitation.createdAt));
    // K2-f.4: Namen aus den Kontakten; alle Kontakte, auch für die Vorschläge
    const contacts = await tx
      .select({
        id: schema.supplierContact.id,
        name: schema.supplierContact.name,
        email: schema.supplierContact.email,
        function: schema.supplierContact.function,
      })
      .from(schema.supplierContact)
      .where(eq(schema.supplierContact.relationshipId, relationshipId))
      .orderBy(schema.supplierContact.name);
    const nameOf = new Map(contacts.map((contact) => [contact.email.toLowerCase(), contact.name]));
    const today = berlinDate(currentTime());
    const tomorrow = addDays(today, 1);
    const invitations = rows.map((row) => {
      const status = statusOf(row);
      return {
        id: row.id,
        email: row.email,
        name: nameOf.get(row.email.toLowerCase()) ?? null,
        status,
        invitedBy: row.invitedBy,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        acceptedAt: row.acceptedAt?.toISOString() ?? null,
        teamRole: row.teamRole ?? null,
        // E-K2-50: Erinnerung am Tag vor dem Ablauf, im Lauf um 06:00
        remindsToday:
          status === 'open' &&
          ((row.remindedAt !== null && berlinDate(row.remindedAt) === today) ||
            berlinDate(row.expiresAt) === tomorrow),
      };
    });
    // Vorschläge aus den Kontakten (PLT-07b), ohne Adressen mit offener oder angenommener Einladung.
    const taken = new Set(
      invitations
        .filter((entry) => entry.status === 'open' || entry.status === 'accepted')
        .map((entry) => entry.email.toLowerCase()),
    );
    const drafts = canInvite ? await this.draftsOf(tx, organization.id, relationshipId) : [];
    const draftOf = (contactId: string) => {
      const entries = drafts.filter((entry) => entry.content.contactId === contactId);
      const ready = entries.find((entry) => entry.row.status === 'accepted');
      const mine = entries.find((entry) => entry.row.created_by === auth.userId);
      const chosen = ready ?? mine ?? entries[0];
      if (!chosen) return null;
      const isReady = chosen.row.status === 'accepted';
      return {
        id: chosen.row.id,
        state: isReady ? ('ready' as const) : ('draft' as const),
        owner: (isReady ? chosen.row.decider : chosen.row.owner) ?? '',
        review:
          !isReady && chosen.row.created_by === auth.userId
            ? `/kurz-pruefen?entwurf=${chosen.row.id}`
            : null,
      };
    };
    const locale = (await this.accounts.localeOf(auth.userId)) === 'en' ? 'en' : 'de';
    const sender = context.sroName ?? (await actorOf(tx, auth, organization.id)).name;
    const validUntil = validUntilToday();
    return invitationListSchema.parse({
      invitations,
      canInvite,
      suggestions: canInvite
        ? contacts
            .filter((contact) => !taken.has(contact.email.toLowerCase()))
            .map((contact) => ({
              id: contact.id,
              name: contact.name,
              email: contact.email,
              function: contact.function?.trim() || null,
              draft: draftOf(contact.id),
            }))
        : [],
      ready: drafts
        .filter((entry) => entry.row.status === 'accepted')
        .map((entry) => ({
          draftId: entry.row.id,
          contactId: entry.content.contactId,
          name: entry.content.name,
          email: entry.content.email,
          function: entry.content.function,
          teamRole: entry.content.teamRole,
          validUntil,
          mail: mailPreview(
            entry.content,
            { buyer: organization.name, sender, validUntil },
            locale,
          ),
          acceptedBy: entry.row.decider ?? '',
        })),
    });
  }

  /** Offene und bereitliegende Entwürfe „Einladung“ einer Beziehung (K2-f.4) */
  private async draftsOf(
    tx: TenantTransaction,
    orgId: string,
    relationshipId: string,
  ): Promise<{ row: DraftRow; content: InvitationDraftContent }[]> {
    const rows = (
      await tx.execute<DraftRow & Record<string, unknown>>(sql`
        select d.id, d.status, d.object_type, d.created_by, d.decided_by, d.content,
          o.name as owner, x.name as decider
        from ai_draft d
        left join app_user o on o.id = d.created_by
        left join app_user x on x.id = d.decided_by
        where d.org_id = ${orgId} and d.relationship_id = ${relationshipId}
          and d.kind = 'invitation'
          and (d.status = 'draft' or (d.status = 'accepted' and d.object_type = 'supplier_contact'))
        order by d.created_at, d.id`)
    ).rows;
    return rows.map((row) => ({
      row,
      content: invitationDraftContentSchema.parse(JSON.parse(row.content)),
    }));
  }

  invite(
    auth: AuthContext,
    relationshipId: string,
    input: InviteSupplierRequest,
    locale: UserLocale,
  ): Promise<InvitationList> {
    return this.run(auth, async (tx, organization) => {
      const context = await this.context(tx, auth, organization, relationshipId);
      if (context.ended) throw conflict('relationship_ended', 'Die Beziehung ist beendet.');
      if (!context.canInvite) throw forbidden();
      await this.createInvitation(tx, auth, organization, relationshipId, context, locale, {
        email: input.email,
        message: input.message ? input.message : null,
        teamRole: null,
        firstName: null,
      });
      return this.read(tx, auth, organization, relationshipId, context);
    });
  }

  /**
   * Legt die Einladung an und schickt die Mail mit dem Link (LIF-01a; K2-f.4 mit Rolle). Seit K5-b.5
   * auch für Einladungen des Lieferanten in seine Akte (SupplierInvitationsService), dann in der
   * Sitzung des Lieferanten mit dem Kunden im Kontext.
   */
  async createInvitation(
    tx: TenantTransaction,
    auth: AuthContext,
    organization: AccountOrganization,
    relationshipId: string,
    context: { sroName: string | null },
    locale: UserLocale,
    input: {
      email: string;
      message: string | null;
      teamRole: SupplierTeamRole | null;
      firstName: string | null;
    },
  ): Promise<string> {
    const email = input.email.toLowerCase();
    const [open] = await tx
      .select({ id: schema.invitation.id })
      .from(schema.invitation)
      .where(
        and(
          eq(schema.invitation.relationshipId, relationshipId),
          eq(schema.invitation.orgId, organization.id),
          sql`lower(${schema.invitation.email}) = ${email}`,
          sql`${schema.invitation.acceptedAt} is null`,
          sql`${schema.invitation.revokedAt} is null`,
          sql`${schema.invitation.expiresAt} > app_now()`,
        ),
      );
    if (open) throw conflict('already_invited', 'Diese Person ist schon eingeladen.');

    const token = randomBytes(32).toString('base64url');
    // Fachzeit (K2-f.4): in der Demo nach ihrer Uhr, wie app_einladung_lesen
    const expiresAt = addDaysTo(currentTime(), invitationValidDays);
    const actor = await actorOf(tx, auth, organization.id);
    const message = input.message ?? undefined;
    let invitationId = '';
    await auditedChange(tx, actor, supplierInvitationAudit, async () => {
      const [row] = await tx
        .insert(schema.invitation)
        .values({
          relationshipId,
          orgId: organization.id,
          email,
          message: message ?? null,
          tokenHash: hashToken(token),
          invitedBy: auth.userId,
          createdAt: currentTime(),
          expiresAt,
          teamRoleSuggested: input.teamRole,
        })
        .returning({ id: schema.invitation.id });
      if (!row) throw new Error('Einladung nicht angelegt');
      invitationId = row.id;
      return {
        objectId: row.id,
        relationshipId,
        action: 'created',
        after: { email, status: 'open' },
        email: this.email.prepare({
          recipient: email,
          template: 'supplier_invitation',
          locale,
          ...(input.firstName ? { firstName: input.firstName } : {}),
          title: organization.name,
          sender: context.sroName ?? actor.name,
          deadline: formatExpiry(expiresAt, locale),
          ...(message ? { message } : {}),
          link: `/einladung/${token}`,
        }),
        result: undefined,
      };
    });
    return invitationId;
  }

  /** Token für „Senden“ (E-K2-48): nur Admin oder SRO, nur für eine bereitliegende Einladung */
  sendToken(auth: AuthContext, relationshipId: string, draftId: string) {
    return this.asInviter(auth, relationshipId, async (tx, orgId) => {
      await this.readyDraft(tx, orgId, relationshipId, draftId);
      return {
        send: await issueConfirmToken(tx, {
          orgId,
          userId: auth.userId,
          purpose: invitationSendTool,
          objectType: 'ai_draft',
          objectId: draftId,
        }),
      };
    });
  }

  /**
   * Senden (E-K2-48): nur mit Token. Legt die Einladung aus dem bereitliegenden Entwurf an, mit
   * vorgeschlagener Rolle und persönlicher Nachricht, und hängt den Entwurf an die Einladung.
   */
  send(
    auth: AuthContext,
    relationshipId: string,
    input: SendInvitation,
    locale: UserLocale,
  ): Promise<InvitationList> {
    return this.run(auth, async (tx, organization) => {
      const context = await this.context(tx, auth, organization, relationshipId);
      if (context.ended) throw conflict('relationship_ended', 'Die Beziehung ist beendet.');
      if (!context.canInvite) throw forbidden();
      if (
        !(await consumeConfirmToken(tx, input.token, invitationSendTool, 'ai_draft', input.draftId))
      ) {
        throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
      }
      const content = await this.readyDraft(tx, organization.id, relationshipId, input.draftId);
      const invitationId = await this.createInvitation(
        tx,
        auth,
        organization,
        relationshipId,
        context,
        locale,
        {
          email: content.email,
          message: content.message || null,
          teamRole: content.teamRole,
          firstName: firstNameOf(content.name),
        },
      );
      // AU-01: geprüft und gesendet von einem Menschen, entworfen von Reziproq
      await tx
        .update(schema.aiDraft)
        .set({ objectType: 'invitation', objectId: invitationId, authorKind: 'mit_reziproq' })
        .where(eq(schema.aiDraft.id, input.draftId));
      return this.read(tx, auth, organization, relationshipId, context);
    });
  }

  /** Übernommener, noch nicht gesendeter Entwurf „Einladung“ */
  private async readyDraft(
    tx: TenantTransaction,
    orgId: string,
    relationshipId: string,
    draftId: string,
  ): Promise<InvitationDraftContent> {
    const [row] = (
      await tx.execute<{ status: string; object_type: string; content: string }>(sql`
        select d.status, d.object_type, d.content from ai_draft d
        where d.id = ${draftId} and d.org_id = ${orgId} and d.relationship_id = ${relationshipId}
          and d.kind = 'invitation'`)
    ).rows;
    if (!row) throw notFound();
    if (row.status !== 'accepted' || row.object_type !== 'supplier_contact') {
      throw conflict('nicht_bereit', 'Die Einladung liegt nicht bereit.');
    }
    return invitationDraftContentSchema.parse(JSON.parse(row.content));
  }

  /**
   * Heute (E-K2-48): Wer eine Einladung in Kurz prüfen übernommen hat, sieht „Einladung an
   * <Person> senden“, bis sie hinausgegangen ist.
   */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'lieferanten.einladen')) return [];
    const rows = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) =>
        (
          await tx.execute<{
            id: string;
            relationship_id: string;
            content: string;
            supplier: string;
          }>(sql`
            select d.id, d.relationship_id, d.content,
              coalesce(rs.display_name, o.name) as supplier
            from ai_draft d
            join relationship r on r.id = d.relationship_id
            join organization o on o.id = r.supplier_org_id
            left join relationship_side rs on rs.relationship_id = r.id
              and rs.org_id = ${organization.id}
            where d.org_id = ${organization.id} and d.kind = 'invitation'
              and d.status = 'accepted' and d.object_type = 'supplier_contact'
              and d.decided_by = ${auth.userId} and r.status = 'active'
            order by d.created_at, d.id`)
        ).rows,
      { readOnly: true },
    );
    const today = berlinDate(currentTime());
    return rows.map((row) => {
      const content = invitationDraftContentSchema.parse(JSON.parse(row.content));
      return {
        id: row.id,
        kind: 'invitation_send' as const,
        supplier: row.supplier,
        detail: `Einladung an ${content.name} senden`,
        dueDate: today,
        href: `/beziehungen/${row.relationship_id}/profil#team`,
        relationshipId: row.relationship_id,
      };
    });
  }

  /**
   * Erinnerung am Tag vor dem Ablauf (E-K2-50), im täglichen Lauf um 06:00: eine Mail mit einem
   * zweiten Link; der erste bleibt gültig, beide enden mit expires_at. Gibt die Zahl zurück.
   */
  async remindDue(orgId: string): Promise<number> {
    const tomorrow = addDays(berlinDate(currentTime()), 1);
    const due = await this.tenant.run(
      { userId: systemUser, organizationId: orgId },
      async (tx) =>
        (
          await tx.execute<{
            id: string;
            relationship_id: string;
            email: string;
            message: string | null;
            expires_at: Date | string;
            invited_by: string;
          }>(sql`
            select i.id, i.relationship_id, i.email, i.message, i.expires_at, i.invited_by
            from invitation i
            join relationship r on r.id = i.relationship_id and r.status <> 'ended'
            where i.org_id = ${orgId} and i.accepted_at is null and i.revoked_at is null
              and i.reminded_at is null and i.expires_at > app_now()
              and (i.expires_at at time zone 'Europe/Berlin')::date = ${tomorrow}::date
            order by i.expires_at, i.id`)
        ).rows,
      { readOnly: true },
    );
    let sent = 0;
    for (const row of due) {
      const locale = (await this.accounts.localeOf(row.invited_by)) === 'en' ? 'en' : 'de';
      await this.tenant.run({ userId: systemUser, organizationId: orgId }, async (tx) => {
        const [names] = (
          await tx.execute<{ buyer: string; sro: string | null; contact: string | null }>(sql`
            select b.name as buyer,
              (select u.name from relationship_member m join app_user u on u.id = m.user_id
                where m.relationship_id = ${row.relationship_id} and m.org_id = ${orgId}
                  and m.team_role = 'sro' limit 1) as sro,
              (select c.name from supplier_contact c
                where c.relationship_id = ${row.relationship_id}
                  and lower(c.email) = lower(${row.email}) limit 1) as contact
            from organization b where b.id = ${orgId}`)
        ).rows;
        const [inviter] = await tx
          .select({ name: schema.appUser.name })
          .from(schema.appUser)
          .where(eq(schema.appUser.id, row.invited_by));
        const token = randomBytes(32).toString('base64url');
        const expiresAt = new Date(row.expires_at);
        const actor: AuditActor = { userId: systemUser, name: 'Reziproq', organizationId: orgId };
        await auditedChange(tx, actor, supplierInvitationAudit, async () => {
          await tx
            .update(schema.invitation)
            .set({ reminderTokenHash: hashToken(token), remindedAt: currentTime() })
            .where(eq(schema.invitation.id, row.id));
          return {
            objectId: row.id,
            relationshipId: row.relationship_id,
            action: 'updated',
            before: { email: row.email, status: 'open' },
            after: { email: row.email, status: 'open' },
            email: this.email.prepare({
              recipient: row.email,
              template: 'supplier_invitation',
              locale,
              ...(names?.contact ? { firstName: firstNameOf(names.contact) } : {}),
              title: names?.buyer ?? '',
              sender: names?.sro ?? inviter?.name ?? 'Reziproq',
              deadline: formatExpiry(expiresAt, locale),
              message: reminderMessage(row.message, locale),
              link: `/einladung/${token}`,
            }),
            result: undefined,
          };
        });
      });
      sent += 1;
    }
    return sent;
  }

  revoke(auth: AuthContext, relationshipId: string, invitationId: string): Promise<InvitationList> {
    return this.run(auth, async (tx, organization) => {
      const context = await this.context(tx, auth, organization, relationshipId);
      if (!context.canInvite) throw forbidden();
      const [row] = await tx
        .select({
          email: schema.invitation.email,
          acceptedAt: schema.invitation.acceptedAt,
          revokedAt: schema.invitation.revokedAt,
          expiresAt: schema.invitation.expiresAt,
        })
        .from(schema.invitation)
        .where(
          and(
            eq(schema.invitation.id, invitationId),
            eq(schema.invitation.relationshipId, relationshipId),
            eq(schema.invitation.orgId, organization.id),
          ),
        )
        .for('update');
      if (!row) throw notFound();
      const before = statusOf(row);
      if (before !== 'open') {
        throw conflict('invitation_not_open', 'Nur eine offene Einladung lässt sich zurückziehen.');
      }
      const actor = await actorOf(tx, auth, organization.id);
      await auditedChange(tx, actor, supplierInvitationAudit, async () => {
        await tx
          .update(schema.invitation)
          .set({ revokedAt: currentTime() })
          .where(eq(schema.invitation.id, invitationId));
        return {
          objectId: invitationId,
          relationshipId,
          action: 'ended',
          before: { email: row.email, status: before },
          after: { email: row.email, status: 'revoked' },
          result: undefined,
        };
      });
      return this.read(tx, auth, organization, relationshipId, context);
    });
  }

  /** Ohne Login: die Einladung, ohne die Daten, die nur die API braucht. */
  async preview(token: string): Promise<PublicInvitation> {
    const row = await this.lookup(token);
    return publicInvitationSchema.parse({
      status: row.status,
      customer: row.customer,
      sro: row.sro,
      supplier: row.supplier,
      kamTaken: row.kam_taken,
      inviter: row.inviter,
      teamRole: row.team_role_suggested,
      expiresAt: new Date(row.expires_at).toISOString(),
    });
  }

  private async lookup(token: string) {
    if (!invitationTokenSchema.safeParse(token).success) throw notFound();
    const row = await this.store.lookup(hashToken(token));
    if (!row) throw notFound();
    return row;
  }

  /**
   * Ohne Login: legt Organisation und Person beim Identitätsanbieter an und übernimmt sie dann in
   * einer Transaktion in Reziproq. Antwortet mit dem Link zur Einrichtung des Passkeys.
   */
  async accept(token: string, input: AcceptInvitationRequest): Promise<AcceptInvitationResponse> {
    const row = await this.lookup(token);
    if (row.status !== 'open') throw unavailable();
    if (input.teamRole === 'sro' && row.kam_taken) throw kamTaken();

    const zitadelOrgId = await this.identity.ensureOrganization({
      supplierOrgId: row.supplier_org_id,
      name: row.supplier,
      existingId: row.zitadel_org_id,
    });
    const user = await this.identity.createUser({
      zitadelOrgId,
      email: row.email,
      name: input.name,
    });
    const givenName = input.name.split(/\s+/u)[0] ?? input.name;
    try {
      await this.store.accept({
        tokenHash: hashToken(token),
        userId: user.userId,
        name: input.name,
        givenName,
        email: row.email,
        zitadelOrgId,
        teamRole: input.teamRole,
        locale: input.locale,
      });
    } catch (error) {
      const message = (error as { cause?: { message?: string } }).cause?.message ?? '';
      const translated = acceptErrors[message];
      if (translated) throw translated();
      throw error;
    }
    return { next: user.passkeySetupUrl };
  }
}
