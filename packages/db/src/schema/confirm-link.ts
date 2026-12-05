import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { appUser } from './app-user.js';
import { filedMail } from './mail.js';
import { meeting } from './meeting.js';
import { organization } from './organization.js';
import { relationship } from './relationship.js';
import { supplierContact } from './supplier-contact.js';

/**
 * Wofür ein Link gilt (BL-01): Zusagen bestätigen, Beiträge liefern (BE-01, K3-c.2), Wert bestätigen
 * durch das Controlling (WK-01, E-K4-1, K4-c.1)
 */
export const confirmLinkPurposes = [
  'commitment',
  'contribution',
  'value_confirmation',
  // WZ-01 (K8-b.3): Roadmap-Anfrage an einen strategischen Lieferanten
  'roadmap',
] as const;
export const confirmLinkResults = ['confirmed', 'declined'] as const;

/**
 * Bestätigen per Link (BL-01, K2-d): Ein Link gehört genau einer Person des Lieferanten und nennt
 * genau die Objekte, um die es geht (E-K2-13). org_private der Käuferseite, die ihn erzeugt hat;
 * der Lieferant liest ihn nur über die Funktionen app_bestaetigen_* mit dem Token. Gespeichert ist
 * nur der SHA-256 des Tokens und des Einmalcodes (E-K0-06), nie Token oder Code selbst.
 */
export const confirmLink = pgTable(
  'confirm_link',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    // Ansprechpartner ohne Konto; Name und Adresse stehen zusätzlich am Link, damit er hält
    contactId: uuid().references(() => supplierContact.id, { onDelete: 'set null' }),
    name: text().notNull(),
    email: text().notNull(),
    purpose: text({ enum: confirmLinkPurposes }).notNull().default('commitment'),
    objectIds: uuid().array().notNull(),
    // Die Mail, aus der die Zusagen stammen („Aus Ihrer Mail vom …“)
    sourceMailId: uuid().references(() => filedMail.id, { onDelete: 'set null' }),
    // PR-01 (K3-e.4): der Termin, aus dessen Protokoll die Zusagen stammen („aus dem JBP am …“)
    sourceMeetingId: uuid().references(() => meeting.id, { onDelete: 'set null' }),
    tokenHash: text().notNull().unique('confirm_link_token_hash'),
    createdBy: text()
      .notNull()
      .references(() => appUser.id),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    // 14 Tage (E-K2-6)
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    // Einmalcode an die Adresse der Person, 10 Minuten gültig, höchstens fünf Versuche (E-K0-06)
    codeHash: text(),
    codeExpiresAt: timestamp({ withTimezone: true }),
    codeAttempts: integer().notNull().default(0),
    verifiedAt: timestamp({ withTimezone: true }),
    // K2-d.5: Challenge für Passkey anlegen oder anmelden (WebAuthn), 5 Minuten gültig
    challenge: text(),
    challengeExpiresAt: timestamp({ withTimezone: true }),
    // Sitzung nach Passkey: nur ihr SHA-256, 30 Minuten gültig
    sessionHash: text(),
    sessionExpiresAt: timestamp({ withTimezone: true }),
    usedAt: timestamp({ withTimezone: true }),
    result: text({ enum: confirmLinkResults }),
    reason: text(),
    // BL-01 Regel 6 (K2-d.5c): Eine Ablehnung ist ein Fokus-Thema beim Absender, bis er sie klärt
    handledAt: timestamp({ withTimezone: true }),
    handledBy: text().references(() => appUser.id),
  },
  (table) => [
    check(
      'confirm_link_purpose',
      sql`${table.purpose} in ('commitment', 'contribution', 'value_confirmation', 'roadmap')`,
    ),
    check(
      'confirm_link_result',
      sql`${table.result} is null or ${table.result} in ('confirmed', 'declined')`,
    ),
    check('confirm_link_token_hash_form', sql`${table.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'confirm_link_code_hash_form',
      sql`${table.codeHash} is null or ${table.codeHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'confirm_link_session_hash_form',
      sql`${table.sessionHash} is null or ${table.sessionHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check('confirm_link_objects', sql`cardinality(${table.objectIds}) between 1 and 20`),
    check('confirm_link_used', sql`(${table.usedAt} is null) = (${table.result} is null)`),
    check('confirm_link_reason', sql`${table.reason} is null or length(${table.reason}) <= 1000`),
    check('confirm_link_handled', sql`${table.handledAt} is null or ${table.result} = 'declined'`),
    index('confirm_link_relationship').on(table.relationshipId),
  ],
);

/**
 * Passkey der Person für genau diesen Link (E-K0-06, E-K2-14): Reziproq prüft ihn selbst mit
 * WebAuthn. Ein weitergeleiteter Link scheitert am Einmalcode und danach am Passkey.
 */
export const confirmCredential = pgTable(
  'confirm_credential',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    linkId: uuid()
      .notNull()
      .references(() => confirmLink.id, { onDelete: 'cascade' }),
    // Kennung und öffentlicher Schlüssel des Passkeys (base64url), Zähler gegen Klone
    credentialId: text().notNull().unique('confirm_credential_id'),
    publicKey: text().notNull(),
    counter: bigint({ mode: 'number' }).notNull().default(0),
    transports: jsonb().$type<string[]>().notNull().default([]),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [index('confirm_credential_link').on(table.linkId)],
);
