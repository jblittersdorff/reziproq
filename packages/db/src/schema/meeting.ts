import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  time,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { confirmColumns, confirmConstraint, originColumns, originConstraint } from './columns.js';
import { organization } from './organization.js';
import { relationship } from './relationship.js';
import { ruleSetItem } from './rule-set.js';

// QBR-01: Termine einer Beziehung. Alles außer den Notizen ist shared mit visibility shared; jede
// Seite ändert nur Zeilen, deren owner_org_id sie ist (PLT-04). Personen stehen als Name ohne
// Fremdschlüssel auf app_user, denn app_user ist für die andere Seite privat.

const sharedColumns = () => ({
  relationshipId: uuid()
    .notNull()
    .references(() => relationship.id),
  ownerOrgId: uuid()
    .notNull()
    .references(() => organization.id),
  visibility: text({ enum: ['internal', 'shared'] })
    .notNull()
    .default('shared'),
});

export const meeting = pgTable(
  'meeting',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    type: text({
      enum: [
        'quarterly_review',
        'strategy_dialogue',
        'jbp',
        'negotiation',
        'site_visit',
        'escalation',
        'format',
        'other',
      ],
    }).notNull(),
    // Format aus den Spielregeln (PLB-03); geteilte Tabelle auf geteilte Tabelle.
    ruleSetItemId: uuid().references(() => ruleSetItem.id, { onDelete: 'set null' }),
    title: text().notNull(),
    startsAt: timestamp({ withTimezone: true }).notNull(),
    // KI-07: Dauer in Minuten; die Agenda des Briefings füllt sie genau
    durationMinutes: integer().notNull().default(60),
    location: text(),
    status: text({ enum: ['planned', 'held', 'closed', 'cancelled'] })
      .notNull()
      .default('planned'),
    protocol: text(),
    createdBy: text().notNull(),
    createdByName: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    // IN-03: Herkunft und Kalenderdaten; Termine aus Outlook und Kalender sind intern (F6)
    source: text({ enum: ['reziproq', 'outlook_addin', 'inbound_mail', 'calendar_sync'] })
      .notNull()
      .default('reziproq'),
    icalUid: text(),
    externalIds: jsonb().$type<Record<string, string>>().notNull().default({}),
    organizerEmail: text(),
    sequence: integer().notNull().default(0),
    onlineMeetingUrl: text(),
    transcriptOptIn: boolean().notNull().default(false),
    briefOptIn: boolean().notNull().default(true),
    insertAgenda: boolean().notNull().default(false),
    // TE-01 (K3-a, E-K3-8): wann die Agenda mit der anderen Seite geteilt wurde und bis wann
    // Beiträge da sein sollen (BE-01, K3-c). Ob ein Transkript entsteht, sagt transcript_opt_in.
    agendaSharedAt: timestamp({ withTimezone: true }),
    contributionsDue: timestamp({ withTimezone: true }),
    // PR-01 (K3-e.3, E-K3-32): tatsächlicher Beginn und tatsächliches Ende. „Termin beendet“ in der
    // Moderatoransicht setzt das Ende; Danach beginnt dann sofort, sonst 15 Minuten nach dem Plan
    heldFrom: timestamp({ withTimezone: true }),
    heldUntil: timestamp({ withTimezone: true }),
  },
  (table) => [
    check(
      'meeting_type',
      sql`${table.type} in ('quarterly_review', 'strategy_dialogue', 'jbp', 'negotiation', 'site_visit', 'escalation', 'format', 'other')`,
    ),
    check('meeting_duration', sql`${table.durationMinutes} between 15 and 600`),
    check('meeting_status', sql`${table.status} in ('planned', 'held', 'closed', 'cancelled')`),
    check(
      'meeting_source',
      sql`${table.source} in ('reziproq', 'outlook_addin', 'inbound_mail', 'calendar_sync')`,
    ),
    index('meeting_ical_uid').on(table.ownerOrgId, table.icalUid),
    check('meeting_title', sql`length(trim(${table.title})) between 1 and 200`),
    index('meeting_relationship').on(table.relationshipId, table.startsAt),
  ],
);

export const meetingParticipant = pgTable(
  'meeting_participant',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    ...sharedColumns(),
    name: text().notNull(),
    position: integer().notNull(),
  },
  (table) => [index('meeting_participant_meeting').on(table.meetingId)],
);

