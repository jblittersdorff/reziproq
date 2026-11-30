import { z } from 'zod';
import { feedbackWavePreviewSchema } from './feedback-wave-draft.js';
import { surveyDimensions, surveyKinds, surveyMinGroup } from './survey.js';

// AK-01 (K2-f.1, Vorlage K2-Feedback, T2-13, T2-I29): Feedback als Objekt einer Beziehung unter
// /beziehungen/<id>/feedback. Eine Antwort für die Käuferseite: laufende Welle mit Rücklauf je
// Seite und Schwelle, die gezeigte aufgedeckte Welle mit Spiegel je Frage, was daraus geworden ist,
// Freitext nur zusammengefasst (nie wörtlich), frühere Wellen und die eigene Liste der Eingeladenen.

/** Ab so vielen Antworten je Seite deckt Reziproq auf (PUL-03) */
export const feedbackThreshold = surveyMinGroup;

const pairSchema = z.object({ buyer: z.number().nullable(), supplier: z.number().nullable() });
const turnoutSchema = z.object({ invited: z.number().int(), completed: z.number().int() });
const waveRefSchema = z.object({
  id: z.uuid(),
  kind: z.enum(surveyKinds),
  /** Anlage der Welle; daraus der Name („Puls Herbst 2026“, „Jahres-Feedback 2026“) */
  createdAt: z.string(),
});

export const feedbackOutcomeSchema = z.object({
  id: z.uuid(),
  /** Zusage oder eigene Aufgabe aus einer Lücke (PUL-06), Thema im Gemeinsamen Plan (E-K2-37) */
  kind: z.enum(['commitment', 'task', 'topic']),
  title: z.string(),
  /** Seite, die zusagt bzw. das Thema eingebracht hat */
  side: z.enum(['buyer', 'supplier']),
  ownerName: z.string(),
  dueDate: z.iso.date().nullable(),
  /** Zusage und Aufgabe wie in den Zusagen; Thema: proposed, merged, parked */
  status: z.string(),
  /** Geteiltes steht in „Daraus geworden“ (Mint), Eigenes nur für die eigene Seite (privat) */
  visibility: z.enum(['internal', 'shared']),
  href: z.string().nullable(),
});
export type FeedbackOutcome = z.infer<typeof feedbackOutcomeSchema>;

export const feedbackThemeSchema = z.object({
  /** „Hakt“ oder „Gut“ aus der Zusammenfassung; null, wenn die Zeile keinen Ton nennt */
  tone: z.enum(['issue', 'good']).nullable(),
  text: z.string(),
});
export type FeedbackTheme = z.infer<typeof feedbackThemeSchema>;

