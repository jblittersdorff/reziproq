import { z } from 'zod';
import { mandateGoalSchema, mandateLimitSchema } from './mandate.js';

// MV-01 (K6-d, E-K6-14 ff.): Mandat-Vorschläge aus einer freigegebenen Strategie. Je Punkt des
// Mandats: heute, Vorschlag mit Grund und Status (geändert, neu, bleibt). Ein Vorschlag ändert die
// Stufen „Was Reziproq hier selbst tut“ nie. Gültig wird er erst mit der Bestätigung eines Menschen.

export const mandatePointKeys = [
  'ziel',
  'menge',
  'rohstoffe',
  'preis',
  'prognose',
  'laufzeit',
  'selbst',
] as const;
export type MandatePointKey = (typeof mandatePointKeys)[number];

/** Was die Strategie (Teil 4, Aussage „mandat“) für einen Punkt vorschlägt und wie er wirkt */
export const mandatePointChangeSchema = z.object({
  key: z.enum(mandatePointKeys),
  proposal: z.string().min(1),
  reason: z.string().min(1),
  apply: z.object({
    goals: z.array(mandateGoalSchema).optional(),
    /** Ersetzt Grenzen mit demselben Schlüssel oder kommt dazu */
    limits: z.array(mandateLimitSchema).optional(),
  }),
});
export type MandatePointChange = z.infer<typeof mandatePointChangeSchema>;

/** Punkte, die bleiben, mit Grund (MV-01 Ablauf 2) */
export const mandatePointKeepSchema = z.object({
  key: z.enum(mandatePointKeys),
  reason: z.string().min(1),
});
export type MandatePointKeep = z.infer<typeof mandatePointKeepSchema>;

export const mandatePointStatuses = ['geaendert', 'neu', 'bleibt'] as const;
export const mandatePointDecisions = ['offen', 'uebernommen', 'abgelehnt'] as const;

export const mandateProposalPointSchema = z.object({
  key: z.enum(mandatePointKeys),
  today: z.string().nullable(),
  proposal: z.string().nullable(),
  reason: z.string().nullable(),
  status: z.enum(mandatePointStatuses),
  decision: z.enum(mandatePointDecisions),
  apply: mandatePointChangeSchema.shape.apply.nullable(),
});
export type MandateProposalPoint = z.infer<typeof mandateProposalPointSchema>;

type Goal = z.infer<typeof mandateGoalSchema>;
type Limit = z.infer<typeof mandateLimitSchema>;

const limitText = (limit: Limit) =>
  limit.kind === 'never_without' ? `${limit.text} · ${limit.label}` : limit.text;

/** Welche Grenzen zu einem Punkt gehören (Schlüssel aus MD-01) */
const pointOfLimit = (key: string): MandatePointKey => {
  if (key === 'price') return 'preis';
  if (key.startsWith('forecast')) return 'prognose';
  if (key === 'term') return 'laufzeit';
  if (key === 'volume_guarantee' || key === 'exclusivity' || key.startsWith('volume'))
    return 'menge';
  return 'rohstoffe';
};

/** Wie der Punkt heute im Mandat steht; null, wenn er nicht geregelt ist */
export function todayOfPoint(
  key: MandatePointKey,
  mandate: { goals: Goal[]; limits: Limit[] } | null,
): string | null {
  if (key === 'selbst') return 'wie in Mein Agent';
  if (!mandate) return null;
  if (key === 'ziel') {
    return mandate.goals.length > 0 ? mandate.goals.map((goal) => goal.text).join(' · ') : null;
  }
  const texts = mandate.limits.filter((limit) => pointOfLimit(limit.key) === key).map(limitText);
  return texts.length > 0 ? texts.join(' · ') : null;
}

