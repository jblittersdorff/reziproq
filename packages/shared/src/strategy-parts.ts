import { z } from 'zod';
import { goalWatchConfigSchema, hypothesisDraftSchema } from './hypotheses.js';
import { mandatePointChangeSchema, mandatePointKeepSchema } from './mandate-proposals.js';
import { shareRuleSchema } from './share-scenarios.js';
import { sourcingConfigSchema } from './sourcing.js';
import { strategyValueBasisSchema, strategyValueTypes } from './strategy-value.js';

// ST-01 (K6-a, E-K6-7 ff.): Warengruppenstrategie als Version in vier Teilen. Reziproq schlägt
// Aussagen vor, das Team übernimmt oder verwirft sie, Lead oder Commodity Manager bestätigen Teil
// für Teil (E-K0-28). Vorschläge zählen erst nach der Übernahme (T6-19).

export const strategyVersionStatuses = [
  'entwurf',
  'vorgelegt',
  'freigegeben',
  'wiedervorlage',
  'abgeloest',
] as const;
export type StrategyVersionStatus = (typeof strategyVersionStatuses)[number];
export const strategyPartStates = ['entwurf', 'jetzt', 'bestaetigt'] as const;
export type StrategyPartState = (typeof strategyPartStates)[number];
export const strategyItemOrigins = ['human', 'reziproq', 'signal'] as const;
export type StrategyItemOrigin = (typeof strategyItemOrigins)[number];
export const strategyItemStates = ['vorschlag', 'gewaehlt', 'bestaetigt', 'verworfen'] as const;
export type StrategyItemState = (typeof strategyItemStates)[number];
export const strategyItemKinds = [
  'team',
  'produktgruppe',
  'meilenstein',
  'ziel',
  'begruendung',
  'lage',
  'swot',
  'hebel',
  'map',
  'initiative',
  'vergabe',
  'mandat',
  // SZ-01 (K8-c.1): Regel für Anteile in Teil 4, z. B. „Versorgung mindestens 95 %“
  'regel',
] as const;
export type StrategyItemKind = (typeof strategyItemKinds)[number];
export const strategyParts = [1, 2, 3, 4] as const;
export type StrategyPartNumber = (typeof strategyParts)[number];
/** Ziele in fünf Dimensionen (ST-01, Warengruppe) */
export const strategyDimensions = [
  'lieferkette',
  'qualitaet',
  'kosten',
  'technologie',
  'nachhaltigkeit',
] as const;
export const strategySourceKinds = [
  'daten',
  'oeffentlich',
  'signal',
  'team',
  'vorversion',
] as const;
export const strategySections = ['intern', 'lieferanten', 'markt'] as const;
export const strategyQuadrants = ['s', 'w', 'o', 't'] as const;
export const strategyTargetTypes = ['hoch', 'mittel', 'niedrig', 'beenden'] as const;
export const strategyRelations = ['stark', 'ausbaufaehig', 'schwach'] as const;
export const strategyCertainties = ['hoch', 'mittel', 'niedrig'] as const;

export const strategySourceSchema = z.object({
  label: z.string().min(1),
  kind: z.enum(strategySourceKinds),
});
export type StrategySource = z.infer<typeof strategySourceSchema>;

/**
 * Inhalt einer Aussage. Jede Art nutzt die Felder, die sie braucht; `title` hat jede, `short` nennt
 * sie kurz in „Seit Version x geändert“.
 */
