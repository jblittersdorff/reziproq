import type { ValuePotentialFolder } from '@reziproq/shared';
import { useFormat } from '@/lib/format';
import { useMessages } from '@/lib/i18n';
import { potentialMessages } from './potential-messages';

// WK-01 (K4-d.4): gemeinsame Formate der Mappe „Wertpotenzial fürs JBP“ und ihres Warum.

/** Beträge und Zahlen der Mappe und des Warum in der gewählten Sprache */
export function usePotentialFormat(currency: string) {
  const format = useFormat();
  const text = useMessages(potentialMessages);
  const kilo = (cents: number, digits = 0) => format.kilo({ amountCents: cents, currency }, digits);
  const berlin = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(format.locale, { ...options, timeZone: 'Europe/Berlin' }).format(
      new Date(iso),
    );
  return {
    locale: format.locale,
    kilo,
    /** Spanne in ganzen Tausend, gleiche Grenzen einmal: „63 T€“, „7 T€ bis 37 T€“ */
    amount: (low: number, high: number, digits = 0) =>
      low === high ? kilo(low, digits) : text.range(kilo(low, digits), kilo(high, digits)),
    /** Ab 1 Mio. in Mio. mit einer Stelle: „4,2 Mio. €“ */
    big: (cents: number) =>
      Math.abs(cents) >= 100_000_000
        ? text.millions(
            new Intl.NumberFormat(format.locale, { maximumFractionDigits: 1 }).format(
              cents / 100_000_000,
            ),
          )
        : kilo(cents),
    /** Anteil als Prozent: „0.015“ → „1,5 %“ */
    rate: (raw: string) => `${format.number(Number(raw) * 100)} %`,
    number: (raw: string) => format.number(Number(raw)),
    dateTime: (iso: string) =>
      `${berlin(iso, { day: '2-digit', month: '2-digit' })}, ${berlin(iso, { hour: '2-digit', minute: '2-digit' })}`,
    dayMonth: (iso: string) => berlin(iso, { day: '2-digit', month: '2-digit' }),
    /** Kalendertag in Berlin als ISO-Datum, z. B. „2026-11-27“ */
    isoDay: (iso: string) =>
      new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'Europe/Berlin',
      }).format(new Date(iso)),
  };
}

/** Quellen der Herleitung: eigene Daten, Kostensatz der Reibung, Vorlage des Hebels */
export function potentialSources(data: ValuePotentialFolder) {
  const steps = data.potential.steps;
  return [
    steps.some((step) => step.key === 'annual_volume_cents') ? 'spend' : null,
    steps.some((step) => step.key === 'rush_orders') ? 'friction' : null,
    data.rate ? 'rate' : null,
    steps.some((step) => step.source === 'template_assumption') ? 'template' : null,
  ].filter((entry): entry is 'spend' | 'friction' | 'rate' | 'template' => entry !== null);
}
