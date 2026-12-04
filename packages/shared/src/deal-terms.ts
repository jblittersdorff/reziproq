import type { DealTerm } from './deals.js';
import type { MandateLimit } from './mandate.js';
import { checkTerms, type MandateCheck, type MandateTerm } from './mandate-check.js';

// DL-01 Ablauf 2 (K5-d.1, E-K5-16): Bedingungen eines Deals gegen das geltende Mandat, im Code
// (G-6). Die Werte stehen im Text der Bedingung („Preis −1,5 % auf alle Teile“, „Prognose 12 Monate,
// davon 6 verbindlich“); diese feste Auswertung liest sie, geprüft wird mit checkTerms wie bei Mails.
// Grenzen „nie ohne <Lead>“ (Volumengarantie, Exklusivität) gelten als verlangt, sobald eine
// Bedingung sie nennt.

const decimal = (value: string) =>
  Number(value.replace(/[−–]/u, '-').replace(/\s/gu, '').replace(',', '.'));

/** Werte aus den Bedingungen, die ein Mandat regeln kann: Preis, Prognose, verbindlich, Laufzeit */
export function dealMandateTerms(terms: DealTerm[]): MandateTerm[] {
  const result: MandateTerm[] = [];
  for (const term of terms) {
    const text = term.text;
    const quote = text.slice(0, 500);
    const price = /preis\w*[^%]*?([−–+-]\s?\d+(?:,\d+)?)\s*%/iu.exec(text);
    if (price?.[1]) result.push({ key: 'price', value: decimal(price[1]), unit: 'percent', quote });
    const share = /Prognose\w*\s+(?:über\s+)?(\d+)\s+Monat/iu.exec(text);
    if (share?.[1]) {
      result.push({ key: 'forecast_share', value: Number(share[1]), unit: 'months', quote });
    }
    const binding =
      /(\d+)\s+(?:Monate?\s+)?verbindlich|verbindlich\w*\s+(?:Prognose\w*\s+)?(?:über\s+)?(\d+)\s+Monat/iu.exec(
        text,
      );
    const months = binding?.[1] ?? binding?.[2];
    if (months) {
      result.push({ key: 'forecast_binding', value: Number(months), unit: 'months', quote });
    }
    const years = /(?:Rahmenvertrag|Laufzeit)\w*\s+(?:über\s+|von\s+)?(\d+)\s+Jahr/iu.exec(text);
    if (years?.[1]) result.push({ key: 'term', value: Number(years[1]), unit: 'years', quote });
  }
  return result;
}

/** Woran eine Grenze „nie ohne <Lead>“ in einer Bedingung zu erkennen ist */
const demandWords: Record<string, RegExp> = {
  volume_guarantee: /Volumengarantie|Mindestabnahme|Abnahmegarantie/iu,
  exclusivity: /Exklusiv/iu,
};

export interface DealMandateResult {
  checks: MandateCheck[];
  /** Grenzen „nie ohne <Lead>“, die eine Bedingung verlangt */
  demands: { key: string; text: string }[];
  /** Grenzen „nie ohne <Lead>“, die keine Bedingung verlangt */
  untouched: { key: string; text: string }[];
  /** Mindestens eine Grenze überschritten oder verlangt: nur mit dem Lead (E-K5-2) */
  outside: boolean;
}

/** Bedingungen eines Deals gegen die Grenzen eines Mandats */
export function checkDealTerms(limits: MandateLimit[], terms: DealTerm[]): DealMandateResult {
  const checks = checkTerms(limits, dealMandateTerms(terms));
  const never = limits.filter((limit) => limit.kind === 'never_without');
  const demanded = (key: string) =>
    terms.some((term) => demandWords[key]?.test(term.text) === true);
  const demands = never
    .filter((limit) => demanded(limit.key))
    .map((limit) => ({ key: limit.key, text: limit.text }));
  const untouched = never
    .filter((limit) => !demanded(limit.key))
    .map((limit) => ({ key: limit.key, text: limit.text }));
  return {
    checks,
    demands,
    untouched,
    outside: demands.length > 0 || checks.some((check) => check.status === 'outside'),
  };
}