export const strategyItemBodySchema = z.object({
  title: z.string().min(1),
  short: z.string().min(1).optional(),
  detail: z.string().min(1).optional(),
  // Rahmen und Ziele
  role: z.string().min(1).optional(),
  due: z.iso.date().optional(),
  dimension: z.enum(strategyDimensions).optional(),
  /** Kennzahl eines Ziels, z. B. „ppm, umsatzgewichtet“ */
  metric: z.string().min(1).optional(),
  ist: z.string().min(1).optional(),
  /** Wert im nächsten Jahr (Ist → nächstes Jahr → Ziel) */
  next: z.string().min(1).optional(),
  soll: z.string().min(1).optional(),
  deferredReason: z.string().min(1).optional(),
  // Lage
  section: z.enum(strategySections).optional(),
  today: z.string().min(1).optional(),
  future: z.string().min(1).optional(),
  // Richtung
  quadrant: z.enum(strategyQuadrants).optional(),
  pairing: z.array(z.string().min(1)).optional(),
  shareNow: z.number().min(0).max(100).optional(),
  shareTarget: z.number().min(0).max(100).optional(),
  targetType: z.enum(strategyTargetTypes).optional(),
  relation: z.enum(strategyRelations).optional(),
  // Umsetzung. Den Wert rechnet die Wert-Engine (G-6, K6-c), nicht die Aussage
  certainty: z.enum(strategyCertainties).optional(),
  period: z.string().min(1).optional(),
  /** Wertart und Rechenweg einer Initiative für die Wert-Engine (K6-c, G-6) */
  valueType: z.enum(strategyValueTypes).optional(),
  basis: strategyValueBasisSchema.optional(),
  /** Mandat-Vorschlag je Lieferant (Aussage „mandat“, MV-01): Änderungen und was bleibt */
  points: z.array(mandatePointChangeSchema).optional(),
  keeps: z.array(mandatePointKeepSchema).optional(),
  /** Volumen einer Vergabe in Cent (EUR) */
  volumeCents: z.number().int().min(0).optional(),
  /** Prüffragen je Zieldimension (Vergabe) */
  checks: z
    .array(z.object({ dimension: z.enum(strategyDimensions), question: z.string().min(1) }))
    .optional(),
  /** WT-01 (K8-a, E-K8-8): Angaben zur Hypothese an Hebel oder Initiative */
  hypothesis: hypothesisDraftSchema.optional(),
  /** WT-01 (K8-a, E-K8-11): Kennzahl eines Ziels für den Zielwächter */
  watch: goalWatchConfigSchema.optional(),
  /** SZ-01 (K8-c.1): Prüfung einer Regel für Anteile (Aussage „regel“) */
  rule: shareRuleSchema.optional(),
  /** VG-01 (K8-d.1, E-K8-19): Angaben, mit denen Reziproq die Vergabe vorbereitet */
  sourcing: sourcingConfigSchema.optional(),
});
export type StrategyItemBody = z.infer<typeof strategyItemBodySchema>;

export const strategyItemSchema = z.object({
  id: z.uuid(),
  kind: z.enum(strategyItemKinds),
  code: z.string().nullable(),
  body: strategyItemBodySchema,
  origin: z.enum(strategyItemOrigins),
  state: z.enum(strategyItemStates),
  sources: z.array(strategySourceSchema).min(1),
  changedSincePrevious: z.boolean(),
  changeNote: z.string().nullable(),
});
export type StrategyItem = z.infer<typeof strategyItemSchema>;

export const strategyPartSchema = z.object({
  id: z.uuid(),
  part: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  state: z.enum(strategyPartStates),
  confirmedAt: z.iso.datetime({ offset: true }).nullable(),
  confirmedBy: z.string().nullable(),
  /** Lässt sich jetzt bestätigen (keine offenen Vorschläge, Teile davor bestätigt) */
  confirmable: z.boolean(),
  items: z.array(strategyItemSchema),
});
export type StrategyPart = z.infer<typeof strategyPartSchema>;

export const strategyQuestionSchema = z.object({
  id: z.uuid(),
  question: z.string(),
  to: z.object({ id: z.string(), name: z.string() }),
  /** Wofür: Titel der Aussage oder das Thema der Frage */
  topic: z.string().nullable(),
  answer: z.string().nullable(),
  unknown: z.boolean(),
  answeredAt: z.iso.datetime({ offset: true }).nullable(),
  answeredBy: z.string().nullable(),
  /** Die angefragte Person oder Lead und Commodity Manager dürfen antworten (E-K6-12) */
  canAnswer: z.boolean(),
});
export type StrategyQuestion = z.infer<typeof strategyQuestionSchema>;

