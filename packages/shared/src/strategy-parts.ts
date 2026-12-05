import { z } from 'zod';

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
  /** Volumen einer Vergabe in Cent (EUR) */
  volumeCents: z.number().int().min(0).optional(),
  /** Prüffragen je Zieldimension (Vergabe) */
  checks: z
    .array(z.object({ dimension: z.enum(strategyDimensions), question: z.string().min(1) }))
    .optional(),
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

/** E-K6-8: Die Teile sind drei Arbeitstage vor der geplanten Freigabe fällig (Mo bis Fr). */
export function strategyPartsDueOn(releasePlannedOn: string | null): string | null {
  if (!releasePlannedOn) return null;
  const day = new Date(`${releasePlannedOn}T12:00:00Z`);
  let left = 3;
  while (left > 0) {
    day.setUTCDate(day.getUTCDate() - 1);
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6) left -= 1;
  }
  return day.toISOString().slice(0, 10);
}

/** Verschiedene Quellen (nach Bezeichnung) in den Aussagen */
export function distinctSources(items: Pick<StrategyItem, 'sources'>[]): number {
  return new Set(items.flatMap((item) => item.sources.map((source) => source.label))).size;
}
