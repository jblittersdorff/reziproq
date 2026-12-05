import { z } from 'zod';
import { strategySourceSchema } from './strategy-parts.js';

// MS-01 (K6-e, E-K6-16 ff.): Marktsignale. Ein Signal entsteht, wenn eine Reihe die Schwelle der
// Warengruppe gegenüber dem Basismonat überschreitet. Die Wirkung je Beziehung rechnet die
// Wert-Engine hier aus Kostenstruktur und Vertragsangaben, mit Rechenweg (T6-20). Ein Signal ändert
// keinen Plan, kein Mandat und keinen Deal; es erzeugt Hinweise und Entwürfe (T6-MS1, E-K6-4).

export const marketSignalStates = ['neu', 'uebernommen', 'verworfen'] as const;
export type MarketSignalState = (typeof marketSignalStates)[number];
export const marketSignalTopics = ['rohstoff', 'vorlauf', 'kapazitaet'] as const;
export const marketTermKinds = ['klausel', 'keine', 'festpreis', 'beobachten'] as const;
export type MarketTermKind = (typeof marketTermKinds)[number];
/** Status je Beziehung (MS-01 Ablauf 2) */
export const marketEffectStatuses = ['klausel', 'risiko', 'geschuetzt', 'beobachten'] as const;
export type MarketEffectStatus = (typeof marketEffectStatuses)[number];
export const marketSourceLicenses = ['frei', 'eigene', 'lizenzpflichtig'] as const;

/** Ohne Klausel: Spanne für die Verhandlung ±25 % um den Punktwert (E-K6-16) */
export const marketClaimSpread = 0.25;
/** Spannen auf 5 T€ gerundet (in Cent) */
const roundingCents = 500_000;

export const marketEffectSchema = z.object({
  relationshipId: z.uuid(),
  supplier: z.string(),
  status: z.enum(marketEffectStatuses),
  /** Angabe aus dem Vertrag, z. B. „Kupferklausel kommt bis 19.12.“ */
  note: z.string().nullable(),
  /** Woher die Angabe stammt, z. B. „Zusage aus dem JBP“ */
  sourceLabel: z.string(),
  basePeriod: z.iso.date().nullable(),
  thresholdPercent: z.number().nullable(),
  /** Änderung gegenüber dem Basismonat der Angabe, in Prozent */
  changePercent: z.number(),
  costSharePercent: z.number(),
  startsOn: z.iso.date().nullable(),
  fixedUntil: z.iso.date().nullable(),
  /** Volumen im Jahr, das dem Index folgt */
  volumeCents: z.number().int().nullable(),
  /** Preiswirkung in Prozent: Kostenanteil × wirksame Änderung */
  pricePercent: z.number().nullable(),
  /** Punktwert im Jahr vor dem Runden (Rechenweg) */
  pointCents: z.number().int().nullable(),
  /** Betrag im Jahr; ohne Klausel als Spanne */
  lowCents: z.number().int().nullable(),
  highCents: z.number().int().nullable(),
  /** Ohne Klausel: Quartal, in dem eine Nachforderung möglich ist */
  claimQuarter: z.number().int().min(1).max(4).nullable(),
});
export type MarketEffect = z.infer<typeof marketEffectSchema>;

/** Was der Vertrag mit einer Beziehung zum Index sagt (market_term) */
export interface MarketTermInput {
  relationshipId: string;
  supplier: string;
  kind: MarketTermKind;
  basePeriod: string | null;
  thresholdPercent: number | null;
  startsOn: string | null;
  fixedUntil: string | null;
  volumeCents: number | null;
  note: string | null;
  sourceLabel: string;
}

const roundTo = (cents: number) => Math.round(cents / roundingCents) * roundingCents;
/** Das Quartal nach dem Monat eines Datums (November → Q1) */
const quarterAfter = (date: string) =>
  ((Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1) % 4) + 1;
/** Betrag in Cent: Volumen × Kostenanteil × Änderung (beides in Prozent) */
const amountOf = (volumeCents: number | null, sharePercent: number, changePercent: number) =>
  volumeCents === null
    ? null
    : Math.round((((volumeCents * sharePercent) / 100) * changePercent) / 100);

