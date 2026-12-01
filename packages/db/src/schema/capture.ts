import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  jsonb,
  pgTable,
  text,
  time,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { commitment } from './initiative.js';
import { meeting, meetingAgendaItem } from './meeting.js';
import { relationship } from './relationship.js';

// PR-01 (K3-e.1, E-K3-27): Festgehaltenes im Termin und Ergänzungen danach, nur beim Käufer. Jeder
// Punkt trägt Zeit, Person, Agendapunkt und Seite; einen Punkt „Maßnahme“ gibt es nicht. Zusagen
// stehen bis zum Teilen des Protokolls als Entwurf (K3-e.4 legt sie in der Mitte an). Ergänzungen aus
// dem Transkript tragen Zitat und Uhrzeit, aus Notizen den Satz als Fundstelle (E-K3-29); beides geht
// nie in das geteilte Protokoll (E-K3-6), ebenso wenig interne Punkte und die private Notiz.

export const capturePointKinds = ['zusage', 'entscheidung', 'frage', 'aenderung'] as const;
export type CapturePointKind = (typeof capturePointKinds)[number];
export const capturePointOrigins = ['human', 'transcript', 'notes'] as const;
export const capturePointSides = ['buyer', 'supplier', 'both'] as const;

/** Wer: wer zusagt, entscheidet oder gefragt ist; bei beiden Seiten je Seite eine Person */
export interface CapturePerson {
  name: string;
  side: 'buyer' | 'supplier';
}

/** Änderung an einer bestehenden Zusage: erledigt oder neues Datum */
export type CaptureChange = { status: 'kept' } | { dueOn: string };

export const captureItem = pgTable(
  'capture_item',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    agendaItemId: uuid().references(() => meetingAgendaItem.id, { onDelete: 'set null' }),
    kind: text({ enum: capturePointKinds }).notNull(),
    text: text().notNull(),
    people: jsonb().$type<CapturePerson[]>().notNull().default(sql`'[]'::jsonb`),
    side: text({ enum: capturePointSides }),
    dueOn: date(),
    /** „ab Januar 2027“ statt „bis …“ (wiederkehrende Zusage ab einem Monat) */
    dueFrom: boolean().notNull().default(false),
    origin: text({ enum: capturePointOrigins }).notNull().default('human'),
    /** Ergänzung aus dem Transkript: Satz, Uhrzeit und wer ihn sagte (nie im Protokoll) */
    quote: text(),
    quoteAt: time(),
    quoteBy: text(),
    /** Ergänzung aus Notizen: der Satz aus den Notizen als Fundstelle (E-K3-29) */
    sourceText: text(),
    internal: boolean().notNull().default(false),
    /** Festgehaltenes gilt; Ergänzungen sind offen (null), übernommen oder verworfen */
    accepted: boolean(),
    decidedBy: text(),
    decidedAt: timestamp({ withTimezone: true }),
    /** Änderung: welche bestehende Zusage und wie */
    targetCommitmentId: uuid().references(() => commitment.id, { onDelete: 'set null' }),
    change: jsonb().$type<CaptureChange>(),
    /** Frage zu einem anderen Punkt („zur Zusage Starrflex-Muster“) */
    relatedPointId: uuid().references((): AnyPgColumn => captureItem.id, { onDelete: 'set null' }),
    /** Mit dem Teilen des Protokolls angelegte Zusagen (K3-e.4), je Seite eine */
    commitmentIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    /** Private Notiz zum Punkt */
    note: text(),
    capturedAt: timestamp({ withTimezone: true }).notNull(),
    capturedBy: text().notNull(),
    capturedByName: text().notNull(),
    space: text({ enum: ['buyer_private'] })
      .notNull()
      .default('buyer_private'),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'capture_item_kind',
      sql`${table.kind} in ('zusage', 'entscheidung', 'frage', 'aenderung')`,
    ),
    check('capture_item_origin', sql`${table.origin} in ('human', 'transcript', 'notes')`),
    check(
      'capture_item_side',
      sql`${table.side} is null or ${table.side} in ('buyer', 'supplier', 'both')`,
    ),
    check('capture_item_text', sql`length(trim(${table.text})) between 1 and 500`),
    check('capture_item_people', sql`jsonb_typeof(${table.people}) = 'array'`),
    check('capture_item_note', sql`${table.note} is null or length(${table.note}) <= 2000`),
    // Ergänzungen aus dem Transkript nur mit Zitat und Uhrzeit, aus Notizen nur mit Fundstelle
    check(
      'capture_item_quote',
      sql`${table.origin} <> 'transcript' or (${table.quote} is not null and ${table.quoteAt} is not null)`,
    ),
    check(
      'capture_item_source',
      sql`${table.origin} <> 'notes' or ${table.sourceText} is not null`,
    ),
    // Festgehaltenes gilt sofort
    check('capture_item_human', sql`${table.origin} <> 'human' or ${table.accepted} is true`),
    check('capture_item_space', sql`${table.space} = 'buyer_private'`),
    index('capture_item_meeting').on(table.meetingId, table.capturedAt),
  ],
);
