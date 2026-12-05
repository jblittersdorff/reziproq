import { z } from 'zod';

// WZ-01 (K8-b.1, E-K8-12): Soll-Kosten je Teilefamilie. Die Wert-Engine rechnet auf den Cent, das
// Modell erklärt nur (G-6): Material aus Stückliste × Index, Prozess aus Zeiten × Kostensätzen
// öffentlicher Tabellen, Gemeinkosten und Marge als Anteil am Soll-Preis aus dem Branchenmodell.
// Abstand je Lieferant = Ist gegen Soll; über die Familie mit dem Volumen gewichtet. Treiber: ein
// Block mehr als 10 % über dem Modell oder Ausschuss über dem Branchenwert. Jede Zahl trägt Quelle
// und Sicherheit (T8-WZ1); lizenzpflichtige Quellen ohne Lizenz zählen nicht (T8-WZ2).

export const costCertainties = ['hoch', 'mittel', 'niedrig'] as const;
export type CostCertainty = (typeof costCertainties)[number];
export const costLicenses = ['frei', 'eigene', 'lizenzpflichtig'] as const;

const sourceSchema = z.object({
  label: z.string().min(1),
  license: z.enum(costLicenses),
  licensed: z.boolean().default(false),
  certainty: z.enum(costCertainties),
});
export type CostSource = z.infer<typeof sourceSchema>;

/** Kostenmodell einer Teilefamilie (`cost_family.model`) */
export const costFamilyModelSchema = z.object({
  /** Einheit der Rechnung, z. B. „dm²“ */
  unit: z.string().min(1),
  materials: z.array(
    z.object({
      key: z.string().min(1),
      name: z.string().min(1),
      /** Cent je Einheit beim Indexwert 100 */
      baseCents: z.number().int().min(0),
      /** Name der Quelle in `market_source`, sonst fester Wert */
      index: z.string().min(1).nullable(),
      source: sourceSchema,
    }),
  ),
  process: z.array(
    z.object({
      key: z.string().min(1),
      name: z.string().min(1),
      /** Minuten je Einheit */
      minutes: z.number().min(0),
      /** Kostensatz in Cent je Stunde */
      rateCents: z.number().int().min(0),
      source: sourceSchema,
    }),
  ),
  /** Anteile am Soll-Preis in Prozent */
  overheadPercent: z.number().min(0).max(50),
  marginPercent: z.number().min(0).max(50),
  /** Ausschuss im Branchenmodell in Prozent */
  scrapPercent: z.number().min(0).max(100),
  overheadSource: sourceSchema,
});
export type CostFamilyModel = z.infer<typeof costFamilyModelSchema>;

/** Ist je Lieferant (`cost_price`): Preis je Einheit, Volumen, Ausschuss, bekannte Aufschlüsselung */
export interface CostActual {
  relationshipId: string;
  supplier: string;
  unitCents: number;
  volumeCents: number;
  scrapPercent: number | null;
  /** Cent je Einheit je Block (Schlüssel aus materials oder process), soweit aus Angeboten bekannt */
  breakdown: Record<string, number>;
}

export interface ShouldCostBlock {
  key: 'material' | 'prozess' | 'gemeinkosten' | 'marge';
  cents: number;
  /** Anteil am Soll-Preis in ganzen Prozent */
  percent: number;
  sources: string[];
  certainty: CostCertainty;
}

export interface ShouldCostLine {
  key: string;
  name: string;
  block: 'material' | 'prozess';
  cents: number;
}

export interface CostDriver {
  key: string;
  name: string;
  kind: 'block' | 'ausschuss';
  /** Abweichung in Prozent gegen das Modell, beim Ausschuss Ist und Branchenwert */
  deviationPercent: number;
  actual?: number;
  expected?: number;
  driver: boolean;
}

export interface CostGap {
  relationshipId: string;
  supplier: string;
  shouldCents: number;
  actualCents: number;
  /** Abstand in Prozent, zwei Nachkommastellen */
  gapPercent: number;
  volumeCents: number;
  drivers: CostDriver[];
}

