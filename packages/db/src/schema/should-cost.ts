import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { materialGroup } from './master-data.js';
import { organization } from './organization.js';
import { relationship } from './relationship.js';

// WZ-01 (K8-b.1, E-K8-12): Kostenmodell je Teilefamilie, Ist je Lieferant und die Läufe der
// Wert-Engine. Alles org_private beim Käufer (in WZ-01 `buyer_private`): Soll-Kosten, Abstände und
// Treiber erscheinen nie beim Lieferanten (T8-06).

export const costFamily = pgTable(
  'cost_family',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    /** z. B. `mehrlagen` */
    key: text().notNull(),
    name: text().notNull(),
    /** z. B. „4 bis 8 Lagen, FR4“ */
    description: text().notNull(),
    /** Teile der Familie und Teile im Teilestamm der Warengruppe */
    parts: integer().notNull(),
    partsTotal: integer().notNull(),
    currency: text().notNull().default('EUR'),
    /** Kostenmodell nach `costFamilyModelSchema` (packages/shared/src/should-cost.ts) */
    model: jsonb().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('cost_family_parts', sql`${table.parts} >= 0 and ${table.partsTotal} >= ${table.parts}`),
    unique('cost_family_key').on(table.materialGroupId, table.key),
  ],
);

export const costPrice = pgTable(
  'cost_price',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    familyId: uuid()
      .notNull()
      .references(() => costFamily.id, { onDelete: 'cascade' }),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id, { onDelete: 'cascade' }),
    /** Stand der Bestellungen (12 Monate bis hierher) */
    measuredOn: date().notNull(),
    /** Ist-Preis je Einheit in Cent */
    unitCents: integer().notNull(),
    /** Volumen der Familie beim Lieferanten in Cent (12 Monate) */
    volumeCents: bigint({ mode: 'number' }).notNull(),
    /** Ausschuss aus Reklamationen und Wareneingang in Prozent */
    scrapPercent: numeric({ mode: 'number' }),
    /** Cent je Einheit je Block, soweit aus Angeboten bekannt */
    breakdown: jsonb().notNull().default(sql`'{}'::jsonb`),
    source: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('cost_price_amounts', sql`${table.unitCents} > 0 and ${table.volumeCents} >= 0`),
    unique('cost_price_once').on(table.familyId, table.relationshipId, table.measuredOn),
  ],
);

export const shouldCostModel = pgTable(
  'should_cost_model',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    familyId: uuid()
      .notNull()
      .references(() => costFamily.id, { onDelete: 'cascade' }),
    version: integer().notNull(),
    builtAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    shouldCents: integer().notNull(),
    /** Material, Prozess, Gemeinkosten, Marge: Cent, Anteil, Quellen, Sicherheit */
    blocks: jsonb().notNull(),
    lines: jsonb().notNull(),
    sources: jsonb().notNull(),
    certainty: text({ enum: ['hoch', 'mittel', 'niedrig'] }).notNull(),
    weightedGapPercent: numeric({ mode: 'number' }),
    skipped: jsonb().notNull().default(sql`'[]'::jsonb`),
  },
  (table) => [
    check('should_cost_model_certainty', sql`${table.certainty} in ('hoch', 'mittel', 'niedrig')`),
    unique('should_cost_model_version').on(table.familyId, table.version),
    index('should_cost_model_latest').on(table.familyId, table.builtAt),
  ],
);

export const shouldCostLine = pgTable(
  'should_cost_line',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    modelId: uuid()
      .notNull()
      .references(() => shouldCostModel.id, { onDelete: 'cascade' }),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id, { onDelete: 'cascade' }),
    shouldCents: integer().notNull(),
    actualCents: integer().notNull(),
    gapPercent: numeric({ mode: 'number' }).notNull(),
    volumeCents: bigint({ mode: 'number' }).notNull(),
    drivers: jsonb().notNull(),
    certainty: text({ enum: ['hoch', 'mittel', 'niedrig'] }).notNull(),
  },
  (table) => [
    check('should_cost_line_certainty', sql`${table.certainty} in ('hoch', 'mittel', 'niedrig')`),
    unique('should_cost_line_once').on(table.modelId, table.relationshipId),
  ],
);
