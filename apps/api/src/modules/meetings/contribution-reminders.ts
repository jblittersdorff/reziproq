import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  and,
  currentTime,
  eq,
  inArray,
  schema,
  sql,
  systemTime,
  type TenantTransaction,
} from '@reziproq/db';
import { meetingHref, type UndoPayload } from '@reziproq/shared';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { NotificationBus, type NotificationEvent } from '../../common/notification-bus.js';
import { inOrgClock } from '../../common/org-clock.js';
import { workerEnabled } from '../agents/worker-levels.js';
import { EmailService } from '../email/email.service.js';
import { workerLevelForRelationship } from '../mandates/mandates.service.js';
import { berlinDate } from '../today/berlin.js';
import { recordDone } from '../today/erledigt.js';

// BE-01 Schritt 4 (K3-c.4, T3-06): Zwei Tage vor der Frist erinnert Reziproq an offene Beiträge,
// auf Stufe Erledigen der Person, die die Agenda freigegeben hat (Aufgabe „Beiträge nachhalten“).
// Je Person eine Erinnerung:
// - beim Lieferanten eine Mail mit neuem Link (BL-01, Zweck contribution), gekennzeichnet als
//   Nachricht von Reziproq im Auftrag des Kunden. Sie wartet eine Stunde in der Ausgangspost; bis
//   dahin nimmt Erledigt sie zurück, danach „gesendet, nicht mehr rücknehmbar“ (E-K3-20). Der Link
//   aus der ersten Mail gilt weiter; sein Token kennt Reziproq nicht mehr.
// - im eigenen Haus eine Benachrichtigung zur Aufgabe, nach den Einstellungen der Person (Fälliges,
//   IN-06); zurücknehmbar, solange sie noch nicht zugestellt ist (E-K3-21).
// Jede Anfrage wird höchstens einmal je Frist erinnert (reminder_sent), auch nach dem Zurücknehmen.

const systemUser = 'system:contribution-followup';
const workerKey = 'contribution_followup';
/** BE-01 Schritt 4: Erinnern zwei Tage vor der Frist */
export const remindDaysBefore = 2;
/** E-K3-20: Die Mail an den Lieferanten wartet eine Stunde in der Ausgangspost */
export const reminderHoldMs = 60 * 60_000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const berlinDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const shortDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

interface Candidate extends Record<string, unknown> {
  id: string;
  relationship_id: string;
  meeting_id: string;
  meeting_title: string;
  side: 'buyer' | 'supplier';
  title: string;
  question: string | null;
  person_name: string | null;
  person_user_id: string | null;
  person_contact_id: string | null;
  person_email: string | null;
  requested_by: string;
  due_at: Date | string;
}

/** Offene Anfragen einer Person zu einem Termin, für die dieselbe Person erinnern lässt */
interface Group {
  relationshipId: string;
  meetingId: string;
  meetingTitle: string;
  side: 'buyer' | 'supplier';
  requestedBy: string;
  rows: Candidate[];
}

@Injectable()
export class ContributionReminderService {
  private readonly logger = new Logger(ContributionReminderService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(AccountStore) private readonly accounts: AccountStore,
    @Inject(EmailService) private readonly emails: EmailService,
    @Inject(NotificationBus) private readonly bus: NotificationBus,
  ) {}

