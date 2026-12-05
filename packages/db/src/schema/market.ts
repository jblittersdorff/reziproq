import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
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
import { strategyVersion } from './strategy.js';

// MS-01 (K6-e, E-K6-16 ff.): Marktsignale. Alles org_private in der Organisation des Käufers:
// Lieferanten sehen weder Quellen noch Reihen, Angaben zu Verträgen oder Signale (T6-20). Ein Signal
// rechnet nur mit Daten der eigenen Organisation (T6-MS3).

export const marketSourceKinds = ['index', 'statistik', 'vertrag', 'demo'] as const;
/** Nutzungsrecht: frei nutzbar, eigene Daten des Kunden, lizenzpflichtig (E-K6-5) */
export const marketSourceLicenses = ['frei', 'eigene', 'lizenzpflichtig'] as const;
/** Was der Vertrag mit einer Beziehung zum Index sagt (E-K6-16) */
export const marketTermKinds = ['klausel', 'keine', 'festpreis', 'beobachten'] as const;
export const marketSignalKinds = ['rohstoff', 'vorlauf', 'kapazitaet'] as const;
export const marketSignalStates = ['neu', 'uebernommen', 'verworfen'] as const;

const orgId = () =>
  uuid()
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' });

/** Quelle mit Nutzungsrecht, Rhythmus und zuständiger Person (MS-01 Quellen) */
export const marketSource = pgTable(
  'market_source',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: orgId(),
    name: text().notNull(),
    kind: text({ enum: marketSourceKinds }).notNull(),
    /** Stoff oder Größe der Reihe, z. B. „Kupfer“ */
    material: text().notNull(),
    license: text({ enum: marketSourceLicenses }).notNull(),
    licensed: boolean().notNull().default(false),
    schedule: text().notNull().default('täglich 06:00'),
    ownerUserId: text().references(() => appUser.id),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('market_source_kind', sql`${table.kind} in ('index', 'statistik', 'vertrag', 'demo')`),
    check('market_source_license', sql`${table.license} in ('frei', 'eigene', 'lizenzpflichtig')`),
    unique('market_source_name').on(table.orgId, table.name),
  ],
);

/** Monatswerte einer Reihe; period ist der Erste des Monats */
export const marketSeriesPoint = pgTable(
  'market_series_point',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: orgId(),
    sourceId: uuid()
      .notNull()
      .references(() => marketSource.id, { onDelete: 'cascade' }),
    period: date().notNull(),
    value: numeric({ precision: 14, scale: 4, mode: 'number' }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('market_series_point_month', sql`extract(day from ${table.period}) = 1`),
    check('market_series_point_value', sql`${table.value} > 0`),
    unique('market_series_point_once').on(table.sourceId, table.period),
  ],
);

/** Kostenstruktur je Warengruppe und Quelle: Anteil an den Kosten, Basismonat, Schwelle */
export const marketExposure = pgTable(
  'market_exposure',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: orgId(),
    sourceId: uuid()
      .notNull()
      .references(() => marketSource.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    costSharePercent: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull(),
    basePeriod: date().notNull(),
    thresholdPercent: numeric({ precision: 6, scale: 2, mode: 'number' }).notNull().default(5),
    /** Satz zur Kostenstruktur, z. B. „Kupfer macht rund 12 % der Kosten einer Leiterplatte aus“ */
    note: text().notNull(),
    sourceLabel: text().notNull().default('Kostenstruktur'),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'market_exposure_share',
      sql`${table.costSharePercent} > 0 and ${table.costSharePercent} <= 100`,
    ),
    check('market_exposure_threshold', sql`${table.thresholdPercent} > 0`),
    check('market_exposure_month', sql`extract(day from ${table.basePeriod}) = 1`),
    unique('market_exposure_once').on(table.sourceId, table.materialGroupId),
  ],
);

/**
 * Was der Vertrag mit einer Beziehung zum Index sagt (eigene Verträge, MS-01 Quellen): Klausel mit
 * Basis und Schwelle, keine Klausel, Festpreis bis, beobachten. Volumen im Jahr, das dem Index folgt.
 */
export const marketTerm = pgTable(
  'market_term',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: orgId(),
    sourceId: uuid()
      .notNull()
      .references(() => marketSource.id, { onDelete: 'cascade' }),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id, { onDelete: 'cascade' }),
    kind: text({ enum: marketTermKinds }).notNull(),
    basePeriod: date(),
    thresholdPercent: numeric({ precision: 6, scale: 2, mode: 'number' }),
    /** Klausel: wirkt ab (erster Monat) */
    startsOn: date(),
    fixedUntil: date(),
    volumeCents: bigint({ mode: 'number' }),
    /** z. B. „Kupferklausel kommt bis 19.12.“ oder „läuft aus, finanziell kritisch“ */
    note: text(),
    /** Woher die Angabe stammt, z. B. „Zusage aus dem JBP“ */
    sourceLabel: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'market_term_kind',
      sql`${table.kind} in ('klausel', 'keine', 'festpreis', 'beobachten')`,
    ),
    check(
      'market_term_clause',
      sql`${table.kind} <> 'klausel' or (${table.basePeriod} is not null and ${table.thresholdPercent} is not null)`,
    ),
    check(
      'market_term_fixed',
      sql`${table.kind} <> 'festpreis' or ${table.fixedUntil} is not null`,
    ),
    check('market_term_volume', sql`${table.volumeCents} is null or ${table.volumeCents} >= 0`),
    unique('market_term_once').on(table.sourceId, table.relationshipId),
  ],
);

/**
 * Signal je Quelle, Warengruppe und Monat (E-K6-16): Wirkung je Beziehung mit Rechenweg und die
 * Vorschläge (Hinweis in der Akte, Entwürfe für die Strategie). Ändert nie Plan, Mandat oder Deal
 * (T6-MS1, E-K6-4); übernommen schreibt es in die offene Version (applied_version_id).
 */
export const marketSignal = pgTable(
  'market_signal',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: orgId(),
    sourceId: uuid().references(() => marketSource.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    kind: text({ enum: marketSignalKinds }).notNull(),
    title: text().notNull(),
    /** Kurzzeile für Listen, z. B. „knapp bis März“ */
    detail: text(),
    changePercent: numeric({ precision: 8, scale: 2, mode: 'number' }),
    basePeriod: date(),
    period: date(),
    detectedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    sentence: text(),
    sources: jsonb().notNull(),
    effects: jsonb().notNull().default(sql`'[]'::jsonb`),
    proposals: jsonb().notNull().default(sql`'[]'::jsonb`),
    state: text({ enum: marketSignalStates }).notNull().default('neu'),
    decidedBy: text().references(() => appUser.id),
    decidedAt: timestamp({ withTimezone: true }),
    declineReason: text(),
    appliedVersionId: uuid().references(() => strategyVersion.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('market_signal_kind', sql`${table.kind} in ('rohstoff', 'vorlauf', 'kapazitaet')`),
    check('market_signal_state', sql`${table.state} in ('neu', 'uebernommen', 'verworfen')`),
    check('market_signal_sources', sql`jsonb_array_length(${table.sources}) > 0`),
    check(
      'market_signal_decline',
      sql`${table.state} <> 'verworfen' or length(trim(coalesce(${table.declineReason}, ''))) > 0`,
    ),
    unique('market_signal_once').on(table.sourceId, table.materialGroupId, table.period),
    index('market_signal_group').on(table.materialGroupId, table.detectedAt),
  ],
);
