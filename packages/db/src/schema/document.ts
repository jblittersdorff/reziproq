import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { contribution, meeting, meetingAgendaItem } from './meeting.js';
import { organization } from './organization.js';
import { relationship } from './relationship.js';

// KI-18 schlank (K3-d.1, E-K3-23): Unterlagen zu einem Termin. Eine Datei (PDF oder PPTX) liegt
// unverändert in der Ablage (file_key); ihr Text steht je Seite oder Folie in document_page und ist
// mit Fundstelle durchsuchbar (Volltext in Postgres, ohne Embeddings). Reziproq ordnet die Datei
// einem Agendapunkt zu (Code, Erledigen); ein Mensch kann sie umhängen. Gehört dem Käufer, der den
// Termin vorbereitet: intern, solange die Agenda nicht geteilt ist oder er sie selbst hochlädt;
// Beiträge des Lieferanten sind geteilt. Vertragsfelder, OCR und Embeddings kommen mit KI-18.

export const documentKinds = ['pdf', 'pptx'] as const;
export type DocumentKind = (typeof documentKinds)[number];
/** ready: Text gelesen; unreadable: kein Text (Scan ohne Textebene; OCR kommt mit KI-18) */
export const documentStatuses = ['ready', 'unreadable'] as const;
export type DocumentStatus = (typeof documentStatuses)[number];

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

export const document = pgTable(
  'document',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    // Zuordnung: Punkt der Agenda, bei einer Anfrage auch der Beitrag
    agendaItemId: uuid().references(() => meetingAgendaItem.id, { onDelete: 'set null' }),
    contributionId: uuid().references(() => contribution.id, { onDelete: 'set null' }),
    /** reziproq: vom Code zugeordnet (Erledigen); human: von einer Person gewählt */
    assignedBy: text({ enum: ['reziproq', 'human'] }),
    kind: text({ enum: documentKinds }).notNull(),
    title: text().notNull(),
    fileName: text().notNull(),
    mime: text().notNull(),
    size: integer().notNull(),
    // Leer nur im Seed: Dort steht der Text ohne Datei in der Ablage
    fileKey: text(),
    fileHash: text().notNull(),
    /** Seiten oder Folien der Datei, ausgeblendete Folien mitgezählt */
    pages: integer().notNull(),
    status: text({ enum: documentStatuses }).notNull(),
    // Wer hochgeladen hat: Name zum Zeitpunkt, Seite; die ID ist eine Person oder link:<id>
    uploadedBy: text().notNull(),
    uploadedByName: text().notNull(),
    uploadedBySide: text({ enum: ['buyer', 'supplier'] }).notNull(),
    // E-K0-03: Raum als Spalte, aus der Sichtbarkeit
    space: text()
      .notNull()
      .generatedAlwaysAs(
        sql`case when visibility = 'shared' then 'shared' else 'buyer_private' end`,
      ),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    index('document_meeting').on(table.meetingId),
    check('document_kind', sql`${table.kind} in ('pdf', 'pptx')`),
    check('document_status', sql`${table.status} in ('ready', 'unreadable')`),
    check('document_assigned_by', sql`${table.assignedBy} in ('reziproq', 'human')`),
    check('document_uploaded_by_side', sql`${table.uploadedBySide} in ('buyer', 'supplier')`),
    check('document_title', sql`length(trim(${table.title})) between 1 and 200`),
    check('document_pages', sql`${table.pages} between 0 and 500`),
    check('document_size', sql`${table.size} > 0`),
    check('document_file_hash', sql`${table.fileHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * Text einer Seite oder Folie mit Fundstelle (Seite). Ein Abschnitt ist hier eine Seite; längere
 * Abschnitte mit Zeichenpositionen kommen mit KI-18. Ausgeblendete Folien stehen mit hidden, damit
 * „5 von 6 Folien“ stimmt; fonts_replaced nennt Schriften, die beim Zeigen ersetzt werden.
 */
export const documentPage = pgTable(
  'document_page',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    documentId: uuid()
      .notNull()
      .references(() => document.id, { onDelete: 'cascade' }),
    page: integer().notNull(),
    title: text(),
    text: text().notNull(),
    hidden: boolean().notNull().default(false),
    fontsReplaced: text().array().notNull().default(sql`'{}'::text[]`),
    space: text()
      .notNull()
      .generatedAlwaysAs(
        sql`case when visibility = 'shared' then 'shared' else 'buyer_private' end`,
      ),
  },
  (table) => [
    unique('document_page_unique').on(table.documentId, table.page),
    index('document_page_search').using(
      'gin',
      sql`to_tsvector('german', coalesce(${table.title}, '') || ' ' || ${table.text})`,
    ),
    check('document_page_page', sql`${table.page} >= 1`),
    check('document_page_text', sql`length(${table.text}) <= 20000`),
  ],
);
