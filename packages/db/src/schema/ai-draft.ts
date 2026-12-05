import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { organization } from './organization.js';
import { relationship } from './relationship.js';

// SEG-11 (auch PUL-08, SPL-10, QBR-07): Entwürfe der KI. Nur die eigene Organisation sieht sie
// (org_private), der Lieferant nie. Ein Entwurf bleibt Entwurf, bis ihn jemand übernimmt.
// object_type und object_id nennen, wozu der Entwurf gehört (bei SEG-11 die Bewertungsrunde),
// subject den Teil davon (bei SEG-11 das Kriterium). PUL-08: Themen der Freitexte einer Welle
// (object_type survey_wave), nur für die Seite, die sie erzeugt. SPL-10: Strategie-Zusammenfassung
// eines Lieferantenplans (object_type supplier_plan), nur beim Käufer. QBR-07: Zusammenfassung im
// Pre-Read eines Termins (object_type meeting), je Seite getrennt. Kein Fremdschlüssel auf das Objekt, weil
// die Tabelle für mehrere Arten dient.
// WG-09: market_analysis, sechs Marktkräfte und Zusammenschau als JSON (object_type material_group_strategy).
export const aiDraftKinds = [
  'deviation_explanation',
  'feedback_themes',
  'plan_summary',
  'pre_read',
  'market_analysis',
  // KI-11: Anfrage an den Lieferanten zu einer Datenlücke (object_type value_data_gap)
  'data_request',
  // KI-07: interne QBR-Vorbereitung je Termin (object_type meeting)
  'qbr_topics',
  'qbr_risks',
  'qbr_open_points',
  // KI-16: Begründung eines Hinweises (object_type hint)
  'hint_explanation',
  // KI-07 Termin-Briefing: acht Teile je Termin (object_type meeting), Inhalt als JSON
  'brief_situation',
  'brief_goals',
  'brief_agenda',
  'brief_internal_questions',
  'brief_supplier_questions',
  'brief_expected_questions',
  'brief_risks',
  'brief_open_points',
  // KI-17: Ergebnisse nach dem Termin, je Punkt ein Entwurf (object_type meeting), Inhalt als JSON
  'capture_commitment',
  'capture_action',
  'capture_decision',
  'capture_question',
  'capture_commitment_change',
  'capture_goal_check',
  // IN-04: zwei Sätze zu einer abgelegten Mail (object_type filed_mail), ohne Beziehung, damit eine
  // private Mail nicht über Entwurfszählungen sichtbar wird
  'mail_summary',
  // KI-09: Ergebnis eines eigenen Agenten (object_type agent_run), je Lieferant ein Entwurf
  'agent_result',
  // ZA-01 Regel 3: Ein Lauf wollte ein Objekt ohne Token in die Mitte stellen; ein Mensch prüft
  // (object_type ist die Tabelle des Objekts)
  'share_request',
  // MA-01 Leitplanken (K1-f.2): Ein Lauf wollte ein bindendes Werkzeug ohne Token eines Menschen
  // ausführen; subject ist der Schlüssel des Werkzeugs, ein Mensch bestätigt im Fokus
  'binding_request',
  // PO-01 (K2-d.3): Zusagen aus einer abgelegten Mail mit Antwortentwurf (object_type filed_mail),
  // Inhalt als JSON; mit einer Zusage der eigenen Seite ein Fokus-Thema, sonst Kurz prüfen
  'commitment_from_mail',
  // BZ-01 (K2-e.1): vorausgefüllte Bewertung je Bewerter (object_type rating_assignment), Inhalt
  // als JSON mit Wert 1 bis 5, Grund und Quellen je Kriterium (E-K2-19)
  'rating_prefill',
  // BZ-01 (K2-e.4): Vorschlag eines Segments (object_type relationship), nur Vorschlagen
  'segment_proposal',
  // BZ-01 (K2-e.4c, E-K2-26): Vorschlag einer Bewertungsrunde (object_type organization) für Admins
  'round_proposal',
  // AK-01 (K2-f.2, E-K2-39): vorbereitete Feedback-Welle (object_type meeting, relationship oder nach
  // dem Freigeben survey_wave), Inhalt als JSON; Übernehmen legt sie bereit, Freigeben am Objekt
  'feedback_wave',
  // AK-01 (K2-f.3, E-K2-43): Änderungen an den Spielregeln teilen (object_type rule_set), Inhalt als
  // JSON mit den Änderungen gegenüber der geteilten Fassung; Übernehmen gibt die Fassung intern frei
  'rules_share',
  // AK-01 (K2-f.4, E-K2-47): Einladung für eine Person des Gegenübers (object_type supplier_contact,
  // nach dem Senden invitation), Inhalt als JSON; Übernehmen legt sie bereit, Senden am Objekt
  'invitation',
  // LA-01 KN-50 (K5-e.5): vorausgefüllte Selbstauskunft beim Lieferanten (object_type
  // self_assessment), je Antwort mit Fundstelle; gesendet wird nur durch einen Menschen
  'self_assessment',
  // K5-f (AU-01, E-K5-27): Routineantworten
  'routine_receipt',
  'routine_meeting',
  // SZ-01 Weitergabe (K8-c.3, E-K8-16): Folge einer Entscheidung über Anteile bei der zuständigen
  // Person (object_type scenario_run); Übernehmen legt an, was er vorschlägt
  'cascade_draft',
] as const;
export const aiDraftStatuses = ['draft', 'accepted', 'discarded'] as const;
/** AU-01: Kennzeichnung beim Senden in die Mitte */
export const authorKinds = ['mensch', 'mit_reziproq', 'reziproq'] as const;
export type AuthorKind = (typeof authorKinds)[number];