export const meetingAgendaItem = pgTable(
  'meeting_agenda_item',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    ...sharedColumns(),
    title: text().notNull(),
    // KI-07: Zeit, wer führt und Fragen an die andere Seite aus dem geteilten Briefing
    detail: text(),
    position: integer().notNull(),
    linkedObjectType: text(),
    linkedObjectId: uuid(),
    // TE-01 (K3-a, E-K3-8): Beginn als Uhrzeit, Länge in Minuten, wer führt (Namen beider Seiten,
    // Personen ohne Konto eingeschlossen) und das Thema, aus dem der Punkt kommt. Das Ziel eines
    // Punktes steht privat in meeting_agenda_goal; der Lieferant sieht den Verweis nie.
    startsAt: time(),
    minutes: integer(),
    leads: jsonb()
      .$type<{ name: string; side: 'buyer' | 'supplier' }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    topicRef: uuid(),
    // ZA-01: Herkunft und Bestätigung
    ...originColumns(),
    ...confirmColumns(),
  },
  (table) => [
    originConstraint('meeting_agenda_item', table.origin),
    confirmConstraint('meeting_agenda_item', table.confirmState),
    check(
      'meeting_agenda_item_minutes',
      sql`${table.minutes} is null or ${table.minutes} between 1 and 600`,
    ),
    check('meeting_agenda_item_leads', sql`jsonb_typeof(${table.leads}) = 'array'`),
    index('meeting_agenda_item_meeting').on(table.meetingId),
  ],
);

/**
 * Ziel eines Termins (TE-01, K3-a, E-K3-1, E-K3-8), nur für den Käufer: Titel, „erreicht, wenn …“
 * und der Bezug zu einem Wert (WK-01, ab K4). Herkunft reziproq (Briefing) oder human.
 */
export const meetingGoal = pgTable(
  'meeting_goal',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    title: text().notNull(),
    achievedWhen: text(),
    valueRef: uuid(),
    origin: text({ enum: ['reziproq', 'human'] })
      .notNull()
      .default('human'),
    // PR-01 (K3-e.3, T3-14): Ziel-Abgleich nach dem Termin, nur für den Käufer
    checkStatus: text({ enum: ['reached', 'partly', 'not_reached'] }),
    checkReason: text(),
    checkedAt: timestamp({ withTimezone: true }),
    // E-K0-03: neue Tabellen tragen ihren Raum als Spalte
    space: text({ enum: ['buyer_private'] })
      .notNull()
      .default('buyer_private'),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'meeting_goal_check',
      sql`${table.checkStatus} is null or ${table.checkStatus} in ('reached', 'partly', 'not_reached')`,
    ),
    check('meeting_goal_title', sql`length(trim(${table.title})) between 1 and 300`),
    check('meeting_goal_origin', sql`${table.origin} in ('reziproq', 'human')`),
    check('meeting_goal_space', sql`${table.space} = 'buyer_private'`),
    unique('meeting_goal_position').on(table.meetingId, table.position),
    index('meeting_goal_meeting').on(table.meetingId),
  ],
);

/**
 * Welches private Ziel ein geteilter Agendapunkt verfolgt (TE-01, E-K3-8). Eigene private Zeile,
 * weil geteilte Tabellen nie auf private verweisen (CLAUDE.md) und der Lieferant den Verweis nicht
 * sehen darf. Höchstens ein Ziel je Punkt.
 */
export const meetingAgendaGoal = pgTable(
  'meeting_agenda_goal',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    agendaItemId: uuid()
      .notNull()
      .references(() => meetingAgendaItem.id, { onDelete: 'cascade' }),
    goalId: uuid()
      .notNull()
      .references(() => meetingGoal.id, { onDelete: 'cascade' }),
    space: text({ enum: ['buyer_private'] })
      .notNull()
      .default('buyer_private'),
  },
  (table) => [
    check('meeting_agenda_goal_space', sql`${table.space} = 'buyer_private'`),
    unique('meeting_agenda_goal_once').on(table.agendaItemId),
  ],
);

export const meetingDecision = pgTable(
  'meeting_decision',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    ...sharedColumns(),
    text: text().notNull(),
    position: integer().notNull(),
  },
  (table) => [index('meeting_decision_meeting').on(table.meetingId)],
);

/** Interne Notiz einer Seite zum Termin (org_private); eine je Organisation und Termin. */
export const meetingNote = pgTable(
  'meeting_note',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    orgId: uuid()
      .notNull()
      .references(() => organization.id),
    text: text().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [unique('meeting_note_per_org').on(table.meetingId, table.orgId)],
);

/**
 * KI-17: Notizen nach dem Termin, aus denen Reziproq Ergebnisse entwirft (org_private). Der
 * Lieferant sieht sie nie. Jede Auswertung liest die jüngste Zeile; file_key bleibt leer, bis es
 * einen Dateispeicher gibt (KI-18).
 */
export const meetingCapture = pgTable(
  'meeting_capture',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    source: text({ enum: ['typed', 'pasted', 'file', 'transcript'] }).notNull(),
    text: text().notNull(),
    fileKey: text(),
    runId: uuid(),
    createdBy: text().notNull(),
    createdByName: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    // Wann der SRO das Protokoll aus dieser Auswertung geteilt hat
    protocolSharedAt: timestamp({ withTimezone: true }),
    // ZA-01: Herkunft
    ...originColumns(),
  },
  (table) => [
    originConstraint('meeting_capture', table.origin),
    check(
      'meeting_capture_source',
      sql`${table.source} in ('typed', 'pasted', 'file', 'transcript')`,
    ),
    check('meeting_capture_text', sql`length(${table.text}) between 1 and 200000`),
    index('meeting_capture_meeting').on(table.orgId, table.meetingId, table.createdAt),
  ],
);

