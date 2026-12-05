import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { appUser } from './app-user.js';
import { initiative } from './initiative.js';
import { materialGroup } from './master-data.js';
import { organization } from './organization.js';

// ST-01 (K6-a, E-K6-7 ff.): Warengruppenstrategie als versioniertes Objekt in vier Teilen. Alles
// org_private in der Organisation des Käufers (in ST-01 `space = buyer_private`): Lieferanten sehen
// weder Strategie noch Warengruppe (T6-ST2). Jede Aussage hat mindestens eine Quelle (T6-19).

export const strategyVersionStatuses = [
  'entwurf',
  'vorgelegt',
  'freigegeben',
  'wiedervorlage',
  'abgeloest',
] as const;
export const strategyPartStates = ['entwurf', 'jetzt', 'bestaetigt'] as const;
export const strategyItemOrigins = ['human', 'reziproq', 'signal'] as const;
export const strategyItemStates = ['vorschlag', 'gewaehlt', 'bestaetigt', 'verworfen'] as const;
/** Ziel, Lageaussage, SWOT-Eintrag, Hebel, Map-Zeile, Initiative, Vergabe (ST-01) und Rahmen */
export const strategyItemKinds = [
  'team',
  'produktgruppe',
  'meilenstein',
  'ziel',
  'begruendung',
  'lage',
  'swot',
  'hebel',
  'map',
  'initiative',
  'vergabe',
  'mandat',
  'regel',
] as const;

export const strategyVersion = pgTable(
  'strategy_version',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    year: integer().notNull(),
    version: integer().notNull(),
    status: text({ enum: strategyVersionStatuses }).notNull().default('entwurf'),
    previousId: uuid(),
    /** E-K0-19: Freigabe geplant am */
    releasePlannedOn: date(),
    releasedBy: text().references(() => appUser.id),
    releasedAt: timestamp({ withTimezone: true }),
    releaseNote: text(),
    board: text(),
    conditions: jsonb(),
    resubmitOn: date(),
    /** Lauf: zuletzt fortgeschrieben (Reziproq) und was dabei geschah */
    continuedAt: timestamp({ withTimezone: true }),
    continuedNote: text(),
    /** Nächstes Review der geltenden Version (Termine der Warengruppe, K6-f) */
    reviewOn: date(),
    createdBy: text().references(() => appUser.id),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'strategy_version_status',
      sql`${table.status} in ('entwurf', 'vorgelegt', 'freigegeben', 'wiedervorlage', 'abgeloest')`,
    ),
    check('strategy_version_year', sql`${table.year} between 2000 and 2100`),
    check('strategy_version_number', sql`${table.version} >= 1`),
    unique('strategy_version_once').on(table.materialGroupId, table.year, table.version),
    // Je Warengruppe und Jahr höchstens eine geltende Version und ein offener Entwurf (E-K6-1)
    uniqueIndex('strategy_version_valid')
      .on(table.materialGroupId, table.year)
      .where(sql`status = 'freigegeben'`),
    uniqueIndex('strategy_version_open')
      .on(table.materialGroupId, table.year)
      .where(sql`status in ('entwurf', 'vorgelegt', 'wiedervorlage')`),
    index('strategy_version_org').on(table.orgId, table.materialGroupId),
  ],
);

export const strategyPart = pgTable(
  'strategy_part',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    versionId: uuid()
      .notNull()
      .references(() => strategyVersion.id, { onDelete: 'cascade' }),
    part: integer().notNull(),
    state: text({ enum: strategyPartStates }).notNull().default('entwurf'),
    confirmedBy: text().references(() => appUser.id),
    confirmedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    check('strategy_part_number', sql`${table.part} between 1 and 4`),
    check('strategy_part_state', sql`${table.state} in ('entwurf', 'jetzt', 'bestaetigt')`),
    check(
      'strategy_part_confirmed',
      sql`(${table.state} = 'bestaetigt') = (${table.confirmedAt} is not null)`,
    ),
    unique('strategy_part_once').on(table.versionId, table.part),
  ],
);

