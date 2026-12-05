import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  and,
  currentTime,
  eq,
  inArray,
  schema,
  sql,
  type TenantSession,
  type TenantTransaction,
} from '@reziproq/db';
import {
  type DoneList,
  type DoneRow,
  doneListSchema,
  doneWithoutUndo,
  liveSupplierWorkers,
  meetingHref,
  type UndoBlocker,
  type UndoPayload,
  undoDays,
  undoPayloadSchema,
  type WorkerLevel,
  workers,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { resetAutonomy } from '../agents/autonomy-reset.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { deckUnchanged, undoDeckBuilt } from '../decks/deck.service.js';
import { routineReplyWaiting, takeBackRoutineReply } from '../mails/routine-replies.js';
import {
  contributionReminderSent,
  undoContributionReminder,
} from '../meetings/contribution-reminders.js';
import { visibleRelationships } from '../start/my-day-data.js';
import { berlinDate, berlinTime } from './berlin.js';

// HE-01 Erledigt im Hintergrund (K1-e.3): die Läufe von Reziproq für die Person, mit Rücknahme
// (Dienst 3). Zurücknehmen spielt den undo_payload zurück, wenn das Objekt unverändert ist und die
// Handlung höchstens 30 Tage zurückliegt; sonst lehnt es mit Grund ab.

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const day = 86_400_000;

/** Aufgaben, die es schon gibt (MA-01): Stufe rechts auf Erledigt */
const shownWorkers = workers.filter((worker) => worker.chapter === 1 || worker.existing);

interface RunRow extends Record<string, unknown> {
  id: string;
  status: string;
  created_at: Date | string;
  finished_at: Date | string | null;
  undone_at: Date | string | null;
  undo_payload: unknown;
  context_relationship_id: string | null;
  context_type: string | null;
  context_id: string | null;
  task: string;
  task_name: string;
  open_drafts: number;
  drafts: number;
  meeting_title: string | null;
}

@Injectable()
export class DoneService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  private session(auth: AuthContext): TenantSession | null {
    return auth.organization ? { userId: auth.userId, organizationId: auth.organization.id } : null;
  }

  /** Erledigt: Läufe der letzten 30 Tage, neueste zuerst, mit Rücknahme und Stufen je Aufgabe */
  async list(auth: AuthContext): Promise<DoneList> {
    const since = doneSinceNow();
    const session = this.session(auth);
    const organization = auth.organization;
    if (!session || !organization) {
      return doneListSchema.parse({ since: since.toISOString(), recent: 0, rows: [], tasks: [] });
    }
    return this.tenant.run(
      session,
      async (tx) => {
        const now = currentTime();
        const rows = await tx.execute<RunRow>(sql`
          select r.id, r.status, r.created_at, r.finished_at, r.undone_at, r.undo_payload,
            r.context_relationship_id, r.context_type, r.context_id,
            a.key as task, a.name as task_name,
            (select count(*)::int from ai_draft d
              where d.org_id = r.org_id and d.run_id = r.id and d.status = 'draft') as open_drafts,
            (select count(*)::int from ai_draft d
              where d.org_id = r.org_id and d.run_id = r.id) as drafts,
            (select m.title from meeting m
              where r.context_type = 'meeting' and m.id = r.context_id) as meeting_title
          from agent_run r
          join agent_version v on v.org_id = r.org_id and v.id = r.agent_version_id
          join agent a on a.org_id = v.org_id and a.id = v.agent_id
          where r.org_id = ${organization.id} and r.acting_user_id = ${auth.userId}
            and not r.is_test and r.status in ('done', 'failed')
            and r.created_at >= ${new Date(now.getTime() - undoDays * day).toISOString()}::timestamptz
          order by coalesce(r.finished_at, r.created_at) desc, r.id desc
          limit 200`);
        const names = organization.buyer
          ? await visibleRelationships(tx, {
              orgId: organization.id,
              userId: auth.userId,
              admin: auth.orgRole === 'admin',
            })
          : new Map<string, string>();
        const result: DoneRow[] = [];
        for (const row of rows.rows) {
          const payload = undoPayloadSchema.safeParse(row.undo_payload);
          const at = new Date(row.finished_at ?? row.created_at);
          // Eine gesendete Erinnerung (K2-b.6) lässt sich nicht zurückholen
          const blocker: UndoBlocker | null =
            !payload.success || doneWithoutUndo.includes(payload.data.kind)
              ? 'ohne'
              : row.undone_at
                ? 'zurueckgenommen'
                : now.getTime() - at.getTime() > undoDays * day
                  ? 'abgelaufen'
                  : // K3-c.4 (E-K3-20): Die Erinnerung an einen Beitrag ist schon raus
                    payload.data.kind === 'contribution_remind' &&
                      (await contributionReminderSent(tx, payload.data))
                    ? 'gesendet'
                    : // K5-f.3 (E-K5-27): Die Routineantwort hat die Ausgangspost verlassen
                      payload.data.kind === 'routine_reply' &&
                        !(await routineReplyWaiting(tx, payload.data))
                      ? 'gesendet'
                      : (await changedSince(tx, payload.data, at))
                        ? 'geaendert'
                        : null;
          const relationshipId = row.context_relationship_id;
          const counterpart = relationshipId ? (names.get(relationshipId) ?? null) : null;
          if (payload.success && payload.data.kind === 'inbound_assign') {
            const meeting = payload.data.meetings[0];
            result.push({
              id: row.id,
              at: at.toISOString(),
              task: row.task,
              taskName: row.task_name,
              status: row.undone_at ? 'undone' : 'done',
              action: 'inbound_assign',
              subject: payload.data.subject,
              counterpart: names.get(payload.data.relationshipId) ?? counterpart,
              href: meeting && !row.undone_at ? meetingHref(meeting.id) : null,
              openDrafts: 0,
              undo: { possible: blocker === null, blocker },
            });
            continue;
          }
          // PO-01 Ablauf 7 (K7-b.2): Zusage des Lieferanten mit seiner Mail als Beleg erfüllt
          if (payload.success && payload.data.kind === 'commitment_kept') {
            const kept = payload.data;
            result.push({
              id: row.id,
              at: at.toISOString(),
              task: row.task,
              taskName: row.task_name,
              status: row.undone_at ? 'undone' : 'done',
              action: 'commitment_kept',
              subject: kept.title,
              sender: kept.sender,
              counterpart: names.get(kept.relationshipId) ?? counterpart,
              href: row.undone_at
                ? null
                : `/beziehungen/${kept.relationshipId}?sicht=privat#mail-${kept.mailId}`,
              openDrafts: 0,
              undo: { possible: blocker === null, blocker },
            });
            continue;
          }
          // K1-g.2: Mail, die das Postfach selbst abgelegt hat
          if (payload.success && payload.data.kind === 'mail_assign') {
            const mail = payload.data;
            result.push({
              id: row.id,
              at: at.toISOString(),
              task: row.task,
              taskName: row.task_name,
              status: row.undone_at ? 'undone' : 'done',
              action: 'mail_assign',
              subject: mail.subject.trim() && mail.subject !== '–' ? mail.subject : null,
              sender: mail.sender,
              counterpart: names.get(mail.relationshipId) ?? counterpart,
              // K2-c.7: die Mail im Verlauf der Akte
              href: row.undone_at
                ? null
                : `/beziehungen/${mail.relationshipId}?sicht=privat#mail-${mail.mailId}`,
              openDrafts: 0,
              undo: { possible: blocker === null, blocker },
            });
            continue;
          }
          // ZQ-01 Regel 5 (K2-b.6): Erinnerung an eine Zusage des Lieferanten, als Nachricht von
          // Reziproq; ansehen bei den Zusagen der Beziehung, ohne Rücknahme
          if (payload.success && payload.data.kind === 'commitment_remind') {
            const remind = payload.data;
            result.push({
              id: row.id,
              at: at.toISOString(),
              task: row.task,
              taskName: row.task_name,
              status: row.status === 'failed' ? 'failed' : 'done',
              action: 'commitment_remind',
              subject: remind.title,
              recipient: remind.recipient,
              counterpart: names.get(remind.relationshipId) ?? counterpart,
              href: `/lieferanten/${remind.relationshipId}/umsetzung/massnahmen`,
              openDrafts: 0,
              undo: { possible: false, blocker: 'ohne' },
            });
            continue;
          }
          // BE-01 Schritt 4 (K3-c.4): Erinnerung an offene Beiträge zum Termin; zurücknehmbar, bis
          // die Mail an den Lieferanten oder die Benachrichtigung im eigenen Haus raus ist
          if (payload.success && payload.data.kind === 'contribution_remind') {
            const remind = payload.data;
            result.push({
              id: row.id,
              at: at.toISOString(),
              task: row.task,
              taskName: row.task_name,
              status: row.undone_at ? 'undone' : row.status === 'failed' ? 'failed' : 'done',
              action: 'contribution_remind',
              subject: remind.titles.join(', '),
              recipient: remind.recipient,
              meeting: remind.meetingTitle,
              side: remind.side,
              counterpart: names.get(remind.relationshipId) ?? counterpart,
              href: meetingHref(remind.meetingId, 'vorbereiten'),
              openDrafts: 0,
              undo: { possible: blocker === null, blocker },
            });
            continue;
          }
          // AU-01 (K5-f.3): Routineantwort von Reziproq; zurücknehmbar, solange sie wartet
          if (payload.success && payload.data.kind === 'routine_reply') {
            const reply = payload.data;
            result.push({
              id: row.id,
              at: at.toISOString(),
              task: row.task,
              taskName: row.task_name,
              status: row.undone_at ? 'undone' : row.status === 'failed' ? 'failed' : 'done',
              action: 'routine_reply',
              subject: reply.subject,
              recipient: reply.recipient,
              replyKind: reply.replyKind,
              counterpart: names.get(reply.relationshipId) ?? counterpart,
              href: `/beziehungen/${reply.relationshipId}?sicht=privat#mail-${reply.mailId}`,
              openDrafts: 0,
              undo: { possible: blocker === null, blocker },
            });
            continue;
          }
          // DK-01 (K3-d.3): Deck nach der Frist gebaut; ansehen im Termin
          if (payload.success && payload.data.kind === 'deck_built') {
            const built = payload.data;
            result.push({
              id: row.id,
              at: at.toISOString(),
              task: row.task,
              taskName: row.task_name,
              status: row.undone_at ? 'undone' : row.status === 'failed' ? 'failed' : 'done',
              action: 'deck_built',
              subject: built.meetingTitle,
              slides: built.slides,
              gaps: built.gaps,
              counterpart: names.get(built.relationshipId) ?? counterpart,
              href: row.undone_at ? null : `/termine/${built.meetingId}/deck`,
              openDrafts: 0,
              undo: { possible: blocker === null, blocker },
            });
            continue;
          }
          // DL-01 (K5-c.3): Zusagen aus einem geltenden Deal; ansehen im Deal
          if (payload.success && payload.data.kind === 'deal_commitments') {
            const followed = payload.data;
            result.push({
              id: row.id,
              at: at.toISOString(),
              task: row.task,
              taskName: row.task_name,
              status: row.undone_at ? 'undone' : 'done',
              action: 'deal_commitments',
              subject: followed.dealTitle,
              count: followed.commitmentIds.length,
              initiative: followed.initiative
                ? { title: followed.initiative.title, level: followed.initiative.level }
                : null,
              counterpart: names.get(followed.relationshipId) ?? counterpart,
              href: row.undone_at
                ? null
                : `/beziehungen/${followed.relationshipId}/deals/${followed.dealId}`,
              openDrafts: 0,
              undo: { possible: blocker === null, blocker },
            });
            continue;
          }
          // WT-01 Ablauf 2 (K8-a.2): Annahme verletzt, Sicherheit gesenkt; ansehen in der
          // Hypothese, ohne Rücknahme
          if (payload.success && payload.data.kind === 'hypothesis_check') {
            const check = payload.data;
            result.push({
              id: row.id,
              at: at.toISOString(),
              task: row.task,
              taskName: row.task_name,
              status: row.status === 'failed' ? 'failed' : 'done',
              action: 'hypothesis_check',
              subject: check.claim,
              counterpart: null,
              hypothesis: {
                code: check.code,
                assumption: `${check.assumption.code} „${check.assumption.text}“`,
                from: check.from,
                to: check.to,
                evidence: check.evidence,
              },
              href: `/warengruppen/${check.groupId}/hypothesen/${check.code}`,
              openDrafts: 0,
              undo: { possible: false, blocker: 'ohne' },
            });
            continue;
          }
          // T2-09 (K2-d.7): Vorschlag „Ruf <Person> an“ erledigt, weil die Zusage einen neuen
          // Termin hat; ansehen in der Akte, ohne Rücknahme
          if (payload.success && payload.data.kind === 'call_resolved') {
            const call = payload.data;
            result.push({
              id: row.id,
              at: at.toISOString(),
              task: row.task,
              taskName: row.task_name,
              status: row.status === 'failed' ? 'failed' : 'done',
              action: 'call_resolved',
              subject: call.title,
              person: call.person,
              newDueOn: call.newDueOn,
              counterpart: names.get(call.relationshipId) ?? counterpart,
              href: `/beziehungen/${call.relationshipId}`,
              openDrafts: 0,
              undo: { possible: false, blocker: 'ohne' },
            });
            continue;
          }
          const meetingLink =
            row.context_type === 'meeting' && relationshipId && row.context_id
              ? meetingHref(row.context_id)
              : null;
          result.push({
            id: row.id,
            at: at.toISOString(),
            task: row.task,
            taskName: row.task_name,
            status: row.status === 'failed' ? 'failed' : 'done',
            action: row.drafts > 0 ? 'prepared' : 'run',
            subject: row.meeting_title,
            counterpart,
            href: row.open_drafts > 0 ? '/kurz-pruefen' : meetingLink,
            openDrafts: row.open_drafts,
            undo: { possible: false, blocker },
          });
        }
        // KA-01 (K7-d, T7-10): Freigaben der Person über einen Kanal, mit dem Kanal; bindend
        // intern und deshalb ohne Rücknahme
        const channelRows = (
          await tx.execute<{
            id: string;
            channel: 'mail' | 'kalender' | 'chat' | 'sprache';
            created_at: Date | string;
            title: string | null;
            relationship_id: string | null;
            object_id: string | null;
          }>(sql`
            select a.id, a.channel, a.created_at, i.title, b.relationship_id, a.object_id
            from channel_action a
            left join value_booking b on a.object_type = 'value_booking' and b.id = a.object_id
            left join initiative i on i.id = b.initiative_id
            where a.org_id = ${organization.id} and a.user_id = ${auth.userId}
              and a.result = 'freigegeben'
              and a.created_at >= ${new Date(now.getTime() - undoDays * day).toISOString()}::timestamptz
            order by a.created_at desc, a.id desc
            limit 50`)
        ).rows;
        for (const row of channelRows) {
          result.push({
            id: row.id,
            at: new Date(row.created_at).toISOString(),
            task: 'kanal',
            taskName: row.channel,
            status: 'done',
            action: 'channel_release',
            subject: row.title,
            channel: row.channel,
            counterpart: row.relationship_id ? (names.get(row.relationship_id) ?? null) : null,
            href: row.object_id ? `/mappe/wert/${row.object_id}` : null,
            openDrafts: 0,
            undo: { possible: false, blocker: 'ohne' },
          });
        }
        result.sort((a, b) => b.at.localeCompare(a.at));
        const settings = await tx
          .select({ key: schema.workerSetting.agentKey, level: schema.workerSetting.level })
          .from(schema.workerSetting)
          .where(
            and(
              eq(schema.workerSetting.orgId, organization.id),
              eq(schema.workerSetting.userId, auth.userId),
            ),
          );
        const levels = new Map(settings.map((entry) => [entry.key, entry.level as WorkerLevel]));
        return doneListSchema.parse({
          since: since.toISOString(),
          // Was Reziproq erledigt hat; eigene Freigaben über einen Kanal zählen nicht mit
          recent: result.filter(
            (row) =>
              new Date(row.at) >= since &&
              row.status !== 'undone' &&
              row.action !== 'channel_release',
          ).length,
          rows: result,
          // K5-e.5 (LA-01): beim Lieferanten seine eigenen Aufgaben
          tasks: (organization.buyer ? shownWorkers : liveSupplierWorkers).map((worker) => ({
            key: worker.key,
            level: levels.get(worker.key) ?? worker.defaultLevel,
          })),
        });
      },
      { readOnly: true },
    );
  }

  /** Zurücknehmen (HE-01 Dienst 3): nur eigene Handlungen, bis 30 Tage, Objekt unverändert */
  async undo(auth: AuthContext, runId: string): Promise<{ state: 'undone' }> {
    const session = this.session(auth);
    if (!session || auth.supportOrganization) throw notFound();
    return this.tenant.run(session, async (tx) => {
      const [run] = await tx
        .select()
        .from(schema.agentRun)
        .where(
          and(
            eq(schema.agentRun.id, runId),
            eq(schema.agentRun.orgId, session.organizationId as string),
            eq(schema.agentRun.actingUserId, auth.userId),
          ),
        );
      if (!run) throw notFound();
      const payload = undoPayloadSchema.safeParse(run.undoPayload);
      // Ohne Rückweg, oder eine Handlung, die sich nicht zurückholen lässt (gesendete Erinnerung)
      if (
        !payload.success ||
        run.status !== 'done' ||
        doneWithoutUndo.includes(payload.data.kind)
      ) {
        throw new ConflictException({ statusCode: 409, code: 'ohne' });
      }
      if (run.undoneAt) throw new ConflictException({ statusCode: 409, code: 'zurueckgenommen' });
      const at = run.finishedAt ?? run.createdAt;
      if (currentTime().getTime() - at.getTime() > undoDays * day) {
        throw new ConflictException({ statusCode: 409, code: 'abgelaufen' });
      }
      const changed = await changedSince(tx, payload.data, at);
      if (changed) {
        throw new ConflictException({
          statusCode: 409,
          code: 'geaendert',
          changedBy: changed === true ? null : changed,
        });
      }
      // K3-c.4 (E-K3-20): Erinnerung an einen Beitrag nur, solange nichts gesendet ist
      if (payload.data.kind === 'contribution_remind') {
        const actor = await actorOf(tx, auth, session.organizationId as string);
        if (!(await undoContributionReminder(tx, payload.data, actor))) {
          throw new ConflictException({ statusCode: 409, code: 'gesendet' });
        }
      }
      // K5-f.3 (AU-01 Regel 5): Routineantwort nur, solange sie wartet; dann gilt wieder die
      // vorige Stufe, und Heute sagt warum
      if (payload.data.kind === 'routine_reply') {
        if (!(await takeBackRoutineReply(tx, payload.data))) {
          throw new ConflictException({ statusCode: 409, code: 'gesendet' });
        }
        await resetAutonomy(tx, {
          orgId: session.organizationId as string,
          userId: auth.userId,
          agentKey: 'routine_replies',
          runId,
          reason: 'zurueckgenommen',
        });
      }
      await undoPayload(tx, payload.data, auth.userId);
      await tx
        .update(schema.agentRun)
        .set({ undoneAt: currentTime(), undoneBy: auth.userId })
        .where(eq(schema.agentRun.id, runId));
      return { state: 'undone' as const };
    });
  }
}

