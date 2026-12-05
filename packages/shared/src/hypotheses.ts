import { z } from 'zod';
import { strategyValueBasisSchema } from './strategy-value.js';

// WT-01 (K8-a, E-K8-8 bis E-K8-11): Hypothesen mit prüfbaren Annahmen, Zielwächter und Wert-Pipeline.
// Alles hier ist eine reine Funktion aus Daten und Tag: gleiche Daten ergeben denselben Stand
// (T8-WT2). Die Sicherheit setzt der Code aus Regeln, nicht das Modell (G-6). Senken geschieht
// automatisch, Anheben nur als Vorschlag mit Bestätigung (T8-WT1). Geld in Cent.

export const hypothesisCertainties = ['hoch', 'mittel', 'niedrig'] as const;
export type HypothesisCertainty = (typeof hypothesisCertainties)[number];
export const hypothesisStates = [
  'im_plan',
  'gefaehrdet',
  'bestaetigt',
  'offen',
  'verworfen',
] as const;
export type HypothesisState = (typeof hypothesisStates)[number];
export const assumptionStates = ['im_plan', 'offen', 'verletzt'] as const;
export type AssumptionState = (typeof assumptionStates)[number];
export const goalWatchStates = ['im_plan', 'gefaehrdet', 'offen'] as const;
export type GoalWatchState = (typeof goalWatchStates)[number];

/** Wirkung je Größe (WT-01): Euro-Größen mit Spanne in Cent, Versorgung und Einzelquelle nie in Euro */
export const hypothesisEffectKinds = [
  'ebit',
  'kostenvermeidung',
  'cash',
  'versorgung',
  'einzelquelle',
] as const;
export type HypothesisEffectKind = (typeof hypothesisEffectKinds)[number];
export const euroEffectKinds = ['ebit', 'kostenvermeidung', 'cash'] as const;
export type EuroEffectKind = (typeof euroEffectKinds)[number];

export const hypothesisEffectSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.enum(euroEffectKinds),
    lowCents: z.number().int(),
    highCents: z.number().int(),
    /** Rechenweg der Wert-Engine, z. B. „0,9 Mio. € × 3 bis 7 %“ */
    basis: strategyValueBasisSchema.optional(),
  }),
  z.object({
    kind: z.enum(['versorgung', 'einzelquelle']),
    /** z. B. „1,9 Mio. € Bedarf 2028“ oder „sinkt von 31 auf 12 %“ */
    text: z.string().min(1),
    from: z.number().optional(),
    to: z.number().optional(),
  }),
]);
export type HypothesisEffect = z.infer<typeof hypothesisEffectSchema>;

/** Quelle einer Annahme (E-K8-9); Beobachtungen gibt es für Termin, Kennzahl, Zusage, Initiative */
export const assumptionSources = [
  'termin',
  'kennzahl',
  'zusage',
  'initiative',
  'mail',
  'lieferantenplan',
  'marktsignal',
  'erp',
  'wareneingang',
] as const;
export type AssumptionSource = (typeof assumptionSources)[number];

export const assumptionRuleSchema = z.object({
  source: z.enum(assumptionSources),
  /** Woher die Beobachtung kommt, z. B. „Wareneingang“, „Lieferantenplan Moldau“ */
  label: z.string().min(1),
  /** Beziehung, auf die sich die Annahme bezieht */
  relationshipId: z.uuid().optional(),
  /** Stichwort eines Termins, Schlüssel einer Kennzahl oder Titel einer Zusage */
  subject: z.string().min(1).optional(),
  /** Vergleich gegen `value`; bei Terminen gegen die Frist der Annahme */
  op: z.enum(['<=', '>=', 'vorhanden']),
  value: z.number().optional(),
  unit: z.string().min(1).optional(),
});
export type AssumptionRule = z.infer<typeof assumptionRuleSchema>;

/** Was Reziproq für eine Annahme gesehen hat */
export const assumptionObservationSchema = z.discriminatedUnion('kind', [
  /** Termin: geplant oder gehalten */
  z.object({
    kind: z.literal('termin'),
    on: z.iso.date(),
    held: z.boolean(),
    title: z.string(),
    /** Woher die Verschiebung kam, z. B. „Mail Moldau PCB vom 15.01.“ */
    from: z.string().optional(),
  }),
  z.object({
    kind: z.literal('kennzahl'),
    value: z.number(),
    count: z.number().int().nullable(),
    on: z.iso.date(),
  }),
  z.object({
    kind: z.literal('zusage'),
    status: z.enum(['gehalten', 'offen', 'ueberfaellig', 'gebrochen']),
    title: z.string(),
    on: z.iso.date().nullable(),
  }),
  z.object({ kind: z.literal('initiative'), level: z.number().int().min(1).max(5) }),
]);
export type AssumptionObservation = z.infer<typeof assumptionObservationSchema>;

