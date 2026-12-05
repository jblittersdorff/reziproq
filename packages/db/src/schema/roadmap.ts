import { sql } from 'drizzle-orm';
import { check, date, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organization } from './organization.js';
import { relationship } from './relationship.js';

// WZ-01 (K8-b.3, E-K8-13): Roadmap-Anfrage an einen strategischen Lieferanten. Geteilte Tabelle der
// Beziehung: als Entwurf intern (nur der Käufer sieht ihn), nach der Freigabe geteilt; der Lieferant
// liest nur den freigegebenen Text, nie Anteile, Hypothesen oder Soll-Kosten (T8-16). Keine
// Fremdschlüssel auf private Tabellen: die Warengruppe steht als Name dabei.

export const roadmapRequestStatuses = [
  'entwurf',
  'angefragt',
  'beantwortet',
  'abgelaufen',
] as const;

export const roadmapRequest = pgTable(
  'roadmap_request',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    ownerOrgId: uuid()
      .notNull()
      .references(() => organization.id),
    visibility: text({ enum: ['internal', 'shared'] })
      .notNull()
      .default('internal'),
    /** Warengruppe, für die angefragt wird (Name, kein Fremdschlüssel) */
    groupName: text().notNull(),
    title: text().notNull(),
    question: text().notNull(),
    /** Felder nach `roadmapFieldSchema`: Schlüssel, Bezeichnung, Einheit */
    fields: jsonb().notNull(),
    status: text({ enum: roadmapRequestStatuses }).notNull().default('entwurf'),
    dueOn: date().notNull(),
    personName: text(),
    personEmail: text(),
    answer: jsonb(),
    answeredAt: timestamp({ withTimezone: true }),
    answeredBy: text(),
    requestedBy: text(),
    requestedAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'roadmap_request_status',
      sql`${table.status} in ('entwurf', 'angefragt', 'beantwortet', 'abgelaufen')`,
    ),
    // Ein Entwurf ist nie geteilt; was angefragt ist, ist geteilt
    check(
      'roadmap_request_entwurf_intern',
      sql`(${table.status} = 'entwurf') = (${table.visibility} = 'internal')`,
    ),
    check('roadmap_request_fields', sql`jsonb_typeof(${table.fields}) = 'array'`),
    index('roadmap_request_relationship').on(table.relationshipId, table.createdAt),
  ],
);
