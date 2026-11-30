import { createHash, randomBytes } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, auditedChange, currentTime, eq, inArray, schema, sql } from '@reziproq/db';
import {
  type AgendaRelease,
  agendaReleaseSchema,
  briefContentSchemas,
  type MeetingBrief,
  meetingHref,
  type ReleaseAgenda,
} from '@reziproq/shared';
import { ActionsService } from '../actions/actions.service.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { EmailService } from '../email/email.service.js';
import { confirmLinkAudit } from '../mails/audit.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { MeetingBriefService } from './meeting-brief.service.js';
import { type MeetingScope, MeetingsService } from './meetings.service.js';

// BE-01 (K3-c.2, E-K3-2, E-K3-13): „Agenda freigeben“. Mit dem Token eines Menschen (T3-04) geht die
// Agenda an den Lieferanten, und die Anfragen gehen mit derselben Freigabe raus: an Personen des
// Lieferanten als Link (BL-01, Zweck contribution, gültig bis zur Frist), im eigenen Haus als
// Aufgabe. Im Dialog abgewählte Anfragen bleiben intern und offen. Ziele und die Verknüpfung
// Punkt → Ziel bleiben privat.

export const agendaReleaseTool = 'agenda.release';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const berlinDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const shortDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
/** Schlüssel einer Anfrage: Position des Punkts und Seite */
const keyOf = (position: number, side: string) => `${position}-${side}`;

@Injectable()
export class AgendaReleaseService {
  constructor(
    @Inject(MeetingsService) private readonly meetings: MeetingsService,
    @Inject(MeetingBriefService) private readonly brief: MeetingBriefService,
    @Inject(ActionsService) private readonly actions: ActionsService,
    @Inject(EmailService) private readonly email: EmailService,
  ) {}

  private guard(scope: MeetingScope) {
    if (!this.brief.canDecideIn(scope) || !can(scope.auth, 'termine.bearbeiten')) {
      throw forbidden();
    }
  }