export interface AssumptionVerdict {
  state: AssumptionState;
  /** Schlüssel des Satzes, z. B. „verschoben“, „frist“, „gemessen“ */
  reason:
    | 'verschoben'
    | 'termin_gehalten'
    | 'termin_geplant'
    | 'gemessen'
    | 'gemessen_ueber'
    | 'zusage_gehalten'
    | 'zusage_offen'
    | 'zusage_verfehlt'
    | 'reife_erreicht'
    | 'reife_offen'
    | 'frist_offen'
    | 'frist_verstrichen';
}

const dayOf = (iso: string) => iso.slice(0, 10);

/**
 * Stand einer Annahme am Tag `today` (E-K8-9): im Plan mit erfülltem Beleg, verletzt, wenn die Regel
 * nicht erfüllt ist oder die Frist verstrichen; ein geplanter Termin nach der Frist verletzt schon
 * vorher („ein Signal verschiebt eine Frist über die Grenze“); sonst offen.
 */
export function assumptionStateOf(
  rule: AssumptionRule,
  dueOn: string,
  observation: AssumptionObservation | null,
  today: string,
): AssumptionVerdict {
  const overdue = dayOf(today) > dueOn;
  const pending = (): AssumptionVerdict => ({
    state: overdue ? 'verletzt' : 'offen',
    reason: overdue ? 'frist_verstrichen' : 'frist_offen',
  });
  if (!observation) return pending();
  switch (observation.kind) {
    case 'termin': {
      if (observation.on > dueOn) return { state: 'verletzt', reason: 'verschoben' };
      if (observation.held) return { state: 'im_plan', reason: 'termin_gehalten' };
      return overdue
        ? { state: 'verletzt', reason: 'frist_verstrichen' }
        : { state: 'offen', reason: 'termin_geplant' };
    }
    case 'kennzahl': {
      const met =
        rule.op === 'vorhanden' ||
        rule.value === undefined ||
        (rule.op === '<=' ? observation.value <= rule.value : observation.value >= rule.value);
      return met
        ? { state: 'im_plan', reason: 'gemessen' }
        : { state: 'verletzt', reason: 'gemessen_ueber' };
    }
    case 'zusage': {
      if (observation.status === 'gehalten') return { state: 'im_plan', reason: 'zusage_gehalten' };
      if (observation.status === 'gebrochen' || observation.status === 'ueberfaellig') {
        return { state: 'verletzt', reason: 'zusage_verfehlt' };
      }
      return overdue
        ? { state: 'verletzt', reason: 'frist_verstrichen' }
        : { state: 'offen', reason: 'zusage_offen' };
    }
    case 'initiative': {
      const wanted = rule.value ?? 3;
      if (observation.level >= wanted) return { state: 'im_plan', reason: 'reife_erreicht' };
      return overdue
        ? { state: 'verletzt', reason: 'frist_verstrichen' }
        : { state: 'offen', reason: 'reife_offen' };
    }
  }
}

const rank: Record<HypothesisCertainty, number> = { niedrig: 0, mittel: 1, hoch: 2 };
export const certaintyRank = (level: HypothesisCertainty) => rank[level];
const byRank: HypothesisCertainty[] = ['niedrig', 'mittel', 'hoch'];

export interface AssumptionStanding {
  state: AssumptionState;
  dueOn: string;
  /** Beginn der Frist (Freigabe der Strategie oder Anlage der Annahme) */
  since: string;
}

/** Ist mehr als die Hälfte der Frist verstrichen? */
function pastHalf(standing: AssumptionStanding, today: string) {
  const start = Date.parse(`${dayOf(standing.since)}T00:00:00Z`);
  const end = Date.parse(`${standing.dueOn}T00:00:00Z`);
  const now = Date.parse(`${dayOf(today)}T00:00:00Z`);
  return end > start && now - start > (end - start) / 2;
}

/**
 * Obergrenze der Sicherheit nach der Regel aus WT-01: eine Annahme verletzt → niedrig; sonst zwei
 * oder mehr offen nach Ablauf der halben Frist → mittel; sonst keine Grenze.
 */
export function certaintyCap(
  standings: AssumptionStanding[],
  today: string,
): HypothesisCertainty | null {
  if (standings.some((entry) => entry.state === 'verletzt')) return 'niedrig';
  const lateOpen = standings.filter(
    (entry) => entry.state === 'offen' && pastHalf(entry, today),
  ).length;
  return lateOpen >= 2 ? 'mittel' : null;
}

