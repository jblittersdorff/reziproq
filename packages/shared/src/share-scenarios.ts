import { z } from 'zod';

// SZ-01 (K8-c.1, E-K8-14): Anteile-Rechner der Wert-Engine. Je Lösungsweg (A abwarten, B überbrücken,
// C zweite Quelle) zählt er die Kombinationen von Anteilen innerhalb der Spannen (Schrittweite 2
// Prozentpunkte, Summe 100), rechnet Versorgung, Einzelquelle und EBIT nebeneinander und nie
// verrechnet (G-3, T8-SZ1), prüft die Regeln der Strategie und wählt je Weg die beste Kombination.
// Eine Option, die eine Regel verletzt, ist nie „Empfohlen“ (T8-04). Gleiche Eingaben, gleiche
// Optionen. Anteile und Versorgung in Prozent des Bedarfs, Geld in Cent.

export const shareRuleKinds = [
  'versorgung_min',
  'anteil_max',
  'einzelquelle_max',
  'erstmuster_wochen_min',
] as const;
export type ShareRuleKind = (typeof shareRuleKinds)[number];

export const shareRuleSchema = z.object({
  kind: z.enum(shareRuleKinds),
  value: z.number(),
});
export type ShareRule = z.infer<typeof shareRuleSchema>;

/** Folge einer Entscheidung je Weg (SZ-01 Weitergabe, E-K8-16), aus dem Modell der Anteile */
export const cascadeKinds = ['mandat', 'plan', 'jbp', 'anfrage', 'strategie'] as const;
export type CascadeKind = (typeof cascadeKinds)[number];
export const cascadeHintSchema = z.object({
  kind: z.enum(cascadeKinds),
  /** Lieferant (Schlüssel im Modell); bei der Strategie leer */
  supplier: z.string().nullable(),
  text: z.string().min(1),
});
export type CascadeHint = z.infer<typeof cascadeHintSchema>;

export const scenarioPathSchema = z.object({
  key: z.string().regex(/^[A-Z]$/),
  title: z.string().min(1),
  detail: z.string().min(1),
  /** Spanne je Lieferant auf diesem Weg (Prozent des Bedarfs) */
  ranges: z.record(z.string(), z.object({ min: z.number().min(0), max: z.number().max(100) })),
  /** Geplante Anteile des Wegs: bei gleichen Kennzahlen gewinnt die Kombination, die ihnen am nächsten liegt */
  preferred: z.record(z.string(), z.number().min(0).max(100)),
  /** Kapazität im Jahr je Lieferant auf diesem Weg (Kapazitätspläne, Lieferantenpläne) */
  capacity: z.record(z.string(), z.number().min(0)),
  /** Teilefamilien mit Bedarfsanteil und qualifizierten Quellen auf diesem Weg */
  families: z.array(
    z.object({ key: z.string(), share: z.number().min(0), sources: z.array(z.string()) }),
  ),
  ebit: z.object({
    annualCents: z.number().int(),
    oneTimeCents: z.number().int(),
    /** Rechenweg, z. B. „0,376 Mio. € × 5 % Aufpreis bei Rheintal für Starrflex“ */
    basis: z.string().nullable(),
  }),
  certainty: z.enum(['hoch', 'mittel', 'niedrig']),
  /** Wochen von der Anfrage bis zum Erstmuster, wenn der Weg einen Lieferanten neu qualifiziert */
  qualificationWeeks: z.number().int().min(0).nullable(),
  /** Was aus einer Entscheidung für diesen Weg folgt (Weitergabe, E-K8-16) */
  cascade: z.array(cascadeHintSchema).default([]),
  /** Frist befristeter Anteile, z. B. 31.12.2028 */
  validUntil: z.iso.date().nullable().default(null),
});
export type ScenarioPath = z.infer<typeof scenarioPathSchema>;

export interface ScenarioInput {
  suppliers: { key: string; name: string }[];
  paths: ScenarioPath[];
  rules: ShareRule[];
  step: number;
}

export interface ScenarioMetrics {
  /** Gedeckter Bedarf in Prozent */
  supply: number;
  /** Bedarf mit nur einer qualifizierten Quelle in Prozent */
  singleSource: number;
}

export interface ScenarioOption extends ScenarioMetrics {
  key: string;
  title: string;
  detail: string;
  shares: Record<string, number>;
  ebit: ScenarioPath['ebit'];
  certainty: ScenarioPath['certainty'];
  violated: ShareRuleKind[];
  recommended: boolean;
  /** Kombinationen auf diesem Weg und wie viele alle Regeln halten */
  combinations: number;
  valid: number;
}

export interface ScenarioResult {
  combinations: number;
  valid: number;
  options: ScenarioOption[];
}

