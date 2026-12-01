import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { meeting } from './meeting.js';
import { organization } from './organization.js';
import { relationship } from './relationship.js';

// IN-05: Transkripte aus Teams, Meet oder Upload, nur beim Käufer (org_private). Reziproq holt nur
// Text, nie Audio, Video oder Aufzeichnungen. Das Rohtranskript liegt verschlüsselt in der
// Dateiablage (entries_ref) und wird nach der Aufbewahrungsfrist gelöscht; Entwürfe bleiben.

export const transcriptSources = ['teams', 'meet', 'upload'] as const;
export const transcriptStatuses = ['pending', 'fetched', 'unavailable', 'deleted'] as const;

export interface TranscriptSpeaker {
  /** Name im Transkript */
  label: string;
  /** Zugeordneter Teilnehmer, sonst „Teilnehmer 1, 2 …“ */
  name: string;
  side: 'buyer' | 'supplier' | 'unknown';
}

export const meetingTranscript = pgTable(
  'meeting_transcript',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id, { onDelete: 'cascade' }),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    source: text({ enum: transcriptSources }).notNull(),
    externalId: text(),
    language: text(),
    durationS: integer(),
    speakers: jsonb().$type<TranscriptSpeaker[]>().notNull().default([]),
    // Verschlüsselte Datei in der Ablage (Zeit, Sprecher, Text); leer nach dem Löschen
    entriesRef: text(),
    keyRef: text(),
    fetchedAt: timestamp({ withTimezone: true }),
    deleteAfter: timestamp({ withTimezone: true }),
    status: text({ enum: transcriptStatuses }).notNull(),
    unavailableReason: text(),
    // Meet: Abruf bis 48 Stunden nach Ende wiederholen
    attempts: integer().notNull().default(0),
    lastAttemptAt: timestamp({ withTimezone: true }),
    // Rohtext auch für Teilnehmer der Käuferseite, wenn der SRO ihn freigibt
    releasedToParticipants: boolean().notNull().default(false),
    createdBy: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('meeting_transcript_source', sql`${table.source} in ('teams', 'meet', 'upload')`),
    check(
      'meeting_transcript_status',
      sql`${table.status} in ('pending', 'fetched', 'unavailable', 'deleted')`,
    ),
    index('meeting_transcript_meeting').on(table.meetingId, table.createdAt),
    index('meeting_transcript_delete').on(table.status, table.deleteAfter),
  ],
);

/**
 * PR-01 (K3-e.3, E-K3-31): Zustimmung je Person zum Transkript, nur beim Käufer. Quelle „einladung“
 * (mit dem Hinweis zum Transkript angenommen) oder „termin“ (zu Beginn von der moderierenden Person
 * nachgetragen). Fehlt eine Person des Termins, ruft Reziproq kein Transkript ab (T3-PR1).
 */
export const transcriptConsent = pgTable(
  'transcript_consent',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    relationshipId: uuid()
      .notNull()
      .references(() => relationship.id),
    meetingId: uuid()
      .notNull()
      .references(() => meeting.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    side: text({ enum: ['buyer', 'supplier'] }).notNull(),
    source: text({ enum: ['einladung', 'termin'] }).notNull(),
    givenAt: timestamp({ withTimezone: true }).notNull(),
    recordedBy: text().notNull(),
    recordedByName: text().notNull(),
    space: text({ enum: ['buyer_private'] })
      .notNull()
      .default('buyer_private'),
  },
  (table) => [
    check('transcript_consent_side', sql`${table.side} in ('buyer', 'supplier')`),
    check('transcript_consent_source', sql`${table.source} in ('einladung', 'termin')`),
    check('transcript_consent_name', sql`length(trim(${table.name})) between 1 and 200`),
    check('transcript_consent_space', sql`${table.space} = 'buyer_private'`),
    uniqueIndex('transcript_consent_person').on(
      table.meetingId,
      table.side,
      sql`lower(${table.name})`,
    ),
  ],
);