/** Neue Sicherheit nach dem Lauf: höchstens die Obergrenze, nie höher als bisher (T8-WT1) */
export function certaintyAfter(
  current: HypothesisCertainty,
  cap: HypothesisCertainty | null,
): HypothesisCertainty {
  if (!cap) return current;
  return rank[cap] < rank[current] ? cap : current;
}

/**
 * Vorschlag zum Anheben (`hypothesis.raise_certainty`): wenn alle Annahmen im Plan sind und ein Beleg
 * neuer ist als die letzte Änderung der Sicherheit. Eine Stufe; wirksam erst mit Bestätigung.
 */
export function raiseProposalOf(
  current: HypothesisCertainty,
  standings: AssumptionStanding[],
  newEvidence: boolean,
): HypothesisCertainty | null {
  if (current === 'hoch' || !newEvidence || standings.length === 0) return null;
  if (!standings.every((entry) => entry.state === 'im_plan')) return null;
  return byRank[rank[current] + 1] ?? null;
}

/**
 * Stand einer Hypothese: gefährdet bei einer verletzten Annahme; bestätigt, wenn alle Annahmen im
 * Plan sind und die Sicherheit hoch ist; offen, solange sie niedrig ist und keine Annahme im Plan;
 * sonst im Plan. Verworfen setzt nur ein Mensch.
 */
export function hypothesisStateOf(input: {
  certainty: HypothesisCertainty;
  states: AssumptionState[];
  rejected?: boolean;
}): HypothesisState {
  if (input.rejected) return 'verworfen';
  if (input.states.includes('verletzt')) return 'gefaehrdet';
  if (input.states.length > 0 && input.states.every((state) => state === 'im_plan')) {
    return input.certainty === 'hoch' ? 'bestaetigt' : 'im_plan';
  }
  if (input.certainty === 'niedrig' && !input.states.includes('im_plan')) return 'offen';
  return 'im_plan';
}

/** Zielwächter (E-K8-11) */
export interface GoalWatchInput {
  /** Ist bei der Freigabe und Wert am Ende des Strategiejahres */
  start: number;
  target: number;
  startOn: string;
  targetOn: string;
  /** Kennzahl „im Jahr“: beginnt am 1. Januar bei 0 */
  accumulates?: boolean;
  actual: number | null;
  today: string;
  /** Stände der verknüpften Hypothesen und ob eine davon wirkt (R3 oder eine Annahme im Plan) */
  linked: { state: HypothesisState; acting: boolean }[];
}

export interface GoalWatchResult {
  state: GoalWatchState;
  planned: number | null;
  reason: 'hypothese_gefaehrdet' | 'hinter_plan' | 'im_plan' | 'kein_hebel' | 'keine_daten';
}

const roundTo = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Planpfad linear zwischen Start und Ziel; bei „im Jahr“ ab 0 am 1. Januar des Jahres von `today` */
export function plannedValue(input: Omit<GoalWatchInput, 'actual' | 'linked'>): number {
  const day = (iso: string) => Date.parse(`${dayOf(iso)}T00:00:00Z`);
  const today = day(input.today);
  if (input.accumulates) {
    const year = dayOf(input.today).slice(0, 4);
    const from = day(`${year}-01-01`);
    const to = day(`${year}-12-31`);
    return roundTo((input.target * Math.min(1, Math.max(0, today - from))) / (to - from));
  }
  const from = day(input.startOn);
  const to = day(input.targetOn);
  if (to <= from) return input.target;
  const share = Math.min(1, Math.max(0, (today - from) / (to - from)));
  return roundTo(input.start + (input.target - input.start) * share);
}

export function goalWatchOf(input: GoalWatchInput): GoalWatchResult {
  if (input.linked.some((entry) => entry.state === 'gefaehrdet')) {
    return {
      state: 'gefaehrdet',
      planned: plannedValue(input),
      reason: 'hypothese_gefaehrdet',
    };
  }
  if (input.linked.length > 0 && !input.linked.some((entry) => entry.acting)) {
    return { state: 'offen', planned: plannedValue(input), reason: 'kein_hebel' };
  }
  if (input.actual === null) return { state: 'offen', planned: null, reason: 'keine_daten' };
  const planned = plannedValue(input);
  const up = input.target >= input.start;
  // Abstand zum Ziel bei der Freigabe; „im Jahr“ misst ab 0
  const gap = Math.abs(input.target - (input.accumulates ? 0 : input.start));
  const behind = up ? planned - input.actual : input.actual - planned;
  if (gap > 0 && behind > gap * 0.1) {
    return { state: 'gefaehrdet', planned, reason: 'hinter_plan' };
  }
  return { state: 'im_plan', planned, reason: 'im_plan' };
}