/** Alle Anteile je Lieferant innerhalb der Spannen in Schritten, die zusammen 100 ergeben */
export function shareCombinations(
  keys: string[],
  ranges: ScenarioPath['ranges'],
  step: number,
): Record<string, number>[] {
  const result: Record<string, number>[] = [];
  const walk = (index: number, left: number, current: Record<string, number>) => {
    const key = keys[index];
    if (key === undefined) {
      if (left === 0) result.push({ ...current });
      return;
    }
    const range = ranges[key] ?? { min: 0, max: 0 };
    for (let share = range.min; share <= Math.min(range.max, left); share += step) {
      current[key] = share;
      walk(index + 1, left - share, current);
    }
    delete current[key];
  };
  walk(0, 100, {});
  return result;
}

/** Versorgung und Einzelquelle einer Kombination auf einem Weg */
export function scenarioMetrics(
  shares: Record<string, number>,
  path: Pick<ScenarioPath, 'capacity' | 'families'>,
): ScenarioMetrics {
  const supply = Object.entries(shares).reduce(
    (sum, [key, share]) => sum + Math.min(share, path.capacity[key] ?? 0),
    0,
  );
  const singleSource = path.families
    .filter((family) => family.sources.filter((source) => (shares[source] ?? 0) > 0).length === 1)
    .reduce((sum, family) => sum + family.share, 0);
  return { supply: Math.round(supply * 100) / 100, singleSource };
}

/** Welche Regeln eine Kombination verletzt */
export function violatedRules(
  shares: Record<string, number>,
  metrics: ScenarioMetrics,
  rules: ShareRule[],
  qualificationWeeks: number | null,
): ShareRuleKind[] {
  return rules.flatMap((rule) => {
    if (rule.kind === 'versorgung_min' && metrics.supply < rule.value) return [rule.kind];
    if (rule.kind === 'einzelquelle_max' && metrics.singleSource > rule.value) return [rule.kind];
    if (rule.kind === 'anteil_max' && Object.values(shares).some((share) => share > rule.value)) {
      return [rule.kind];
    }
    if (
      rule.kind === 'erstmuster_wochen_min' &&
      qualificationWeeks !== null &&
      qualificationWeeks < rule.value
    ) {
      return [rule.kind];
    }
    return [];
  });
}

type Candidate = {
  shares: Record<string, number>;
  violated: ShareRuleKind[];
  metrics: ScenarioMetrics;
};

/** Abstand zu den geplanten Anteilen des Wegs (Summe der Beträge) */
const distance = (shares: Record<string, number>, preferred: Record<string, number>) =>
  Object.keys({ ...shares, ...preferred }).reduce(
    (sum, key) => sum + Math.abs((shares[key] ?? 0) - (preferred[key] ?? 0)),
    0,
  );

/**
 * Beste Kombination: weniger verletzte Regeln, mehr Versorgung, weniger Einzelquelle, dann am
 * nächsten an den geplanten Anteilen
 */
const better = (preferred: Record<string, number>) => (a: Candidate, b: Candidate) =>
  a.violated.length - b.violated.length ||
  b.metrics.supply - a.metrics.supply ||
  a.metrics.singleSource - b.metrics.singleSource ||
  distance(a.shares, preferred) - distance(b.shares, preferred);

export function runScenario(input: ScenarioInput): ScenarioResult {
  const keys = input.suppliers.map((supplier) => supplier.key);
  let combinations = 0;
  let valid = 0;
  const options: ScenarioOption[] = input.paths.map((path) => {
    const all = shareCombinations(keys, path.ranges, input.step).map((shares) => {
      const metrics = scenarioMetrics(shares, path);
      return {
        shares,
        metrics,
        violated: violatedRules(shares, metrics, input.rules, path.qualificationWeeks),
      };
    });
    combinations += all.length;
    const holding = all.filter((entry) => entry.violated.length === 0).length;
    valid += holding;
    const best = [...all].sort(better(path.preferred))[0];
    return {
      key: path.key,
      title: path.title,
      detail: path.detail,
      shares: best?.shares ?? {},
      supply: best?.metrics.supply ?? 0,
      singleSource: best?.metrics.singleSource ?? 0,
      ebit: path.ebit,
      certainty: path.certainty,
      violated: best?.violated ?? [...shareRuleKinds],
      recommended: false,
      combinations: all.length,
      valid: holding,
    };
  });
  // Empfohlen: die Option ohne verletzte Regel mit der höchsten Sicherheit, dann mehr Versorgung,
  // dann weniger Einzelquelle; nie eine, die eine Regel verletzt (T8-04)
  const rank = { hoch: 2, mittel: 1, niedrig: 0 } as const;
  const candidate = options
    .filter((option) => option.violated.length === 0)
    .sort(
      (a, b) =>
        rank[b.certainty] - rank[a.certainty] ||
        b.supply - a.supply ||
        a.singleSource - b.singleSource,
    )[0];
  return {
    combinations,
    valid,
    options: options.map((option) => ({ ...option, recommended: option === candidate })),
  };
}

