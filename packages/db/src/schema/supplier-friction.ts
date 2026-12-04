import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { relationship } from './relationship.js';

/** Kostenart der Reibung mit Spanne und Quelle (LA-01 KN-48), z. B. Sonderschichten aus den Fertigungsdaten */
export interface SupplierFrictionPart {
  key: 'sonderschichten' | 'expressfracht' | 'ruesten_ausschuss';
  lowCents: number;
  highCents: number;
  /** Woher die Zahl kommt, z. B. „Fertigungsdaten“ oder „Rechnungen Spedition“ */
  source: string;
}

/** Eigene Untergrenze für einen Deal mit diesem Kunden (LA-01: „B gegen 3 Monate = Untergrenze“) */
export interface SupplierFloor {
  discountPercent: number;
  bindingMonths: number | null;
}

/**
 * Reibung eines Kunden beim Lieferanten (LA-01 KN-48, K5-e.2, E-K5-21): Eilabrufe aus den eigenen
 * Fertigungsdaten, je Kostenart mit Quelle bewertet, als Spanne; dazu die eigene Untergrenze für
 * einen Deal. Nur der Lieferant sieht sie (supplier_private), auch nicht im Simulator; in die Mitte
 * geht höchstens die Spanne als `cost_range`, und das nur durch einen Menschen (T5-LA3).
 */
export const supplierFriction = pgTable(
  'supplier_friction',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    periodFrom: date().notNull(),
    periodTo: date().notNull(),
    events: integer().notNull(),
    parts: jsonb().$type<SupplierFrictionPart[]>().notNull().default(sql`'[]'::jsonb`),
    lowCents: bigint({ mode: 'number' }).notNull(),
    highCents: bigint({ mode: 'number' }).notNull(),
    currency: text().notNull().default('EUR'),
    floor: jsonb().$type<SupplierFloor | null>(),
    computedBy: text().notNull(),
    computedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('supplier_friction_zeitraum', sql`${table.periodTo} >= ${table.periodFrom}`),
    check(
      'supplier_friction_spanne',
      sql`${table.lowCents} >= 0 and ${table.highCents} >= ${table.lowCents}`,
    ),
    check('supplier_friction_teile', sql`jsonb_typeof(${table.parts}) = 'array'`),
    check('supplier_friction_waehrung_iso', sql`${table.currency} ~ '^[A-Z]{3}$'`),
    index('supplier_friction_relationship').on(table.relationshipId, table.computedAt),
  ],
);
