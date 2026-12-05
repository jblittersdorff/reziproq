import { sql } from 'drizzle-orm';
import {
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
import { appUser } from './app-user.js';
import { materialGroup } from './master-data.js';
import { organization } from './organization.js';
import { relationship } from './relationship.js';
import { strategyItem, strategyVersion } from './strategy.js';

// WT-01 (K8-a, E-K8-8 ff.): Hypothesen der geltenden Strategie mit prüfbaren Annahmen, Prüfungen
// des Morgenlaufs, Verlauf der Sicherheit, Zielwächter und Messwerte der Kennzahlen. Alles
// org_private in der Organisation des Käufers (in WT-01 `buyer_private`): kein Lieferant sieht
// Hypothesen, Annahmen, Ziele oder die Pipeline (T8-14).

export const hypothesisCertainties = ['hoch', 'mittel', 'niedrig'] as const;
export const hypothesisStates = [
  'im_plan',
  'gefaehrdet',
  'bestaetigt',
  'offen',
  'verworfen',
] as const;
export const assumptionStates = ['im_plan', 'offen', 'verletzt'] as const;
export const certaintyChangeStatuses = ['wirksam', 'vorgeschlagen', 'verworfen'] as const;

export const hypothesis = pgTable(
  'hypothesis',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    versionId: uuid()
      .notNull()
      .references(() => strategyVersion.id, { onDelete: 'cascade' }),
    itemId: uuid().references(() => strategyItem.id, { onDelete: 'set null' }),
    /** H1, H2, … je Version */
    code: text().notNull(),
    claim: text().notNull(),
    /** Wirkung je Größe nach `hypothesisEffectSchema`, nie verrechnet */
    effects: jsonb().notNull(),
    certainty: text({ enum: hypothesisCertainties }).notNull(),
    state: text({ enum: hypothesisStates }).notNull().default('im_plan'),
    /** Reifegrad R1 bis R5 (E-K8-10): beschlossen ab R3 */
    maturity: integer().notNull().default(2),
    ownerUserId: text().references(() => appUser.id),
    breaksIf: text(),
    /** Ziele, Aussagen, Initiativen, Mandate und Vergaben, die daran hängen */
    links: jsonb().notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('hypothesis_certainty', sql`${table.certainty} in ('hoch', 'mittel', 'niedrig')`),
    check(
      'hypothesis_state',
      sql`${table.state} in ('im_plan', 'gefaehrdet', 'bestaetigt', 'offen', 'verworfen')`,
    ),
    check('hypothesis_maturity', sql`${table.maturity} between 1 and 5`),
    check('hypothesis_effects', sql`jsonb_typeof(${table.effects}) = 'array'`),
    unique('hypothesis_code').on(table.versionId, table.code),
    index('hypothesis_group').on(table.orgId, table.materialGroupId),
  ],
);

export const assumption = pgTable(
  'assumption',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    hypothesisId: uuid()
      .notNull()
      .references(() => hypothesis.id, { onDelete: 'cascade' }),
    /** A1, A2, … je Hypothese */
    code: text().notNull(),
    text: text().notNull(),
    /** Prüfregel nach `assumptionRuleSchema`: Quelle, Gegenstand, Vergleich, Wert */
    rule: jsonb().notNull(),
    dueOn: date().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('assumption_rule', sql`jsonb_typeof(${table.rule}) = 'object'`),
    unique('assumption_code').on(table.hypothesisId, table.code),
  ],
);

export const assumptionCheck = pgTable(
  'assumption_check',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    assumptionId: uuid()
      .notNull()
      .references(() => assumption.id, { onDelete: 'cascade' }),
    /** Lauf des Morgens (agent_run), sonst leer */
    runId: uuid(),
    checkedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    state: text({ enum: assumptionStates }).notNull(),
    /** Beleg: was Reziproq gesehen hat, mit Quelle */
    evidence: jsonb().notNull(),
  },
  (table) => [
    check('assumption_check_state', sql`${table.state} in ('im_plan', 'offen', 'verletzt')`),
    index('assumption_check_latest').on(table.assumptionId, table.checkedAt),
  ],
);

export const certaintyChange = pgTable(
  'certainty_change',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    hypothesisId: uuid()
      .notNull()
      .references(() => hypothesis.id, { onDelete: 'cascade' }),
    /** Leer bei der Freigabe (Wert des Teams) */
    fromLevel: text({ enum: hypothesisCertainties }),
    toLevel: text({ enum: hypothesisCertainties }).notNull(),
    reason: text().notNull(),
    /** Anheben ist nur ein Vorschlag, bis die verantwortliche Person bestätigt (T8-WT1) */
    status: text({ enum: certaintyChangeStatuses }).notNull().default('wirksam'),
    byRunId: uuid(),
    confirmedBy: text().references(() => appUser.id),
    changedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'certainty_change_levels',
      sql`${table.toLevel} in ('hoch', 'mittel', 'niedrig') and (${table.fromLevel} is null or ${table.fromLevel} in ('hoch', 'mittel', 'niedrig'))`,
    ),
    check(
      'certainty_change_status',
      sql`${table.status} in ('wirksam', 'vorgeschlagen', 'verworfen')`,
    ),
    index('certainty_change_hypothesis').on(table.hypothesisId, table.changedAt),
  ],
);

export const goalWatch = pgTable(
  'goal_watch',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    versionId: uuid()
      .notNull()
      .references(() => strategyVersion.id, { onDelete: 'cascade' }),
    itemId: uuid()
      .notNull()
      .references(() => strategyItem.id, { onDelete: 'cascade' }),
    checkedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    actual: numeric({ mode: 'number' }),
    planned: numeric({ mode: 'number' }),
    state: text({ enum: ['im_plan', 'gefaehrdet', 'offen'] }).notNull(),
    reason: text().notNull(),
  },
  (table) => [
    check('goal_watch_state', sql`${table.state} in ('im_plan', 'gefaehrdet', 'offen')`),
    index('goal_watch_latest').on(table.itemId, table.checkedAt),
  ],
);

/**
 * Messwerte einer Kennzahl (E-K8-9, E-K8-11): Wareneingang, ERP oder Demo-Daten, je Warengruppe und
 * optional je Beziehung. Quelle der Annahmen „Kennzahl“ und des Zielwächters.
 */
export const kpiReading = pgTable(
  'kpi_reading',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    materialGroupId: uuid().references(() => materialGroup.id, { onDelete: 'cascade' }),
    relationshipId: uuid().references(() => relationship.id, { onDelete: 'cascade' }),
    /** z. B. `ppm_vorserie`, `kapazitaet_bestaetigt` */
    key: text().notNull(),
    measuredOn: date().notNull(),
    value: numeric({ mode: 'number' }).notNull(),
    /** z. B. Anzahl Lieferungen */
    count: integer(),
    source: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [index('kpi_reading_key').on(table.orgId, table.key, table.measuredOn)],
);