  /**
   * Ein Durchlauf über die Käufer mit aktiven Beziehungen, ohne Demo-Mandanten (deren Lauf startet
   * die Regie); für die Regie und Tests mit ausdrücklichen Organisationen. Gibt die Zahl der
   * erinnerten Personen zurück.
   */
  async runDaily(organizationIds?: string[]): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let reminded = 0;
    for (const orgId of organizations) {
      reminded += await inOrgClock(this.accounts, orgId, () => this.processOrganization(orgId));
    }
    return reminded;
  }

  /** Ein Käufer: angefragte Beiträge, deren Frist in höchstens zwei Tagen endet */
  async processOrganization(orgId: string): Promise<number> {
    const groups = await this.tenant.run(
      { userId: systemUser, organizationId: orgId },
      async (tx) => {
        if (!(await workerEnabled(tx, orgId, workerKey))) return [];
        const now = currentTime();
        const due = sql`coalesce(c.due_at, m.contributions_due, m.starts_at - interval '7 days')`;
        const rows = await tx.execute<Candidate>(sql`
          select c.id, c.relationship_id, c.meeting_id, m.title as meeting_title, c.side, c.title,
            c.question, c.person_name, c.person_user_id, c.person_contact_id, c.person_email,
            c.requested_by, ${due} as due_at
          from contribution c
          join meeting m on m.id = c.meeting_id
          join relationship r on r.id = c.relationship_id
          where r.buyer_org_id = ${orgId} and r.status = 'active'
            and m.status in ('planned', 'held') and c.status = 'angefragt'
            and c.requested_by is not null
            and ${due} > ${now.toISOString()}::timestamptz
            and (${due} at time zone 'Europe/Berlin')::date - ${remindDaysBefore}::int
              <= ${berlinDate(now)}::date
            and not exists (
              select 1 from reminder_sent s
              where s.org_id = ${orgId} and s.object_type = 'contribution'
                and s.object_id = c.id and s.kind = 'reminder'
                and s.due_date = (${due} at time zone 'Europe/Berlin')::date)
          order by m.starts_at, c.meeting_id, c.side desc, c.person_name, c.id`);
        const byKey = new Map<string, Group>();
        for (const row of rows.rows) {
          const person = row.side === 'buyer' ? row.person_user_id : row.person_email;
          if (!person) continue;
          const key = [row.meeting_id, row.side, person.toLowerCase(), row.requested_by].join('|');
          const group = byKey.get(key) ?? {
            relationshipId: row.relationship_id,
            meetingId: row.meeting_id,
            meetingTitle: row.meeting_title,
            side: row.side,
            requestedBy: row.requested_by,
            rows: [],
          };
          group.rows.push(row);
          byKey.set(key, group);
        }
        return [...byKey.values()];
      },
      { readOnly: true },
    );

    let reminded = 0;
    for (const group of groups) {
      try {
        if (await this.remind(orgId, group)) reminded += 1;
      } catch (error) {
        this.logger.warn(
          `Beiträge nachhalten ${group.meetingId}: ${error instanceof Error ? error.message : 'Fehler'}`,
        );
      }
    }
    return reminded;
  }

  /** Eine Person: Stufe prüfen, erinnern und den Lauf in Erledigt festhalten */
  private async remind(orgId: string, group: Group): Promise<boolean> {
    const level = await this.tenant.run(
      { userId: group.requestedBy, organizationId: orgId },
      // E-K2-54: das Mandat der Beziehung senkt die Stufe aus Mein Agent
      (tx) =>
        workerLevelForRelationship(
          tx,
          { orgId, userId: group.requestedBy },
          workerKey,
          group.relationshipId,
        ),
      { readOnly: true },
    );
    if (level !== 'do') return false;

    const notification = await this.tenant.run(
      { userId: systemUser, organizationId: orgId },
      async (tx) => {
        const rows = await this.claim(tx, orgId, group);
        if (rows.length === 0) return null;
        const first = rows[0] as Candidate;
        const dueAt = rows.reduce(
          (latest, row) => (new Date(row.due_at) > latest ? new Date(row.due_at) : latest),
          new Date(first.due_at),
        );
        const recipient = first.person_name ?? first.person_email ?? '';
        const base = {
          kind: 'contribution_remind' as const,
          meetingId: group.meetingId,
          meetingTitle: group.meetingTitle,
          relationshipId: group.relationshipId,
          side: group.side,
          contributionIds: rows.map((row) => row.id),
          titles: rows.map((row) => row.title),
          recipient,
          dueAt: dueAt.toISOString(),
        };
        let undo: UndoPayload;
        let event: NotificationEvent | null = null;
        if (group.side === 'supplier') {
          const sent = await this.queueMail(tx, orgId, group, rows, dueAt);
          undo = { ...base, ...sent, userId: null };
        } else {
          undo = { ...base, outboxEventId: null, linkId: null, userId: first.person_user_id };
          event = {
            orgId,
            userIds: first.person_user_id ? [first.person_user_id] : [],
            kind: 'commitment_due',
            objectType: 'contribution',
            objectId: first.id,
            title:
              `Beitrag bis ${dueText(dueAt)}: ${rows.map((row) => row.title).join(', ')}`.slice(
                0,
                200,
              ),
            line: group.meetingTitle,
            href: meetingHref(group.meetingId, 'vorbereiten'),
            relationshipId: group.relationshipId,
          };
        }
        await recordDone(tx, {
          orgId,
          userId: group.requestedBy,
          workerKey,
          relationshipId: group.relationshipId,
          contextType: 'meeting',
          contextId: group.meetingId,
          undo,
        });
        return { event };
      },
    );
    if (!notification) return false;
    // Nach der Transaktion: Die Benachrichtigung liegt danach schon, ehe jemand zurücknimmt
    if (notification.event) await this.bus.emit(notification.event);
    return true;
  }

  /** Je Anfrage höchstens eine Erinnerung je Frist; gibt die Anfragen zurück, die noch frei waren */
  private async claim(tx: TenantTransaction, orgId: string, group: Group) {
    const claimed: Candidate[] = [];
    for (const row of group.rows) {
      const [sent] = await tx
        .insert(schema.reminderSent)
        .values({
          objectType: 'contribution',
          objectId: row.id,
          relationshipId: group.relationshipId,
          orgId,
          kind: 'reminder',
          dueDate: berlinDay.format(new Date(row.due_at)),
        })
        .onConflictDoNothing()
        .returning({ id: schema.reminderSent.id });
      if (sent) claimed.push(row);
    }
    return claimed;
  }

  /**
   * Lieferant: neuer Link für die offenen Anfragen der Person, bis zur Frist, und die Mail in der
   * Ausgangspost mit Versand frühestens in einer Stunde (Echtzeit, E-K3-20)
   */
  private async queueMail(
    tx: TenantTransaction,
    orgId: string,
    group: Group,
    rows: Candidate[],
    dueAt: Date,
  ): Promise<{ outboxEventId: string; linkId: string }> {
    const first = rows[0] as Candidate;
    const email = first.person_email ?? '';
    const [own] = await tx
      .select({ name: schema.organization.name })
      .from(schema.organization)
      .where(eq(schema.organization.id, orgId));
    const token = randomBytes(32).toString('base64url');
    const name = first.person_name ?? email;
    const [link] = await tx
      .insert(schema.confirmLink)
      .values({
        orgId,
        relationshipId: group.relationshipId,
        contactId: first.person_contact_id,
        name,
        email,
        purpose: 'contribution',
        objectIds: rows.map((row) => row.id),
        tokenHash: hashToken(token),
        createdBy: group.requestedBy,
        createdAt: currentTime(),
        expiresAt: dueAt,
      })
      .returning({ id: schema.confirmLink.id });
    if (!link) throw new Error('Link der Erinnerung nicht angelegt');
    const [audit] = await tx
      .insert(schema.auditEvent)
      .values({
        actorUserId: systemUser,
        actorName: 'Reziproq',
        ownerOrgId: orgId,
        visibility: 'internal',
        relationshipId: group.relationshipId,
        objectType: 'confirm_link',
        objectId: link.id,
        action: 'created',
        changes: {
          name: { from: null, to: name },
          object_count: { from: null, to: rows.length },
        },
      })
      .returning({ id: schema.auditEvent.id });
    if (!audit) throw new Error('Verlaufseintrag der Erinnerung fehlt');
    const mail = this.emails.prepare({
      template: 'contribution_reminder',
      locale: 'de',
      recipient: email,
      ...(first.person_name ? { firstName: first.person_name.slice(0, 80) } : {}),
      title: `${group.meetingTitle}: ${rows.map((row) => row.title).join(', ')}`.slice(0, 140),
      ...(own?.name ? { sender: own.name.slice(0, 120) } : {}),
      message: rows
        .map((row) => `- ${row.question ?? row.title}`)
        .join('\n')
        .slice(0, 500),
      deadline: shortDate(berlinDay.format(dueAt)),
      link: `/b/${token}`,
    });
    // Die API darf die Ausgangspost nicht lesen (PLT-08): die ID entsteht hier
    const outboxEventId = randomUUID();
    await tx.insert(schema.outboxEvent).values({
      id: outboxEventId,
      eventType: 'email.contribution_reminder',
      objectType: 'confirm_link',
      objectId: link.id,
      auditEventId: audit.id,
      orgId,
      emailTemplate: mail.template,
      emailLocale: mail.locale,
      emailRecipient: mail.recipient,
      emailFirstName: mail.firstName ?? null,
      emailTitle: mail.title,
      emailDeadline: mail.deadline ?? null,
      emailLink: mail.link ?? null,
      emailSender: mail.sender ?? null,
      emailMessage: mail.message ?? null,
      sendAfter: new Date(systemTime().getTime() + reminderHoldMs),
    });
    return { outboxEventId, linkId: link.id };
  }
}

