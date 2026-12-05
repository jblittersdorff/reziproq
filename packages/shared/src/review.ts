import { z } from 'zod';
import { feedbackWavePreviewSchema } from './feedback-wave-draft.js';
import { invitationPreviewSchema } from './invitations.js';
import { reviewRatingSchema } from './ratings.js';
import { cascadeKinds } from './share-scenarios.js';

// HE-01 Kurz prüfen (K1-e.2): ein Entwurf von Reziproq nach dem anderen, mit Kontext, Text und
// Quellen; Übernehmen, Anpassen, Verwerfen mit Grund, Später. Nie in Kurz prüfen: Zusagen im Namen
// des Käufers, Freigaben, Wertbestätigungen und alles, was an das Gegenüber geht (die kommen als
// Fokus-Thema).

/**
 * Was „Anpassen“ heißt: den Text ändern und dann übernehmen, nur den Titel ändern (Ergebnis aus
 * einem Termin) oder am Ort des Entwurfs weiterarbeiten (Teile mit Aufbau, z. B. ein Briefing).
 * K2-e.1: Eine vorausgefüllte Bewertung passt man je Kriterium an, mit Grund (rating).
 * K2-e.4c: Ein Vorschlag „Runde vorschlagen“ wird als Entwurf angelegt und im Ablauf angepasst (round).
 * K2-f.2 (E-K2-41): Eine vorbereitete Feedback-Welle passt man im bisherigen Ablauf an (wave).
 */
export const reviewAdjustKinds = ['text', 'title', 'place', 'rating', 'round', 'wave'] as const;
// K2-f.3: „Änderungen teilen“ (Spielregeln) passt man am Ort an (place, Seite Bearbeiten)
export type ReviewAdjust = (typeof reviewAdjustKinds)[number];

/** Herkunft eines Eintrags in Kurz prüfen: ein Entwurf (ai_draft) oder ein Eingang zum Zuordnen */
export const reviewSources = ['ai_draft', 'inbound'] as const;

/**
 * Vorausgefüllte Selbstauskunft beim Lieferanten (LA-01 KN-50, K5-e.5, T5-LA4): je Frage die
 * Antwort mit Fundstelle im eigenen Dokument; offene Fragen bleiben leer und markiert
 */
export const selfAssessmentPreviewSchema = z.object({
  assessmentId: z.uuid(),
  title: z.string(),
  customer: z.string(),
  requestedByName: z.string(),
  dueOn: z.iso.date().nullable(),
  answered: z.number().int().min(0),
  total: z.number().int().min(0),
  questions: z.array(
    z.object({
      key: z.string(),
      section: z.string(),
      text: z.string(),
      answer: z.string().nullable(),
      source: z.string().nullable(),
    }),
  ),
});
export type SelfAssessmentPreview = z.infer<typeof selfAssessmentPreviewSchema>;

/** Inhalt des Entwurfs self_assessment (ai_draft.content als JSON) */
export const selfAssessmentDraftContentSchema = z.object({
  answers: z.array(
    z.object({ key: z.string(), value: z.string().nullable(), source: z.string().nullable() }),
  ),
});
export type SelfAssessmentDraftContent = z.infer<typeof selfAssessmentDraftContentSchema>;

/**
 * SZ-01 Weitergabe (K8-c.3, Vorlage K8-Weitergabe): ein Entwurf aus einer Entscheidung über Anteile
 * kennt alle Entwürfe derselben Entscheidung, mit Person und Stand
 */
export const reviewCascadeSchema = z.object({
  /** „Anteile Leiterplatten 2028“ */
  title: z.string(),
  by: z.string(),
  option: z.string(),
  runId: z.uuid(),
  lead: z.string().nullable(),
  /** Lieferant des Entwurfs; null bei der Strategie */
  supplier: z.string().nullable(),
  kind: z.enum(cascadeKinds),
  entries: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      supplier: z.string().nullable(),
      person: z.string(),
      mine: z.boolean(),
      current: z.boolean(),
      state: z.enum(['offen', 'uebernommen', 'verworfen']),
    }),
  ),
});
export type ReviewCascade = z.infer<typeof reviewCascadeSchema>;

