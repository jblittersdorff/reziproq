import { createHash, randomBytes } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  and,
  auditedChange,
  currentTime,
  eq,
  schema,
  sql,
  type TenantTransaction,
} from '@reziproq/db';
import {
  authorLine,
  type DueItem,
  type MailApprovalTokens,
  type MailApprove,
  type MailCommitmentsUpdate,
  type MailCommitmentsView,
  type MailReplyVariant,
  mailCommitmentsViewSchema,
} from '@reziproq/shared';
import { type AccountOrganization, TenantDatabase } from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import { aiDraftAudit } from '../ai-drafts/audit.js';
import { actorOf } from '../audit/actor.js';
import { commitmentAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { resolveCallSuggestion } from '../commitments/call-suggestion.js';
import { retireReplaced } from '../commitments/commitment-rules.js';
import { EmailService } from '../email/email.service.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { ownRelationship } from '../suppliers/team.service.js';
import { confirmLinkAudit } from './audit.js';
import { linkRecipients } from './mail-approval.js';
import {
  type MailCommitment,
  type MailCommitmentsContent,
  replyVariant,
  shortDate,
} from './mail-commitments.js';
import { canActForSide, fileSentMail } from './mail-sent.js';

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const decided = () => new ConflictException({ statusCode: 409, code: 'schon_entschieden' });
/** T2-07: Freigabe ohne gültiges Token eines Menschen */
const tokenMissing = () => new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
const dueMissing = () => new UnprocessableEntityException({ statusCode: 422, code: 'frist_fehlt' });
/** K2-g.3 (E-K2-53): Eine Antwort außerhalb des Mandats bereitet Reziproq nicht vor und sendet sie nicht */
const outsideMandate = () =>
  new ConflictException({
    statusCode: 409,
    code: 'ausserhalb_mandat',
    message: 'Die Mail liegt außerhalb des Mandats; Reziproq hat keine Antwort vorbereitet.',
  });

type DraftRow = typeof schema.aiDraft.$inferSelect;

/** Bindende Werkzeuge der Freigabe (MA-01, Aufgabe Postfach) */
const createBuyerTool = 'commitment.create_buyer';
const sendTool = 'mail.send';
/** E-K2-6: Ein Bestätigungslink gilt 14 Tage */
const linkDays = 14;

/** Gespeichert im Entwurf nach der Freigabe */
interface Outcome {
  commitmentIds: string[];
  replyTo: string;
  links: { name: string; count: number }[];
  withoutAddress: string[];
}
type StoredContent = MailCommitmentsContent & { outcome?: Outcome };

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const berlinDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });

/**
 * PO-01 (K2-d.3b): Entwurf „Zusagen aus Mail“ ansehen, anpassen, verwerfen und den Ton der Antwort
 * ändern. Nur die Käuferseite der Beziehung; anpassen und verwerfen darf, wer Zusagen bearbeiten
 * darf (wie ZQ-01). Freigeben und senden kommt mit K2-d.4 (Token, E-K2-15).
 */