/**
 * QBR-01b: eingefrorener Stand der Live-Abschnitte beim Abschließen. Ein Archiv, kein zweiter Ort:
 * einer je Termin, danach unveränderlich (Trigger in der Migration).
 */
export const meetingSnapshot = pgTable(
  'meeting_snapshot',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    ...sharedColumns(),
    frozenAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    content: jsonb().notNull(),
  },
  // Je Termin einer: Die API setzt erst den Status auf closed (geht nur einmal, Trigger
  // app_meeting_closed_unchanged) und schreibt dann den Stand.
  (table) => [index('meeting_snapshot_meeting').on(table.meetingId)],
);

/** BE-01 (K3-c): Art und Stand eines Beitrags */
export const meetingContributionKinds = ['auto', 'form', 'file'] as const;
export const meetingContributionStatuses = [
  'automatisch',
  'liegt_vor',
  'offen',
  'angefragt',
  'fehlt',
] as const;

/**
 * Beitrag zu einem Agendapunkt (BE-01, K3-c.1, E-K3-17): höchstens einer je Punkt und Seite.
 * automatisch aus eigenen Daten, liegt_vor mit Fundstelle und Datum (E-K3-5), sonst eine Anfrage an
 * eine Person mit Frist: offen bis zur Freigabe, dann angefragt, ohne Antwort zur Frist fehlt.
 * Gehört dem Käufer, der den Termin vorbereitet; intern bis zur Freigabe der Agenda (E-K3-2), dann
 * geteilt. Der Link für den Beitrag (BL-01) nennt den Beitrag in confirm_link.object_ids; ein
 * Fremdschlüssel von hier auf den privaten Link wäre gegen die Regel. Abweichung von BE-01: Stand
 * „offen“ für eine vorbereitete, noch nicht gesendete Anfrage, damit der Dialog sie abwählen kann.
 */
export const contribution = pgTable(
  'contribution',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    agendaItemId: uuid()
      .notNull()
      .references(() => meetingAgendaItem.id, { onDelete: 'cascade' }),
    side: text({ enum: ['buyer', 'supplier'] }).notNull(),
    kind: text({ enum: meetingContributionKinds }).notNull(),
    status: text({ enum: meetingContributionStatuses }).notNull(),
    title: text().notNull(),
    question: text(),
    formSchema: jsonb()
      .$type<{ key: string; label: string; unit: string | null; hint: string | null }[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    answer: jsonb().$type<Record<string, string>>(),
    // Person der Anfrage: bei Hollmann ein Konto, beim Lieferanten ein Ansprechpartner
    personName: text(),
    personUserId: text(),
    personContactId: uuid(),
    personEmail: text(),
    // Fundstelle (E-K3-5): Objekt und Datum, aus dem der Beitrag stammt
    foundRef: jsonb().$type<{ objectType: string; objectId: string; title: string }>(),
    foundAt: date(),
    dueAt: timestamp({ withTimezone: true }),
    requestedAt: timestamp({ withTimezone: true }),
    // K3-c.4: wer die Agenda freigegeben und damit angefragt hat; für sie erinnert Reziproq
    requestedBy: text(),
    answeredAt: timestamp({ withTimezone: true }),
    // Interne Anfrage: die Aufgabe beim Kollegen (ZQ-01)
    taskId: uuid(),
    ...originColumns(),
    // E-K0-03: Raum als Spalte, aus der Sichtbarkeit
    space: text()
      .notNull()
      .generatedAlwaysAs(
        sql`case when visibility = 'shared' then 'shared' else 'buyer_private' end`,
      ),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('contribution_side', sql`${table.side} in ('buyer', 'supplier')`),
    check('contribution_kind', sql`${table.kind} in ('auto', 'form', 'file')`),
    check(
      'contribution_status',
      sql`${table.status} in ('automatisch', 'liegt_vor', 'offen', 'angefragt', 'fehlt')`,
    ),
    check('contribution_title', sql`length(trim(${table.title})) between 1 and 200`),
    check(
      'contribution_found',
      sql`${table.status} <> 'liegt_vor' or ${table.foundRef} is not null or ${table.answer} is not null`,
    ),
    check('contribution_form', sql`jsonb_typeof(${table.formSchema}) = 'array'`),
    originConstraint('contribution', table.origin),
    // Höchstens ein Beitrag je Punkt und Seite: prüft der Code (MeetingBriefService)
    index('contribution_meeting').on(table.meetingId),
  ],
);
