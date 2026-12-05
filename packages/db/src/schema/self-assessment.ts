import { sql } from 'drizzle-orm';
import { check, date, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organization } from './organization.js';
import { relationship } from './relationship.js';

/** Frage einer Selbstauskunft, z. B. „Ist Ihr Qualitätsmanagement nach ISO 9001 zertifiziert?“ */
export interface SelfAssessmentQuestionJson {
  key: string;
  section: string;
  text: string;
}

/** Antwort des Lieferanten; leer, wenn er die Frage offen lässt */
export interface SelfAssessmentAnswerJson {
  key: string;
  value: string | null;
  /** Fundstelle im eigenen Dokument, z. B. „ISO-9001-Zertifikat, Seite 1“ */
  source: string | null;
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
    .default('shared'),
});

/**
 * Selbstauskunft, die ein Kunde vom Lieferanten erbittet (LA-01 KN-50, K5-e.5, E-K5-24): Fragen je
 * Abschnitt, geteilt im Besitz des Kunden. Der Agent des Lieferanten bereitet die Antworten in Kurz
 * prüfen vor, je Antwort mit Fundstelle; gesendet wird nur durch einen Menschen (T5-LA4).
 */
export const selfAssessment = pgTable(
  'self_assessment',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    title: text().notNull(),
    questions: jsonb().$type<SelfAssessmentQuestionJson[]>().notNull().default(sql`'[]'::jsonb`),
    requestedByName: text().notNull(),
    requestedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    dueOn: date(),
  },
  (table) => [
    check('self_assessment_titel', sql`length(trim(${table.title})) between 1 and 160`),
    check('self_assessment_fragen', sql`jsonb_typeof(${table.questions}) = 'array'`),
    index('self_assessment_relationship').on(table.relationshipId, table.requestedAt),
  ],
);

/**
 * Antworten des Lieferanten auf eine Selbstauskunft (K5-e.5): geteilt im Besitz des Lieferanten,
 * entsteht erst, wenn ein Mensch den Entwurf übernimmt; offene Fragen bleiben leer.
 */
export const selfAssessmentResponse = pgTable(
  'self_assessment_response',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    selfAssessmentId: uuid()
      .notNull()
      .references(() => selfAssessment.id),
    answers: jsonb().$type<SelfAssessmentAnswerJson[]>().notNull().default(sql`'[]'::jsonb`),
    sentBy: text().notNull(),
    sentByName: text().notNull(),
    sentAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    // AU-01 KN-53 (K5-f.4, T5-18): gesendet aus einem Entwurf von Reziproq heißt „mit Reziproq“
    authorKind: text({ enum: ['mensch', 'mit_reziproq', 'reziproq'] })
      .notNull()
      .default('mensch'),
  },
  (table) => [
    check('self_assessment_response_antworten', sql`jsonb_typeof(${table.answers}) = 'array'`),
    check(
      'self_assessment_response_author_kind',
      sql`${table.authorKind} in ('mensch', 'mit_reziproq', 'reziproq')`,
    ),
    index('self_assessment_response_assessment').on(table.selfAssessmentId, table.sentAt),
  ],
);