/**
 * Wirkung je Beziehung (Wert-Engine, MS-01 Ablauf 2, E-K6-16): Klausel = Volumen × Kostenanteil ×
 * (Änderung − Schwelle); ohne Klausel = Volumen × Kostenanteil × Änderung, als Spanne ±25 % auf 5 T€;
 * ein Festpreis über den Tag des Signals hinaus schützt; beobachten ohne Zahl. Sinkt der Index ohne
 * Klausel, droht keine Nachforderung: beobachten.
 */
export function marketEffectOf(
  term: MarketTermInput,
  signal: { costSharePercent: number; changePercent: number; detectedOn: string },
): MarketEffect {
  const share = signal.costSharePercent;
  const change = signal.changePercent;
  const base: MarketEffect = {
    relationshipId: term.relationshipId,
    supplier: term.supplier,
    status: 'beobachten',
    note: term.note,
    sourceLabel: term.sourceLabel,
    basePeriod: term.basePeriod,
    thresholdPercent: term.thresholdPercent,
    changePercent: change,
    costSharePercent: share,
    startsOn: term.startsOn,
    fixedUntil: term.fixedUntil,
    volumeCents: term.volumeCents,
    pricePercent: null,
    pointCents: null,
    lowCents: null,
    highCents: null,
    claimQuarter: null,
  };
  if (term.kind === 'beobachten') return base;
  if (term.kind === 'festpreis' && term.fixedUntil && term.fixedUntil >= signal.detectedOn) {
    return { ...base, status: 'geschuetzt' };
  }
  if (term.kind === 'klausel') {
    const threshold = term.thresholdPercent ?? 0;
    const effective = Math.sign(change) * Math.max(0, Math.abs(change) - threshold);
    const amount = amountOf(term.volumeCents, share, effective);
    return {
      ...base,
      status: 'klausel',
      pricePercent: (share * effective) / 100,
      pointCents: amount,
      lowCents: amount,
      highCents: amount,
    };
  }
  if (change <= 0) return base;
  const point = amountOf(term.volumeCents, share, change);
  return {
    ...base,
    status: 'risiko',
    pricePercent: (share * change) / 100,
    pointCents: point,
    lowCents: point === null ? null : roundTo(point * (1 - marketClaimSpread)),
    highCents: point === null ? null : roundTo(point * (1 + marketClaimSpread)),
    claimQuarter: quarterAfter(signal.detectedOn),
  };
}

const statusRank: Record<MarketEffectStatus, number> = {
  klausel: 0,
  risiko: 1,
  geschuetzt: 2,
  beobachten: 3,
};

/** Reihenfolge im Blatt: Klausel, Risiko, geschützt, beobachten; darin nach Volumen */
export function sortEffects(effects: MarketEffect[]): MarketEffect[] {
  return [...effects].sort(
    (a, b) =>
      statusRank[a.status] - statusRank[b.status] ||
      (b.volumeCents ?? -1) - (a.volumeCents ?? -1) ||
      a.supplier.localeCompare(b.supplier, 'de'),
  );
}

// ——— Vorschläge (MS-01 Ablauf 3)

/**
 * hinweis: Hinweis in der Akte der Beziehung (nur Käufer), an der Basis festhalten; teil4: Klausel in
 * die Ausschreibung (Strategie, Teil 4); teil3: Risiko in der Strategie (Teil 3, SWOT T)
 */
export const marketProposalKinds = ['hinweis', 'teil4', 'teil3'] as const;
export type MarketProposalKind = (typeof marketProposalKinds)[number];

export const marketProposalSchema = z.object({
  kind: z.enum(marketProposalKinds),
  relationshipId: z.uuid().nullable(),
  supplier: z.string().nullable(),
  basePeriod: z.iso.date().nullable(),
  thresholdPercent: z.number().nullable(),
  sourceLabel: z.string().nullable(),
  /** teil3: Kürzel des neuen Risikos, z. B. T3; steht fest, sobald es in einer Version steht */
  code: z.string().nullable().optional(),
  /** teil4: Vergabe, in deren Ausschreibung die Klausel kommt */
  award: z.string().nullable().optional(),
});
export type MarketProposal = z.infer<typeof marketProposalSchema>;

/**
 * Je Beziehung mit Klausel ein Hinweis (an der Basis festhalten), je Beziehung mit Risiko eine Klausel
 * für die Ausschreibung (Basis und Schwelle der Warengruppe), für die Warengruppe ein Risiko, wenn
 * eine Beziehung betroffen ist
 */
