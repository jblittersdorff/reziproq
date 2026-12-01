import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { meeting, meetingAgendaItem } from './meeting.js';
import { organization } from './organization.js';
import { relationship } from './relationship.js';

// DK-01 (K3-d.3, E-K3-3): Nach der Beitragsfrist baut Reziproq das Deck als Entwurf (Aufgabe „Deck
// bauen“, Erledigen). Eine Folie je Punkt und Seite, dazu Einstieg und Agenda; Beiträge eingesetzt,
// fehlende als Lücke, Seiten aus Uploads als Textseiten (E-K3-24). Jede Fassung ist ein Stand für
// sich: Folien halten ihren Inhalt als Kopie (Text, Quellen, Seiten aus Uploads), ohne auf die
// Quellen zu zeigen. Sprechernotizen sind privat. Geteilt wird eine Fassung (K3-d.4) als Kopie in
// shared ohne Sprechernotizen.

export const deckStatuses = ['draft', 'shared'] as const;
export const slideKinds = [
  'title',
  'agenda',
  'point',
  'chart',
  'found',
  'answer',
  'upload',
  'gap',
] as const;
export type SlideKind = (typeof slideKinds)[number];

export interface SlideSource {
  objectType: string;
  objectId: string;
  title: string;
  date: string | null;
}

export interface SlideChart {
  type: 'columns';
  unit: string;
  /** Achse ab (nur Säulen mit Ziellinie, Standarddiagramm) */
  axisFrom: number;
  target: number | null;
  points: { label: string; value: number }[];
}

export interface DeckCheckResult {
  checkedAt: string;
  hits: { key: string; position: number; kind: string; text: string }[];
  released: string[];
}

export interface SlideUploadPage {
  page: number;
  title: string | null;
  text: string;
  fontsReplaced: string[];
}

const sharedColumns = () => ({
  relationshipId: uuid()
    .notNull()
    .references(() => relationship.id),
  ownerOrgId: uuid()
    .notNull()
    .references(() => organization.id),
  visibility: text({ enum: ['internal', 'shared'] })
    .notNull()
    .default('internal'),
});

export const deck = pgTable(
  'deck',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    version: integer().notNull(),
    status: text({ enum: deckStatuses }).notNull().default('draft'),
    builtAt: timestamp({ withTimezone: true }).notNull(),
    // Person oder system:deck-build (Aufgabe „Deck bauen“)
    builtBy: text().notNull(),
    slideCount: integer().notNull(),
    uploadPages: integer().notNull(),
    gaps: integer().notNull(),
    /** Beiträge, aus denen das Deck entstand („aus 7 Beiträgen“) */
    contributionCount: integer().notNull(),
    sharedAt: timestamp({ withTimezone: true }),
    sharedBy: text(),
    /** K3-d.4: Prüfung vor dem Teilen (Treffer, bewusst freigegeben) beim Teilen */
    checkResult: jsonb().$type<DeckCheckResult>(),
    space: text()
      .notNull()
      .generatedAlwaysAs(
        sql`case when visibility = 'shared' then 'shared' else 'buyer_private' end`,
      ),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    index('deck_meeting').on(table.meetingId),
    unique('deck_version').on(table.meetingId, table.version, table.visibility),
    check('deck_status', sql`${table.status} in ('draft', 'shared')`),
    check('deck_version_positive', sql`${table.version} >= 1`),
  ],
);

export const slide = pgTable(
  'slide',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    deckId: uuid()
      .notNull()
      .references(() => deck.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    agendaItemId: uuid().references(() => meetingAgendaItem.id, { onDelete: 'set null' }),
    agendaPosition: integer(),
    kind: text({ enum: slideKinds }).notNull(),
    /** Seite des Beitrags, der die Folie füllt */
    side: text({ enum: ['buyer', 'supplier'] }),
    title: text().notNull(),
    /** Aussage der Folie in einem Satz (Titel von Reziproq) */
    claim: text(),
    lines: jsonb().$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    sources: jsonb().$type<SlideSource[]>().notNull().default(sql`'[]'::jsonb`),
    chart: jsonb().$type<SlideChart>(),
    gap: boolean().notNull().default(false),
    gapPerson: text(),
    /** Upload: die Datei (ohne Fremdschlüssel, die Seiten stehen als Kopie in upload_pages) */
    documentId: uuid(),
    uploadPages: jsonb().$type<SlideUploadPage[]>().notNull().default(sql`'[]'::jsonb`),
    /** Privat: steht nie in der geteilten Fassung */
    speakerNote: text(),
    space: text()
      .notNull()
      .generatedAlwaysAs(
        sql`case when visibility = 'shared' then 'shared' else 'buyer_private' end`,
      ),
  },
  (table) => [
    unique('slide_position').on(table.deckId, table.position),
    check(
      'slide_kind',
      sql`${table.kind} in ('title', 'agenda', 'point', 'chart', 'found', 'answer', 'upload', 'gap')`,
    ),
    check('slide_side', sql`${table.side} is null or ${table.side} in ('buyer', 'supplier')`),
    check('slide_title', sql`length(trim(${table.title})) between 1 and 200`),
    // Die geteilte Fassung hat keine Sprechernotizen (DK-01)
    check(
      'slide_note_private',
      sql`${table.visibility} = 'internal' or ${table.speakerNote} is null`,
    ),
  ],
);
