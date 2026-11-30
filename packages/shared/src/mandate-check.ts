import { z } from 'zod';
import type { MandateLimit } from './mandate.js';

// MD-01 Ablauf 3 (K2-g.3, E-K2-53, T2-12): Reziproq prüft jede Bedingung einer Mail gegen die
// Grenzen des geltenden Mandats, im Code (G-6): im Mandat, außerhalb mit Abstand, nicht geregelt.
// Liegt eine außerhalb, bereitet Reziproq keine Antwort vor; die Mappe nennt Grenze und Abstand.

/** Eine Bedingung aus einer Mail, z. B. Stückpreis −4 % oder verbindliche Prognose 6 Monate */
export const mandateTermSchema = z.object({
  key: z.string().min(1).max(40),
  value: z.number(),
  unit: z.enum(['percent', 'months', 'years']),
  /** Textstelle aus der Mail, wörtlich */
  quote: z.string().max(500),
});
export type MandateTerm = z.infer<typeof mandateTermSchema>;

export const mandateCheckSchema = z.object({
  key: z.string(),
  label: z.string(),
  value: z.number(),
  unit: z.enum(['percent', 'months', 'years']),
  quote: z.string(),
  status: z.enum(['inside', 'outside', 'not_regulated']),
  /** Wie weit außerhalb, in der Einheit der Grenze (Prozentpunkte, Monate, Jahre) */
  distance: z.number().nullable(),
  /** Die Grenze, wie das Mandat sie nennt */
  limit: z.string().nullable(),
});
export type MandateCheck = z.infer<typeof mandateCheckSchema>;

const labels: Record<string, string> = {
  price: 'Preis',
  forecast_share: 'Prognose',
  forecast_binding: 'Prognose verbindlich',
  term: 'Laufzeit',
};

/** Rundet auf zwei Nachkommastellen, damit −4 − (−3) nicht 0,9999 ergibt */
const round = (value: number) => Math.round(value * 100) / 100;

/** Jede Bedingung gegen die Grenze mit demselben Schlüssel und derselben Einheit */
export function checkTerms(limits: MandateLimit[], terms: MandateTerm[]): MandateCheck[] {
  return terms.map((term) => {
    const limit = limits.find(
      (entry) =>
        entry.key === term.key && entry.unit === term.unit && entry.kind !== 'never_without',
    );
    const base = {
      key: term.key,
      label: limit?.label ?? labels[term.key] ?? term.key,
      value: term.value,
      unit: term.unit,
      quote: term.quote,
    };
    if (!limit) return { ...base, status: 'not_regulated', distance: null, limit: null };
    if (limit.kind === 'range' && limit.min !== null && limit.max !== null) {
      const below = limit.min - term.value;
      const above = term.value - limit.max;
      const distance = below > 0 ? below : Math.max(above, 0);
      return {
        ...base,
        status: distance > 0 ? 'outside' : 'inside',
        distance: distance > 0 ? round(distance) : null,
        limit: limit.text,
      };
    }
    const over = limit.max !== null ? term.value - limit.max : 0;
    return {
      ...base,
      status: over > 0 ? 'outside' : 'inside',
      distance: over > 0 ? round(over) : null,
      limit: limit.text,
    };
  });
}

/** Zahl deutsch, Minus als Strich: −4, 1,5 */
const number = (value: number) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(value).replace('-', '−');

const unitText = (unit: MandateCheck['unit'], value: number) =>
  unit === 'percent'
    ? '%'
    : unit === 'months'
      ? value === 1
        ? 'Monat'
        : 'Monate'
      : value === 1
        ? 'Jahr'
        : 'Jahre';

/** Satz für Mappe und Kurz prüfen, z. B. „Preis −4 %: 1 Punkt außerhalb (Zielkorridor …)“ */
export function checkSentence(check: MandateCheck): string {
  const value = `${number(check.value)} ${unitText(check.unit, check.value)}`;
  if (check.status === 'not_regulated') return `${check.label} ${value}: im Mandat nicht geregelt`;
  if (check.status === 'inside') return `${check.label} ${value}: im Mandat (${check.limit})`;
  const distance = check.distance ?? 0;
  const gap =
    check.unit === 'percent'
      ? `${number(distance)} ${distance === 1 ? 'Punkt' : 'Punkte'}`
      : `+${number(distance)} ${unitText(check.unit, distance)}`;
  return `${check.label} ${value}: ${gap} außerhalb (${check.limit})`;
}