@Injectable()
export class MailDraftsService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(EmailService) private readonly email: EmailService,
  ) {}

  private session(auth: AuthContext) {
    const organization = auth.organization;
    if (!organization?.buyer) throw forbidden();
    return { userId: auth.userId, organizationId: organization.id, organization };
  }

  private async draftIn(tx: TenantTransaction, organization: AccountOrganization, draftId: string) {
    const [draft] = await tx
      .select()
      .from(schema.aiDraft)
      .where(
        and(
          eq(schema.aiDraft.id, draftId),
          eq(schema.aiDraft.orgId, organization.id),
          eq(schema.aiDraft.kind, 'commitment_from_mail'),
        ),
      );
    if (!draft?.relationshipId) throw notFound();
    await ownRelationship(tx, organization, draft.relationshipId);
    return draft as DraftRow & { relationshipId: string };
  }

  /** Wie ZQ-01: Recht „massnahmen.bearbeiten“ mit Teamrolle, Admin oder im Team, Beziehung aktiv */
  private canDecide(tx: TenantTransaction, auth: AuthContext, relationshipId: string) {
    return canActForSide(tx, auth, relationshipId);
  }

  private contentOf(draft: DraftRow): StoredContent {
    return JSON.parse(draft.content) as StoredContent;
  }

  private async viewIn(
    tx: TenantTransaction,
    auth: AuthContext,
    organization: AccountOrganization,
    draft: DraftRow & { relationshipId: string },
  ): Promise<MailCommitmentsView> {
    const content = this.contentOf(draft);
    const [mail] = await tx
      .select()
      .from(schema.filedMail)
      .where(eq(schema.filedMail.id, draft.objectId));
    if (!mail) throw notFound();
    const [summary] = mail.summaryDraftId
      ? await tx
          .select({ content: schema.aiDraft.content, status: schema.aiDraft.status })
          .from(schema.aiDraft)
          .where(eq(schema.aiDraft.id, mail.summaryDraftId))
      : [];
    const [name] = await tx
      .select({
        name: schema.organization.name,
        display: schema.relationshipSide.displayName,
      })
      .from(schema.relationship)
      .innerJoin(schema.organization, eq(schema.organization.id, schema.relationship.supplierOrgId))
      .leftJoin(
        schema.relationshipSide,
        and(
          eq(schema.relationshipSide.relationshipId, schema.relationship.id),
          eq(schema.relationshipSide.orgId, organization.id),
        ),
      )
      .where(eq(schema.relationship.id, draft.relationshipId));
    return mailCommitmentsViewSchema.parse({
      draftId: draft.id,
      status: draft.status,
      createdAt: draft.createdAt.toISOString(),
      relationship: { id: draft.relationshipId, name: name?.display ?? name?.name ?? '' },
      ownOrganization: organization.name,
      mail: {
        id: mail.id,
        subject: mail.subject,
        fromName: content.sender.name,
        fromEmail: mail.fromEmail,
        sentAt: mail.sentAt.toISOString(),
        summary: summary && summary.status !== 'discarded' ? summary.content : null,
        assignedBy: mail.assignedBy,
      },
      commitments: content.commitments,
      reply: content.reply,
      mandate: content.mandate ?? null,
      offer: content.offer ?? null,
      fulfilled: content.fulfilled ?? null,
      canDecide: draft.status === 'draft' && (await this.canDecide(tx, auth, draft.relationshipId)),
      outcome: content.outcome
        ? {
            commitments: content.outcome.commitmentIds.length,
            replyTo: content.outcome.replyTo,
            links: await this.linksOf(tx, mail.id),
            withoutAddress: content.outcome.withoutAddress,
          }
        : null,
    });
  }

  /** K2-d.5c: Stand jedes Links aus der Mail, wie die Person beim Lieferanten geantwortet hat */
  private async linksOf(tx: TenantTransaction, mailId: string) {
    const rows = (
      await tx.execute<{
        id: string;
        name: string;
        count: number;
        used_at: Date | null;
        result: 'confirmed' | 'declined' | null;
        reason: string | null;
        expired: boolean;
        handled: boolean;
      }>(sql`
        select id, name, cardinality(object_ids) as count, used_at, result, reason,
          expires_at <= app_now() as expired, handled_at is not null as handled
        from confirm_link where source_mail_id = ${mailId}
        order by created_at, id`)
    ).rows;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      count: Number(row.count),
      status: row.result ?? (row.expired ? ('expired' as const) : ('open' as const)),
      at: row.used_at ? new Date(row.used_at).toISOString() : null,
      reason: row.reason,
      handled: row.handled,
    }));
  }

  /**
   * BL-01 Regel 6 (K2-d.5c): Eine Ablehnung als geklärt markieren. Danach ist sie kein Fokus-Thema
   * mehr. Darf, wer über den Entwurf entscheiden darf.
   */
  settleDeclined(auth: AuthContext, draftId: string, linkId: string): Promise<MailCommitmentsView> {
    const { userId, organizationId, organization } = this.session(auth);
    return this.tenant.run({ userId, organizationId }, async (tx) => {
      const draft = await this.draftIn(tx, organization, draftId);
      if (!(await this.canDecide(tx, auth, draft.relationshipId))) throw forbidden();
      const [settled] = await tx
        .update(schema.confirmLink)
        .set({ handledAt: currentTime(), handledBy: userId })
        .where(
          and(
            eq(schema.confirmLink.id, linkId),
            eq(schema.confirmLink.sourceMailId, draft.objectId),
            eq(schema.confirmLink.result, 'declined'),
            sql`${schema.confirmLink.handledAt} is null`,
          ),
        )
        .returning({ id: schema.confirmLink.id });
      if (!settled) throw notFound();
      return this.viewIn(tx, auth, organization, draft);
    });
  }

  /**
   * BL-01 Regel 6 (K2-d.5c): „Etwas stimmt nicht“ geht als Fokus-Thema an die Person, die
   * freigegeben hat, bis sie es klärt. Führt zur Seite der Zusagen aus der Mail (Art mail).
   */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer) return [];
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) => {
        const rows = (
          await tx.execute<{
            id: string;
            name: string;
            used_at: Date;
            draft_id: string | null;
            relationship_id: string;
            counterpart: string;
          }>(sql`
            select l.id, l.name, l.used_at, d.id as draft_id, l.relationship_id,
              coalesce(rs.display_name, o.name) as counterpart
            from confirm_link l
            join relationship r on r.id = l.relationship_id
            join organization o on o.id = r.supplier_org_id
            left join relationship_side rs
              on rs.relationship_id = r.id and rs.org_id = ${organization.id}
            left join ai_draft d
              on d.object_id = l.source_mail_id and d.kind = 'commitment_from_mail'
              and d.org_id = ${organization.id}
            where l.org_id = ${organization.id} and l.created_by = ${auth.userId}
              and l.result = 'declined' and l.handled_at is null
            order by l.used_at, l.id`)
        ).rows;
        return rows.map((row) => ({
          id: row.id,
          kind: 'confirm_declined' as const,
          supplier: row.counterpart,
          // Nur der Name: den Titel bildet die App in ihrer Sprache (dueTitle)
          detail: row.name,
          relationshipId: row.relationship_id,
          dueDate: berlinDay.format(new Date(row.used_at)),
          // Ohne Entwurf (etwa nach Löschen) in die Akte der Beziehung
          href: row.draft_id
            ? `/mappe/mail/${row.draft_id}`
            : `/beziehungen/${row.relationship_id}`,
        }));
      },
      { readOnly: true },
    );
  }

  view(auth: AuthContext, draftId: string): Promise<MailCommitmentsView> {
    const { userId, organizationId, organization } = this.session(auth);
    return this.tenant.run(
      { userId, organizationId },
      async (tx) =>
        this.viewIn(tx, auth, organization, await this.draftIn(tx, organization, draftId)),
      { readOnly: true },
    );
  }

  /** Zusagen und Antwort ändern; der Entwurf bleibt ein Entwurf, bis jemand freigibt */
  private change(
    auth: AuthContext,
    draftId: string,
    edit: (content: MailCommitmentsContent, signer: string) => MailCommitmentsContent,
  ): Promise<MailCommitmentsView> {
    const { userId, organizationId, organization } = this.session(auth);
    return this.tenant.run({ userId, organizationId }, async (tx) => {
      const draft = await this.draftIn(tx, organization, draftId);
      if (draft.status !== 'draft') throw decided();
      if (!(await this.canDecide(tx, auth, draft.relationshipId))) throw forbidden();
      const [me] = await tx
        .select({ name: schema.appUser.name })
        .from(schema.appUser)
        .where(eq(schema.appUser.id, userId));
      const before = this.contentOf(draft);
      const content = edit(before, me?.name ?? userId);
      // Die leere Antwort bleibt leer, solange die Mail außerhalb des Mandats liegt
      if (before.mandate?.blocked && content.reply.text !== before.reply.text)
        throw outsideMandate();
      const [saved] = await tx
        .update(schema.aiDraft)
        .set({ content: JSON.stringify(content), edited: true })
        .where(eq(schema.aiDraft.id, draft.id))
        .returning();
      return this.viewIn(tx, auth, organization, {
        ...(saved ?? draft),
        relationshipId: draft.relationshipId,
      });
    });
  }

  update(auth: AuthContext, draftId: string, input: MailCommitmentsUpdate) {
    return this.change(auth, draftId, (content) => ({
      ...content,
      commitments: content.commitments.map((entry, index) => {
        const patch = input.commitments?.find((item) => item.index === index);
        if (!patch) return entry;
        const owner = patch.ownerName ?? entry.ownerName;
        return {
          ...entry,
          title: patch.title ?? entry.title,
          ownerName: owner,
          // Eine andere Person der eigenen Seite bekommt ihre Zusage erst mit Konto (K2-d.4)
          ownerUserId: owner === entry.ownerName ? entry.ownerUserId : null,
          dueOn: patch.dueOn ?? entry.dueOn,
        };
      }),
      reply: input.replyText ? { ...content.reply, text: input.replyText } : content.reply,
    }));
  }

  variant(auth: AuthContext, draftId: string, variant: MailReplyVariant) {
    return this.change(auth, draftId, (content, signer) => ({
      ...content,
      reply: {
        ...content.reply,
        text: replyVariant({
          sender: content.sender.name,
          commitments: content.commitments,
          signer,
          variant,
        }),
      },
    }));
  }

  discard(auth: AuthContext, draftId: string, reason: string): Promise<MailCommitmentsView> {
    const { userId, organizationId, organization } = this.session(auth);
    return this.tenant.run({ userId, organizationId }, async (tx) => {
      const draft = await this.draftIn(tx, organization, draftId);
      if (draft.status !== 'draft') throw decided();
      if (!(await this.canDecide(tx, auth, draft.relationshipId))) throw forbidden();
      const [saved] = await tx
        .update(schema.aiDraft)
        .set({
          status: 'discarded',
          dismissReason: reason,
          decidedBy: userId,
          decidedAt: currentTime(),
        })
        .where(eq(schema.aiDraft.id, draft.id))
        .returning();
      return this.viewIn(tx, auth, organization, {
        ...(saved ?? draft),
        relationshipId: draft.relationshipId,
      });
    });
  }

  /**
   * T2-07 (K2-d.4): Tokens für die Freigabe, je bindendem Werkzeug eines, nur für diese Person und
   * diesen Entwurf, 15 Minuten gültig. Holen darf sie, wer freigeben darf.
   */
  tokens(auth: AuthContext, draftId: string): Promise<MailApprovalTokens> {
    const { userId, organizationId, organization } = this.session(auth);
    return this.tenant.run({ userId, organizationId }, async (tx) => {
      const draft = await this.draftIn(tx, organization, draftId);
      if (draft.status !== 'draft') throw decided();
      if (!(await this.canDecide(tx, auth, draft.relationshipId))) throw forbidden();
      const token = (purpose: string) =>
        issueConfirmToken(tx, {
          orgId: organizationId,
          userId,
          purpose,
          objectType: 'ai_draft',
          objectId: draft.id,
        });
      const stored = this.contentOf(draft);
      if (stored.mandate?.blocked) throw outsideMandate();
      const ownSide = stored.commitments.some((entry) => entry.side === 'buyer');
      return {
        send: await token(sendTool),
        createBuyer: ownSide ? await token(createBuyerTool) : null,
      };
    });
  }

  /**
   * PO-01 Schritt 4 (K2-d.4): Freigeben und senden. Mit den Tokens eines Menschen (T2-07) entstehen
   * die Zusagen in der Mitte (von der eigenen Seite bestätigt, E-K2-2 für den Ersatz), die Antwort
   * geht im Namen der Person raus (E-K2-15), und jede Person des Lieferanten mit Zusage bekommt
   * ihren Link (E-K2-13). Alles in einer Transaktion: Fehlt ein Token, entsteht nichts.
   */
  approve(auth: AuthContext, draftId: string, input: MailApprove): Promise<MailCommitmentsView> {
    const { userId, organizationId, organization } = this.session(auth);
    return this.tenant.run({ userId, organizationId }, async (tx) => {
      const draft = await this.draftIn(tx, organization, draftId);
      if (draft.status !== 'draft') throw decided();
      if (!(await this.canDecide(tx, auth, draft.relationshipId))) throw forbidden();
      const content = this.contentOf(draft);
      if (content.mandate?.blocked) throw outsideMandate();
      if (content.commitments.some((entry) => !entry.dueOn)) throw dueMissing();
      const ownSide = content.commitments.some((entry) => entry.side === 'buyer');
      const object = ['ai_draft', draft.id] as const;
      if (
        ownSide &&
        !(await consumeConfirmToken(tx, input.tokens?.createBuyer, createBuyerTool, ...object))
      ) {
        throw tokenMissing();
      }
      if (!(await consumeConfirmToken(tx, input.tokens?.send, sendTool, ...object))) {
        throw tokenMissing();
      }

      const actor = await actorOf(tx, auth, organizationId);
      const [me] = await tx
        .select({ name: schema.appUser.name, email: schema.appUser.email })
        .from(schema.appUser)
        .where(eq(schema.appUser.id, userId));
      const signer = `${me?.name ?? actor.name} (${organization.name})`.slice(0, 120);
      const created: { entry: MailCommitment; id: string }[] = [];
      for (const entry of content.commitments) {
        created.push({
          entry,
          id: await this.createCommitment(tx, {
            entry,
            relationshipId: draft.relationshipId,
            organizationId,
            mailId: draft.objectId,
            actor,
          }),
        });
      }

      // E-K2-13: Links für die Personen des Lieferanten
      const contacts = (
        await tx.execute<{ id: string; name: string; email: string }>(sql`
          select id, name, email from supplier_contact
          where relationship_id = ${draft.relationshipId} and email is not null`)
      ).rows;
      const { recipients, withoutAddress } = linkRecipients({
        sender: content.sender,
        commitments: created,
        contacts,
        ownOrganization: organization.name,
      });
      const now = currentTime();
      const expiresAt = new Date(now.getTime() + linkDays * 24 * 60 * 60 * 1000);
      for (const recipient of recipients) {
        const token = randomBytes(32).toString('base64url');
        await auditedChange(tx, actor, confirmLinkAudit, async () => {
          const [link] = await tx
            .insert(schema.confirmLink)
            .values({
              orgId: organizationId,
              relationshipId: draft.relationshipId,
              contactId: recipient.contactId,
              name: recipient.name,
              email: recipient.email,
              objectIds: recipient.commitmentIds,
              sourceMailId: draft.objectId,
              tokenHash: hashToken(token),
              createdBy: userId,
              createdAt: now,
              expiresAt,
            })
            .returning({ id: schema.confirmLink.id });
          if (!link) throw new Error('Link nicht angelegt');
          const count = recipient.commitmentIds.length;
          return {
            objectId: link.id,
            relationshipId: draft.relationshipId,
            action: 'created' as const,
            after: { name: recipient.name, object_count: count },
            email: this.email.prepare({
              template: 'confirm_link',
              locale: 'de',
              recipient: recipient.email,
              firstName: recipient.name.slice(0, 80),
              title: (count === 1
                ? `Eine Zusage aus Ihrer Mail an ${organization.name}`
                : `${count} Zusagen aus Ihrer Mail an ${organization.name}`
              ).slice(0, 140),
              sender: signer,
              message: recipient.lines
                .map((line) => `- ${line}`)
                .join('\n')
                .slice(0, 500),
              deadline: shortDate(berlinDay.format(expiresAt)),
              link: `/b/${token}`,
            }),
            result: undefined,
          };
        });
      }

      // AU-01 KN-53 (K5-f.4, T5-18): Reziproq hat die Antwort entworfen, die Person sendet; beide
      // Seiten sehen dieselbe Zeile unter der Nachricht
      const marked = `${content.reply.text}\n\n${authorLine('mit_reziproq', {
        person: me?.name ?? actor.name,
        organization: organization.name,
      })}`;
      // E-K2-15: Die Antwort im Namen der Person, Antworten an ihre Adresse; sie steht danach im
      // Verlauf der Akte wie jede über Reziproq gesendete Mail (K2-d.6)
      await fileSentMail(tx, {
        orgId: organizationId,
        relationshipId: draft.relationshipId,
        userId,
        fromName: me?.name ?? actor.name,
        fromEmail: me?.email ?? '',
        to: content.reply.to,
        subject: content.reply.subject.slice(0, 140),
        text: marked,
        sentAt: now,
      });
      const outcome: Outcome = {
        commitmentIds: created.map((item) => item.id),
        replyTo: content.reply.to,
        links: recipients.map((recipient) => ({
          name: recipient.name,
          count: recipient.commitmentIds.length,
        })),
        withoutAddress,
      };
      const saved = await auditedChange(tx, actor, aiDraftAudit, async () => {
        const [row] = await tx
          .update(schema.aiDraft)
          .set({
            status: 'accepted',
            decidedBy: userId,
            decidedAt: now,
            authorKind: 'mit_reziproq',
            content: JSON.stringify({ ...content, outcome } satisfies StoredContent),
          })
          .where(eq(schema.aiDraft.id, draft.id))
          .returning();
        return {
          objectId: draft.id,
          relationshipId: draft.relationshipId,
          action: 'approved' as const,
          before: { status: 'draft' },
          after: { status: 'accepted' },
          email: this.email.prepare({
            template: 'mail_reply',
            // Die Variante „Auf Englisch“ beginnt mit „Hello“; danach richtet sich die letzte Zeile
            locale: /^(hello|dear|hi)\b/i.test(content.reply.text.trim()) ? 'en' : 'de',
            recipient: content.reply.to,
            title: content.reply.subject.slice(0, 140),
            message: marked,
            sender: signer,
            replyTo: me?.email ?? '',
          }),
          result: row,
        };
      });
      return this.viewIn(tx, auth, organization, {
        ...(saved ?? draft),
        relationshipId: draft.relationshipId,
      });
    });
  }

  /**
   * Eine Zusage aus der Mail in der Mitte: eingetragen von der eigenen Seite (der Trigger setzt
   * buyer_confirmed), Herkunft Mail mit Textstelle, Entwurf von Reziproq. Ersetzt sie eine offene,
   * zeigt sie auf die alte, und die alte wird verfehlt oder ersetzt (E-K2-2).
   */
  private async createCommitment(
    tx: TenantTransaction,
    input: {
      entry: MailCommitment;
      relationshipId: string;
      organizationId: string;
      mailId: string;
      actor: { userId: string; name: string };
    },
  ): Promise<string> {
    const { entry } = input;
    const [old] = entry.replaces
      ? await tx
          .select()
          .from(schema.commitment)
          .where(
            and(
              eq(schema.commitment.id, entry.replaces.id),
              eq(schema.commitment.relationshipId, input.relationshipId),
              eq(schema.commitment.status, 'open'),
            ),
          )
      : [];
    const ownerUserId =
      entry.side === 'buyer'
        ? (entry.ownerUserId ?? (await this.teamMember(tx, input.organizationId, entry.ownerName)))
        : null;
    return auditedChange(
      tx,
      { ...input.actor, organizationId: input.organizationId },
      commitmentAudit,
      async () => {
        const [row] = await tx
          .insert(schema.commitment)
          .values({
            relationshipId: input.relationshipId,
            ownerOrgId: input.organizationId,
            visibility: 'shared',
            side: entry.side,
            title: entry.title.slice(0, 200),
            ownerUserId,
            ownerName: entry.ownerName.slice(0, 200),
            dueOn: entry.dueOn ?? '',
            sourceType: 'mail',
            sourceRef: input.mailId,
            sourceSpan: entry.span ? `[${entry.span[0]},${entry.span[1]})` : null,
            supersedesId: old?.id ?? null,
            origin: 'reziproq',
            originUserId: input.actor.userId,
            createdBy: input.actor.userId,
            createdByName: input.actor.name,
          })
          .returning({ id: schema.commitment.id });
        if (!row) throw new Error('Zusage nicht angelegt');
        if (old) {
          // T2-09 (K2-d.7): Stand für die alte Zusage ein Gespräch an, ist es mit dem neuen Termin
          // erledigt und steht so in Erledigt; danach erst verliert sie ihren Status
          await resolveCallSuggestion(tx, {
            orgId: input.organizationId,
            commitmentId: old.id,
            newDueOn: entry.dueOn ?? '',
            workerKey: 'inbox',
          });
          await retireReplaced(tx, old);
        }
        return {
          objectId: row.id,
          relationshipId: input.relationshipId,
          action: 'created' as const,
          after: {
            title: entry.title,
            owner_name: entry.ownerName,
            due_on: entry.dueOn,
            status: 'open',
          },
          result: row.id,
        };
      },
    );
  }

  /** Eine Person der eigenen Seite mit genau diesem Namen hat ein Konto: dann trägt sie die Zusage */
  private async teamMember(tx: TenantTransaction, organizationId: string, name: string) {
    const rows = await tx
      .select({ id: schema.appUser.id })
      .from(schema.appUser)
      .where(
        and(
          eq(schema.appUser.organizationId, organizationId),
          sql`lower(trim(${schema.appUser.name})) = lower(trim(${name}))`,
        ),
      );
    return rows.length === 1 ? (rows[0]?.id ?? null) : null;
  }
}
