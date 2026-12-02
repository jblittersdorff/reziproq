import { sql } from 'drizzle-orm';
import { check, date, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import type { SentenceFact } from './focus.js';
import { organization } from './organization.js';

// WB-01 (K4-f.1, E-K4-31 bis E-K4-33): Wertbericht für die Geschäftsleitung, je Organisation und
// Monat. Bis zum Senden ist er ein Entwurf, der den Stand der Engine von heute zeigt; Reziproq schreibt
// ihn jeden Morgen um 06:00 fort (updated_at). Beim Senden werden Kernaussage, Punkte und Fakten als
// Fassung eingefroren (body, facts). Nur die eigene Organisation (org_private); Lieferanten bekommen
// keinen Wertbericht mit Zahlen.

export const valueReportStatuses = ['entwurf', 'gesendet'] as const;

/** Kernaussage, Punkte und Zahlen der Fassung (gleich mit ValueReportBody in packages/shared) */
export interface ValueReportBodyJson {
  statement: string;
  points: { key: string; title: string; text: string }[];
  figures: Record<string, unknown>;
}

export const valueReport = pgTable(
  'value_report',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id),
    /** Erster Tag des Berichtsmonats */
    period: date().notNull(),
    status: text({ enum: valueReportStatuses }).notNull().default('entwurf'),
    /** Erster Entwurf (erster Montag, 06:00) und letzte Fortschreibung */
    draftedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    updatedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    /** Vier Wochen nach dem Entwurf (E-K4-31) */
    dueOn: date().notNull(),
    /** Eingefrorene Fassung; beim Entwurf null */
    body: jsonb().$type<ValueReportBodyJson>(),
    facts: jsonb().$type<SentenceFact[]>(),
    /** Empfänger beim Senden: Personen der Organisation und ihre Namen (eingefroren) */
    recipients: text().array().notNull().default(sql`'{}'::text[]`),
    recipientNames: text().array().notNull().default(sql`'{}'::text[]`),
    sentAt: timestamp({ withTimezone: true }),
    sentBy: text(),
    sentByName: text(),
  },
  (table) => [
    unique('value_report_je_monat').on(table.orgId, table.period),
    check('value_report_status', sql`${table.status} in ('entwurf', 'gesendet')`),
    check('value_report_monat', sql`extract(day from ${table.period}) = 1`),
    // Gesendet heißt: Fassung, Zeitpunkt, Absender und mindestens ein Empfänger stehen fest
    check(
      'value_report_fassung',
      sql`(${table.status} = 'entwurf' and ${table.sentAt} is null and ${table.body} is null
        and ${table.facts} is null)
        or (${table.status} = 'gesendet' and ${table.sentAt} is not null and ${table.sentBy} is not null
          and ${table.body} is not null and ${table.facts} is not null
          and cardinality(${table.recipients}) > 0)`,
    ),
  ],
);
