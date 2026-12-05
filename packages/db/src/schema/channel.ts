import { sql } from 'drizzle-orm';
import { boolean, check, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { appUser } from './app-user.js';
import { organization } from './organization.js';
import { relationship } from './relationship.js';

// KA-01 (K7-a, E-K7-6 ff.): Grundlage der Kanäle Mail, Kalender, Chat und Sprache. Kanäle speichern
// keine eigenen Fachdaten: nur Verknüpfungen fremder Objekte, jede Aktion aus einem Kanal und die
// Richtlinie je Organisation. Alles org_private in der eigenen Organisation. Ein Trigger weist jede
// Richtlinie mit einem Werkzeug ab, das gegenüber Lieferanten bindet (T7-KA4).

const channelKeys = ['mail', 'kalender', 'chat', 'sprache'] as const;
const channelCheck = (column: unknown) => sql`${column} in ('mail', 'kalender', 'chat', 'sprache')`;

const orgId = () =>
  uuid()
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' });

/** Verknüpfung eines fremden Objekts (Termin, Mail, Nachricht) mit einem Objekt in Reziproq */
export const channelLink = pgTable(
  'channel_link',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: orgId(),
    channel: text({ enum: channelKeys }).notNull(),
    externalId: text().notNull(),
    objectType: text().notNull(),
    objectId: uuid().notNull(),
    relationshipId: uuid().references(() => relationship.id, { onDelete: 'cascade' }),
    createdBy: text().references(() => appUser.id),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('channel_link_channel', channelCheck(table.channel)),
    unique('channel_link_once').on(table.orgId, table.channel, table.externalId, table.objectType),
  ],
);

/** Jede Aktion aus einem Kanal: Person, Werkzeug, Objekt, Ergebnis; steht in Erledigt */
export const channelAction = pgTable(
  'channel_action',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: orgId(),
    channel: text({ enum: channelKeys }).notNull(),
    userId: text()
      .notNull()
      .references(() => appUser.id),
    tool: text().notNull(),
    objectType: text(),
    objectId: uuid(),
    /** Nur der Hash des Bestätigungs-Tokens bei internen Freigaben (E-K7-2) */
    confirmTokenHash: text(),
    result: text().notNull(),
    agentRunId: uuid(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('channel_action_channel', channelCheck(table.channel)),
    index('channel_action_user').on(table.userId, table.createdAt),
  ],
);

/** Richtlinie je Organisation und Kanal: an oder aus, erlaubte Werkzeuge aus dem Katalog */
export const channelPolicy = pgTable(
  'channel_policy',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: orgId(),
    channel: text({ enum: channelKeys }).notNull(),
    enabled: boolean().notNull().default(true),
    allowedTools: text().array().notNull().default(sql`'{}'::text[]`),
    updatedBy: text().references(() => appUser.id),
    updatedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('channel_policy_channel', channelCheck(table.channel)),
    unique('channel_policy_once').on(table.orgId, table.channel),
  ],
);

/** Je Person und Kanal: für sich aus (Tageslage, Sprache); mehr als die Organisation geht nicht */
export const channelUserSetting = pgTable(
  'channel_user_setting',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: orgId(),
    userId: text()
      .notNull()
      .references(() => appUser.id),
    channel: text({ enum: channelKeys }).notNull(),
    enabled: boolean().notNull(),
    updatedAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('channel_user_setting_channel', channelCheck(table.channel)),
    unique('channel_user_setting_once').on(table.orgId, table.userId, table.channel),
  ],
);
