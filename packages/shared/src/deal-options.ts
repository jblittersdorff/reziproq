import { z } from 'zod';
import { checkDealTerms, dealMandateTerms } from './deal-terms.js';
import {
  type DealValueInputs,
  type DealVariant,
  planningHorizonMonths,
  valueDealVariant,
} from './deal-value.js';
import type { DealTerm } from './deals.js';
import type { MandateLimit } from './mandate.js';

// DL-01 Ablauf 3 und 4 (K5-d.2, E-K5-17): Optionen auf einen Vorschlag des Gegenübers, gerechnet von
// der Wert-Engine, je Option mit Mandat-Stand. Liegt der Vorschlag außerhalb des Mandats, baut
// Reziproq die Variante im Mandat (A): verbindlich bis zur Grenze, dazu eine Vorschau auf das knappe
// Vormaterial aus dem Grund des Gegenübers. B nimmt an wie vorgeschlagen (nur mit dem Lead), C bietet
// mehr Nachlass, D lehnt ab. Empfohlen ist die Option im Mandat mit dem höchsten Wert für euch, die
// für das Gegenüber im Plus bleibt.

export const dealOptionCodes = ['A', 'B', 'C', 'D'] as const;

const side = z.enum(['buyer', 'supplier']);
const termSchema = z.object({ side, text: z.string(), from: z.string().nullable() });

export const dealOptionSchema = z.object({
  code: z.enum(dealOptionCodes),
  kind: z.enum(['annahme_mit_bedingung', 'annahme', 'gegenvorschlag', 'ablehnung']),
  /** Bedingungen, die mit dieser Option gelten würden */
  terms: z.array(termSchema),
  discountPercent: z.number().nullable(),
  /** Verbindliche Monate im Vorschlag und in dieser Option */
  binding: z.object({ proposed: z.number().nullable(), option: z.number().nullable() }),
  /** Vorschau, die Reziproq ergänzt, z. B. „Laminatbedarf 6 Monate als Vorschau“ */
  preview: z.string().nullable(),
  /** Wert für die eigene Seite; null ohne Daten der Wert-Engine */
  ownCentsPerYear: z.number().int().nullable(),
  ownCentsFirstYear: z.number().int().nullable(),
  /** Netto für das Gegenüber, immer als Spanne „≈“, nur für die eigene Seite (T5-17) */
  counterpart: z
    .object({
      lowCents: z.number().int(),
      highCents: z.number().int(),
      trend: z.enum(['plus', 'kann_minus', 'meist_minus']),
    })
    .nullable(),
  /** Außerhalb des Mandats: nur mit dem Lead (E-K5-2) */
  outside: z.boolean(),
  recommended: z.boolean(),
  calc: z.array(z.string()),
});
export type DealOption = z.infer<typeof dealOptionSchema>;

export interface DealOptionsInput {
  /** Bedingungen der jüngsten Fassung des Gegenübers */
  proposal: DealTerm[];
  /** Grund des Gegenübers, z. B. „Laminat ist bis März knapp …“ */
  reason: string | null;
  /** Grenzen des geltenden Mandats; leer ohne Mandat */
  limits: MandateLimit[];
  /** Eingaben der Wert-Engine; null, wenn Volumen oder Eilabrufe fehlen */
  value: DealValueInputs | null;
}

/** Schritt für den Gegenvorschlag C: mehr Nachlass in Prozentpunkten */
export const counterStepPercent = 0.3;

const bindingPattern = /(\d+)(\s+(?:Monate?\s+)?verbindlich)/iu;

/** Knappes Vormaterial aus dem Grund, z. B. „Laminat ist bis März knapp“ */
function scarceMaterial(reason: string | null): string | null {
  if (!reason) return null;
  const match = /(\p{Lu}[\p{L}-]+)\s+(?:ist|sind|wird|werden)\b[^.]*?\b(?:knapp|im Voraus)/u.exec(
    reason,
  );
  return match?.[1] ?? null;
}

/** Bedingungen mit verbindlichen Monaten höchstens bis zur Grenze */
function withinBinding(terms: DealTerm[], max: number): DealTerm[] {
  return terms.map((term) => {
    const match = bindingPattern.exec(term.text);
    if (!match?.[1] || Number(match[1]) <= max) return term;
    return { ...term, text: term.text.replace(bindingPattern, `${max}$2`) };
  });
}

const variantOf = (terms: DealTerm[], preview: boolean, discount: number | null): DealVariant => {
  const values = dealMandateTerms(terms);
  const binding = values.find((entry) => entry.key === 'forecast_binding')?.value ?? null;
  return { discountPercent: discount ?? 0, bindingMonths: binding, preview };
};