export function marketProposalsOf(
  effects: MarketEffect[],
  exposure: { basePeriod: string; thresholdPercent: number },
): MarketProposal[] {
  const clauses = effects.filter((effect) => effect.status === 'klausel');
  const risks = effects.filter((effect) => effect.status === 'risiko');
  return [
    ...clauses.map((effect) => ({
      kind: 'hinweis' as const,
      relationshipId: effect.relationshipId,
      supplier: effect.supplier,
      basePeriod: effect.basePeriod,
      thresholdPercent: effect.thresholdPercent,
      sourceLabel: effect.sourceLabel,
    })),
    ...risks.map((effect) => ({
      kind: 'teil4' as const,
      relationshipId: effect.relationshipId,
      supplier: effect.supplier,
      basePeriod: exposure.basePeriod,
      thresholdPercent: exposure.thresholdPercent,
      sourceLabel: null,
    })),
    ...(clauses.length + risks.length > 0
      ? [
          {
            kind: 'teil3' as const,
            relationshipId: null,
            supplier: null,
            basePeriod: null,
            thresholdPercent: null,
            sourceLabel: null,
          },
        ]
      : []),
  ];
}

/** Änderung in Prozent mit einer Nachkommastelle */
export function changePercentOf(base: number, latest: number): number {
  return Math.round((latest / base - 1) * 1000) / 10;
}

// ——— Blatt „Marktsignal“ und Listen (Vorlage K6-Signal, WG-Uebersicht, WG-Start)

export const marketProposalViewSchema = marketProposalSchema.extend({
  code: z.string().nullable(),
  award: z.string().nullable(),
});
export type MarketProposalView = z.infer<typeof marketProposalViewSchema>;

/** GET /api/marktsignale/:id */
export const marketSignalViewSchema = z.object({
  id: z.uuid(),
  kind: z.enum(marketSignalTopics),
  title: z.string(),
  detail: z.string().nullable(),
  state: z.enum(marketSignalStates),
  /** Stoff der Reihe, z. B. „Kupfer“ */
  material: z.string().nullable(),
  changePercent: z.number().nullable(),
  costSharePercent: z.number().nullable(),
  detectedAt: z.iso.datetime({ offset: true }),
  group: z.object({ id: z.uuid(), name: z.string() }),
  source: z
    .object({
      name: z.string(),
      license: z.enum(marketSourceLicenses),
      schedule: z.string(),
      owner: z.string().nullable(),
    })
    .nullable(),
  sentence: z.string().nullable(),
  sources: z.array(strategySourceSchema).min(1),
  effects: z.array(marketEffectSchema),
  proposals: z.array(marketProposalViewSchema),
  /** Version im Entwurf, in die übernommene Entwürfe kommen; null ohne offene Version */
  openVersion: z.number().int().nullable(),
  /** Version, in die das Signal geschrieben wurde */
  appliedVersion: z.number().int().nullable(),
  decidedBy: z.string().nullable(),
  decidedAt: z.iso.datetime({ offset: true }).nullable(),
  declineReason: z.string().nullable(),
  canDecide: z.boolean(),
});
export type MarketSignalView = z.infer<typeof marketSignalViewSchema>;

/** Zeile in den Listen an Warengruppen und Warengruppe */
export const marketSignalItemSchema = z.object({
  id: z.uuid(),
  groupId: z.uuid(),
  groupName: z.string(),
  title: z.string(),
  detail: z.string().nullable(),
  /** Beziehungen mit Klausel oder Risiko („trifft …“) */
  affected: z.array(z.string()),
  state: z.enum(marketSignalStates),
  /** Neu und mit Vorschlägen: Chip „neu“, öffnet das Blatt */
  open: z.boolean(),
  detectedAt: z.iso.datetime({ offset: true }),
});
export type MarketSignalItem = z.infer<typeof marketSignalItemSchema>;

/** POST /api/marktsignale/:id/entscheiden (Werkzeug market.accept_proposals, nur Mensch) */
export const marketSignalDecisionSchema = z
  .object({
    decision: z.enum(['uebernehmen', 'verwerfen']),
    reason: z.string().trim().min(3).max(1000).optional(),
  })
  .strict()
  .refine((body) => body.decision !== 'verwerfen' || Boolean(body.reason), {
    message: 'Grund fehlt',
    path: ['reason'],
  });
export type MarketSignalDecision = z.infer<typeof marketSignalDecisionSchema>;
