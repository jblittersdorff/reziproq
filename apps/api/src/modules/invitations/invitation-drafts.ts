import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  type InvitationDraftContent,
  invitationClaims,
  invitationDraftContentSchema,
  invitationMessage,
  invitationRoleOf,
} from '@reziproq/shared';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { workerEnabled } from '../agents/worker-levels.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { workerLevelForRelationship } from '../mandates/mandates.service.js';
import { workerVersion } from '../today/erledigt.js';
import { invitationWorkerKey } from './invitation-content.js';
import { InvitationsService } from './invitations.service.js';

// AK-01, MA-01 (K2-f.4, E-K2-47, T2-I24): Aufgabe „Einladen“, Stufe Vorbereiten. Täglich um 06:00
// (in der Demo bei „Neuer Tag“) sucht Reziproq je Beziehung Ansprechpartner des Lieferanten ohne
// eure Einladung, die eine offene geteilte Zusage verantworten, an die Reziproq schon erinnert hat.
// Für den mit den meisten Erinnerungen legt Reziproq beim SRO einen Entwurf „<Person> in Reziproq
// einladen“ in Kurz prüfen an: Rolle aus der Funktion, persönliche Nachricht, Anlass mit Quellen.
// Höchstens ein Entwurf je Beziehung; ein Ansprechpartner bekommt automatisch nur einmal einen.
// „Einladen“ im Profil-Blatt legt den Entwurf von Hand an. Übernehmen legt die Einladung bereit,
// sie geht erst mit „Senden“ hinaus (E-K2-35, E-K2-48). Danach erinnert derselbe Lauf am Tag vor
// dem Ablauf (E-K2-50).

const systemUser = 'system:invitation';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });

interface ContactRow {
  id: string;
  name: string;
  email: string;
  function: string | null;
}

interface CommitmentRow {
  contact_id: string;
  id: string;
  title: string;
  due_on: string;
  reminders: number;
}

interface Candidate {
  relationshipId: string;
  supplier: string;
  contact: ContactRow;
  commitments: InvitationDraftContent['commitments'];
}

/**
 * Ansprechpartner ohne eure offene oder angenommene Einladung, die nicht schon geteilt im Team des
 * Lieferanten stehen
 */
async function uninvitedContacts(
  tx: TenantTransaction,
  orgId: string,
  relationshipId: string,
): Promise<ContactRow[]> {
  return (
    await tx.execute<ContactRow & Record<string, unknown>>(sql`
      select sc.id, sc.name, sc.email, sc.function from supplier_contact sc
      where sc.relationship_id = ${relationshipId}
        and not exists (
          select 1 from invitation i
          where i.relationship_id = sc.relationship_id and i.org_id = ${orgId}
            and lower(i.email) = lower(sc.email) and i.revoked_at is null
            and (i.accepted_at is not null or i.expires_at > app_now()))
        and not exists (
          select 1 from relationship_member m
          where m.relationship_id = sc.relationship_id and m.org_id <> ${orgId}
            and m.visibility = 'shared' and lower(m.member_name) = lower(sc.name))
      order by sc.name, sc.id`)
  ).rows;
}

/** Offene geteilte Zusagen der Ansprechpartner, an die Reziproq erinnert hat, mit Anzahl */
async function remindedCommitments(
  tx: TenantTransaction,
  orgId: string,
  relationshipId: string,
): Promise<CommitmentRow[]> {
  return (
    await tx.execute<CommitmentRow & Record<string, unknown>>(sql`
      select sc.id as contact_id, c.id, c.title, c.due_on::text as due_on,
        count(r.id)::int as reminders
      from supplier_contact sc
      join commitment c on c.relationship_id = sc.relationship_id and c.side = 'supplier'
        and c.status = 'open' and c.visibility = 'shared' and lower(c.owner_name) = lower(sc.name)
      join agent_run r on r.org_id = ${orgId} and r.status = 'done'
        and r.undo_payload->>'kind' = 'commitment_remind'
        and r.undo_payload->>'commitmentId' = c.id::text
      where sc.relationship_id = ${relationshipId}
      group by sc.id, c.id, c.title, c.due_on
      order by count(r.id) desc, c.due_on, c.title`)
  ).rows;
}

@Injectable()
export class InvitationDraftsService {
  private readonly logger = new Logger(InvitationDraftsService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(AccountStore) private readonly accounts: AccountStore,
    @Inject(InvitationsService) private readonly invitations: InvitationsService,
  ) {}