export const reviewItemSchema = z.object({
  /** Fokus-Thema der Stufe review */
  id: z.uuid(),
  source: z.enum(reviewSources),
  /** Entwurf bzw. Eingang; `?entwurf=` nimmt auch ihn (K2-e.4: Weg aus der Karte der Runde) */
  sourceId: z.uuid(),
  /** Art des Entwurfs (z. B. plan_summary, brief_goals) oder „inbound“ */
  kind: z.string().min(1),
  objectType: z.string(),
  /** Name des Objekts, z. B. Titel des Termins */
  subject: z.string().nullable(),
  counterpart: z.string().nullable(),
  relationshipId: z.uuid().nullable(),
  title: z.string().min(1),
  /** Aussagen des Entwurfs, je eine Zeile */
  lines: z.array(z.string()),
  /** Titel der Quellen, ohne Doppel */
  sources: z.array(z.string()),
  createdAt: z.iso.datetime({ offset: true }),
  reviewSeconds: z.number().int().min(0),
  adjust: z.enum(reviewAdjustKinds),
  /** Text zum Anpassen (Inhalt oder Titel); null, wenn am Ort angepasst wird */
  text: z.string().nullable(),
  /** Ort des Entwurfs, z. B. der Termin */
  href: z.string().nullable(),
  /** Übernehmen geht nur am Ort, etwa wenn ein Termin mehrere Lieferanten vorschlägt */
  canAccept: z.boolean(),
  /** Eingang zum Zuordnen (IN-03): Termin, Vorschlag und Begründung; sonst null */
  inbound: z
    .object({
      /** Termin oder weitergeleitete Mail (IN-04); eine Mail gehört zu genau einem Lieferanten */
      kind: z.enum(['meeting', 'mail']),
      /** Absender einer Mail */
      from: z.string().nullable(),
      startsAt: z.iso.datetime({ offset: true }),
      suggestionKind: z.enum(['supplier', 'several', 'event', 'none']),
      suggestions: z.array(z.object({ relationshipId: z.uuid(), name: z.string() })),
      suggestedType: z.string(),
      reason: z.string().nullable(),
      /** Zur Wahl beim Zuordnen: erst die Vorschläge, dann alle übrigen Beziehungen der Person */
      options: z.array(z.object({ relationshipId: z.uuid(), name: z.string() })),
    })
    .nullable(),
  /** K2-e.1 (BZ-01): vorausgefüllte Bewertung (Vorlage K2-Bewertung); sonst fehlt das Feld */
  rating: reviewRatingSchema.optional(),
  /** K2-f.2 (T2-I28): vorbereitete Feedback-Welle mit Fragen, Personen, Frist und Mail-Vorschau */
  wave: feedbackWavePreviewSchema.optional(),
  /** K2-f.4 (T2-I24): Einladung mit Rolle, Ablauf und Mail-Vorschau */
  invitation: invitationPreviewSchema.optional(),
  /** K5-e.5 (T5-LA4): vorausgefüllte Selbstauskunft beim Lieferanten */
  selfAssessment: selfAssessmentPreviewSchema.optional(),
  /** AU-01 (K5-f.3): Routineantwort an das Gegenüber; gesendet wird nur mit dem Knopf */
  routineReply: z.object({ recipient: z.string(), subject: z.string() }).optional(),
  /** SZ-01 (K8-c.3): Entwurf aus einer Entscheidung über Anteile, mit allen Entwürfen daraus */
  cascade: reviewCascadeSchema.optional(),
});
export type ReviewItem = z.infer<typeof reviewItemSchema>;

export const reviewStackSchema = z.object({
  items: z.array(reviewItemSchema),
  minutes: z.number().int().min(0),
});
export type ReviewStack = z.infer<typeof reviewStackSchema>;

/** Übernehmen (optional mit angepasstem Text), Verwerfen mit Grund oder Später */
export const reviewDecisionSchema = z.discriminatedUnion('decision', [
  z
    .object({
      decision: z.literal('uebernehmen'),
      text: z.string().trim().min(1).max(4000).optional(),
      /** Zuordnen (Eingang): gewählte Beziehungen statt des Vorschlags */
      relationshipIds: z.array(z.uuid()).min(1).max(5).optional(),
      /** Zuordnen (Eingang): als Ereignis ohne Lieferant speichern */
      asEvent: z.literal(true).optional(),
      /** K2-e.1 (T2-10): angepasste Werte 1 bis 5 je Kriterium einer vorausgefüllten Bewertung */
      ratings: z
        .array(z.object({ key: z.string().min(1).max(60), value: z.number().int().min(1).max(5) }))
        .min(1)
        .max(12)
        .optional(),
      /** K2-e.1: Grund der Anpassung (Pflicht, sobald ein Wert vom Entwurf abweicht) */
      reason: z.string().trim().min(3).max(1000).optional(),
      /** K2-e.4c (E-K2-28): Runde nur als Entwurf anlegen und im bisherigen Ablauf anpassen */
      asDraft: z.literal(true).optional(),
    })
    .strict(),
  z
    .object({ decision: z.literal('verwerfen'), reason: z.string().trim().min(3).max(1000) })
    .strict(),
  z.object({ decision: z.literal('spaeter') }).strict(),
]);
export type ReviewDecision = z.infer<typeof reviewDecisionSchema>;

export const reviewResultSchema = z.object({
  state: z.enum(['accepted', 'discarded', 'snoozed']),
  /** K2-e.4c: Ort, an dem es weitergeht, z. B. die als Entwurf angelegte Runde */
  href: z.string().optional(),
});
export type ReviewResult = z.infer<typeof reviewResultSchema>;
