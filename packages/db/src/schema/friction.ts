import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { organization } from './organization.js';
import { relationship } from './relationship.js';

// WK-01 (K4-d.1, KN-16, E-K4-3): Reibung, also was die eigene Seite dem Lieferanten an Kosten
// verursacht (Eilabruf, Abrufänderung, Reklamation, Wartezeit). Immer eine Schätzung als Spanne und
// nur für die eigene Seite; der Lieferant sieht weder Ereignisse noch Spannen (E-K0-31).

/** WK-01 (K4-d.1): Ereignisarten der Reibung (KN-16) */
export const frictionKinds = ['eilabruf', 'abrufaenderung', 'reklamation', 'wartezeit'] as const;
/** Herkunft eines Ereignisses: ERP-Import, Verlauf, Feedback oder die Demo-Regie */
export const frictionSources = ['erp_import', 'verlauf', 'feedback', 'regie'] as const;

/**
 * WK-01, E-K4-3 (K4-d.1): Kostensatz je Ereignisart als Spanne, was ein Ereignis den Lieferanten
 * kostet. Startwerte aus Branchenwerten; ändern dürfen Lead und Admin, jede Änderung ist eine neue
 * Version (nur anfügen). Nur die eigene Organisation.
 */
export const frictionRate = pgTable(
  'friction_rate',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id),
    kind: text({ enum: frictionKinds }).notNull(),
    version: integer().notNull(),
    lowCents: bigint({ mode: 'number' }).notNull(),
    highCents: bigint({ mode: 'number' }).notNull(),
    currency: text().notNull().default('EUR'),
    /** Woher der Satz kommt, z. B. „Branchenwerte Eilfertigung Leiterplatten“ */
    source: text().notNull(),
    changedBy: text().notNull(),
    changedByName: text().notNull(),
    changedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    unique('friction_rate_je_version').on(table.orgId, table.kind, table.version),
    check(
      'friction_rate_art',
      sql`${table.kind} in ('eilabruf', 'abrufaenderung', 'reklamation', 'wartezeit')`,
    ),
    check(
      'friction_rate_spanne',
      sql`0 <= ${table.lowCents} and ${table.lowCents} <= ${table.highCents}`,
    ),
  ],
);

/**
 * WK-01 (K4-d.1): Ereignis der Reibung je Beziehung mit der Spanne, die es den Lieferanten kostet
 * (Schätzung aus dem Kostensatz der genannten Version). Käuferprivat: Der Lieferant sieht weder
 * Ereignisse noch Spannen (E-K0-31).
 */
export const frictionEvent = pgTable(
  'friction_event',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    kind: text({ enum: frictionKinds }).notNull(),
    occurredAt: timestamp({ withTimezone: true }).notNull(),
    source: text({ enum: frictionSources }).notNull(),
    /** Vorlauf in Tagen; ein Eilabruf hat weniger als 10 */
    leadDays: integer(),
    /** Bezug, z. B. „Baureihe X“ */
    reference: text(),
    rateVersion: integer().notNull(),
    lowCents: bigint({ mode: 'number' }).notNull(),
    highCents: bigint({ mode: 'number' }).notNull(),
    currency: text().notNull().default('EUR'),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    index('friction_event_beziehung').on(table.relationshipId, table.occurredAt),
    check(
      'friction_event_art',
      sql`${table.kind} in ('eilabruf', 'abrufaenderung', 'reklamation', 'wartezeit')`,
    ),
    check(
      'friction_event_quelle',
      sql`${table.source} in ('erp_import', 'verlauf', 'feedback', 'regie')`,
    ),
    check(
      'friction_event_eilabruf',
      sql`${table.kind} <> 'eilabruf' or (${table.leadDays} is not null and ${table.leadDays} < 10)`,
    ),
    check(
      'friction_event_spanne',
      sql`0 <= ${table.lowCents} and ${table.lowCents} <= ${table.highCents}`,
    ),
  ],
);