/** Belastungsprobe einer Option: Ereignis und Wirkung (Daten des Modells) */
export const stressCaseSchema = z.object({
  path: z.string(),
  title: z.string(),
  supplyDelta: z.number(),
  ebitAnnualCents: z.number().int().optional(),
  note: z.string().optional(),
});
export type StressCase = z.infer<typeof stressCaseSchema>;

/** Ergebnis der Belastungsprobe: hält die Option die Regeln noch? */
export function stressOf(
  option: Pick<ScenarioOption, 'key' | 'supply' | 'singleSource' | 'shares' | 'ebit'>,
  cases: StressCase[],
  rules: ShareRule[],
) {
  return cases
    .filter((entry) => entry.path === option.key)
    .map((entry) => {
      const supply = Math.max(0, option.supply + entry.supplyDelta);
      const violated = violatedRules(
        option.shares,
        { supply, singleSource: option.singleSource },
        rules,
        null,
      );
      return {
        title: entry.title,
        supply,
        ebitAnnualCents: entry.ebitAnnualCents ?? option.ebit.annualCents,
        note: entry.note ?? null,
        verdict: violated.length === 0 ? ('haelt' as const) : ('knapp' as const),
      };
    });
}

// Ansicht (API → Web): Mappe „Anteile anpassen“ (K8-Anteile) und Blatt „Szenarien“ (K8-Szenarien)

const optionViewSchema = z.object({
  key: z.string(),
  title: z.string(),
  detail: z.string(),
  shares: z.record(z.string(), z.number()),
  supply: z.number(),
  singleSource: z.number(),
  ebit: z.object({
    annualCents: z.number().int(),
    oneTimeCents: z.number().int(),
    basis: z.string().nullable(),
  }),
  certainty: z.enum(['hoch', 'mittel', 'niedrig']),
  violated: z.array(z.enum(shareRuleKinds)),
  recommended: z.boolean(),
  combinations: z.number().int(),
  valid: z.number().int(),
});
export type ShareOptionView = z.infer<typeof optionViewSchema>;

export const shareFolderSchema = z.object({
  id: z.uuid(),
  group: z.object({ id: z.uuid(), name: z.string() }),
  year: z.number().int(),
  demandCents: z.number().int(),
  currency: z.string(),
  runAt: z.iso.datetime(),
  trigger: z
    .object({
      code: z.string(),
      claim: z.string(),
      assumption: z.string().nullable(),
      href: z.string(),
    })
    .nullable(),
  /** Bestätigte Kapazität heute in Prozent des Bedarfs (Kennzahl der Warengruppe) */
  confirmedCapacity: z.number().nullable(),
  rules: z.array(z.object({ kind: z.enum(shareRuleKinds), value: z.number(), title: z.string() })),
  combinations: z.number().int(),
  valid: z.number().int(),
  suppliers: z.array(z.object({ key: z.string(), name: z.string() })),
  options: z.array(optionViewSchema),
  stress: z.array(
    z.object({
      title: z.string(),
      supply: z.number(),
      ebitAnnualCents: z.number().int(),
      note: z.string().nullable(),
      verdict: z.enum(['haelt', 'knapp']),
    }),
  ),
  /** Was aus der empfohlenen (oder entschiedenen) Option folgt, je Entwurf mit Person */
  cascade: z.array(
    z.object({
      kind: z.enum(cascadeKinds),
      title: z.string(),
      supplier: z.string().nullable(),
      person: z.object({ id: z.string(), name: z.string() }).nullable(),
      draftId: z.uuid().nullable(),
      /** K8-c.3: Stand des Entwurfs in Kurz prüfen; vor der Entscheidung null */
      state: z.enum(['offen', 'uebernommen', 'verworfen']).nullable(),
      /** Eigener offener Entwurf: Kurz prüfen; übernommen: wo es weitergeht */
      href: z.string().nullable(),
    }),
  ),
  lead: z.object({ id: z.string(), name: z.string() }).nullable(),
  canDecide: z.boolean(),
  decision: z
    .object({
      option: z.string(),
      by: z.string(),
      at: z.iso.datetime(),
      validUntil: z.iso.date().nullable(),
    })
    .nullable(),
});
export type ShareFolder = z.infer<typeof shareFolderSchema>;

export const shareDecideSchema = z
  .object({ option: z.string().regex(/^[A-Z]$/), token: z.string().min(1) })
  .strict();
export type ShareDecide = z.infer<typeof shareDecideSchema>;
