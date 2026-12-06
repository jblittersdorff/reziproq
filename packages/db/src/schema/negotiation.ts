import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { organization } from './organization.js';
import { relationship } from './relationship.js';
import { sourcingEvent, sourcingInvite } from './sourcing.js';

// VG-01 Verhandlung der Agenten (K8-e, E-K8-21, E-K8-22). Der Rahmen je Bieter ist käuferprivat,
// die Runden liegen geteilt in der Akte des Bieters (je Runde gekennzeichnet), Zulassung und
// Untergrenze des Lieferanten sind lieferantenprivat. Je Anfrage ein Rahmen und eine Einstellung,
// je Runde und Seite ein Eintrag; das hält der Dienst.

export const negotiationFrameStatuses = ['entwurf', 'freigegeben', 'gestoppt', 'beendet'] as const;

export const negotiationFrame = pgTable(
  'negotiation_frame',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    sourcingEventId: uuid()
      .notNull()
      .references(() => sourcingEvent.id, { onDelete: 'cascade' }),
    inviteId: uuid()
      .notNull()
      .references(() => sourcingInvite.id, { onDelete: 'cascade' }),
    /** Rahmen nach `negotiationFrameSchema`: Ziel, Argumente, Grenzen, Programm */
    body: jsonb().notNull(),
    status: text({ enum: negotiationFrameStatuses }).notNull().default('entwurf'),
    releasedBy: text(),
    releasedByName: text(),
    releasedAt: timestamp({ withTimezone: true }),
    /** Bis zu dieser Runde hat ein Mensch nach einer Runde ohne Bewegung weitergegeben */
    releasedRounds: integer().notNull().default(0),
    stoppedBy: text(),
    stoppedAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'negotiation_frame_status',
      sql`${table.status} in ('entwurf', 'freigegeben', 'gestoppt', 'beendet')`,
    ),
    index('negotiation_frame_invite').on(table.inviteId),
  ],
);

/** Runde in der Akte des Bieters; ein Entwurf für einen Menschen beim Lieferanten ist intern */
export const negotiationRound = pgTable(
  'negotiation_round',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    ownerOrgId: uuid()
      .notNull()
      .references(() => organization.id),
    visibility: text({ enum: ['internal', 'shared'] })
      .notNull()
      .default('shared'),
    inviteId: uuid()
      .notNull()
      .references(() => sourcingInvite.id, { onDelete: 'cascade' }),
    roundNo: integer().notNull(),
    side: text({ enum: ['buyer', 'supplier'] }).notNull(),
    /** Zahlen der Runde nach `roundProposalSchema`, gesetzt vom Code */
    proposal: jsonb().notNull(),
    text: text().notNull(),
    /** AU-01: Kennzeichnung „Reziproq für <Organisation>“ oder ein Mensch */
    authorKind: text({ enum: ['reziproq', 'mit_reziproq', 'mensch'] })
      .notNull()
      .default('reziproq'),
    authorOrg: text().notNull(),
    state: text({ enum: ['entwurf', 'gesendet'] })
      .notNull()
      .default('gesendet'),
    sentBy: text(),
    sentAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('negotiation_round_no', sql`${table.roundNo} between 1 and 3`),
    check('negotiation_round_side', sql`${table.side} in ('buyer', 'supplier')`),
    check('negotiation_round_state', sql`${table.state} in ('entwurf', 'gesendet')`),
    check(
      'negotiation_round_author',
      sql`${table.authorKind} in ('reziproq', 'mit_reziproq', 'mensch')`,
    ),
    // Ein Entwurf ist nie geteilt; was gesendet ist, ist geteilt
    check(
      'negotiation_round_entwurf_intern',
      sql`(${table.state} = 'entwurf') = (${table.visibility} = 'internal')`,
    ),
    index('negotiation_round_invite').on(table.inviteId, table.roundNo),
  ],
);

/** Zulassung, Untergrenze und Kalkulation des Lieferanten je Anfrage (E-K8-6, E-K8-22) */
export const supplierNegotiationSetting = pgTable(
  'supplier_negotiation_setting',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    inviteId: uuid()
      .notNull()
      .references(() => sourcingInvite.id, { onDelete: 'cascade' }),
    allowed: boolean().notNull().default(false),
    /** Untergrenze gegen heute in Prozent, z. B. −4,5 */
    floorPercent: numeric({ mode: 'number' }),
    minVolumeCents: bigint({ mode: 'number' }),
    note: text(),
    setBy: text().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [index('supplier_negotiation_setting_invite').on(table.inviteId)],
);
