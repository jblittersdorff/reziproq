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
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { appUser } from './app-user.js';
import { hypothesis } from './hypothesis.js';
import { materialGroup } from './master-data.js';
import { organization } from './organization.js';
import { strategyVersion } from './strategy.js';

// SZ-01 (K8-c.1, E-K8-14 bis E-K8-16): Modell der Anteile je Warengruppe und Jahr, Läufe des
// Anteile-Rechners und Entscheidungen des Leads. Alles org_private beim Käufer (`buyer_private`):
// kein Lieferant sieht Anteile, Optionen oder Kosten.

export const shareModel = pgTable(
  'share_model',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    year: integer().notNull(),
    demandCents: bigint({ mode: 'number' }).notNull(),
    currency: text().notNull().default('EUR'),
    /** Lieferanten mit Schlüssel, Namen und Beziehung */
    suppliers: jsonb().notNull(),
    /** Lösungswege nach `scenarioPathSchema` (packages/shared/src/share-scenarios.ts) */
    paths: jsonb().notNull(),
    /** Belastungsprobe je Weg: Ereignis und Wirkung */
    stress: jsonb().notNull().default(sql`'[]'::jsonb`),
    sources: jsonb().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [unique('share_model_year').on(table.materialGroupId, table.year)],
);

export const scenarioRun = pgTable(
  'scenario_run',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    modelId: uuid()
      .notNull()
      .references(() => shareModel.id, { onDelete: 'cascade' }),
    versionId: uuid().references(() => strategyVersion.id, { onDelete: 'set null' }),
    /** Anlass: gefährdete Hypothese (WT-01) */
    triggerHypothesisId: uuid().references(() => hypothesis.id, { onDelete: 'set null' }),
    inputs: jsonb().notNull(),
    rules: jsonb().notNull(),
    combinations: integer().notNull(),
    valid: integer().notNull(),
    options: jsonb().notNull(),
    runAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [index('scenario_run_group').on(table.materialGroupId, table.runAt)],
);

export const shareDecision = pgTable(
  'share_decision',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    scenarioRunId: uuid()
      .notNull()
      .references(() => scenarioRun.id, { onDelete: 'cascade' }),
    triggerHypothesisId: uuid().references(() => hypothesis.id, { onDelete: 'set null' }),
    optionCode: text().notNull(),
    shares: jsonb().notNull(),
    validUntil: date(),
    decidedBy: text()
      .notNull()
      .references(() => appUser.id),
    decidedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    /** Entwürfe der Weitergabe mit Zuständigen (SZ-01 Weitergabe) */
    cascade: jsonb().notNull().default(sql`'[]'::jsonb`),
  },
  (table) => [
    check('share_decision_option', sql`${table.optionCode} ~ '^[A-Z]$'`),
    unique('share_decision_once').on(table.scenarioRunId),
  ],
);