/** Antwort auf eine Frage an das Team: Text oder „Weiß ich nicht“ (E-K6-12) */
export const strategyAnswerSchema = z.union([
  z.object({ answer: z.string().trim().min(1).max(2000), unknown: z.literal(false).optional() }),
  z.object({ unknown: z.literal(true) }),
]);
export type StrategyAnswer = z.infer<typeof strategyAnswerSchema>;

/** GET /api/warengruppen/:id/strategie/teile?version=: eine Version der Strategie in vier Teilen */
export const strategyViewSchema = z.object({
  group: z.object({ id: z.uuid(), name: z.string() }),
  version: z
    .object({
      id: z.uuid(),
      year: z.number().int(),
      version: z.number().int(),
      status: z.enum(strategyVersionStatuses),
      previous: z
        .object({ version: z.number().int(), createdAt: z.iso.datetime({ offset: true }) })
        .nullable(),
      releasePlannedOn: z.iso.date().nullable(),
      releasedAt: z.iso.datetime({ offset: true }).nullable(),
      /** Teile bis drei Arbeitstage vor der geplanten Freigabe (E-K6-8) */
      partsDueOn: z.iso.date().nullable(),
      continuedAt: z.iso.datetime({ offset: true }).nullable(),
      continuedNote: z.string().nullable(),
      /** Verschiedene Quellen aller Aussagen der Version */
      sources: z.number().int(),
    })
    .nullable(),
  versions: z.array(
    z.object({
      version: z.number().int(),
      year: z.number().int(),
      status: z.enum(strategyVersionStatuses),
    }),
  ),
  parts: z.array(strategyPartSchema),
  questions: z.array(strategyQuestionSchema),
  /** Wert der Strategie aus den übernommenen Initiativen (K6-c, T6-18) */
  value: z.object({
    lines: z.array(
      z.object({
        itemId: z.uuid(),
        title: z.string(),
        valueType: z.enum(strategyValueTypes),
        certainty: z.enum(strategyCertainties),
        basis: strategyValueBasisSchema,
        lowCents: z.number().int(),
        highCents: z.number().int(),
        counted: z.boolean(),
      }),
    ),
    totals: z.array(
      z.object({
        valueType: z.enum(strategyValueTypes),
        lowCents: z.number().int(),
        highCents: z.number().int(),
        initiatives: z.number().int(),
      }),
    ),
  }),
  /** Leitfragen je Teil (Index 0 bis 3) aus den bisherigen Schritten (WG-01 bis WG-20) */
  guide: z.array(z.array(z.string())).length(4),
  can: z.object({
    decide: z.boolean(),
    confirm: z.boolean(),
    /** „Entwurf fortschreiben“: geltende Version ohne offenen Entwurf, Lead oder CM (E-K6-11) */
    continue: z.boolean(),
  }),
});
export type StrategyView = z.infer<typeof strategyViewSchema>;

/** Schritte der bisherigen Strategie (WG-04) je Teil: 1–2, 3–5, 6 und 9, 7–8 */
export const strategyStepParts: Record<number, StrategyPartNumber> = {
  1: 1,
  2: 1,
  3: 2,
  4: 2,
  5: 2,
  6: 3,
  9: 3,
  7: 4,
  8: 4,
};

export const strategyDecisions = ['uebernehmen', 'verwerfen'] as const;
export const strategyDecisionSchema = z.object({ decision: z.enum(strategyDecisions) });
export type StrategyDecision = z.infer<typeof strategyDecisionSchema>;

/** Aussagen, die zählen: übernommen oder bestätigt (T6-19) */
export const countsInStrategy = (item: Pick<StrategyItem, 'state'>) =>
  item.state === 'gewaehlt' || item.state === 'bestaetigt';