/** „Fr 27.11., 12:00“ in Berlin */
function dueText(at: Date): string {
  const parts = new Intl.DateTimeFormat('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('weekday').replace('.', '')} ${part('day')}.${part('month')}., ${part('hour')}:${part('minute')}`;
}

type RemindPayload = Extract<UndoPayload, { kind: 'contribution_remind' }>;

/**
 * Schon raus? Beim Lieferanten: Die Mail wartet nicht mehr in der Ausgangspost. Im eigenen Haus:
 * Eine Benachrichtigung ist zugestellt.
 */
export async function contributionReminderSent(
  tx: TenantTransaction,
  payload: RemindPayload,
): Promise<boolean> {
  if (payload.outboxEventId) {
    const [row] = (
      await tx.execute<{ waiting: boolean }>(
        sql`select app_ausgang_wartet(${payload.outboxEventId}::uuid) as waiting`,
      )
    ).rows;
    return !row?.waiting;
  }
  const [row] = await tx
    .select({ id: schema.notification.id })
    .from(schema.notification)
    .where(
      and(
        eq(schema.notification.objectType, 'contribution'),
        inArray(schema.notification.objectId, payload.contributionIds),
        sql`${schema.notification.status} <> 'queued'`,
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * Zurücknehmen (E-K3-20): die Mail aus der Ausgangspost und den neuen Link entfernen, im eigenen
 * Haus die wartende Benachrichtigung. false, wenn schon etwas gesendet ist.
 */
export async function undoContributionReminder(
  tx: TenantTransaction,
  payload: RemindPayload,
  actor: { userId: string; name: string; organizationId: string },
): Promise<boolean> {
  if (await contributionReminderSent(tx, payload)) return false;
  if (payload.outboxEventId) {
    const [row] = (
      await tx.execute<{ taken: boolean }>(
        sql`select app_ausgang_zuruecknehmen(${payload.outboxEventId}::uuid) as taken`,
      )
    ).rows;
    if (!row?.taken) return false;
  }
  if (payload.linkId) {
    const [link] = await tx
      .delete(schema.confirmLink)
      .where(and(eq(schema.confirmLink.id, payload.linkId), sql`used_at is null`))
      .returning({ id: schema.confirmLink.id, name: schema.confirmLink.name });
    if (link) {
      await tx.insert(schema.auditEvent).values({
        actorUserId: actor.userId,
        actorName: actor.name,
        ownerOrgId: actor.organizationId,
        visibility: 'internal',
        relationshipId: payload.relationshipId,
        objectType: 'confirm_link',
        objectId: link.id,
        action: 'ended',
        changes: { name: { from: link.name, to: null } },
      });
    }
  }
  await tx
    .delete(schema.notification)
    .where(
      and(
        eq(schema.notification.objectType, 'contribution'),
        inArray(schema.notification.objectId, payload.contributionIds),
        eq(schema.notification.status, 'queued'),
      ),
    );
  return true;
}
