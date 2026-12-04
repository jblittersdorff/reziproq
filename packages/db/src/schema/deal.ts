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
  uuid,
} from 'drizzle-orm/pg-core';
import { mandate } from './mandate.js';
import { organization } from './organization.js';
import { relationship } from './relationship.js';

// DL-01 (K5-c.1, E-K5-14): Deal zwischen beiden Seiten einer Akte. Der Deal gehört der Seite, die
// ihn vorschlägt; jede Fassung gehört der Seite, die sie sendet. Beide sind geteilt (shared) und
// werden nie überschrieben; der Stand des Deals folgt aus der jüngsten Fassung (im Dienst). So
// braucht keine Seite Schreibrechte auf Zeilen der anderen. Mandat-Prüfung und Bewertung je Seite
// liegen privat und kommen mit K5-d.

const sharedColumns = () => ({
  relationshipId: uuid()
    .notNull()
    .references(() => relationship.id),
  ownerOrgId: uuid()
    .notNull()
    .references(() => organization.id),
  visibility: text({ enum: ['internal', 'shared'] })
    .notNull()
    .default('shared'),
});

export const deal = pgTable(
  'deal',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    title: text().notNull(),
    proposedBySide: text({ enum: ['buyer', 'supplier'] }).notNull(),
    answerDue: date(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('deal_titel', sql`length(trim(${table.title})) between 1 and 120`),
    check('deal_seite', sql`${table.proposedBySide} in ('buyer', 'supplier')`),
    index('deal_relationship').on(table.relationshipId, table.createdAt),
  ],
);

export const dealOfferKinds = [
  'vorschlag',
  'gegenvorschlag',
  'annahme_mit_bedingung',
  'annahme',
  'bestaetigung',
  'ablehnung',
  'zurueckgezogen',
] as const;

/** Bedingung einer Fassung (gleich mit DealTerm in packages/shared) */
export interface DealTermJson {
  side: 'buyer' | 'supplier';
  text: string;
  from: string | null;
}

export const dealOffer = pgTable(
  'deal_offer',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    dealId: uuid()
      .notNull()
      .references(() => deal.id),
    version: integer().notNull(),
    side: text({ enum: ['buyer', 'supplier'] }).notNull(),
    kind: text({ enum: dealOfferKinds }).notNull(),
    terms: jsonb().$type<DealTermJson[]>().notNull().default(sql`'[]'::jsonb`),
    reason: text(),
    valueCents: bigint({ mode: 'number' }),
    currency: text().notNull().default('EUR'),
    authorKind: text({ enum: ['mensch', 'mit_reziproq', 'reziproq'] }).notNull(),
    sentBy: text().notNull(),
    sentByName: text().notNull(),
    sentAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    // Freigaberegel des Lieferanten (E-K5-3, E-K5-7): ab dem Wert bestätigt eine zweite Person
    secondRequired: boolean().notNull().default(false),
    secondBy: text(),
    secondByName: text(),
    secondAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    unique('deal_offer_fassung').on(table.dealId, table.version),
    check(
      'deal_offer_art',
      sql`${table.kind} in ('vorschlag', 'gegenvorschlag', 'annahme_mit_bedingung', 'annahme', 'bestaetigung', 'ablehnung', 'zurueckgezogen')`,
    ),
    check('deal_offer_seite', sql`${table.side} in ('buyer', 'supplier')`),
    check(
      'deal_offer_kennzeichnung',
      sql`${table.authorKind} in ('mensch', 'mit_reziproq', 'reziproq')`,
    ),
    check('deal_offer_wert', sql`${table.valueCents} is null or ${table.valueCents} >= 0`),
    check('deal_offer_waehrung_iso', sql`${table.currency} ~ '^[A-Z]{3}$'`),
    check('deal_offer_bedingungen', sql`jsonb_typeof(${table.terms}) = 'array'`),
    index('deal_offer_deal').on(table.dealId, table.version),
  ],
);