/**
 * E-K8-24: Im Wertbericht hängt an einer offenen Strategie auch der Wert ihrer Vorschläge, solange
 * niemand sie verworfen hat (Vorlage K4-Wertbericht: 210 bis 310 T€ am 23.11.)
 */
export const countsInReport = (item: Pick<StrategyItem, 'state'>) => item.state !== 'verworfen';

/**
 * E-K6-8: Ein Teil lässt sich bestätigen, wenn er keine offenen Vorschläge hat und die Teile davor
 * bestätigt sind. Bestätigte Teile nicht noch einmal.
 */
export function confirmableParts(
  parts: { part: number; state: StrategyPartState; items: Pick<StrategyItem, 'state'>[] }[],
): number[] {
  const sorted = [...parts].sort((a, b) => a.part - b.part);
  const result: number[] = [];
  for (const part of sorted) {
    if (part.state === 'bestaetigt') continue;
    const before = sorted.filter((other) => other.part < part.part);
    if (before.some((other) => other.state !== 'bestaetigt')) continue;
    if (part.items.some((item) => item.state === 'vorschlag')) continue;
    result.push(part.part);
  }
  return result;
}

/** Das Datum count Arbeitstage (Mo bis Fr) vor date */
export function workdaysBefore(date: string, count: number): string {
  const day = new Date(`${date}T12:00:00Z`);
  let left = count;
  while (left > 0) {
    day.setUTCDate(day.getUTCDate() - 1);
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6) left -= 1;
  }
  return day.toISOString().slice(0, 10);
}

/** E-K6-8: Die Teile sind drei Arbeitstage vor der geplanten Freigabe fällig (Mo bis Fr). */
export function strategyPartsDueOn(releasePlannedOn: string | null): string | null {
  return releasePlannedOn ? workdaysBefore(releasePlannedOn, 3) : null;
}

/** E-K6-18: Reziproq legt den nächsten Entwurf 10 Arbeitstage vor dem Review an */
export function strategyDraftDueOn(reviewOn: string | null): string | null {
  return reviewOn ? workdaysBefore(reviewOn, 10) : null;
}

/** Verschiedene Quellen (nach Bezeichnung) in den Aussagen */
export function distinctSources(items: Pick<StrategyItem, 'sources'>[]): number {
  return new Set(items.flatMap((item) => item.sources.map((source) => source.label))).size;
}

// ——— K6-b.2 (E-K6-10): Autor, Bereitschaft vor dem Start (T6-22) und Entwurf aus Daten

export const strategyReadinessKeys = ['spend', 'rating', 'parent', 'costs', 'roadmap'] as const;
export type StrategyReadinessKey = (typeof strategyReadinessKeys)[number];

/** GET /api/warengruppen/:id/strategie/bereitschaft */
export const strategyReadinessSchema = z.object({
  group: z.object({ id: z.uuid(), name: z.string() }),
  year: z.number().int(),
  items: z.array(
    z.object({
      key: z.enum(strategyReadinessKeys),
      present: z.boolean(),
      /** Ohne diese Daten startet der Autor nicht */
      required: z.boolean(),
      /** Kennzahlen zur Angabe, z. B. Spend und Zahl der Lieferanten */
      spendCents: z.number().int().nullable(),
      suppliers: z.number().int().nullable(),
    }),
  ),
  lead: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** Wer den Entwurf bekommt: das Team der Warengruppe */
  team: z.number().int(),
  canStart: z.boolean(),
  /** Warum nicht: offene Version, fehlender Spend, keine Rechte */
  blocked: z.enum(['entwurf_offen', 'spend_fehlt', 'keine_berechtigung']).nullable(),
});
export type StrategyReadiness = z.infer<typeof strategyReadinessSchema>;

