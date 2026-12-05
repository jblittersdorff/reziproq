import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { appUser } from './app-user.js';
import { workerLevels } from './focus.js';
import { organization } from './organization.js';

/** Fälle je Entwurfsart, z. B. Empfang bestätigen 24 von 24 */
export interface AutonomyBreakdownJson {
  kind: string;
  decided: number;
  unchanged: number;
}

export const autonomyOfferDecisions = ['offen', 'angenommen', 'nicht_jetzt'] as const;

/**
 * AU-01 KN-14 (K5-f.1, E-K5-25): Angebot verdienter Autonomie für eine Person und Aufgabe. Entsteht
 * nur ab 40 Fällen, 95 % unverändert und bestandenem Goldset; annehmen tut ein Mensch. Nur die
 * Person selbst sieht ihre Angebote (Policy wie worker_setting). Ein Rücksetzen (reset_at) lässt die
 * Zählung für ein neues Angebot dort neu beginnen.
 */
export const autonomyOffer = pgTable(
  'autonomy_offer',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text()
      .notNull()
      .references(() => appUser.id, { onDelete: 'cascade' }),
    agentKey: text().notNull(),
    fromLevel: text({ enum: workerLevels }).notNull(),
    toLevel: text({ enum: workerLevels }).notNull(),
    totalN: integer().notNull(),
    acceptedN: integer().notNull(),
    breakdown: jsonb().$type<AutonomyBreakdownJson[]>().notNull().default(sql`'[]'::jsonb`),
    goldsetPassed: integer().notNull(),
    goldsetTotal: integer().notNull(),
    goldsetAt: timestamp({ withTimezone: true }).notNull(),
    /** Beginn der Zählung: acht Wochen zurück oder das letzte Rücksetzen */
    since: date().notNull(),
    offeredAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    decision: text({ enum: autonomyOfferDecisions }).notNull().default('offen'),
    decidedAt: timestamp({ withTimezone: true }),
    /** „Nicht jetzt“: frühestens dann ein neues Angebot */
    deferUntil: timestamp({ withTimezone: true }),
    /** Zurückgenommene oder korrigierte Antwort setzt die Stufe zurück (AU-01 Regel 5) */
    resetAt: timestamp({ withTimezone: true }),
    resetReason: text(),
    resetRunId: uuid(),
  },
  (table) => [
    check(
      'autonomy_offer_levels',
      sql`${table.fromLevel} in ('suggest', 'prepare', 'do') and ${table.toLevel} in ('suggest', 'prepare', 'do')`,
    ),
    check(
      'autonomy_offer_decision',
      sql`${table.decision} in ('offen', 'angenommen', 'nicht_jetzt')`,
    ),
    check(
      'autonomy_offer_counts',
      sql`${table.acceptedN} between 0 and ${table.totalN} and ${table.goldsetPassed} between 0 and ${table.goldsetTotal}`,
    ),
    index('autonomy_offer_person').on(table.orgId, table.userId, table.agentKey, table.offeredAt),
    // Höchstens ein offenes Angebot je Person und Aufgabe, auch wenn zwei Abfragen gleichzeitig rechnen
    uniqueIndex('autonomy_offer_open_once')
      .on(table.orgId, table.userId, table.agentKey)
      .where(sql`decision = 'offen'`),
  ],
);
