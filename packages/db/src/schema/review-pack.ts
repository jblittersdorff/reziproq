import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { appUser } from './app-user.js';
import { materialGroup } from './master-data.js';
import { organization } from './organization.js';
import { strategyVersion } from './strategy.js';

// RV-01 Review nach Ausnahme (K8-f, E-K8-7, E-K8-23): Vorlage des Reviews einer Warengruppe, nur
// beim Käufer (org_private). Je Warengruppe und Reviewtag eine Vorlage; Inhalt und Fakten hält
// Reziproq beim Entwurf fest, gesendet und beschlossen wird nur durch den Lead.

export const reviewPackStates = ['entwurf', 'gesendet', 'beschlossen'] as const;

export const reviewPack = pgTable(
  'review_pack',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    /** Geltende Strategie, deren Review vorbereitet wird */
    versionId: uuid().references(() => strategyVersion.id, { onDelete: 'set null' }),
    /** Entwurf der nächsten Version, wenn es einen gibt */
    nextVersionId: uuid().references(() => strategyVersion.id, { onDelete: 'set null' }),
    reviewOn: date({ mode: 'string' }).notNull(),
    draftAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    /** Inhalt nach `reviewPackContentSchema`: Kernaussage, Pipeline, Entscheidungen, Kenntnis */
    content: jsonb().notNull(),
    /** Jede Zahl der Vorlage mit Herkunft (T8-RV1) */
    facts: jsonb().notNull(),
    state: text({ enum: reviewPackStates }).notNull().default('entwurf'),
    sentBy: text().references(() => appUser.id),
    sentAt: timestamp({ withTimezone: true }),
    recordedBy: text().references(() => appUser.id),
    recordedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    check('review_pack_state', sql`${table.state} in ('entwurf', 'gesendet', 'beschlossen')`),
    unique('review_pack_once').on(table.materialGroupId, table.reviewOn),
    index('review_pack_group').on(table.materialGroupId, table.reviewOn),
  ],
);
