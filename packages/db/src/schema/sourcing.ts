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
import { relationship } from './relationship.js';
import { strategyVersion } from './strategy.js';

// VG-01 Vergabe (K8-d, E-K8-18 bis E-K8-20). Vergabe und Vergabeentscheidung liegen beim Käufer
// (org_private): Shortlist, Wege der Aufteilung, Soll-Bezug und Optionen sieht kein Bieter. Anfrage
// und Angebot liegen geteilt in der Akte des jeweiligen Bieters (T8-07); eine Anfrage ist als
// Entwurf intern und wird erst mit dem Senden geteilt. Keine Fremdschlüssel von geteilten auf
// private Tabellen: die Anfrage nennt ihre Vergabe nur über `event_ref`.

export const sourcingStates = [
  'vorbereiten',
  'anfragen',
  'angebote',
  'verhandeln',
  'vergeben',
  'abgeschlossen',
] as const;

export const sourcingEvent = pgTable(
  'sourcing_event',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    materialGroupId: uuid()
      .notNull()
      .references(() => materialGroup.id, { onDelete: 'cascade' }),
    /** Freigegebene Strategie, aus deren Teil 4 die Vergabe stammt */
    versionId: uuid().references(() => strategyVersion.id, { onDelete: 'set null' }),
    hypothesisId: uuid().references(() => hypothesis.id, { onDelete: 'set null' }),
    title: text().notNull(),
    /** Teilefamilie der Soll-Kosten (WZ-01), z. B. „mehrlagen“ */
    family: text().notNull(),
    volumeCents: bigint({ mode: 'number' }).notNull(),
    currency: text().notNull().default('EUR'),
    startsOn: date({ mode: 'string' }).notNull(),
    /** Kriterien mit Gewichten nach `sourcingCriterionSchema` */
    criteria: jsonb().notNull(),
    /** Pflichtbedingungen für alle Bieter */
    mandatory: jsonb().notNull(),
    /** Shortlist nach `shortlistEntrySchema` mit Begründung je Lieferant */
    shortlist: jsonb().notNull(),
    /** Wege der Aufteilung nach `sourcingPathSchema`, sobald die Angebote da sind (E-K8-18) */
    paths: jsonb().notNull().default(sql`'[]'::jsonb`),
    state: text({ enum: sourcingStates }).notNull().default('vorbereiten'),
    ownerUserId: text().references(() => appUser.id),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check(
      'sourcing_event_state',
      sql`${table.state} in ('vorbereiten', 'anfragen', 'angebote', 'verhandeln', 'vergeben', 'abgeschlossen')`,
    ),
    check('sourcing_event_title', sql`length(trim(${table.title})) between 1 and 200`),
    check('sourcing_event_volume', sql`${table.volumeCents} > 0`),
    index('sourcing_event_group').on(table.materialGroupId, table.createdAt),
  ],
);

export const sourcingInviteStates = ['entwurf', 'gesendet'] as const;

/** Anfrage je Bieter in seiner Akte; als Entwurf intern, gesendet geteilt */
export const sourcingInvite = pgTable(
  'sourcing_invite',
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
      .default('internal'),
    /** Vergabe beim Käufer (kein Fremdschlüssel auf die private Tabelle) */
    eventRef: uuid().notNull(),
    title: text().notNull(),
    /** Was der Bieter sieht: Bedarf, Familie, Einheit, Start, Pflichtbedingungen */
    body: jsonb().notNull(),
    dueOn: date({ mode: 'string' }),
    state: text({ enum: sourcingInviteStates }).notNull().default('entwurf'),
    /** AU-01: Kennzeichnung beim Senden, z. B. „mit_reziproq“ */
    authorKind: text(),
    sentBy: text(),
    sentByName: text(),
    sentAt: timestamp({ withTimezone: true }),
    /** E-K8-20: Zuschlag oder Absage, erst mit dem Senden durch einen Menschen */
    outcome: text({ enum: ['zuschlag', 'absage'] }),
    outcomeText: text(),
    outcomeSentBy: text(),
    outcomeSentAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('sourcing_invite_state', sql`${table.state} in ('entwurf', 'gesendet')`),
    // Ein Entwurf ist nie geteilt; was gesendet ist, ist geteilt
    check(
      'sourcing_invite_entwurf_intern',
      sql`(${table.state} = 'entwurf') = (${table.visibility} = 'internal')`,
    ),
    check(
      'sourcing_invite_outcome',
      sql`${table.outcome} is null or (${table.outcome} in ('zuschlag', 'absage') and ${table.state} = 'gesendet')`,
    ),
    unique('sourcing_invite_once').on(table.eventRef, table.relationshipId),
    index('sourcing_invite_relationship').on(table.relationshipId, table.createdAt),
  ],
);

/** Angebot des Bieters in seiner Akte, je Fassung (strukturiert nach `offerBodySchema`) */
export const sourcingOffer = pgTable(
  'sourcing_offer',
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
    version: integer().notNull().default(1),
    body: jsonb().notNull(),
    receivedOn: date({ mode: 'string' }).notNull(),
    /** Bindend ist nur das Angebot, das ein Mensch beim Lieferanten bestätigt (K8-e, T8-09) */
    confirmedBy: text(),
    confirmedAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('sourcing_offer_version', sql`${table.version} > 0`),
    unique('sourcing_offer_invite_version').on(table.inviteId, table.version),
    index('sourcing_offer_relationship').on(table.relationshipId, table.createdAt),
  ],
);

/** Vergabe durch den Lead mit Token (E-K8-3, E-K8-20): Option, Aufteilung, Zahlen, Folgen */
export const sourcingAward = pgTable(
  'sourcing_award',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    sourcingEventId: uuid()
      .notNull()
      .references(() => sourcingEvent.id, { onDelete: 'cascade' }),
    optionCode: text().notNull(),
    allocation: jsonb().notNull(),
    ebitYearCents: bigint({ mode: 'number' }).notNull(),
    /** Abstand zu Soll im Los in Zehntelprozent */
    gapToShouldPermille: integer().notNull(),
    /** Zuschläge und Absagen je Akte: Entwurf, bis der Commodity Manager sie mit Token sendet */
    notices: jsonb().notNull().default(sql`'[]'::jsonb`),
    decidedBy: text()
      .notNull()
      .references(() => appUser.id),
    decidedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    unique('sourcing_award_once').on(table.sourcingEventId),
    check('sourcing_award_option', sql`${table.optionCode} ~ '^[A-Z]$'`),
  ],
);