/** Wert-Pipeline (E-K8-10): je Wertart getrennt, nie über Wertarten addiert */
export interface PipelineHypothesis {
  certainty: HypothesisCertainty;
  maturity: number;
  state: HypothesisState;
  effects: HypothesisEffect[];
}

export interface PipelineRange {
  lowCents: number;
  highCents: number;
}

export interface PipelineRow {
  valueType: EuroEffectKind;
  potential: PipelineRange;
  decided: PipelineRange;
  implemented: PipelineRange;
  secured: PipelineRange;
}

const zero = (): PipelineRange => ({ lowCents: 0, highCents: 0 });
const add = (range: PipelineRange, low: number, high: number) => {
  range.lowCents += low;
  range.highCents += high;
};

/**
 * Potenzial aus Hypothesen mit Sicherheit hoch und mittel; beschlossen ab R3, umgesetzt R4,
 * gesichert R5. Verworfene zählen nie. Versorgung und Einzelquelle sind keine Euro und kommen nicht
 * vor (T8-03). Zeilen nur für Wertarten, die eine Hypothese trägt; EBIT zuerst.
 */
export function pipelineOf(hypotheses: PipelineHypothesis[]): PipelineRow[] {
  return euroEffectKinds
    .map((valueType) => {
      const row: PipelineRow = {
        valueType,
        potential: zero(),
        decided: zero(),
        implemented: zero(),
        secured: zero(),
      };
      let seen = false;
      for (const entry of hypotheses) {
        if (entry.state === 'verworfen') continue;
        for (const effect of entry.effects) {
          if (effect.kind !== valueType) continue;
          seen = true;
          if (entry.certainty !== 'niedrig') add(row.potential, effect.lowCents, effect.highCents);
          if (entry.maturity === 3) add(row.decided, effect.lowCents, effect.highCents);
          if (entry.maturity === 4) add(row.implemented, effect.lowCents, effect.highCents);
          if (entry.maturity >= 5) add(row.secured, effect.lowCents, effect.highCents);
        }
      }
      return seen ? row : null;
    })
    .filter((row): row is PipelineRow => row !== null);
}

/** Angaben zur Hypothese an einer Aussage der Strategie (E-K8-8), z. B. aus dem Seed */
export const assumptionDraftSchema = z.object({
  code: z.string().regex(/^A\d+$/),
  text: z.string().trim().min(1).max(300),
  rule: assumptionRuleSchema,
  dueOn: z.iso.date(),
});
export type AssumptionDraft = z.infer<typeof assumptionDraftSchema>;

export const hypothesisDraftSchema = z.object({
  code: z
    .string()
    .regex(/^H\d+$/)
    .optional(),
  claim: z.string().trim().min(1).max(300).optional(),
  breaksIf: z.string().trim().min(1).max(500).optional(),
  ownerUserId: z.string().min(1).optional(),
  certainty: z.enum(hypothesisCertainties).optional(),
  maturity: z.number().int().min(1).max(5).optional(),
  /** Wirkungen ohne Euro (Versorgung, Einzelquelle); Euro rechnet die Wert-Engine */
  effects: z.array(hypothesisEffectSchema).optional(),
  assumptions: z.array(assumptionDraftSchema).optional(),
  /** Titel der Ziele aus Teil 1, an denen die Hypothese hängt */
  goals: z.array(z.string().min(1)).optional(),
});
export type HypothesisDraft = z.infer<typeof hypothesisDraftSchema>;

/** `hypothesis.update` (Mensch): ohne Annahme lässt sich eine Hypothese nicht speichern (T8-01) */
export const hypothesisUpdateSchema = z
  .object({
    claim: z.string().trim().min(1).max(300),
    breaksIf: z.string().trim().min(1).max(500).nullable(),
    assumptions: z.array(assumptionDraftSchema).min(1).max(12),
  })
  .strict();
export type HypothesisUpdate = z.infer<typeof hypothesisUpdateSchema>;

/** Vorschlag zum Anheben bestätigen oder verwerfen (nur die verantwortliche Person, T8-WT1) */
export const certaintyDecisionSchema = z
  .object({ changeId: z.uuid(), decision: z.enum(['bestaetigen', 'verwerfen']) })
  .strict();
export type CertaintyDecision = z.infer<typeof certaintyDecisionSchema>;

