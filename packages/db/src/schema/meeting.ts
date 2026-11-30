import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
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
    // E-K0-03: neue Tabellen tragen ihren Raum als Spalte
    space: text({ enum: ['buyer_private'] })
      .notNull()
      .default('buyer_private'),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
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
