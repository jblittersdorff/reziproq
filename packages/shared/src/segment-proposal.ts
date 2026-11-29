import { z } from 'zod';

// BZ-01, MA-01 (K2-e.4b, E-K2-23 bis E-K2-25): Aufgabe „Segment vorschlagen“. Der Code rechnet je
// Lieferant mit Segment die Werte neu: Qualität aus der Zusagequote des Lieferanten, wenn in 12
// Monaten mindestens 8 Zusagen fällig waren; Wertbeitrag eine Stufe höher oder tiefer, wenn der Spend
// um mindestens 25 % zum Vorjahr gestiegen oder gefallen ist; die übrigen Werte aus der letzten
// Entscheidung. Ergibt das Modell ein anderes Segment, entsteht ein Vorschlag (Entwurf
// `segment_proposal`). Angenommen wird er in der Segment-Mappe, nur mit Token (E-K2-24).

/** Ab so vielen fälligen Zusagen des Lieferanten in 12 Monaten zählt die Quote (E-K2-23) */
export const proposalMinCommitments = 8;
/** Ab dieser Änderung des Spend zum Vorjahr in Prozent eine Stufe Wertbeitrag (E-K2-23) */
export const proposalSpendChange = 25;
/** Ohne Bewertung ab diesem Spend (Cent) gilt ein Lieferant als für die Runde vorgeschlagen (E-K2-25) */
export const roundProposalSpendCents = 300_000_00;

/** Kriterien, die die Regel ändert */
export const proposalCriteria = { quality: 'qualitaet', value: 'wertbeitrag' } as const;

/**
 * Stufe 1 bis 5 aus der Quote gehaltener Zusagen: ab 90 % 5, ab 75 % 4, ab 60 % 3, ab 40 % 2,
 * sonst 1.
 */
export function quotaStep(kept: number, due: number): number {
  const percent = due === 0 ? 0 : (kept / due) * 100;
  return percent >= 90 ? 5 : percent >= 75 ? 4 : percent >= 60 ? 3 : percent >= 40 ? 2 : 1;
}

/** Änderung des Spend zum Vorjahr in ganzen Prozent; null ohne Vorjahr */
export function spendChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

const scale = z.number().int().min(1).max(5);
const level = z.number().int().min(1).max(3);

export const segmentProposalContentSchema = z.object({
  relationshipId: z.uuid(),
  from: z.object({ segment: z.string(), impactLevel: level, qualityLevel: level }),
  to: z.object({ segment: z.string(), impactLevel: level, qualityLevel: level }),
  /** Je Kriterium der Wert der letzten Entscheidung und der vorgeschlagene, Skala 1 bis 5 */
  criteria: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      from: scale,
      to: scale,
      basis: z.enum(['decision', 'commitments', 'spend']),
    }),
  ),
  /** Gehaltene und fällige Zusagen des Lieferanten in 12 Monaten; null unter der Mindestzahl */
  commitments: z
    .object({ kept: z.number().int().min(0), due: z.number().int().positive() })
    .nullable(),
  /** Spend zum Vorjahr in Prozent; null ohne Vorjahr */
  spendChange: z.number().int().nullable(),
});
export type SegmentProposalContent = z.infer<typeof segmentProposalContentSchema>;

/** Vorschlag in Linse und Liste: wer, von wo nach wo, und der Grund in Zahlen */
export const segmentSuggestionSchema = z.object({
  relationshipId: z.uuid(),
  name: z.string(),
  from: z.string(),
  to: z.string(),
  /** Geänderte Kriterien mit altem und neuem Wert */
  changes: z.array(
    z.object({
      label: z.string(),
      from: scale,
      to: scale,
      basis: z.enum(['commitments', 'spend']),
    }),
  ),
  commitments: z
    .object({ kept: z.number().int().min(0), due: z.number().int().positive() })
    .nullable(),
  spendChange: z.number().int().nullable(),
});
export type SegmentSuggestion = z.infer<typeof segmentSuggestionSchema>;

/** Entscheidung über einen Vorschlag in der Segment-Mappe (E-K2-24) */
export const segmentProposalDecisionSchema = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('uebernehmen'),
    reason: z.string().trim().min(3).max(1000),
    token: z.uuid(),
  }),
  z.object({ decision: z.literal('verwerfen'), reason: z.string().trim().min(3).max(1000) }),
]);
export type SegmentProposalDecision = z.infer<typeof segmentProposalDecisionSchema>;