export const strategyItem = pgTable(
  'strategy_item',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    partId: uuid()
      .notNull()
      .references(() => strategyPart.id, { onDelete: 'cascade' }),
    kind: text({ enum: strategyItemKinds }).notNull(),
    /** Kürzel wie S1, W2, O1, T3 */
    code: text(),
    position: integer().notNull().default(0),
    /** Inhalt nach `strategyItemBodySchema` (packages/shared/src/strategy.ts) */
    body: jsonb().notNull(),
    origin: text({ enum: strategyItemOrigins }).notNull(),
    sources: jsonb().notNull(),
    state: text({ enum: strategyItemStates }).notNull(),
    changedSincePrevious: boolean().notNull().default(false),
    /** Was sich gegenüber der Vorversion geändert hat; leer heißt neu */
    changeNote: text(),
    initiativeId: uuid().references(() => initiative.id, { onDelete: 'set null' }),
    decidedBy: text().references(() => appUser.id),
    decidedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'strategy_item_kind',
      sql`${table.kind} in ('team', 'produktgruppe', 'meilenstein', 'ziel', 'begruendung', 'lage', 'swot', 'hebel', 'map', 'initiative', 'vergabe', 'mandat', 'regel')`,
    ),
    check('strategy_item_origin', sql`${table.origin} in ('human', 'reziproq', 'signal')`),
    check(
      'strategy_item_state',
      sql`${table.state} in ('vorschlag', 'gewaehlt', 'bestaetigt', 'verworfen')`,
    ),
    // T6-19: Jede Aussage hat mindestens eine Quelle
    check(
      'strategy_item_sources',
      sql`jsonb_typeof(${table.sources}) = 'array' and jsonb_array_length(${table.sources}) > 0`,
    ),
    index('strategy_item_part').on(table.partId, table.position),
  ],
);

export const strategySignoff = pgTable(
  'strategy_signoff',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    versionId: uuid()
      .notNull()
      .references(() => strategyVersion.id, { onDelete: 'cascade' }),
    userId: text()
      .notNull()
      .references(() => appUser.id),
    role: text().notNull(),
    signedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [unique('strategy_signoff_once').on(table.versionId, table.userId)],
);

/** Fragen an das Team (ST-01): „Weiß ich nicht“ setzt `unknown` und markiert die Stelle als offen */
export const teamQuestion = pgTable(
  'team_question',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    versionId: uuid()
      .notNull()
      .references(() => strategyVersion.id, { onDelete: 'cascade' }),
    itemId: uuid().references(() => strategyItem.id, { onDelete: 'set null' }),
    /** Wofür die Frage gestellt ist, wenn keine Aussage sie trägt (z. B. „den Vergabeplan“) */
    topic: text(),
    toUserId: text()
      .notNull()
      .references(() => appUser.id),
    question: text().notNull(),
    answer: text(),
    unknown: boolean().notNull().default(false),
    askedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    answeredBy: text().references(() => appUser.id),
    answeredAt: timestamp({ withTimezone: true }),
  },
  (table) => [index('team_question_version').on(table.versionId)],
);

/**
 * E-K0-18 (K6-f): EBIT-Ziel je Warengruppe und Jahr in Cent. Fehlt es, gilt die Summe der Ziele
 * ihrer Beziehungen. Nur in der Organisation des Käufers.
 */
export const materialGroupTarget = pgTable(
  'material_group_target',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    year: integer().notNull(),
    ebitTargetCents: bigint({ mode: 'number' }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('material_group_target_amount', sql`${table.ebitTargetCents} > 0`),
    check('material_group_target_year', sql`${table.year} between 2000 and 2100`),
    unique('material_group_target_once').on(table.materialGroupId, table.year),
  ],
);
