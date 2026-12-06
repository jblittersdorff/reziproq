import { z } from 'zod';
import { sentenceFactSchema } from './sentence.js';

// RV-01 Review nach Ausnahme (K8-f, E-K8-7, E-K8-23): Reziproq schreibt die Vorlage 10 Arbeitstage
// vor dem Review aus Strategie, Wertkonto und Zielwächtern; sie zeigt nur, was abweicht, und was das
// Gremium entscheiden muss. Der Lead prüft und sendet mit Token; im Termin hält er die Beschlüsse
// fest. Jede Zahl steht mit Herkunft in `facts` (G-6, T8-RV1); Wertarten werden nie addiert.

export const reviewPackStates = ['entwurf', 'gesendet', 'beschlossen'] as const;
export type ReviewPackState = (typeof reviewPackStates)[number];

export const reviewPipelineStages = ['potenzial', 'beschlossen', 'umgesetzt', 'gesichert'] as const;

export const reviewOptionSchema = z.object({ key: z.string().regex(/^[A-Z]$/), text: z.string() });

/** Abweichung, über die das Gremium entscheidet (noch nicht entschieden, T8-RV2) */
export const reviewDecisionItemSchema = z.object({
  key: z.string(),
  supplier: z.string().nullable(),
  title: z.string(),
  options: z.array(reviewOptionSchema),
  /** Beschluss im Termin: gewählte Option und Notiz */
  chosen: z.string().nullable(),
  note: z.string().nullable(),
});
export type ReviewDecisionItem = z.infer<typeof reviewDecisionItemSchema>;

/** Bereits entschiedene Abweichung mit Folge */
export const reviewNoteItemSchema = z.object({
  key: z.string(),
  supplier: z.string().nullable(),
  title: z.string(),
  detail: z.string(),
  href: z.string().nullable(),
});

export const reviewPackContentSchema = z.object({
  title: z.string(),
  board: z.string().nullable(),
  reviewOn: z.iso.date(),
  sendBy: z.iso.date(),
  statement: z.string(),
  sources: z.array(z.string()),
  /** Wert-Pipeline je Stufe in Cent, nur EBIT (E-K8-10) */
  pipeline: z.array(
    z.object({
      stage: z.enum(reviewPipelineStages),
      lowCents: z.number().int(),
      highCents: z.number().int(),
      note: z.string().nullable(),
    }),
  ),
  decisions: z.array(reviewDecisionItemSchema),
  notes: z.array(reviewNoteItemSchema),
  hypotheses: z.array(
    z.object({
      code: z.string(),
      claim: z.string(),
      detail: z.string(),
      certainty: z.enum(['hoch', 'mittel', 'niedrig']),
      state: z.string(),
      href: z.string(),
    }),
  ),
  goals: z.object({
    deviations: z.array(z.object({ title: z.string(), detail: z.string(), state: z.string() })),
    others: z.number().int(),
  }),
  nextVersion: z
    .object({
      version: z.number().int(),
      href: z.string(),
      changes: z.array(z.object({ title: z.string(), detail: z.string() })),
    })
    .nullable(),
});
export type ReviewPackContent = z.infer<typeof reviewPackContentSchema>;

/** Mappe „Review <Warengruppe> <Quartal> vorbereiten“ (`/mappe/review/<id>`, Vorlage K8-Review) */
export const reviewPackViewSchema = z.object({
  id: z.uuid(),
  group: z.object({ id: z.uuid(), name: z.string() }),
  lead: z.object({ id: z.string(), name: z.string() }).nullable(),
  draftAt: z.iso.datetime({ offset: true }),
  state: z.enum(reviewPackStates),
  content: reviewPackContentSchema,
  facts: z.array(sentenceFactSchema),
  sent: z.object({ by: z.string(), at: z.iso.datetime({ offset: true }) }).nullable(),
  recorded: z.object({ by: z.string(), at: z.iso.datetime({ offset: true }) }).nullable(),
  canSend: z.boolean(),
  canRecord: z.boolean(),
});
export type ReviewPackView = z.infer<typeof reviewPackViewSchema>;

export const reviewSendSchema = z.object({ token: z.string().min(1).max(100) }).strict();
export type ReviewSend = z.infer<typeof reviewSendSchema>;

/** `review.record`: je Entscheidung die gewählte Option mit Notiz */
export const reviewRecordSchema = z
  .object({
    decisions: z
      .array(
        z.object({
          key: z.string().min(1),
          option: z.string().regex(/^[A-Z]$/),
          note: z.string().trim().max(1000).nullable(),
        }),
      )
      .min(1),
  })
  .strict();
export type ReviewRecord = z.infer<typeof reviewRecordSchema>;