/** Was der Autor aus den Daten der Warengruppe liest */
export interface StrategyFacts {
  group: string;
  year: number;
  team: { name: string; role: string }[];
  productGroups: { name: string; description: string | null }[];
  /** Spend im letzten vollen Jahr je Lieferant (Cent), absteigend */
  suppliers: { name: string; spendCents: number; segment: string | null }[];
  spendYear: number;
  initiatives: { title: string; supplier: string }[];
  missing: StrategyReadinessKey[];
}

export interface StrategyDraftItem {
  part: StrategyPartNumber;
  kind: StrategyItemKind;
  code?: string;
  body: StrategyItemBody;
  sources: StrategySource[];
}

/**
 * E-K6-10: Der Autor schreibt aus Daten, ohne Modell: Team und Produktgruppen (Teil 1), Umsatz und
 * Verteilung der Lieferanten mit Segment (Teil 2), Supplier Map mit dem Anteil von heute als
 * Vorschlag für morgen (Teil 3), Initiativen der Beziehungen (Teil 4). Alles mit Quelle; was fehlt,
 * wird eine Frage an das Team.
 */
export function draftStrategyFromFacts(facts: StrategyFacts): {
  items: StrategyDraftItem[];
  questions: { key: StrategyReadinessKey; question: string; topic: string }[];
} {
  const erp = (label: string): StrategySource => ({ label, kind: 'daten' });
  const total = facts.suppliers.reduce((sum, entry) => sum + entry.spendCents, 0);
  const share = (cents: number) => (total > 0 ? Math.round((cents / total) * 100) : 0);
  const top = facts.suppliers.slice(0, 4);
  const rest = facts.suppliers.slice(4);
  const restShare = rest.reduce((sum, entry) => sum + share(entry.spendCents), 0);
  const millions = (cents: number) =>
    `${(Math.round(cents / 10_000_000) / 10).toFixed(1).replace('.', ',')} Mio. €`;
  const items: StrategyDraftItem[] = [
    ...facts.team.map(
      (member): StrategyDraftItem => ({
        part: 1,
        kind: 'team',
        body: { title: member.name, role: member.role },
        sources: [erp('Team der Warengruppe')],
      }),
    ),
    ...facts.productGroups.map(
      (group): StrategyDraftItem => ({
        part: 1,
        kind: 'produktgruppe',
        body: { title: group.name, ...(group.description ? { detail: group.description } : {}) },
        sources: [erp('Stammdaten Warengruppe')],
      }),
    ),
  ];
  if (facts.suppliers.length > 0) {
    items.push({
      part: 2,
      kind: 'lage',
      body: {
        title: `Umsatz ${facts.spendYear}: ${millions(total)} bei ${facts.suppliers.length} Lieferanten`,
        section: 'intern',
      },
      sources: [erp(`ERP, Spend ${facts.spendYear}`)],
    });
    items.push({
      part: 2,
      kind: 'lage',
      body: {
        title: `Umsatzverteilung: ${top.map((entry) => `${entry.name} ${share(entry.spendCents)} %`).join(', ')}${rest.length > 0 ? `, ${rest.length} weitere ${restShare} %` : ''}`,
        section: 'lieferanten',
      },
      sources: [erp(`ERP, Spend ${facts.spendYear}`)],
    });
    const segmented = facts.suppliers.filter((entry) => entry.segment);
    if (segmented.length > 0) {
      items.push({
        part: 2,
        kind: 'lage',
        body: {
          title: `Segmente aus der Bewertungsrunde: ${segmented.map((entry) => `${entry.name} ${entry.segment}`).join(', ')}`,
          section: 'lieferanten',
        },
        sources: [erp('Bewertungsrunde')],
      });
    }
    for (const entry of top) {
      const now = share(entry.spendCents);
      items.push({
        part: 3,
        kind: 'map',
        body: { title: entry.name, shareNow: now, shareTarget: now },
        sources: [erp(`ERP, Spend ${facts.spendYear}`)],
      });
    }
    if (rest.length > 0) {
      items.push({
        part: 3,
        kind: 'map',
        code: `+${rest.length}`,
        body: { title: `${rest.length} weitere`, shareNow: restShare, shareTarget: restShare },
        sources: [erp(`ERP, Spend ${facts.spendYear}`)],
      });
    }
  }
  for (const initiative of facts.initiatives) {
    items.push({
      part: 4,
      kind: 'initiative',
      body: { title: initiative.title, detail: initiative.supplier },
      sources: [erp(`Initiativen mit ${initiative.supplier}`)],
    });
  }
  const asks: Record<
    Exclude<StrategyReadinessKey, 'spend'>,
    { question: string; topic: string }
  > = {
    rating: {
      question: `Wann startet die Bewertungsrunde für ${facts.group}? Ohne sie bleiben die Segmente leer.`,
      topic: 'die Segmente',
    },
    parent: {
      question: `Welche Ziele setzt die Einkaufsstrategie ${facts.year} für ${facts.group}?`,
      topic: 'die Ziele',
    },
    costs: {
      question: `Woraus setzen sich die Kosten bei ${facts.group} zusammen (Material, Fertigung, Logistik)?`,
      topic: 'die Kostensicht',
    },
    roadmap: {
      question: `Welche Technologie- und Standortpläne betreffen ${facts.group} bis ${facts.year + 2}?`,
      topic: 'den Markt',
    },
  };
  const questions = facts.missing
    .filter((key): key is Exclude<StrategyReadinessKey, 'spend'> => key !== 'spend')
    .map((key) => ({ key, ...asks[key] }));
  return { items, questions };
}