export const feedbackObjectSchema = z.object({
  relationship: z.object({ id: z.uuid(), name: z.string() }),
  /** Laufende Welle (noch nicht aufgedeckt, Frist nicht vorbei) */
  current: waveRefSchema
    .extend({
      dueDate: z.iso.date(),
      /** Tag nach der Frist: dann deckt Reziproq auf, wenn beide Seiten die Schwelle erreichen */
      revealOn: z.iso.date(),
      turnout: z.object({ buyer: turnoutSchema, supplier: turnoutSchema }),
      threshold: z.number().int(),
      /** Eigene offene Einladung: Antworten in der App; Fokus-Thema in Heute zum Erinnern */
      mine: z.object({ href: z.string(), focusId: z.uuid().nullable() }).nullable(),
      /** SRO oder Admin: weitere einladen, Frist ändern, eigene Seite abschließen (PUL-02a) */
      manage: z.object({
        invite: z.string().nullable(),
        extend: z.string().nullable(),
        canClose: z.boolean(),
      }),
    })
    .nullable(),
  /** Gezeigte aufgedeckte Welle: `?welle=<id>` oder die zuletzt aufgedeckte */
  shown: waveRefSchema
    .extend({
      revealedAt: z.string(),
      responses: z.object({ buyer: z.number().int(), supplier: z.number().int() }),
      /** Gezeigtes Thema: `?thema=<dimension>` oder das mit der größten Lücke */
      dimension: z.enum(surveyDimensions).nullable(),
      /** Alle Themen, nach der größten Lücke */
      dimensions: z.array(
        pairSchema.extend({
          dimension: z.enum(surveyDimensions),
          delta: z.number().nullable(),
        }),
      ),
      /** Fragen des gezeigten Themas, nach der größten Lücke */
      questions: z.array(
        pairSchema.extend({
          key: z.string(),
          labelDe: z.string(),
          labelEn: z.string(),
          delta: z.number().nullable(),
        }),
      ),
      outcomes: z.array(feedbackOutcomeSchema),
      /** Bis Reziproq Zusagen aus einer Lücke selbst entwirft (E-K2-37): Zusage anlegen */
      newCommitment: z.string().nullable(),
      /** Freitext des Gegenübers: nur übernommene Zusammenfassung, nie wörtlich (T2-13) */
      freeText: z.object({
        withText: z.number().int(),
        themes: z.array(feedbackThemeSchema),
        /** Offener Entwurf der Zusammenfassung in Kurz prüfen */
        draft: z.string().nullable(),
        canSummarize: z.boolean(),
      }),
      pdf: z.string(),
    })
    .nullable(),
  /** Alle Wellen außer der laufenden, neueste zuerst */
  earlier: z.array(
    waveRefSchema.extend({
      state: z.enum(['revealed', 'hidden']),
      responses: z.object({ buyer: z.number().int(), supplier: z.number().int() }),
    }),
  ),
  /** Eingeladene der eigenen Seite zur laufenden oder letzten Welle (privat) */
  invited: z.object({ count: z.number().int(), names: z.array(z.string()) }).nullable(),
  /** Neue Welle starten (bis K2-f.2 die Welle als Entwurf vorbereitet) */
  start: z.string().nullable(),
  /**
   * K2-f.2 (E-K2-40): vorbereitete Welle. ready: in Kurz prüfen übernommen, wartet aufs Freigeben;
   * sonst liegt der Entwurf noch in Kurz prüfen (href). Freigeben dürfen SRO und Admins.
   */
  prepared: feedbackWavePreviewSchema
    .extend({
      canRelease: z.boolean(),
      /** Entwurf in Kurz prüfen, solange er offen ist */
      review: z.string().nullable(),
      /** Ablauf zum Anpassen (E-K2-41) */
      adjust: z.string().nullable(),
    })
    .nullable(),
  /** E-K2-39: nächste Welle nach Regel, wenn nichts läuft oder bereitliegt („ab März“) */
  nextWave: z
    .object({
      kind: z.enum(surveyKinds),
      name: z.string(),
      occasion: z.object({ title: z.string(), startsAt: z.string() }),
      /** Ab diesem Tag bereitet Reziproq den Entwurf vor */
      from: z.iso.date(),
    })
    .nullable(),
  /** E-K2-41: „Welle vorbereiten“ (SRO oder Admin, nichts läuft oder liegt bereit) */
  canPrepare: z.boolean(),
});
export type FeedbackObject = z.infer<typeof feedbackObjectSchema>;

export const feedbackObjectQuerySchema = z.object({
  welle: z.uuid().optional(),
  thema: z.enum(surveyDimensions).optional(),
});
export type FeedbackObjectQuery = z.infer<typeof feedbackObjectQuerySchema>;

/** Ton einer Zeile der Zusammenfassung: „Hakt: …“ oder „Gut: …“ (PUL-08, Vorlage K2-Feedback) */
export function feedbackThemeOf(line: string): { tone: 'issue' | 'good' | null; text: string } {
  const match = /^(Hakt|Gut)\s*:\s*/i.exec(line);
  if (!match) return { tone: null, text: line };
  return {
    tone: match[1]?.toLowerCase() === 'gut' ? 'good' : 'issue',
    text: line.slice(match[0].length),
  };
}