  /** Was der Dialog zeigt: Agenda, Anfragen mit Person und Frist, das Token für die Freigabe */
  preview(auth: AuthContext, relationshipId: string, meetingId: string): Promise<AgendaRelease> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      this.guard(scope);
      const view = await this.brief.viewIn(scope, meetingId);
      if (view.agendaShared) {
        throw new ConflictException({ statusCode: 409, code: 'agenda_geteilt' });
      }
      const draft = view.parts.agenda.draft;
      const planned = draft
        ? (briefContentSchemas.agenda.safeParse(draft.data).data?.items ?? [])
        : [];
      const agenda = draft
        ? planned.map((item, index) => ({
            position: index + 1,
            start: item.start,
            minutes: item.minutes,
            title: item.title,
            leads: item.leads,
          }))
        : view.agenda.map((item) => ({
            position: item.position,
            start: item.start,
            minutes: item.minutes,
            title: item.title,
            leads: item.leads.map((lead) => lead.name),
          }));
      if (agenda.length === 0) {
        throw new UnprocessableEntityException({ statusCode: 422, code: 'keine_agenda' });
      }
      const contacts = await this.contacts(scope);
      const meeting = await this.meetingRow(scope, meetingId);
      const dueAt = this.dueOf(meeting).toISOString();
      const requests = draft
        ? planned.flatMap((item, index) =>
            item.contributions
              .filter((plan) => plan.kind === 'request')
              .map((plan) => ({
                key: keyOf(index + 1, plan.side),
                side: plan.side,
                title: plan.title,
                person: plan.person?.name ?? null,
                question: plan.question,
                dueAt,
                reachable:
                  plan.side === 'buyer'
                    ? Boolean(plan.person?.userId)
                    : contacts.some((entry) => entry.name === plan.person?.name),
              })),
          )
        : (await this.openRequests(scope, meetingId)).map((row) => ({
            key: keyOf(row.position, row.side),
            side: row.side,
            title: row.title,
            person: row.personName,
            question: row.question,
            dueAt: row.dueAt?.toISOString() ?? dueAt,
            reachable: row.side === 'buyer' ? Boolean(row.personUserId) : Boolean(row.personEmail),
          }));
      const token = await issueConfirmToken(scope.tx, {
        orgId: scope.orgId,
        userId: auth.userId,
        purpose: agendaReleaseTool,
        objectType: 'meeting',
        objectId: meetingId,
      });
      const [supplier] = (
        await scope.tx.execute<{ name: string }>(sql`
          select coalesce(s.display_name, o.name) as name from relationship r
          join organization o on o.id = r.supplier_org_id
          left join relationship_side s on s.relationship_id = r.id and s.org_id = ${scope.orgId}
          where r.id = ${scope.relationshipId}`)
      ).rows;
      return agendaReleaseSchema.parse({
        token,
        supplier: supplier?.name ?? '',
        agenda,
        requests,
      });
    });
  }

  /**
   * T3-04: ohne gültiges Token abgelehnt; mit Token ist die Agenda geteilt, die Anfragen sind
   * gesendet (Link an den Lieferanten, Aufgabe im eigenen Haus), abgewählte bleiben intern.
   */
  release(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    input: ReleaseAgenda,
  ): Promise<MeetingBrief> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      this.guard(scope);
      const { tx } = scope;
      if (!(await consumeConfirmToken(tx, input.token, agendaReleaseTool, 'meeting', meetingId))) {
        throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
      }
      const meeting = await this.meetingRow(scope, meetingId);
      if (meeting.agendaSharedAt) {
        throw new ConflictException({ statusCode: 409, code: 'agenda_geteilt' });
      }
      await this.brief.acceptOpenAgendaIn(scope, meetingId);
      const items = await tx
        .select()
        .from(schema.meetingAgendaItem)
        .where(
          and(
            eq(schema.meetingAgendaItem.meetingId, meetingId),
            eq(schema.meetingAgendaItem.ownerOrgId, scope.orgId),
            eq(schema.meetingAgendaItem.origin, 'reziproq'),
            eq(schema.meetingAgendaItem.visibility, 'internal'),
          ),
        )
        .orderBy(asc(schema.meetingAgendaItem.position));
      if (items.length === 0) {
        throw new UnprocessableEntityException({ statusCode: 422, code: 'keine_agenda' });
      }
      const now = currentTime();
      // Die Agenda aus dem Briefing ersetzt die eigenen geteilten Punkte (wie bisher KI-07); die der
      // anderen Seite bleiben
      await tx
        .delete(schema.meetingAgendaItem)
        .where(
          and(
            eq(schema.meetingAgendaItem.meetingId, meetingId),
            eq(schema.meetingAgendaItem.ownerOrgId, scope.orgId),
            eq(schema.meetingAgendaItem.visibility, 'shared'),
          ),
        );
      await tx
        .update(schema.meetingAgendaItem)
        .set({ visibility: 'shared' })
        .where(
          inArray(
            schema.meetingAgendaItem.id,
            items.map((item) => item.id),
          ),
        );
      await tx
        .update(schema.meeting)
        .set({ agendaSharedAt: now })
        .where(eq(schema.meeting.id, meetingId));

      // Beiträge: geteilt; Anfragen gesendet, außer abgewählten und solchen ohne Adresse oder Konto
      const positionOf = new Map(items.map((item) => [item.id, item.position]));
      const rows = await tx
        .select()
        .from(schema.contribution)
        .where(eq(schema.contribution.meetingId, meetingId));
      const skip = new Set(input.skip);
      const sent: (typeof rows)[number][] = [];
      for (const row of rows) {
        const key = keyOf(positionOf.get(row.agendaItemId) ?? 0, row.side);
        const request = row.status === 'offen';
        const reachable =
          row.side === 'buyer' ? Boolean(row.personUserId) : Boolean(row.personEmail);
        if (request && (skip.has(key) || !reachable)) continue;
        await tx
          .update(schema.contribution)
          .set({
            visibility: 'shared',
            // K3-c.4: Für die Person, die freigibt, erinnert Reziproq vor der Frist
            ...(request
              ? { status: 'angefragt' as const, requestedAt: now, requestedBy: scope.auth.userId }
              : {}),
          })
          .where(eq(schema.contribution.id, row.id));
        if (request) sent.push(row);
      }
      await this.sendSupplierLinks(
        scope,
        meeting,
        sent.filter((row) => row.side === 'supplier'),
      );
      await this.createTasks(
        scope,
        meeting,
        sent.filter((row) => row.side === 'buyer'),
      );
      // IN-03: „Agenda einfügen“ schreibt sie in den markierten Block der Einladung in Outlook
      await this.meetings.notifyAgendaShared(
        scope,
        meetingId,
        items.map((item) => ({
          title: `${item.startsAt?.slice(0, 5) ?? ''} ${item.title}`.trim().slice(0, 200),
          detail: [item.minutes ? `${item.minutes} Min.` : null, item.detail]
            .filter(Boolean)
            .join(' · '),
        })),
      );
      return this.brief.viewIn(scope, meetingId);
    });
  }

  /** Je Person des Lieferanten ein Link für ihre Anfragen, gültig bis zur Frist (E-K3-18) */
  private async sendSupplierLinks(
    scope: MeetingScope,
    meeting: typeof schema.meeting.$inferSelect,
    rows: (typeof schema.contribution.$inferSelect)[],
  ) {
    const { tx } = scope;
    const actor = await actorOf(tx, scope.auth, scope.orgId);
    const [own] = await tx
      .select({ name: schema.organization.name })
      .from(schema.organization)
      .where(eq(schema.organization.id, scope.orgId));
    const byPerson = new Map<string, (typeof rows)[number][]>();
    for (const row of rows) {
      const key = row.personEmail ?? '';
      byPerson.set(key, [...(byPerson.get(key) ?? []), row]);
    }
    for (const [email, entries] of byPerson) {
      const first = entries[0];
      if (!email || !first) continue;
      const expiresAt = entries.reduce(
        (latest, entry) => (entry.dueAt && entry.dueAt > latest ? entry.dueAt : latest),
        first.dueAt ?? this.dueOf(meeting),
      );
      const token = randomBytes(32).toString('base64url');
      const sender = `${actor.name} (${own?.name ?? ''})`.slice(0, 120);
      await auditedChange(tx, actor, confirmLinkAudit, async () => {
        const [link] = await tx
          .insert(schema.confirmLink)
          .values({
            orgId: scope.orgId,
            relationshipId: scope.relationshipId,
            contactId: first.personContactId,
            name: first.personName ?? email,
            email,
            purpose: 'contribution',
            objectIds: entries.map((entry) => entry.id),
            tokenHash: hashToken(token),
            createdBy: scope.auth.userId,
            createdAt: currentTime(),
            expiresAt,
          })
          .returning({ id: schema.confirmLink.id });
        if (!link) throw new Error('Link nicht angelegt');
        return {
          objectId: link.id,
          relationshipId: scope.relationshipId,
          action: 'created' as const,
          after: { name: first.personName ?? email, object_count: entries.length },
          email: this.email.prepare({
            template: 'contribution_link',
            locale: 'de',
            recipient: email,
            firstName: (first.personName ?? '').slice(0, 80) || undefined,
            title: `${meeting.title}: ${entries.map((entry) => entry.title).join(', ')}`.slice(
              0,
              140,
            ),
            sender,
            message: entries
              .map((entry) => `- ${entry.question ?? entry.title}`)
              .join('\n')
              .slice(0, 500),
            deadline: shortDate(berlinDay.format(expiresAt)),
            link: `/b/${token}`,
          }),
          result: undefined,
        };
      });
    }
  }

  /** Anfragen im eigenen Haus werden Aufgaben bei der Person (ZQ-01) */
  private async createTasks(
    scope: MeetingScope,
    meeting: typeof schema.meeting.$inferSelect,
    rows: (typeof schema.contribution.$inferSelect)[],
  ) {
    for (const row of rows) {
      if (!row.personUserId) continue;
      const due = row.dueAt ?? this.dueOf(meeting);
      const action = await this.actions.create(
        { ...scope, canEdit: true },
        {
          action: {
            title: `Beitrag zum ${meeting.title}: ${row.title}`.slice(0, 200),
            description: [row.question, `Im Termin: ${meetingHref(meeting.id, 'vorbereiten')}`]
              .filter(Boolean)
              .join(' '),
            visibility: 'internal',
            ownerSide: 'buyer',
            ownerUserId: row.personUserId,
            ownerName: null,
            dueDate: berlinDay.format(due),
          },
          sourceType: 'meeting',
          sourceId: meeting.id,
        },
      );
      await scope.tx
        .update(schema.contribution)
        .set({ taskId: action.id })
        .where(eq(schema.contribution.id, row.id));
    }
  }

  private async openRequests(scope: MeetingScope, meetingId: string) {
    const rows = await scope.tx
      .select({
        side: schema.contribution.side,
        title: schema.contribution.title,
        question: schema.contribution.question,
        personName: schema.contribution.personName,
        personUserId: schema.contribution.personUserId,
        personEmail: schema.contribution.personEmail,
        dueAt: schema.contribution.dueAt,
        position: schema.meetingAgendaItem.position,
      })
      .from(schema.contribution)
      .innerJoin(
        schema.meetingAgendaItem,
        eq(schema.meetingAgendaItem.id, schema.contribution.agendaItemId),
      )
      .where(
        and(eq(schema.contribution.meetingId, meetingId), eq(schema.contribution.status, 'offen')),
      )
      .orderBy(asc(schema.meetingAgendaItem.position));
    return rows;
  }

  private contacts(scope: MeetingScope) {
    return scope.tx
      .select({ name: schema.supplierContact.name, email: schema.supplierContact.email })
      .from(schema.supplierContact)
      .where(eq(schema.supplierContact.relationshipId, scope.relationshipId));
  }

  private async meetingRow(scope: MeetingScope, meetingId: string) {
    const [row] = await scope.tx
      .select()
      .from(schema.meeting)
      .where(
        and(
          eq(schema.meeting.id, meetingId),
          eq(schema.meeting.relationshipId, scope.relationshipId),
        ),
      );
    if (!row) throw new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
    return row;
  }

  /** Frist der Beiträge, sonst 7 Tage vor dem Termin */
  private dueOf(meeting: typeof schema.meeting.$inferSelect) {
    return meeting.contributionsDue ?? new Date(meeting.startsAt.getTime() - 7 * 86_400_000);
  }
}