/**
 * Freigaberegel des Lieferanten (LP-01, E-K5-3): Bindendes im Deal sendet eine Person mit Rolle
 * Sponsor oder ein Admin; ab dem Wert bestätigt eine zweite solche Person. Je Organisation, privat
 * (org_private).
 */
export const supplierApprovalRule = pgTable(
  'supplier_approval_rule',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id),
    secondPersonFromCents: bigint({ mode: 'number' }),
    currency: text().notNull().default('EUR'),
    updatedBy: text().notNull(),
    updatedByName: text().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    // Keine Eindeutigkeit je Organisation (die Tests der Datenebenen legen mehrere Zeilen an); der
    // Dienst liest die jüngste, wie beim Plan aus LIF-03
    index('supplier_approval_rule_org').on(table.orgId, table.updatedAt),
    check(
      'supplier_approval_rule_wert',
      sql`${table.secondPersonFromCents} is null or ${table.secondPersonFromCents} >= 0`,
    ),
    check('supplier_approval_rule_waehrung_iso', sql`${table.currency} ~ '^[A-Z]{3}$'`),
  ],
);

/**
 * Prüfung einer Fassung gegen das Mandat (DL-01 Ablauf 2, K5-d.1, E-K5-16): nur Käuferseite
 * (buyer_private), automatisch, sobald eine Fassung eintrifft. Nennt Mandat und Version; nach einer
 * Änderung des Mandats bleibt der Verweis (T5-DL4). Ergebnis je Grenze als JSON nach
 * `DealMandateResult` in packages/shared/src/deal-terms.ts.
 */
export const mandateCheck = pgTable(
  'mandate_check',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    dealId: uuid()
      .notNull()
      .references(() => deal.id),
    dealOfferId: uuid()
      .notNull()
      .references(() => dealOffer.id),
    mandateId: uuid().references(() => mandate.id),
    mandateVersion: integer(),
    results: jsonb().notNull().default(sql`'{}'::jsonb`),
    outside: boolean().notNull().default(false),
    checkedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    // Keine Eindeutigkeit je Fassung (die Tests der Datenebenen legen mehrere Zeilen an); der
    // Dienst prüft je Fassung einmal und liest die jüngste
    index('mandate_check_offer').on(table.dealOfferId, table.checkedAt),
    check('mandate_check_results', sql`jsonb_typeof(${table.results}) = 'object'`),
    check(
      'mandate_check_version',
      sql`(${table.mandateId} is null) = (${table.mandateVersion} is null)`,
    ),
  ],
);

/**
 * Kostenspanne des Lieferanten (LA-01 KN-49, K5-e.1, E-K5-20): freiwillig geteilt, nur durch einen
 * Menschen; geteilt (shared) und im Besitz des Lieferanten. Der Kunde sieht nur die Spanne, nie
 * Herleitung, Marge oder Untergrenze (die liegen in `supplier_friction`, K5-e.2). Zurückziehen setzt
 * withdrawn_*; die Zeile bleibt für den Verlauf, die Bewertung des Kunden rechnet dann wieder mit
 * Branchenwerten (E-K5-4).
 */
export const costRange = pgTable(
  'cost_range',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    ...sharedColumns(),
    dealId: uuid().references(() => deal.id),
    lowCents: bigint({ mode: 'number' }).notNull(),
    highCents: bigint({ mode: 'number' }).notNull(),
    currency: text().notNull().default('EUR'),
    sharedBy: text().notNull(),
    sharedByName: text().notNull(),
    sharedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    withdrawnBy: text(),
    withdrawnByName: text(),
    withdrawnAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    check(
      'cost_range_spanne',
      sql`${table.lowCents} >= 0 and ${table.highCents} >= ${table.lowCents}`,
    ),
    check('cost_range_waehrung_iso', sql`${table.currency} ~ '^[A-Z]{3}$'`),
    check(
      'cost_range_zurueckgezogen',
      sql`(${table.withdrawnAt} is null) = (${table.withdrawnBy} is null)`,
    ),
    index('cost_range_relationship').on(table.relationshipId, table.sharedAt),
  ],
);