/** Gestern 18:00 in Berlin nach der Uhr des Mandanten */
function doneSinceNow(): Date {
  const yesterday = new Date(`${berlinDate(currentTime())}T12:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return berlinTime(yesterday.toISOString().slice(0, 10), 18);
}

/**
 * Seit der Handlung geändert? false, wenn alles wie beim Anlegen ist; sonst der Name der Person,
 * die zuletzt geändert hat, oder true, wenn sie nicht bekannt ist.
 */
async function changedSince(
  tx: TenantTransaction,
  payload: UndoPayload,
  at: Date,
): Promise<false | true | string> {
  // K5-f.3: Eine Routineantwort ändert niemand; ob sie raus ist, sagt die Ausgangspost
  if (payload.kind === 'routine_reply') return false;
  if (payload.kind === 'mail_assign') {
    // K1-g.2: Die Mail liegt unverändert beim Lieferanten, für das Team sichtbar
    const [mail] = (
      await tx.execute<{ relationship_id: string; visibility: string }>(
        sql`select relationship_id, visibility from filed_mail where id = ${payload.mailId}`,
      )
    ).rows;
    return !mail || mail.relationship_id !== payload.relationshipId || mail.visibility !== 'team';
  }
  // K7-b.2: Die Zusage ist nicht mehr mit dieser Mail erfüllt (wieder offen oder anders gebucht)
  if (payload.kind === 'commitment_kept') {
    const [row] = (
      await tx.execute<{ status: string; ref: string | null }>(sql`
        select status, fulfilled_evidence->'ref'->>'objectId' as ref from commitment
        where id = ${payload.commitmentId}`)
    ).rows;
    return row?.status !== 'kept' || row.ref !== payload.mailId;
  }
  // K3-d.3: Ein geteiltes oder neu gebautes Deck ist nicht mehr der Entwurf von damals
  if (payload.kind === 'deck_built') return !(await deckUnchanged(tx, payload));
  // K5-c.3: Eine Zusage aus dem Deal wurde seitdem geändert, gebucht oder entfernt
  if (payload.kind === 'deal_commitments') return !(await dealCommitmentsUnchanged(tx, payload));
  if (payload.kind !== 'inbound_assign') return false;
  const ids = payload.meetings.map((meeting) => meeting.id);
  if (ids.length === 0) return false;
  const now = await tx.execute<{
    id: string;
    title: string;
    starts_at: Date | string;
    duration_minutes: number;
    location: string | null;
    status: string;
    type: string;
    visibility: string;
    participants: number;
    agenda_items: number;
    worked: number;
  }>(sql`
    select m.id, m.title, m.starts_at, m.duration_minutes, m.location, m.status, m.type,
      m.visibility,
      (select count(*)::int from meeting_participant p where p.meeting_id = m.id) as participants,
      (select count(*)::int from meeting_agenda_item a where a.meeting_id = m.id) as agenda_items,
      ((select count(*) from meeting_note n where n.meeting_id = m.id)
        + (select count(*) from meeting_capture c where c.meeting_id = m.id)
        + (select count(*) from meeting_transcript t where t.meeting_id = m.id))::int as worked
    from meeting m
    where m.id = any(${sql`${`{${ids.join(',')}}`}::uuid[]`})`);
  const differs = payload.meetings.some((meeting) => {
    const row = now.rows.find((entry) => entry.id === meeting.id);
    if (!row) return true;
    const snap = meeting.snapshot;
    return (
      row.title !== snap.title ||
      new Date(row.starts_at).toISOString() !== snap.startsAt ||
      row.duration_minutes !== snap.durationMinutes ||
      row.location !== snap.location ||
      row.status !== snap.status ||
      row.type !== snap.type ||
      row.visibility !== snap.visibility ||
      row.participants !== snap.participants ||
      row.agenda_items !== snap.agendaItems ||
      row.worked > 0
    );
  });
  if (!differs) return false;
  const [last] = (
    await tx.execute<{ actor_name: string }>(sql`
      select actor_name from audit_event
      where object_type = 'meeting' and object_id = any(${sql`${`{${ids.join(',')}}`}::text[]`})
        and action = 'updated' and occurred_at > ${at.toISOString()}::timestamptz
      order by occurred_at desc
      limit 1`)
  ).rows;
  return last?.actor_name ?? true;
}

/** Spielt einen undo_payload zurück */
async function undoPayload(tx: TenantTransaction, payload: UndoPayload, userId: string) {
  if (payload.kind === 'mail_assign') {
    await undoMail(tx, payload, userId);
    return;
  }
  if (payload.kind === 'deck_built') {
    await undoDeckBuilt(tx, payload);
    return;
  }
  // K7-b.2: Die Zusage ist wieder offen, wie vor der Mail
  if (payload.kind === 'commitment_kept') {
    await tx.execute(sql`select app_zusage_status(${payload.commitmentId}, 'open', null)`);
    return;
  }
  // K5-c.3: Die Zusagen aus dem Deal entfallen; der Deal selbst bleibt, wie er gilt
  if (payload.kind === 'deal_commitments') {
    await tx.execute(sql`
      delete from commitment
      where id = any(${sql`${`{${payload.commitmentIds.join(',')}}`}::uuid[]`})
        and source_type = 'deal' and source_ref = ${payload.dealId}`);
    // K5-d.6: Die Initiative entfällt mit Wirkung, Baseline und Reife (kaskadierend); das Potenzial
    // ist wieder offen, ein dabei übernommenes Thema bleibt im Planentwurf
    const initiative = payload.initiative;
    if (initiative) {
      await tx.execute(sql`delete from initiative where id = ${initiative.id}`);
      await tx.execute(sql`
        update value_opportunity set initiative_id = null,
          status = case when ${initiative.topicCreated} then 'adopted' else ${initiative.potentialStatus} end
        where id = ${initiative.potentialId} and initiative_id = ${initiative.id}`);
    }
    return;
  }
  if (payload.kind !== 'inbound_assign') return;
  const ids = payload.meetings.map((meeting) => meeting.id);
  if (ids.length > 0) {
    // Entwürfe zu den Terminen (z. B. ein Briefing) gelten nicht mehr.
    await tx
      .update(schema.aiDraft)
      .set({
        status: 'discarded',
        dismissReason: 'Termin zurückgenommen',
        decidedBy: userId,
        decidedAt: currentTime(),
      })
      .where(
        and(
          eq(schema.aiDraft.objectType, 'meeting'),
          inArray(schema.aiDraft.objectId, ids),
          eq(schema.aiDraft.status, 'draft'),
        ),
      );
    await tx.delete(schema.meeting).where(inArray(schema.meeting.id, ids));
  }
  // Der Termin steht wieder zum Zuordnen in Kurz prüfen.
  await tx
    .update(schema.inboundItem)
    .set({
      status: 'needs_review',
      assigneeUserId: userId,
      assignedBy: null,
      assignedAt: null,
      objectType: null,
      objectIds: [],
    })
    .where(eq(schema.inboundItem.id, payload.inboundItemId));
}

/**
 * K1-g.2: Die abgelegte Mail geht zurück an den Eingang („Zuordnen“). Text, Empfänger und Anhänge
 * warten dort wieder wie bei „Neu eingegangen“; die Dateien bleiben, nur die Ablage beim Lieferanten
 * und ihre Zusammenfassung als Entwurf entfallen.
 */
async function undoMail(
  tx: TenantTransaction,
  payload: Extract<UndoPayload, { kind: 'mail_assign' }>,
  userId: string,
) {
  const [mail] = await tx
    .select()
    .from(schema.filedMail)
    .where(eq(schema.filedMail.id, payload.mailId));
  const [inbound] = await tx
    .select({ details: schema.inboundItem.details, owner: schema.inboundItem.ownerUserId })
    .from(schema.inboundItem)
    .where(eq(schema.inboundItem.id, payload.inboundItemId));
  if (!mail || !inbound) return;
  const attachments = await tx
    .select({
      fileName: schema.filedMailAttachment.fileName,
      mime: schema.filedMailAttachment.mime,
      size: schema.filedMailAttachment.size,
      fileKey: schema.filedMailAttachment.fileKey,
    })
    .from(schema.filedMailAttachment)
    .where(eq(schema.filedMailAttachment.filedMailId, payload.mailId));
  await tx
    .update(schema.inboundItem)
    .set({
      status: 'needs_review',
      assigneeUserId: userId,
      assignedBy: null,
      assignedAt: null,
      objectType: null,
      objectIds: [],
      details: {
        ...inbound.details,
        mail: {
          messageId: mail.messageId,
          fromEmail: mail.fromEmail,
          fromName: mail.fromName,
          toEmails: mail.toEmails,
          sentAt: mail.sentAt.toISOString(),
          bodyText: mail.bodyText,
          forwardedBy: inbound.owner ?? userId,
          attachments,
        },
      },
    })
    .where(eq(schema.inboundItem.id, payload.inboundItemId));
  if (mail.summaryDraftId) {
    await tx
      .update(schema.aiDraft)
      .set({
        status: 'discarded',
        dismissReason: 'Mail zurückgenommen',
        decidedBy: userId,
        decidedAt: currentTime(),
      })
      .where(and(eq(schema.aiDraft.id, mail.summaryDraftId), eq(schema.aiDraft.status, 'draft')));
  }
  await tx.delete(schema.filedMail).where(eq(schema.filedMail.id, payload.mailId));
}

/**
 * K5-c.3: Alle Zusagen aus dem Deal sind noch da, offen und seit dem Anlegen unverändert (kein
 * späterer Stand, kein Eintrag „geändert“ im Verlauf)
 */
async function dealCommitmentsUnchanged(
  tx: TenantTransaction,
  payload: Extract<UndoPayload, { kind: 'deal_commitments' }>,
): Promise<boolean> {
  const ids = `{${payload.commitmentIds.join(',')}}`;
  const [row] = (
    await tx.execute<{ unchanged: number }>(sql`
      select count(*)::int as unchanged from commitment c
      where c.id = any(${ids}::uuid[]) and c.status = 'open' and c.updated_at <= c.created_at
        and not exists (
          select 1 from audit_event e
          where e.object_type = 'commitment' and e.object_id = c.id::text
            and e.action <> 'created')`)
  ).rows;
  if ((row?.unchanged ?? 0) !== payload.commitmentIds.length) return false;
  // K5-d.6: Die Initiative steht noch auf der erreichten Reife, ohne Monate und Buchungen
  const initiative = payload.initiative;
  if (!initiative) return true;
  const [state] = (
    await tx.execute<{ level: number | null; worked: number }>(sql`
      select (select coalesce(max(m.to_level), 1) from maturity_step m
          where m.initiative_id = i.id) as level,
        ((select count(*) from initiative_input_month x where x.initiative_id = i.id)
          + (select count(*) from value_booking b where b.initiative_id = i.id))::int as worked
      from initiative i where i.id = ${initiative.id}`)
  ).rows;
  return state !== undefined && state.level === initiative.level && state.worked === 0;
}
