import { z } from 'zod';
import {
  levelRank,
  selectableLevels,
  type Worker,
  type WorkerLevel,
  workerLevelSchema,
} from './workers.js';

// AU-01 KN-14 (K5-f.1, E-K5-25): Reziproq bietet eine höhere Stufe nur an, wenn die eigene
// Annahmequote sie trägt und das Goldset der Aufgabe bestanden ist; einschalten tut ein Mensch.

/** Mindestens so viele entschiedene Entwürfe in acht Wochen */
export const autonomyMinCases = 40;
/** Mindestens dieser Anteil unverändert übernommen */
export const autonomyMinShare = 0.95;
/** „Nicht jetzt“ verschiebt das Angebot um so viele Tage */
export const autonomyDeferDays = 30;

export interface GoldsetResult {
  total: number;
  passed: number;
}

/** Warum kein Angebot entsteht; in dieser Reihenfolge geprüft */
export const autonomyBlockers = [
  'bindend',
  'keine_hoehere_stufe',
  'zu_wenige_faelle',
  'quote',
  'goldset',
] as const;
export type AutonomyBlocker = (typeof autonomyBlockers)[number];

/**
 * Nächste Stufe über der heutigen, die erlaubt, wirksam und unter der Obergrenze der Organisation
 * liegt (MA-01); null, wenn es keine gibt.
 */
export function nextLevel(
  worker: Worker,
  current: WorkerLevel,
  orgCap: WorkerLevel | null,
): WorkerLevel | null {
  return (
    selectableLevels(worker, orgCap)
      .filter((level) => levelRank(level) > levelRank(current))
      .sort((a, b) => levelRank(a) - levelRank(b))[0] ?? null
  );
}

/**
 * Trägt die Quote ein Angebot? Aufgaben mit einem bindenden Werkzeug bekommen nie eines (T5-AU3);
 * ohne bestandenes Goldset auch nicht bei 100 % (T5-AU1).
 */
export function autonomyCheck(input: {
  worker: Worker;
  current: WorkerLevel;
  orgCap: WorkerLevel | null;
  decided: number;
  unchanged: number;
  goldset: GoldsetResult | null;
}): { ok: true; toLevel: WorkerLevel } | { ok: false; blocker: AutonomyBlocker } {
  if (input.worker.tools.some((tool) => tool.binding)) return { ok: false, blocker: 'bindend' };
  const toLevel = nextLevel(input.worker, input.current, input.orgCap);
  if (!toLevel) return { ok: false, blocker: 'keine_hoehere_stufe' };
  if (input.decided < autonomyMinCases) return { ok: false, blocker: 'zu_wenige_faelle' };
  if (input.unchanged < input.decided * autonomyMinShare) return { ok: false, blocker: 'quote' };
  const goldset = input.goldset;
  if (!goldset || goldset.total === 0 || goldset.passed < goldset.total) {
    return { ok: false, blocker: 'goldset' };
  }
  return { ok: true, toLevel };
}

export const autonomyDecisions = ['offen', 'angenommen', 'nicht_jetzt'] as const;
export type AutonomyDecision = (typeof autonomyDecisions)[number];

/** Ein Mandat und was es mit der angebotenen Stufe macht (Vorlage K5-Autonomie „Wo es gilt“) */
export const autonomyMandateSchema = z.object({
  relationshipId: z.uuid(),
  supplier: z.string(),
  /** Obergrenze im Mandat für diese Aufgabe; null: folgt Mein Agent */
  cap: workerLevelSchema.nullable(),
});

/** Mappe „Mehr Spielraum für …?“ (`/api/mappe/autonomie/<Angebot>`) */
export const autonomyOfferSchema = z.object({
  id: z.uuid(),
  agentKey: z.string(),
  fromLevel: workerLevelSchema,
  toLevel: workerLevelSchema,
  decided: z.number().int().min(0),
  unchanged: z.number().int().min(0),
  /** Beginn der Zählung: acht Wochen zurück oder das letzte Rücksetzen */
  since: z.iso.date(),
  /** Je Entwurfsart, z. B. Empfang bestätigen 24 von 24 */
  breakdown: z.array(
    z.object({
      kind: z.string(),
      decided: z.number().int().min(0),
      unchanged: z.number().int().min(0),
    }),
  ),
  goldset: z.object({
    total: z.number().int().min(0),
    passed: z.number().int().min(0),
    at: z.iso.datetime({ offset: true }),
  }),
  offeredAt: z.iso.datetime({ offset: true }),
  decision: z.enum(autonomyDecisions),
  decidedAt: z.iso.datetime({ offset: true }).nullable(),
  deferUntil: z.iso.datetime({ offset: true }).nullable(),
  /** Organisation der Person, für „Von Reziproq für <Organisation>“ */
  organization: z.string(),
  mandates: z.array(autonomyMandateSchema),
  /** Obergrenze der Organisation für diese Aufgabe; Annehmen hebt höchstens bis dahin */
  orgCap: workerLevelSchema.nullable(),
  canDecide: z.boolean(),
});
export type AutonomyOffer = z.infer<typeof autonomyOfferSchema>;

export const autonomyAcceptSchema = z.object({ token: z.string().min(1).max(200) });
export type AutonomyAccept = z.infer<typeof autonomyAcceptSchema>;

export const autonomyResultSchema = z.object({
  decision: z.enum(autonomyDecisions),
  /** Stufe in Mein Agent nach dem Annehmen */
  level: workerLevelSchema.nullable(),
});
export type AutonomyResult = z.infer<typeof autonomyResultSchema>;