/** Zielwächter: Kennzahl eines Ziels aus Teil 1 (Aussage „ziel“) */
export const goalWatchConfigSchema = z.object({
  /** Schlüssel in `kpi_reading` */
  kpi: z.string().min(1),
  start: z.number(),
  target: z.number(),
  accumulates: z.boolean().optional(),
});
export type GoalWatchConfig = z.infer<typeof goalWatchConfigSchema>;

// Ansichten (API → Web)

const rangeSchema = z.object({ lowCents: z.number().int(), highCents: z.number().int() });

export const pipelineRowSchema = z.object({
  valueType: z.enum(euroEffectKinds),
  potential: rangeSchema,
  decided: rangeSchema,
  implemented: rangeSchema,
  secured: rangeSchema,
});

export const hypothesisRowSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  claim: z.string(),
  certainty: z.enum(hypothesisCertainties),
  state: z.enum(hypothesisStates),
  effects: z.array(hypothesisEffectSchema),
  assumptions: z.object({ total: z.number().int(), inPlan: z.number().int() }),
  /** Die kritische Annahme: verletzt, sonst die nächste offene */
  critical: z
    .object({ code: z.string(), text: z.string(), state: z.enum(assumptionStates) })
    .nullable(),
});
export type HypothesisRow = z.infer<typeof hypothesisRowSchema>;

export const goalWatchRowSchema = z.object({
  itemId: z.uuid(),
  title: z.string(),
  /** Zieldimension der Strategie (ST-01), z. B. „lieferkette“ */
  dimension: z.string().nullable(),
  metric: z.string().nullable(),
  start: z.number().nullable(),
  actual: z.number().nullable(),
  planned: z.number().nullable(),
  target: z.number().nullable(),
  accumulates: z.boolean(),
  state: z.enum(goalWatchStates),
  reason: z.string(),
  checkedAt: z.iso.datetime().nullable(),
});
export type GoalWatchRow = z.infer<typeof goalWatchRowSchema>;

/** Warengruppe nach der Freigabe (WT-01 Seiten): Pipeline, Hypothesen, Zielwächter */
export const categorySteeringSchema = z.object({
  /** Geltende Version mit Hypothesen; ohne sie gilt die Ansicht aus ST-01 */
  version: z
    .object({
      id: z.uuid(),
      year: z.number().int(),
      version: z.number().int(),
      releasedAt: z.iso.datetime().nullable(),
    })
    .nullable(),
  pipeline: z.array(pipelineRowSchema),
  hypotheses: z.array(hypothesisRowSchema),
  goals: z.array(goalWatchRowSchema),
  /** Letzter Morgenlauf */
  checkedAt: z.iso.datetime().nullable(),
});
export type CategorySteering = z.infer<typeof categorySteeringSchema>;

export const assumptionViewSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  text: z.string(),
  dueOn: z.iso.date(),
  rule: assumptionRuleSchema,
  state: z.enum(assumptionStates),
  checkedAt: z.iso.datetime().nullable(),
  /** Was Reziproq gesehen hat */
  evidence: z.record(z.string(), z.unknown()).nullable(),
});
export type AssumptionView = z.infer<typeof assumptionViewSchema>;

export const certaintyChangeViewSchema = z.object({
  id: z.uuid(),
  from: z.enum(hypothesisCertainties).nullable(),
  to: z.enum(hypothesisCertainties),
  reason: z.string(),
  status: z.enum(['wirksam', 'vorgeschlagen', 'verworfen']),
  at: z.iso.datetime(),
  confirmedBy: z.string().nullable(),
});

export const hypothesisViewSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  claim: z.string(),
  breaksIf: z.string().nullable(),
  certainty: z.enum(hypothesisCertainties),
  state: z.enum(hypothesisStates),
  maturity: z.number().int(),
  effects: z.array(hypothesisEffectSchema),
  owner: z.object({ id: z.string(), name: z.string() }).nullable(),
  group: z.object({ id: z.uuid(), name: z.string() }),
  version: z.object({ id: z.uuid(), year: z.number().int(), version: z.number().int() }),
  assumptions: z.array(assumptionViewSchema),
  history: z.array(certaintyChangeViewSchema),
  /** Vorschlag zum Anheben, den die verantwortliche Person bestätigen kann */
  proposal: certaintyChangeViewSchema.nullable(),
  canConfirm: z.boolean(),
  goals: z.array(
    z.object({ itemId: z.uuid(), title: z.string(), state: z.enum(goalWatchStates).nullable() }),
  ),
  items: z.array(
    z.object({ id: z.uuid(), kind: z.string(), code: z.string().nullable(), title: z.string() }),
  ),
});
export type HypothesisView = z.infer<typeof hypothesisViewSchema>;