  /**
   * Ein Durchlauf über die Käufer ohne Demo-Mandanten; für Regie und Tests mit Organisationen.
   * Erst die Erinnerungen an morgen ablaufende Einladungen, dann die Entwürfe.
   */
  async runDaily(organizationIds?: string[]): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let drafts = 0;
    for (const orgId of organizations) {
      try {
        drafts += await inOrgClock(this.accounts, orgId, async () => {
          await this.invitations.remindDue(orgId);
          return this.processOrganization(orgId);
        });
      } catch (error) {
        this.logger.warn(
          `Einladen vorbereiten ${orgId}: ${error instanceof Error ? error.message : 'Fehler'}`,
        );
      }
    }
    return drafts;
  }

  async processOrganization(orgId: string): Promise<number> {
    const found = await this.tenant.run(
      { userId: systemUser, organizationId: orgId },
      async (tx) => {
        if (!(await workerEnabled(tx, orgId, invitationWorkerKey))) return [];
        const relationships = (
          await tx.execute<{ id: string; supplier: string }>(sql`
            select r.id, coalesce(rs.display_name, o.name) as supplier
            from relationship r
            join organization o on o.id = r.supplier_org_id
            left join relationship_side rs on rs.relationship_id = r.id and rs.org_id = ${orgId}
            where r.buyer_org_id = ${orgId} and r.status = 'active'
              -- höchstens ein Entwurf je Beziehung, solange er nicht hinausgegangen ist
              and not exists (
                select 1 from ai_draft d
                where d.org_id = ${orgId} and d.relationship_id = r.id and d.kind = 'invitation'
                  and (d.status = 'draft'
                    or (d.status = 'accepted' and d.object_type = 'supplier_contact')))
            order by r.id`)
        ).rows;
        const candidates: (Candidate & { sros: string[] })[] = [];
        for (const relationship of relationships) {
          const candidate = await this.candidateOf(tx, orgId, relationship);
          if (!candidate) continue;
          const sros = (
            await tx.execute<{ user_id: string }>(sql`
              select m.user_id from relationship_member m
              where m.relationship_id = ${relationship.id} and m.org_id = ${orgId}
                and m.team_role = 'sro' and m.user_id is not null
              order by m.user_id`)
          ).rows.map((row) => row.user_id);
          if (sros.length > 0) candidates.push({ ...candidate, sros });
        }
        return candidates;
      },
      { readOnly: true },
    );
    let created = 0;
    for (const candidate of found) {
      for (const sro of candidate.sros) {
        try {
          const draft = await this.tenant.run(
            { userId: sro, organizationId: orgId },
            async (tx) => {
              // E-K2-54: das Mandat der Beziehung senkt die Stufe aus Mein Agent
              const level = await workerLevelForRelationship(
                tx,
                { orgId, userId: sro },
                invitationWorkerKey,
                candidate.relationshipId,
              );
              if (level !== 'prepare') return null;
              return this.createDraft(tx, { orgId, userId: sro, trigger: 'schedule' }, candidate);
            },
          );
          if (draft) created += 1;
        } catch (error) {
          this.logger.warn(
            `Einladen vorbereiten ${candidate.relationshipId}: ${error instanceof Error ? error.message : 'Fehler'}`,
          );
        }
      }
    }
    return created;
  }

  /**
   * Der Ansprechpartner mit den meisten Erinnerungen, dann der frühesten Frist. Wer schon einmal
   * einen Entwurf hatte (auch verworfen), bekommt automatisch keinen neuen.
   */
  private async candidateOf(
    tx: TenantTransaction,
    orgId: string,
    relationship: { id: string; supplier: string },
  ): Promise<Candidate | null> {
    const contacts = await uninvitedContacts(tx, orgId, relationship.id);
    if (contacts.length === 0) return null;
    const drafted = new Set(
      (
        await tx.execute<{ contact_id: string }>(sql`
          select d.content::jsonb->>'contactId' as contact_id from ai_draft d
          where d.org_id = ${orgId} and d.relationship_id = ${relationship.id}
            and d.kind = 'invitation'`)
      ).rows.map((row) => row.contact_id),
    );
    const open = new Map(contacts.filter((c) => !drafted.has(c.id)).map((c) => [c.id, c]));
    const byContact = new Map<string, CommitmentRow[]>();
    for (const row of await remindedCommitments(tx, orgId, relationship.id)) {
      if (!open.has(row.contact_id)) continue;
      byContact.set(row.contact_id, [...(byContact.get(row.contact_id) ?? []), row]);
    }
    const ranked = [...byContact.entries()]
      .map(([contactId, rows]) => ({
        contact: open.get(contactId) as ContactRow,
        rows,
        reminders: rows.reduce((sum, row) => sum + row.reminders, 0),
        due: rows.map((row) => row.due_on).sort()[0] ?? '',
      }))
      .sort(
        (a, b) =>
          b.reminders - a.reminders ||
          a.due.localeCompare(b.due) ||
          a.contact.name.localeCompare(b.contact.name, 'de'),
      );
    const [best] = ranked;
    if (!best) return null;
    return {
      relationshipId: relationship.id,
      supplier: relationship.supplier,
      contact: best.contact,
      commitments: best.rows.map((row) => ({
        id: row.id,
        title: row.title,
        dueDate: row.due_on,
        reminders: row.reminders,
      })),
    };
  }

  /**
   * „Einladen“ an einem Ansprechpartner im Profil-Blatt (E-K2-47): Admin oder SRO. Liegt für ihn
   * schon ein offener oder bereitliegender Entwurf, gibt es diesen zurück.
   */
  prepare(auth: AuthContext, relationshipId: string, contactId: string) {
    return this.invitations.asInviter(auth, relationshipId, async (tx, orgId, names) => {
      if (!(await workerEnabled(tx, orgId, invitationWorkerKey))) throw forbidden();
      const [existing] = (
        await tx.execute<{ id: string }>(sql`
          select d.id from ai_draft d
          where d.org_id = ${orgId} and d.relationship_id = ${relationshipId}
            and d.kind = 'invitation' and d.content::jsonb->>'contactId' = ${contactId}
            and (d.status = 'accepted' and d.object_type = 'supplier_contact'
              or d.status = 'draft' and d.created_by = ${auth.userId})
          order by d.created_at desc limit 1`)
      ).rows;
      if (existing) return { draftId: existing.id };
      const contact = (await uninvitedContacts(tx, orgId, relationshipId)).find(
        (entry) => entry.id === contactId,
      );
      if (!contact) {
        const [known] = (
          await tx.execute<{ id: string }>(sql`
            select id from supplier_contact
            where id = ${contactId} and relationship_id = ${relationshipId}`)
        ).rows;
        if (!known) throw new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
        throw new ConflictException({
          statusCode: 409,
          code: 'already_invited',
          message: 'Diese Person ist schon eingeladen.',
        });
      }
      const commitments = (await remindedCommitments(tx, orgId, relationshipId))
        .filter((row) => row.contact_id === contactId)
        .map((row) => ({
          id: row.id,
          title: row.title,
          dueDate: row.due_on,
          reminders: row.reminders,
        }));
      const draftId = await this.createDraft(
        tx,
        { orgId, userId: auth.userId, trigger: 'manual' },
        { relationshipId, supplier: names.supplier, contact, commitments },
      );
      return { draftId };
    });
  }

  /** Inhalt, Lauf, Entwurf mit Aussagen und Quellen (KI-03) */
  private async createDraft(
    tx: TenantTransaction,
    who: { orgId: string; userId: string; trigger: 'schedule' | 'manual' },
    input: Candidate,
  ): Promise<string> {
    const { orgId, userId } = who;
    const locale = (await this.accounts.localeOf(userId)) === 'en' ? 'en' : 'de';
    const content = invitationDraftContentSchema.parse({
      contactId: input.contact.id,
      name: input.contact.name,
      email: input.contact.email.toLowerCase(),
      function: input.contact.function?.trim() || null,
      teamRole: invitationRoleOf(input.contact.function),
      commitments: input.commitments,
      message: invitationMessage(input.commitments, locale),
      locale,
    });
    const now = currentTime();
    const versionId = await workerVersion(tx, orgId, invitationWorkerKey);
    const [run] = await tx
      .insert(schema.agentRun)
      .values({
        orgId,
        agentVersionId: versionId,
        actingUserId: userId,
        startedBy: who.trigger === 'schedule' ? systemUser : userId,
        trigger: who.trigger,
        contextRelationshipId: input.relationshipId,
        contextType: 'relationship',
        contextId: input.relationshipId,
        status: 'done',
        startedAt: now,
        finishedAt: now,
      })
      .returning({ id: schema.agentRun.id });
    if (!run) throw new Error('Lauf nicht angelegt');
    const claims = invitationClaims(content, {
      relationshipId: input.relationshipId,
      supplier: input.supplier,
    });
    const [draft] = await tx
      .insert(schema.aiDraft)
      .values({
        orgId,
        relationshipId: input.relationshipId,
        kind: 'invitation',
        objectType: 'supplier_contact',
        objectId: input.contact.id,
        subject: `${content.name} in Reziproq einladen`,
        content: JSON.stringify(content),
        claims: claims.map(({ key, text }) => ({ key, text })),
        model: invitationWorkerKey,
        runId: run.id,
        createdBy: userId,
        createdAt: now,
        reviewSeconds: 20,
      })
      .returning({ id: schema.aiDraft.id });
    if (!draft) throw new Error('Entwurf nicht angelegt');
    await tx.insert(schema.aiSource).values(
      claims.map((claim) => ({
        orgId,
        draftId: draft.id,
        claimKey: claim.key,
        objectType: claim.source.type,
        objectId: claim.source.id,
        targetType: claim.source.type,
        targetId: claim.source.id,
        kind: 'own_data' as const,
        title: claim.source.title,
      })),
    );
    return draft.id;
  }
}