export const aiDraft = pgTable(
  'ai_draft',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id),
    relationshipId: uuid().references(() => relationship.id),
    kind: text({ enum: aiDraftKinds }).notNull(),
    objectType: text().notNull(),
    objectId: uuid().notNull(),
    subject: text(),
    content: text().notNull(),
    // Alte Entwürfe haben keine belastbare Zuordnung von Quellen zu Aussagen.
    claims: jsonb().$type<{ key: string; text: string }[]>(),
    runId: uuid(),
    edited: boolean().notNull().default(false),
    dismissReason: text(),
    model: text().notNull(),
    status: text({ enum: aiDraftStatuses }).notNull().default('draft'),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
    decidedBy: text(),
    decidedAt: timestamp({ withTimezone: true }),
    // HE-01: geschätzte Sekunden zum Prüfen und Reihenfolge in Kurz prüfen; AU-01: Kennzeichnung,
    // sobald der Entwurf gesendet ist. Der Status heißt weiter „accepted“ (HE-01 schreibt „adopted“;
    // Tabellen und Code dürfen alte Namen behalten, NAV-10).
    reviewSeconds: integer(),
    reviewOrder: integer(),
    authorKind: text({ enum: authorKinds }),
  },
  (table) => [
    check(
      'ai_draft_kind',
      sql`${table.kind} in ('deviation_explanation', 'feedback_themes', 'plan_summary', 'pre_read', 'market_analysis', 'data_request', 'qbr_topics', 'qbr_risks', 'qbr_open_points', 'hint_explanation', 'brief_situation', 'brief_goals', 'brief_agenda', 'brief_internal_questions', 'brief_supplier_questions', 'brief_expected_questions', 'brief_risks', 'brief_open_points', 'capture_commitment', 'capture_action', 'capture_decision', 'capture_question', 'capture_commitment_change', 'capture_goal_check', 'mail_summary', 'agent_result', 'share_request', 'binding_request', 'commitment_from_mail', 'rating_prefill', 'segment_proposal', 'round_proposal', 'feedback_wave', 'rules_share', 'invitation', 'self_assessment', 'routine_receipt', 'routine_meeting', 'cascade_draft')`,
    ),
    check('ai_draft_status', sql`${table.status} in ('draft', 'accepted', 'discarded')`),
    check(
      'ai_draft_author_kind',
      sql`${table.authorKind} is null or ${table.authorKind} in ('mensch', 'mit_reziproq', 'reziproq')`,
    ),
    check(
      'ai_draft_review_seconds',
      sql`${table.reviewSeconds} is null or ${table.reviewSeconds} >= 0`,
    ),
    index('ai_draft_run').on(table.orgId, table.runId),
    index('ai_draft_object').on(table.orgId, table.kind, table.objectId),
  ],
);

// WG-23 (für WG-09 gebaut): Quellen eines Entwurfs. Jede Aussage der KI nennt mindestens eine Quelle;
// eigene Daten (own_data) oder öffentliche (public). Nur die eigene Organisation sieht sie.
export const aiSourceKinds = ['own_data', 'public'] as const;

export const aiSource = pgTable(
  'ai_source',
  {
    id: uuid().primaryKey().default(sql`uuidv7()`),
    orgId: uuid()
      .notNull()
      .references(() => organization.id),
    draftId: uuid().references(() => aiDraft.id, { onDelete: 'cascade' }),
    claimKey: text(),
    objectType: text(),
    objectId: uuid(),
    excerpt: text(),
    targetType: text().notNull(),
    targetId: uuid().notNull(),
    kind: text({ enum: aiSourceKinds }).notNull(),
    title: text().notNull(),
    url: text(),
    publishedAt: date({ mode: 'string' }),
    createdAt: timestamp({ withTimezone: true }).notNull().default(sql`app_now()`),
  },
  (table) => [
    check('ai_source_kind', sql`${table.kind} in ('own_data', 'public')`),
    check('ai_source_title', sql`length(trim(${table.title})) > 0`),
    check(
      'ai_source_claim',
      sql`${table.claimKey} is null or (${table.draftId} is not null and
        ((${table.kind} = 'own_data' and ${table.objectType} is not null and ${table.objectId} is not null)
         or (${table.kind} = 'public' and ${table.url} is not null)))`,
    ),
    index('ai_source_draft_claim').on(table.orgId, table.draftId, table.claimKey),
    index('ai_source_target').on(table.targetType, table.targetId),
  ],
);