/** Vorschlag je Punkt in fester Reihenfolge; Punkte ohne Änderung bleiben, mit Grund, wenn es einen gibt */
export function deriveMandateProposal(
  mandate: { goals: Goal[]; limits: Limit[] } | null,
  changes: MandatePointChange[],
  keeps: MandatePointKeep[],
): MandateProposalPoint[] {
  return mandatePointKeys.map((key) => {
    const today = todayOfPoint(key, mandate);
    const change = key === 'selbst' ? undefined : changes.find((entry) => entry.key === key);
    if (change) {
      return {
        key,
        today,
        proposal: change.proposal,
        reason: change.reason,
        status: today ? ('geaendert' as const) : ('neu' as const),
        decision: 'offen' as const,
        apply: change.apply,
      };
    }
    return {
      key,
      today,
      proposal: null,
      reason: keeps.find((entry) => entry.key === key)?.reason ?? null,
      status: 'bleibt' as const,
      decision: 'offen' as const,
      apply: null,
    };
  });
}

/** Übernommene Punkte auf das geltende Mandat anwenden: Ziele dazu, Grenzen ersetzen oder dazu */
export function applyMandatePoints(
  mandate: { goals: Goal[]; limits: Limit[] },
  points: MandateProposalPoint[],
): { goals: Goal[]; limits: Limit[] } {
  let goals = [...mandate.goals];
  let limits = [...mandate.limits];
  for (const point of points) {
    if (point.decision !== 'uebernommen' || !point.apply) continue;
    for (const goal of point.apply.goals ?? []) {
      goals = [...goals.filter((entry) => entry.key !== goal.key), goal];
    }
    for (const limit of point.apply.limits ?? []) {
      limits = [...limits.filter((entry) => entry.key !== limit.key), limit];
    }
  }
  return { goals, limits };
}

// ——— Mappe „Mandat <Lieferant> an die Strategie anpassen“ (K6-d.2, Vorlage K6-Mandat)

export const mandateProposalStates = ['offen', 'uebernommen', 'teilweise', 'abgelehnt'] as const;

/** GET /api/mappe/mandat/:id */
export const mandateProposalViewSchema = z.object({
  id: z.uuid(),
  relationshipId: z.uuid(),
  supplier: z.string(),
  state: z.enum(mandateProposalStates),
  points: z.array(mandateProposalPointSchema),
  owner: z.object({ id: z.string(), name: z.string() }),
  decidedBy: z.string().nullable(),
  decidedAt: z.iso.datetime({ offset: true }).nullable(),
  declineReason: z.string().nullable(),
  strategy: z.object({
    versionId: z.uuid(),
    groupId: z.uuid(),
    group: z.string(),
    year: z.number().int(),
    version: z.number().int(),
    releasedAt: z.iso.datetime({ offset: true }).nullable(),
    releasedBy: z.string().nullable(),
  }),
  mandate: z
    .object({ version: z.number().int(), confirmedAt: z.iso.datetime({ offset: true }).nullable() })
    .nullable(),
  lead: z.string().nullable(),
  others: z.array(
    z.object({
      id: z.uuid(),
      supplier: z.string(),
      owner: z.string(),
      state: z.enum(mandateProposalStates),
    }),
  ),
  canDecide: z.boolean(),
});
export type MandateProposalView = z.infer<typeof mandateProposalViewSchema>;

/** POST /api/mappe/mandat/:id/entscheiden: bindend mit Token (mandate.confirm) */
export const mandateProposalDecisionSchema = z
  .object({
    decision: z.enum(['uebernehmen', 'teilweise', 'ablehnen']),
    accepted: z.array(z.enum(mandatePointKeys)).optional(),
    reason: z.string().trim().min(3).max(1000).optional(),
    token: z.string().min(1),
  })
  .refine((body) => body.decision !== 'ablehnen' || Boolean(body.reason), {
    message: 'Grund fehlt',
    path: ['reason'],
  })
  .refine((body) => body.decision !== 'teilweise' || (body.accepted?.length ?? 0) > 0, {
    message: 'Punkte fehlen',
    path: ['accepted'],
  });
export type MandateProposalDecision = z.infer<typeof mandateProposalDecisionSchema>;