// ——— K6-c.2 (E-K6-2, E-K6-13, T6-ST1): Mappe „Strategie freigeben“

export const strategyDecisions2 = ['freigegeben', 'auflagen', 'wiedervorlage'] as const;
export type StrategyReleaseDecision = (typeof strategyDecisions2)[number];

/** GET /api/mappe/strategie/:versionId */
export const strategyFolderSchema = z.object({
  view: strategyViewSchema,
  lead: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** Vorlage von: wer die Version angelegt hat, sonst Reziproq */
  presenter: z.string().nullable(),
  /** Vier Teile bestätigt (T6-ST1) */
  allConfirmed: z.boolean(),
  /** Nur der Lead der Warengruppe hält den Beschluss fest (E-K6-2) */
  canRelease: z.boolean(),
  decision: z
    .object({
      status: z.enum(strategyVersionStatuses),
      board: z.string().nullable(),
      releasedAt: z.iso.datetime({ offset: true }).nullable(),
      releasedBy: z.string().nullable(),
      note: z.string().nullable(),
      conditions: z.array(z.string()),
      resubmitOn: z.iso.date().nullable(),
    })
    .nullable(),
});
export type StrategyFolder = z.infer<typeof strategyFolderSchema>;

/** POST /api/mappe/strategie/:versionId/beschluss: bindend nur mit Token (strategy.release) */
export const strategyReleaseSchema = z
  .object({
    decision: z.enum(strategyDecisions2),
    board: z.string().trim().min(1).max(120),
    decidedAt: z.iso.datetime({ offset: true }),
    note: z.string().trim().max(2000).optional(),
    conditions: z.array(z.string().trim().min(1).max(500)).max(10).optional(),
    resubmitOn: z.iso.date().optional(),
    token: z.string().min(1),
  })
  .refine((body) => body.decision !== 'auflagen' || (body.conditions?.length ?? 0) > 0, {
    message: 'Auflagen fehlen',
    path: ['conditions'],
  })
  .refine((body) => body.decision !== 'wiedervorlage' || Boolean(body.resubmitOn), {
    message: 'Datum der Wiedervorlage fehlt',
    path: ['resubmitOn'],
  });
export type StrategyRelease = z.infer<typeof strategyReleaseSchema>;
