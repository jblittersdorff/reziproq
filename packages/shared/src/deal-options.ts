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

/** Bedingungen mit genau dieser Zahl verbindlicher Monate */
function setBinding(terms: DealTerm[], months: number): DealTerm[] {
  return terms.map((term) =>
    bindingPattern.test(term.text)
      ? { ...term, text: term.text.replace(bindingPattern, `${months}$2`) }
      : term,
  );
}

/** Bedingungen mit diesem Nachlass in der Preisbedingung */
function setDiscount(terms: DealTerm[], percent: number): DealTerm[] {
  const text = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(percent);
  return terms.map((term) =>
    dealMandateTerms([term]).some((entry) => entry.key === 'price')
      ? { ...term, text: term.text.replace(/([−–-]\s?)\d+(?:,\d+)?(\s*%)/u, `$1${text}$2`) }
      : term,
  );
}

/** Vorschau auf das knappe Vormaterial: Bedingung und Name für den Schalter */
function previewOf(reason: string | null) {
  const material = scarceMaterial(reason);
  return {
    term: material
      ? `${material}bedarf ${planningHorizonMonths} Monate als Vorschau`
      : `Bedarfsvorschau ${planningHorizonMonths} Monate`,
    label: material ? `${material}bedarf` : 'Bedarfsvorschau',
  };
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
  const preview = previewOf(input.reason).term;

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
  const termsC = discount === null ? termsA : setDiscount(termsA, discount + counterStepPercent);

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

export const dealVariantSchema = z.object({
  discountPercent: z.number(),
  bindingMonths: z.number().nullable(),
  preview: z.boolean(),
  ownCentsPerYear: z.number().int(),
  ownCentsFirstYear: z.number().int().nullable(),
  /** Ersparnis des Gegenübers vor dem Nachlass, als Spanne */
  savingLowCents: z.number().int(),
  savingHighCents: z.number().int(),
  counterpart: z.object({
    lowCents: z.number().int(),
    highCents: z.number().int(),
    trend: z.enum(['plus', 'kann_minus', 'meist_minus']),
  }),
  outside: z.boolean(),
  /** So, wie das Gegenüber vorgeschlagen hat */
  proposal: z.boolean(),
  /** Die empfohlene Option A */
  recommended: z.boolean(),
});
export type DealVariantRow = z.infer<typeof dealVariantSchema>;

/** Stufen des Nachlasses im Blatt: wie vorgeschlagen, +0,3 und +0,5 Punkte (Vorlage K5-Szenarien) */
export const variantSteps = [0, counterStepPercent, 0.5] as const;

/** Name der Vorschau für den Schalter, z. B. „Laminatbedarf“ */
export const previewLabelOf = (reason: string | null) => previewOf(reason).label;

/**
 * Alle Varianten für das Blatt „Varianten rechnen“ (K5-d.4): Nachlass in drei Stufen, verbindlich
 * bis zur Grenze oder wie vorgeschlagen, mit oder ohne Vorschau; je Variante Wert, Spanne und
 * Mandat-Stand. Ohne Daten der Wert-Engine oder ohne Preis keine Varianten.
 */
export function dealVariants(input: DealOptionsInput): DealVariantRow[] {
  const value = input.value;
  if (!value) return [];
  const proposed = dealMandateTerms(input.proposal);
  const price = proposed.find((entry) => entry.key === 'price')?.value ?? null;
  if (price === null) return [];
  const discount = Math.abs(price);
  const bindingProposed = proposed.find((entry) => entry.key === 'forecast_binding')?.value ?? null;
  const limit = input.limits.find(
    (entry) => entry.key === 'forecast_binding' && entry.kind === 'max',
  )?.max;
  const bindings =
    bindingProposed === null
      ? [null]
      : [...new Set([limit ?? bindingProposed, bindingProposed])]
          .filter((months) => months <= bindingProposed)
          .sort((a, b) => a - b);
  const recommended = dealOptions(input).find((option) => option.recommended);
  const preview = previewOf(input.reason).term;
  const rows: DealVariantRow[] = [];
  for (const step of variantSteps) {
    const percent = Math.round((discount + step) * 100) / 100;
    for (const months of bindings) {
      for (const withPreview of [true, false]) {
        const base = months === null ? input.proposal : setBinding(input.proposal, months);
        const terms = [
          ...setDiscount(base, percent),
          ...(withPreview ? [{ side: 'buyer' as const, text: preview, from: null }] : []),
        ];
        const rated = valueDealVariant(value, {
          discountPercent: percent,
          bindingMonths: months,
          preview: withPreview,
        });
        rows.push({
          discountPercent: percent,
          bindingMonths: months,
          preview: withPreview,
          ownCentsPerYear: rated.ownCentsPerYear,
          ownCentsFirstYear: rated.ownCentsFirstYear,
          savingLowCents: rated.savingLowCents,
          savingHighCents: rated.savingHighCents,
          counterpart: {
            lowCents: rated.counterpartLowCents,
            highCents: rated.counterpartHighCents,
            trend: rated.counterpartTrend,
          },
          outside: checkDealTerms(input.limits, terms).outside,
          proposal: step === 0 && months === bindingProposed && !withPreview,
          recommended:
            recommended !== undefined &&
            recommended.discountPercent === percent &&
            recommended.binding.option === months &&
            (recommended.preview !== null) === withPreview,
        });
      }
    }
  }
  return rows;
}
