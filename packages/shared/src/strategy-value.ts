import { z } from 'zod';

// ST-01 „Wert der Strategie“ (K6-c, G-6): Die Wert-Engine rechnet je Initiative eine Spanne mit
// Rechenweg und summiert je Wertart nur Initiativen mit Sicherheit hoch und mittel. Niedrige stehen
// mit Hinweis daneben, ohne Summe; Versorgungsziele (z. B. Kapazität) sind kein EBIT (T6-18). Geld in
// Cent, Prozent als Zahl mit höchstens zwei Nachkommastellen.

export const strategyValueTypes = ['ebit', 'kostenvermeidung', 'cash', 'versorgung'] as const;
export type StrategyValueType = (typeof strategyValueTypes)[number];

/** Rechenweg einer Initiative */
export const strategyValueBasisSchema = z.discriminatedUnion('kind', [
  /** Volumen × Spanne in Prozent, z. B. 3,6 Mio. € × 2 bis 3 % */
  z.object({
    kind: z.literal('volume'),
    volumeCents: z.number().int().min(0),
    lowPercent: z.number().min(0).max(100),
    highPercent: z.number().min(0).max(100),
  }),
  /** Feste Spanne aus einer Quelle, z. B. „aus dem JBP“ */
  z.object({
    kind: z.literal('range'),
    lowCents: z.number().int(),
    highCents: z.number().int(),
    source: z.string().min(1),
  }),
  /** Anteil an einem Wert, z. B. 63 T€ × 74 % Leiterplatten am Volumen von Rheintal */
  z.object({
    kind: z.literal('share'),
    amountCents: z.number().int(),
    sharePercent: z.number().min(0).max(100),
    of: z.string().min(1),
  }),
]);
export type StrategyValueBasis = z.infer<typeof strategyValueBasisSchema>;

export interface StrategyValueInput {
  title: string;
  valueType: StrategyValueType;
  certainty: 'hoch' | 'mittel' | 'niedrig';
  basis: StrategyValueBasis;
}

export interface StrategyValueLine extends StrategyValueInput {
  lowCents: number;
  highCents: number;
  /** Zählt in die Summe seiner Wertart (Sicherheit hoch oder mittel, keine Versorgung) */
  counted: boolean;
}

const percentOf = (cents: number, percent: number) => Math.round((cents * percent) / 100);

/** Spanne einer Initiative nach ihrem Rechenweg */
export function strategyValueLine(input: StrategyValueInput): StrategyValueLine {
  const { basis } = input;
  const [lowCents, highCents] =
    basis.kind === 'volume'
      ? [
          percentOf(basis.volumeCents, basis.lowPercent),
          percentOf(basis.volumeCents, basis.highPercent),
        ]
      : basis.kind === 'range'
        ? [basis.lowCents, basis.highCents]
        : [
            percentOf(basis.amountCents, basis.sharePercent),
            percentOf(basis.amountCents, basis.sharePercent),
          ];
  return {
    ...input,
    lowCents,
    highCents,
    counted: input.certainty !== 'niedrig' && input.valueType !== 'versorgung',
  };
}

/** Wert der Strategie: Zeilen und Summen je Wertart, nie über Wertarten addiert (CLAUDE.md) */
export function strategyValueOf(inputs: StrategyValueInput[]) {
  const lines = inputs.map(strategyValueLine);
  const totals = strategyValueTypes
    .filter((type) => type !== 'versorgung')
    .map((valueType) => {
      const counted = lines.filter((line) => line.counted && line.valueType === valueType);
      return {
        valueType,
        lowCents: counted.reduce((sum, line) => sum + line.lowCents, 0),
        highCents: counted.reduce((sum, line) => sum + line.highCents, 0),
        initiatives: counted.length,
      };
    })
    .filter((total) => total.initiatives > 0);
  return {
    lines,
    totals,
    /** Mit Hinweis, ohne Summe */
    uncounted: lines.filter((line) => !line.counted),
  };
}

/** Gerundet auf zehn Tausend wie in der Mappe: „≈ 210 bis 310 T€“ */
export const roundedThousands = (cents: number) => Math.round(cents / 1_000_000) * 10;
