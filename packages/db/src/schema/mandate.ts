import { sql } from 'drizzle-orm';
import {
  check,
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
import { relationship } from './relationship.js';
import { shareDecision } from './share.js';
import { strategyVersion } from './strategy.js';

export const mandateStatuses = ['draft', 'confirmed', 'superseded', 'discarded'] as const;

/**
 * Mandat je Beziehung (MD-01, K2-g, E-K2-51 bis E-K2-54), nur für den Käufer (buyer_private). Jede
 * Fassung ist eine Zeile mit eigener Version; es gilt die bestätigte, höchstens ein Entwurf liegt
 * daneben. Abweichung von MD-01 (mandate plus mandate_version): eine Tabelle mit Versionen, die
 * Historie für MV-01 ist damit schon da. Ziel, Grenzen, Obergrenzen der Stufen und Quellen als JSON
 * nach den Schemas in packages/shared/src/mandate.ts.
 */
export const mandate = pgTable(
  'mandate',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    version: integer().notNull(),
    status: text({ enum: mandateStatuses }).notNull().default('draft'),
    goals: jsonb().notNull().default(sql`'[]'::jsonb`),
    limits: jsonb().notNull().default(sql`'[]'::jsonb`),
    autonomyCaps: jsonb().notNull().default(sql`'{}'::jsonb`),
    sources: jsonb().notNull().default(sql`'[]'::jsonb`),
    sourcePlanId: uuid(),
    sourcePlanVersion: integer(),
    sourceRuleSetVersion: integer(),
    derivedAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    createdByName: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    confirmedBy: text(),
    confirmedByName: text(),
    confirmedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    check('mandate_version', sql`${table.version} > 0`),
    check(
      'mandate_status',
      sql`${table.status} in ('draft', 'confirmed', 'superseded', 'discarded')`,
    ),
    check(
      'mandate_confirmed',
      sql`(${table.status} in ('confirmed', 'superseded')) = (${table.confirmedAt} is not null)`,
    ),
    check('mandate_goals_list', sql`jsonb_typeof(${table.goals}) = 'array'`),
    check('mandate_limits_list', sql`jsonb_typeof(${table.limits}) = 'array'`),
    check('mandate_caps_object', sql`jsonb_typeof(${table.autonomyCaps}) = 'object'`),
    check('mandate_sources_list', sql`jsonb_typeof(${table.sources}) = 'array'`),
    unique('mandate_relationship_version').on(table.relationshipId, table.version),
    uniqueIndex('mandate_one_draft').on(table.relationshipId).where(sql`${table.status} = 'draft'`),
    uniqueIndex('mandate_one_confirmed')
      .on(table.relationshipId)
      .where(sql`${table.status} = 'confirmed'`),
    index('mandate_relationship').on(table.relationshipId),
  ],
);

export const mandateProposalStates = ['offen', 'uebernommen', 'teilweise', 'abgelehnt'] as const;

/**
 * MV-01 (K6-d, E-K6-14): Vorschlag für ein angepasstes Mandat nach der Freigabe einer Strategie, nur
 * für den Käufer (buyer_private). Je Punkt heute, Vorschlag, Grund, Status und Entscheidung
 * (`points`). Gültig wird er erst mit der Bestätigung der zuständigen Person, als neue
 * Mandatsversion (`new_mandate_id`).
 */
export const mandateProposal = pgTable(
  'mandate_proposal',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    /** Das geltende Mandat beim Vorschlag; ohne Mandat leer */
    mandateId: uuid().references(() => mandate.id),
    strategyVersionId: uuid()
      .notNull()
      .references(() => strategyVersion.id, { onDelete: 'cascade' }),
    points: jsonb().notNull(),
    ownerUserId: text()
      .notNull()
      .references(() => appUser.id),
    state: text({ enum: mandateProposalStates }).notNull().default('offen'),
    decidedBy: text().references(() => appUser.id),
    decidedAt: timestamp({ withTimezone: true }),
    declineReason: text(),
    newMandateId: uuid().references(() => mandate.id),
    /** SZ-01 (K8-c.3, E-K8-16): Vorschlag aus einer Entscheidung über Anteile (Weitergabe) */
    fromShareDecision: uuid().references(() => shareDecision.id, { onDelete: 'set null' }),
    remindedAt: timestamp({ withTimezone: true }),
    leadNotifiedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'mandate_proposal_state',
      sql`${table.state} in ('offen', 'uebernommen', 'teilweise', 'abgelehnt')`,
    ),
    check('mandate_proposal_points_list', sql`jsonb_typeof(${table.points}) = 'array'`),
    // Je Beziehung und Version ein Vorschlag aus der Freigabe; dazu je Entscheidung über Anteile einer
    unique('mandate_proposal_once')
      .on(table.relationshipId, table.strategyVersionId, table.fromShareDecision)
      .nullsNotDistinct(),
    index('mandate_proposal_owner').on(table.ownerUserId, table.state),
  ],
);
