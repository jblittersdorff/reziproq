import { z } from 'zod';
import { surveyFunctions, surveyKinds, surveySides } from './survey.js';

// AK-01 (K2-f.2, E-K2-39 bis E-K2-42, T2-I28): Reziproq bereitet eine Feedback-Welle als Entwurf
// vor. Kurz prüfen übernimmt ihn intern; die Einladungen gehen erst mit „Freigeben“ am Objekt
// Feedback hinaus, mit Token (E-K2-35, E-K2-40).

/** E-K2-39: frühestens 6, spätestens 3 Wochen vor dem QBR bzw. JBP entsteht der Entwurf */
export const feedbackWaveEarliestDays = 42;
export const feedbackWaveLatestDays = 21;
/** Frist eine Woche vor dem Termin */
export const feedbackWaveDueBeforeDays = 7;
/** Nur wenn die letzte Welle dieser Art älter als 5 Monate ist */
export const feedbackWavePauseMonths = 5;
/** Zwei Wochen zum Antworten: bis dahin sollte die Welle freigegeben sein */
export const feedbackWaveAnswerDays = 14;

/** Termin, vor dem die Welle läuft: Puls vor einem QBR, Jahres-Feedback vor dem JBP */
export const feedbackOccasionTypes = ['quarterly_review', 'jbp'] as const;

export const feedbackWaveParticipantSchema = z.object({
  side: z.enum(surveySides),
  email: z.email(),
  name: z.string().nullable(),
  function: z.enum(surveyFunctions),
  /** Woher die Person kommt: letzte Welle, Team der Beziehung, Kontakte des Lieferanten */
  source: z.enum(['previous', 'team', 'contact']),
});
export type FeedbackWaveParticipant = z.infer<typeof feedbackWaveParticipantSchema>;

export const feedbackWaveDraftContentSchema = z.object({
  kind: z.enum(surveyKinds),
  /** „Puls Frühjahr 2027“, „Jahres-Feedback 2027“ */
  name: z.string(),
  dueDate: z.iso.date(),
  /** Bis dahin freigeben, damit zwei Wochen zum Antworten bleiben */
  sendBy: z.iso.date(),
  /** QBR oder JBP, vor dem die Welle läuft; null, wenn jemand sie auf der Seite bestellt hat */
  occasion: z
    .object({
      meetingId: z.uuid(),
      title: z.string(),
      startsAt: z.iso.datetime({ offset: true }),
      type: z.enum(feedbackOccasionTypes),
    })
    .nullable(),
  templateVersion: z.number().int(),
  questions: z.array(
    z.object({
      key: z.string(),
      dimension: z.string(),
      textDe: z.string(),
      textEn: z.string(),
    }),
  ),
  participants: z.array(feedbackWaveParticipantSchema),
  /** Letzte Welle dieser Art */
  previous: z.object({ id: z.uuid(), createdAt: z.string() }).nullable(),
});
export type FeedbackWaveDraftContent = z.infer<typeof feedbackWaveDraftContentSchema>;

/** Name einer Welle: Puls im Frühjahr (Januar bis Juni) oder Herbst, Jahres-Feedback je Jahr */
export function feedbackWaveName(kind: 'pulse' | 'annual', date: string): string {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  if (kind === 'annual') return `Jahres-Feedback ${year}`;
  return `Puls ${month <= 6 ? 'Frühjahr' : 'Herbst'} ${year}`;
}

/** Vorbereitete oder bestellte Welle, wie Kurz prüfen und die Feedback-Seite sie zeigen */
export const feedbackWavePreviewSchema = z.object({
  draftId: z.uuid(),
  kind: z.enum(surveyKinds),
  name: z.string(),
  dueDate: z.iso.date(),
  sendBy: z.iso.date(),
  occasion: feedbackWaveDraftContentSchema.shape.occasion,
  questions: z.array(z.object({ key: z.string(), labelDe: z.string(), labelEn: z.string() })),
  participants: z.object({
    buyer: z.array(z.string()),
    supplier: z.array(z.string()),
  }),
  /** Einladung, wie sie hinausgeht (Betreff und Text in der Sprache der Person) */
  mail: z.object({ subject: z.string(), text: z.string() }),
  /** Übernommen in Kurz prüfen, noch nicht freigegeben */
  ready: z.boolean(),
});
export type FeedbackWavePreview = z.infer<typeof feedbackWavePreviewSchema>;

/** „Welle vorbereiten“ auf der Feedback-Seite (E-K2-41): Art optional, sonst wählt Reziproq */
export const prepareFeedbackWaveSchema = z
  .object({ kind: z.enum(surveyKinds).optional() })
  .strict();
export type PrepareFeedbackWave = z.infer<typeof prepareFeedbackWaveSchema>;
export const preparedFeedbackWaveSchema = z.object({ draftId: z.uuid() });

/** E-K2-40: Freigeben nur mit Token, das die Seite im Hintergrund holt */
export const feedbackReleaseTokenSchema = z.object({ release: z.uuid() });
export type FeedbackReleaseToken = z.infer<typeof feedbackReleaseTokenSchema>;
export const releaseFeedbackWaveSchema = z.object({ draftId: z.uuid(), token: z.uuid() }).strict();
export type ReleaseFeedbackWave = z.infer<typeof releaseFeedbackWaveSchema>;
export const releasedFeedbackWaveSchema = z.object({ waveId: z.uuid() });
