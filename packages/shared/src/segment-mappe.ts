import { z } from 'zod';
import { segmentProposalContentSchema } from './segment-proposal.js';
import { sentenceFactSchema } from './sentence.js';

// BZ-01 (K2-e.3, E-K2-20, E-K2-22): Segment-Mappe `/mappe/segment/<Beziehung>`. Liegen die
// Bewertungen eines Kriteriums 2 Stufen oder mehr auseinander, legt die verantwortliche Person den
// Wert fest. Reziproq empfiehlt den abgerundeten Mittelwert; die Folge je Option rechnet der Code
// aus dem Segmentmodell. Entscheiden geht nur mit Token. Der Lieferant sieht nichts davon (T2-S04).

const scale = z.number().int().min(1).max(5);

export const segmentMappeStates = [
  'open',
  'decided',
  'waiting',
  'agreed',
  'none',
  'proposal',
] as const;

export const segmentMappeSchema = z.object({
  relationship: z.object({
    id: z.uuid(),
    name: z.string(),
    groups: z.array(z.string()),
    spend: z.object({ amountCents: z.number().int(), currency: z.string() }).nullable(),
  }),
  round: z.object({ id: z.uuid(), name: z.string(), dueDate: z.iso.date() }).nullable(),
  /**
   * open: strittig, zu entscheiden; decided: nach der letzten Abgabe entschieden; waiting:
   * Bewertungen fehlen noch; agreed: einig, keine Mappe nötig; none: keine Bewertungen; proposal:
   * Reziproq schlägt ein anderes Segment vor (K2-e.4b, E-K2-24)
   */
  state: z.enum(segmentMappeStates),
  /** Spanne in Stufen, ab der Bewertungen strittig sind (E-K2-22) */
  threshold: z.number().int().min(1).max(4),
  submitted: z.number().int().min(0),
  total: z.number().int().min(0),
  /** Tag der letzten Abgabe */
  lastSubmittedOn: z.iso.date().nullable(),
  /** Mittel je Kriterium (Skala 1 bis 5, eine Nachkommastelle) und Spanne in Stufen */
  criteria: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      mean: z.number(),
      min: scale,
      max: scale,
      span: z.number().int().min(0).max(4),
    }),
  ),
  /** Das strittige Kriterium mit den Bewertungen und ihren Begründungen */
  disputed: z
    .object({
      key: z.string(),
      label: z.string(),
      ratings: z.array(
        z.object({
          rater: z.string(),
          function: z.string(),
          value: scale,
          rationale: z.string().nullable(),
        }),
      ),
    })
    .nullable(),
  /** Segment der letzten Entscheidung */
  current: z.object({ segment: z.string(), impactLevel: z.number().int() }).nullable(),
  /** E-K2-20: abgerundeter Mittelwert; Satz mit belegten Zahlen (G-6) */
  recommendation: z
    .object({ value: scale, sentence: z.string(), facts: z.array(sentenceFactSchema) })
    .nullable(),
  /** Optionen mit vom Code gerechneter Folge */
  options: z.array(
    z.object({
      value: scale,
      segment: z.string(),
      description: z.string(),
      /** Spielregeln (PLB-01) hängen am Versorgungsrisiko; bleibt es, bleiben sie */
      rulesKept: z.boolean(),
      changesSegment: z.boolean(),
      recommended: z.boolean(),
    }),
  ),
  /** Folge für jeden Wert 1 bis 5 (Anders entscheiden) */
  outcomes: z.array(z.object({ value: scale, segment: z.string(), rulesKept: z.boolean() })),
  /** Nach der Entscheidung: Wert, Segment, wer, wann, warum */
  decision: z
    .object({
      value: scale.nullable(),
      segment: z.string(),
      by: z.string(),
      at: z.iso.datetime({ offset: true }),
      reason: z.string(),
    })
    .nullable(),
  /** K2-e.4b: offener Vorschlag „Segment vorschlagen“, aus Zusagen und Spend gerechnet (E-K2-23) */
  proposal: z
    .object({
      draftId: z.uuid(),
      createdOn: z.iso.date(),
      from: z.string(),
      to: z.string(),
      toDescription: z.string(),
      /** Spielregeln hängen am Versorgungsrisiko; bleibt dessen Stufe, bleiben sie */
      rulesKept: z.boolean(),
      criteria: segmentProposalContentSchema.shape.criteria,
      commitments: segmentProposalContentSchema.shape.commitments,
      spendChange: segmentProposalContentSchema.shape.spendChange,
    })
    .nullable(),
  /**
   * K2-e.5b (E-K2-32): Bewertungen sind einig, aber noch nicht festgelegt (SEG-07, Pflicht zur
   * Konsolidierung): das Segment aus den Mitteln und seine Folge
   */
  settle: z
    .object({
      segment: z.string(),
      description: z.string(),
      rulesKept: z.boolean(),
      changesSegment: z.boolean(),
    })
    .nullable(),
  /** K2-e.5b: alle Bewertungen der letzten Runde je Kriterium, mit Begründung */
  criteriaRatings: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      ratings: z.array(
        z.object({
          rater: z.string(),
          function: z.string(),
          value: scale,
          rationale: z.string().nullable(),
        }),
      ),
    }),
  ),
  /** K2-e.5b: Verlauf der Entscheidungen, neueste zuerst */
  history: z.array(
    z.object({
      version: z.number().int().positive(),
      decidedAt: z.iso.datetime({ offset: true }),
      by: z.string(),
      segment: z.string(),
      reason: z.string(),
      origin: z.enum(['round', 'manual', 'merged']),
    }),
  ),
  canDecide: z.boolean(),
});
export type SegmentMappe = z.infer<typeof segmentMappeSchema>;

export const segmentDecideTokenSchema = z.object({ decide: z.uuid() });
export type SegmentDecideToken = z.infer<typeof segmentDecideTokenSchema>;

/** K2-e.5b: Segment ohne Streit festlegen, mit Begründung und Token */
export const segmentSettleSchema = z.object({
  reason: z.string().trim().min(3).max(1000),
  token: z.uuid(),
});
export type SegmentSettle = z.infer<typeof segmentSettleSchema>;

export const segmentDecideSchema = z.object({
  value: scale,
  reason: z.string().trim().min(3).max(1000),
  token: z.uuid(),
});
export type SegmentDecide = z.infer<typeof segmentDecideSchema>;
