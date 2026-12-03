import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { relationship } from './relationship.js';

// LIF-03: Eigene Sicht des Lieferanten auf einen Kunden. Lieferantenprivat: Der Käufer sieht weder
// Zeilen noch Anzahlen. Eine Zeile je Beziehung für den Plan (der Dienst liest die jüngste).

export const supplierAccountPlan = pgTable(
  'supplier_account_plan',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    summary: text(),
    ownViewOfCustomer: text(),
    /** 1 bis 5, wie wichtig der Kunde für den Lieferanten ist */
    customerImportance: smallint(),
    updatedBy: text().notNull(),
    updatedByName: text().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'supplier_account_plan_importance',
      sql`${table.customerImportance} is null or ${table.customerImportance} between 1 and 5`,
    ),
    check(
      'supplier_account_plan_summary',
      sql`${table.summary} is null or length(${table.summary}) <= 4000`,
    ),
    check(
      'supplier_account_plan_view',
      sql`${table.ownViewOfCustomer} is null or length(${table.ownViewOfCustomer}) <= 4000`,
    ),
    index('supplier_account_plan_relationship').on(table.relationshipId, table.updatedAt),
  ],
);

export const supplierAccountObjective = pgTable(
  'supplier_account_objective',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    text: text().notNull(),
    ownerUserId: text(),
    ownerName: text(),
    targetYear: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('supplier_account_objective_text', sql`length(trim(${table.text})) between 1 and 500`),
    check('supplier_account_objective_year', sql`${table.targetYear} between 2000 and 2100`),
    index('supplier_account_objective_relationship').on(table.relationshipId),
  ],
);

export const customerRatingClasses = ['A', 'B', 'C'] as const;

/**
 * LP-01 (K5-b.1, E-K5-9): Kundenwert, die eigene Einordnung des Lieferanten je Kunde (A-, B- oder
 * C-Kunde) mit Umsatz eines Jahres und Anteil am eigenen Umsatz der Produktlinie, etwa „A-Kunde ·
 * 4,2 Mio. € Umsatz 2026 · 38 % eures Umsatzes in Leiterplatten“. Lieferantenprivat; der Dienst
 * liest die jüngste Zeile (keine Eindeutigkeit je Beziehung, wie beim Plan aus LIF-03).
 */
export const customerRating = pgTable(
  'customer_rating',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    rating: text({ enum: customerRatingClasses }).notNull(),
    /** Eigene Produktlinie für diesen Kunden, z. B. „Leiterplatten“ */
    productLine: text(),
    /** Jahr des Umsatzes */
    year: integer(),
    revenueCents: bigint({ mode: 'number' }),
    currency: text().notNull().default('EUR'),
    /** Anteil des Kunden am eigenen Umsatz der Produktlinie in Prozent */
    sharePercent: smallint(),
    updatedBy: text().notNull(),
    updatedByName: text().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('customer_rating_klasse', sql`${table.rating} in ('A', 'B', 'C')`),
    check(
      'customer_rating_produktlinie',
      sql`${table.productLine} is null or length(trim(${table.productLine})) between 1 and 100`,
    ),
    check(
      'customer_rating_jahr',
      sql`${table.year} is null or ${table.year} between 2000 and 2100`,
    ),
    check(
      'customer_rating_umsatz',
      sql`${table.revenueCents} is null or (${table.revenueCents} >= 0 and ${table.year} is not null)`,
    ),
    check('customer_rating_waehrung_iso', sql`${table.currency} ~ '^[A-Z]{3}$'`),
    check(
      'customer_rating_anteil',
      sql`${table.sharePercent} is null or ${table.sharePercent} between 0 and 100`,
    ),
    index('customer_rating_relationship').on(table.relationshipId, table.updatedAt),
  ],
);

/**
 * LP-01 (K5-b.1, E-K5-9): Notizen des Lieferanten zu einem Kunden, etwa „Mehr als 1,5 % nur mit
 * Mengenzusage 2028“. Lieferantenprivat; die Notizen des Käufers (`note`) gehören seiner
 * Organisation und kennen die Grenze je Kunde nicht. Ein Zusatz nennt, wofür die Notiz gilt
 * („für das Angebot bis 19.12.“).
 */
export const supplierNote = pgTable(
  'supplier_note',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    authorUserId: text().notNull(),
    authorName: text().notNull(),
    text: text().notNull(),
    context: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('supplier_note_text', sql`length(trim(${table.text})) between 1 and 2000`),
    check(
      'supplier_note_zusatz',
      sql`${table.context} is null or length(trim(${table.context})) between 1 and 200`,
    ),
    index('supplier_note_relationship').on(table.relationshipId, table.createdAt),
  ],
);