export interface ShouldCostResult {
  unit: string;
  shouldCents: number;
  lines: ShouldCostLine[];
  blocks: ShouldCostBlock[];
  gaps: CostGap[];
  /** Mit dem Volumen gewichteter Abstand der Familie in Prozent, zwei Nachkommastellen */
  weightedGapPercent: number | null;
  certainty: CostCertainty;
  /** Quellen, die nicht zählen (lizenzpflichtig ohne Lizenz, T8-WZ2) */
  skipped: string[];
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const rank: Record<CostCertainty, number> = { niedrig: 0, mittel: 1, hoch: 2 };
const lowest = (levels: CostCertainty[]): CostCertainty =>
  levels.reduce<CostCertainty>((low, level) => (rank[level] < rank[low] ? level : low), 'hoch');
const usable = (source: CostSource) => source.license !== 'lizenzpflichtig' || source.licensed;

/**
 * Soll-Kosten einer Familie (T8-WZ1: gleiche Daten, dieselben Cent). `indexValues` je Quelle der
 * zuletzt bekannte Indexwert (100 = Basis).
 */
export function shouldCostOf(
  model: CostFamilyModel,
  indexValues: Record<string, number>,
  actuals: CostActual[],
): ShouldCostResult {
  const skipped: string[] = [];
  const lines: ShouldCostLine[] = [];
  for (const material of model.materials) {
    if (!usable(material.source)) {
      skipped.push(material.source.label);
      continue;
    }
    const factor = material.index ? (indexValues[material.index] ?? 100) / 100 : 1;
    lines.push({
      key: material.key,
      name: material.name,
      block: 'material',
      cents: Math.round(material.baseCents * factor),
    });
  }
  for (const step of model.process) {
    if (!usable(step.source)) {
      skipped.push(step.source.label);
      continue;
    }
    lines.push({
      key: step.key,
      name: step.name,
      block: 'prozess',
      cents: Math.round((step.minutes * step.rateCents) / 60),
    });
  }
  const material = lines
    .filter((line) => line.block === 'material')
    .reduce((s, l) => s + l.cents, 0);
  const process = lines.filter((line) => line.block === 'prozess').reduce((s, l) => s + l.cents, 0);
  const share = (model.overheadPercent + model.marginPercent) / 100;
  const shouldCents = Math.round((material + process) / (1 - share));
  const overhead = Math.round((shouldCents * model.overheadPercent) / 100);
  const margin = shouldCents - material - process - overhead;
  const percent = (cents: number) =>
    shouldCents > 0 ? Math.round((cents * 100) / shouldCents) : 0;
  const materialSources = model.materials.filter((m) => usable(m.source));
  const processSources = model.process.filter((p) => usable(p.source));
  const blocks: ShouldCostBlock[] = [
    {
      key: 'material',
      cents: material,
      percent: percent(material),
      sources: [...new Set(materialSources.map((m) => m.source.label))],
      certainty: lowest(materialSources.map((m) => m.source.certainty)),
    },
    {
      key: 'prozess',
      cents: process,
      percent: percent(process),
      sources: [...new Set(processSources.map((p) => p.source.label))],
      certainty: lowest(processSources.map((p) => p.source.certainty)),
    },
    {
      key: 'gemeinkosten',
      cents: overhead,
      percent: percent(overhead),
      sources: [model.overheadSource.label],
      certainty: model.overheadSource.certainty,
    },
    {
      key: 'marge',
      cents: margin,
      percent: percent(margin),
      sources: [model.overheadSource.label],
      certainty: model.overheadSource.certainty,
    },
  ];
  const gaps: CostGap[] = actuals
    .filter((actual) => actual.unitCents > 0 && actual.volumeCents > 0)
    .map((actual) => {
      const drivers: CostDriver[] = lines
        .filter((line) => actual.breakdown[line.key] !== undefined && line.cents > 0)
        .map((line) => {
          const deviation = round2(((actual.breakdown[line.key] ?? 0) * 100) / line.cents - 100);
          return {
            key: line.key,
            name: line.name,
            kind: 'block' as const,
            deviationPercent: deviation,
            driver: deviation > 10,
          };
        });
      if (actual.scrapPercent !== null) {
        drivers.push({
          key: 'ausschuss',
          name: 'Ausschuss',
          kind: 'ausschuss',
          deviationPercent: round2(actual.scrapPercent - model.scrapPercent),
          actual: actual.scrapPercent,
          expected: model.scrapPercent,
          driver: actual.scrapPercent > model.scrapPercent,
        });
      }
      return {
        relationshipId: actual.relationshipId,
        supplier: actual.supplier,
        shouldCents,
        actualCents: actual.unitCents,
        gapPercent:
          shouldCents > 0 ? round2(((actual.unitCents - shouldCents) * 100) / shouldCents) : 0,
        volumeCents: actual.volumeCents,
        drivers,
      };
    })
    .sort((a, b) => b.gapPercent - a.gapPercent || a.supplier.localeCompare(b.supplier));
  const volume = gaps.reduce((sum, gap) => sum + gap.volumeCents, 0);
  const weightedGapPercent =
    volume > 0
      ? round2(gaps.reduce((sum, gap) => sum + gap.gapPercent * gap.volumeCents, 0) / volume)
      : null;
  return {
    unit: model.unit,
    shouldCents,
    lines,
    blocks,
    gaps,
    weightedGapPercent,
    certainty: lowest(blocks.map((block) => block.certainty)),
    skipped: [...new Set(skipped)],
  };
}

// Ansicht (API → Web): Blatt „Soll-Kosten“ und Abschnitt an der Warengruppe

export const costDriverSchema = z.object({
  key: z.string(),
  name: z.string(),
  kind: z.enum(['block', 'ausschuss']),
  deviationPercent: z.number(),
  actual: z.number().optional(),
  expected: z.number().optional(),
  driver: z.boolean(),
});

export const costGapSchema = z.object({
  relationshipId: z.uuid(),
  supplier: z.string(),
  shouldCents: z.number().int(),
  actualCents: z.number().int(),
  gapPercent: z.number(),
  volumeCents: z.number().int(),
  drivers: z.array(costDriverSchema),
});

export const shouldCostViewSchema = z.object({
  family: z.object({
    key: z.string(),
    name: z.string(),
    description: z.string(),
    parts: z.number().int(),
    partsTotal: z.number().int(),
  }),
  builtAt: z.iso.datetime(),
  unit: z.string(),
  shouldCents: z.number().int(),
  currency: z.string(),
  blocks: z.array(
    z.object({
      key: z.enum(['material', 'prozess', 'gemeinkosten', 'marge']),
      cents: z.number().int(),
      percent: z.number().int(),
      sources: z.array(z.string()),
      certainty: z.enum(costCertainties),
    }),
  ),
  gaps: z.array(costGapSchema),
  weightedGapPercent: z.number().nullable(),
  certainty: z.enum(costCertainties),
  /** Datenbasis mit Sicherheit */
  basis: z.array(
    z.object({ label: z.string(), detail: z.string(), certainty: z.enum(costCertainties) }),
  ),
  skipped: z.array(z.string()),
  /** Lieferanten der Warengruppe, die auslaufen und nicht gerechnet sind */
  phasedOut: z.array(z.string()),
});
export type ShouldCostView = z.infer<typeof shouldCostViewSchema>;

/** Abschnitt „Abstand zu den Soll-Kosten“ an der Warengruppe: je Familie der letzte Lauf */
export const categoryCostSchema = z.object({
  families: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      weightedGapPercent: z.number().nullable(),
      gaps: z.array(
        z.object({ relationshipId: z.uuid(), supplier: z.string(), gapPercent: z.number() }),
      ),
    }),
  ),
});
export type CategoryCost = z.infer<typeof categoryCostSchema>;
