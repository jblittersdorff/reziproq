import { dealMandateTerms } from './deal-terms.js';
import { planningHorizonMonths, valueDealVariant } from './deal-value.js';
import type { DealTerm } from './deals.js';

// LA-01 KN-48 (K5-e.3, E-K5-22, Vorlagen L5-Deal-Mappe und L5-Bestaetigen-Mobil): Was ein Deal dem
// Lieferanten bringt, mit derselben Wert-Engine wie beim Kunden, aber aus eigenen Daten: Umsatz mit
// dem Kunden (Kundenwert), eigene Reibung als Kosten der Eilabrufe, eigene Untergrenze. Netto für den
// Lieferanten = Ersparnis aus weniger Eilabrufen minus Nachlass; für den Kunden der Nachlass aus dem
// eigenen Umsatz gerechnet. Bleibt beim Lieferanten (T5-LA3).

export interface SupplierValueInputs {
  /** Umsatz mit diesem Kunden im Jahr (Kundenwert) */
  revenueCents: number;
  /** Kosten der Eilabrufe aus der eigenen Reibung */
  friction: { lowCents: number; highCents: number };
  /** Eigene Untergrenze; null, solange keine festgelegt ist */
  floor: { discountPercent: number; bindingMonths: number | null } | null;
}

export type FloorStatus = 'ueber' | 'auf' | 'unter';

export interface SupplierDealValue {
  discountPercent: number;
  bindingMonths: number | null;
  preview: boolean;
  /** Netto für den Lieferanten im Jahr, als Spanne */
  ownLowCents: number;
  ownHighCents: number;
  /** Für den Kunden im Jahr, aus dem eigenen Umsatz gerechnet */
  customerCentsPerYear: number;
  /** Gegenüber der eigenen Untergrenze; null ohne Untergrenze */
  floor: FloorStatus | null;
}

/** Lage gegenüber der Untergrenze: auf ihr, darüber (weniger Nachlass, mehr Monate oder Vorschau), darunter */
export function floorStatus(
  floor: SupplierValueInputs['floor'],
  variant: { discountPercent: number; bindingMonths: number | null; preview: boolean },
): FloorStatus | null {
  if (!floor) return null;
  const binding = variant.bindingMonths ?? 0;
  const floorBinding = floor.bindingMonths ?? 0;
  if (variant.discountPercent > floor.discountPercent || binding < floorBinding) return 'unter';
  if (
    variant.discountPercent === floor.discountPercent &&
    binding === floorBinding &&
    !variant.preview
  ) {
    return 'auf';
  }
  return 'ueber';
}

/** Rechnung für eine Variante aus Sicht des Lieferanten */
export function supplierVariantValue(
  inputs: SupplierValueInputs,
  variant: { discountPercent: number; bindingMonths: number | null; preview: boolean },
): SupplierDealValue {
  const rated = valueDealVariant(
    {
      volumeCents: inputs.revenueCents,
      supplierCost: { ...inputs.friction, basis: 'spanne' },
      startMonth: null,
    },
    variant,
  );
  return {
    ...variant,
    ownLowCents: rated.counterpartLowCents,
    ownHighCents: rated.counterpartHighCents,
    customerCentsPerYear: rated.ownCentsPerYear,
    floor: floorStatus(inputs.floor, variant),
  };
}

/** Rechnung für Bedingungen (Preis, verbindliche Monate, Vorschau aus dem Text); null ohne Preis */
export function supplierDealValue(
  inputs: SupplierValueInputs,
  terms: DealTerm[],
): SupplierDealValue | null {
  const values = dealMandateTerms(terms);
  const price = values.find((entry) => entry.key === 'price')?.value;
  if (price === undefined) return null;
  return supplierVariantValue(inputs, {
    discountPercent: Math.abs(price),
    bindingMonths: values.find((entry) => entry.key === 'forecast_binding')?.value ?? null,
    preview: terms.some((term) => /vorschau/iu.test(term.text)),
  });
}

export interface SupplierOption {
  code: 'A' | 'B' | 'C';
  /** A: wie im Formular, B: auf der Untergrenze, C: abwarten */
  kind: 'vorschlag' | 'untergrenze' | 'abwarten';
  value: SupplierDealValue | null;
  /** Abwarten: die Eilabrufe kosten weiter, als Spanne im Jahr (negativ) */
  waitLowCents: number | null;
  waitHighCents: number | null;
  recommended: boolean;
}

/**
 * Optionen beim Vorschlagen (Vorlage L5-Deal-Mappe): A wie im Formular, B auf der eigenen
 * Untergrenze, C abwarten (die Eilabrufe kosten weiter). Empfohlen ist A, wenn es nicht unter der
 * Untergrenze liegt und für euch mindestens so viel bringt wie B; sonst B.
 */
export function supplierOptions(inputs: SupplierValueInputs, terms: DealTerm[]): SupplierOption[] {
  const a = supplierDealValue(inputs, terms);
  const b = inputs.floor
    ? supplierVariantValue(inputs, {
        discountPercent: inputs.floor.discountPercent,
        bindingMonths: inputs.floor.bindingMonths,
        preview: false,
      })
    : null;
  const aFirst =
    a !== null && a.floor !== 'unter' && (b === null || a.ownLowCents >= b.ownLowCents);
  return [
    {
      code: 'A',
      kind: 'vorschlag',
      value: a,
      waitLowCents: null,
      waitHighCents: null,
      recommended: aFirst,
    },
    ...(b
      ? [
          {
            code: 'B' as const,
            kind: 'untergrenze' as const,
            value: b,
            waitLowCents: null,
            waitHighCents: null,
            recommended: !aFirst,
          },
        ]
      : []),
    {
      code: 'C',
      kind: 'abwarten',
      value: null,
      waitLowCents: -inputs.friction.highCents,
      waitHighCents: -inputs.friction.lowCents,
      recommended: false,
    },
  ];
}

/** Monate, die der Lieferant verbindlich braucht (für Texte wie „6 Monate decken das Laminat“) */
export const supplierPlanningMonths = planningHorizonMonths;