/** Optionen A bis D auf den Vorschlag des Gegenübers, mit Wert, Spanne und Mandat-Stand */
export function dealOptions(input: DealOptionsInput): DealOption[] {
  const proposed = dealMandateTerms(input.proposal);
  const price = proposed.find((entry) => entry.key === 'price')?.value ?? null;
  const discount = price === null ? null : Math.abs(price);
  const bindingProposed = proposed.find((entry) => entry.key === 'forecast_binding')?.value ?? null;
  const proposalCheck = checkDealTerms(input.limits, input.proposal);
  const bindingLimit = input.limits.find(
    (limit) => limit.key === 'forecast_binding' && limit.kind === 'max',
  )?.max;
  const material = scarceMaterial(input.reason);
  const preview = material
    ? `${material}bedarf ${planningHorizonMonths} Monate als Vorschau`
    : `Bedarfsvorschau ${planningHorizonMonths} Monate`;

  // A: im Mandat. Liegt der Vorschlag außerhalb, verbindlich bis zur Grenze und eine Vorschau dazu
  const outsideBinding =
    bindingLimit !== undefined &&
    bindingLimit !== null &&
    bindingProposed !== null &&
    bindingProposed > bindingLimit;
  const termsA = outsideBinding
    ? [
        ...withinBinding(input.proposal, bindingLimit),
        { side: 'buyer' as const, text: preview, from: null },
      ]
    : input.proposal;
  const withPreview = outsideBinding;
  const termsC = termsA.map((term) => {
    const value = dealMandateTerms([term]).find((entry) => entry.key === 'price');
    if (!value || discount === null) return term;
    const next = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(
      discount + counterStepPercent,
    );
    return { ...term, text: term.text.replace(/([−–-]\s?)\d+(?:,\d+)?(\s*%)/u, `$1${next}$2`) };
  });

  const rate = (terms: DealTerm[], previewOn: boolean, percent: number | null) =>
    input.value && percent !== null
      ? valueDealVariant(input.value, variantOf(terms, previewOn, percent))
      : null;
  const option = (
    code: DealOption['code'],
    kind: DealOption['kind'],
    terms: DealTerm[],
    previewText: string | null,
    percent: number | null,
  ): DealOption => {
    const value = kind === 'ablehnung' ? null : rate(terms, previewText !== null, percent);
    const binding = dealMandateTerms(terms).find((entry) => entry.key === 'forecast_binding');
    return {
      code,
      kind,
      terms,
      discountPercent: kind === 'ablehnung' ? null : percent,
      binding: { proposed: bindingProposed, option: binding?.value ?? null },
      preview: previewText,
      ownCentsPerYear: kind === 'ablehnung' ? 0 : (value?.ownCentsPerYear ?? null),
      ownCentsFirstYear: kind === 'ablehnung' ? 0 : (value?.ownCentsFirstYear ?? null),
      counterpart:
        kind === 'ablehnung'
          ? { lowCents: 0, highCents: 0, trend: 'plus' }
          : value
            ? {
                lowCents: value.counterpartLowCents,
                highCents: value.counterpartHighCents,
                trend: value.counterpartTrend,
              }
            : null,
      outside: kind === 'ablehnung' ? false : checkDealTerms(input.limits, terms).outside,
      recommended: false,
      calc: value?.calc ?? [],
    };
  };

  const options: DealOption[] = [
    option(
      'A',
      outsideBinding ? 'annahme_mit_bedingung' : 'annahme',
      termsA,
      withPreview ? preview : null,
      discount,
    ),
    ...(proposalCheck.outside && outsideBinding
      ? [option('B', 'annahme', input.proposal, null, discount)]
      : []),
    ...(discount !== null
      ? [
          option(
            'C',
            'gegenvorschlag',
            termsC,
            withPreview ? preview : null,
            discount + counterStepPercent,
          ),
        ]
      : []),
    option('D', 'ablehnung', [], null, null),
  ];
  // Empfehlung: im Mandat, für das Gegenüber im Plus, der höchste Wert für euch
  const candidates = options.filter(
    (entry) => entry.kind !== 'ablehnung' && !entry.outside && entry.counterpart?.trend === 'plus',
  );
  const best = candidates.reduce<DealOption | null>(
    (top, entry) =>
      top === null || (entry.ownCentsPerYear ?? 0) > (top.ownCentsPerYear ?? 0) ? entry : top,
    null,
  );
  return options.map((entry) => ({ ...entry, recommended: entry === best }));
}
