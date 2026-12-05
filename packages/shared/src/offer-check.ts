import { z } from 'zod';
import { changePercentOf } from './market-signals.js';

// PO-01 Ablauf 7 (K7-b.1, T7-12): Prüfen von Angeboten. Enthält eine Mail ein Angebot zu einer
// offenen Zusage oder einem Protokollpunkt, vergleicht Reziproq die Basis damit. Eine andere Basis
// nennt es mit Betrag und Rechenweg aus den Marktdaten (MS-01): Volumen × Kostenanteil × Änderung
// des Index zwischen vereinbarter und angebotener Basis. Reziproq prüft nur; antworten tut ein Mensch.

const monthNames = [
  'januar',
  'februar',
  'märz',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'dezember',
];

const numericBase = /\bBasis\b[^.\n]{0,40}?\b(\d{1,2})\/(20\d{2})\b/i;
const namedBase = new RegExp(
  `\\bBasis\\b[^.\\n]{0,40}?\\b(${monthNames.join('|')})\\s+(20\\d{2})\\b`,
  'i',
);

/** Basis in einem Text, z. B. „Basis November 2026“ oder „Basis 10/2026“, als Monatserster */
export function basePeriodIn(text: string): string | null {
  const numeric = numericBase.exec(text);
  const named = namedBase.exec(text);
  const candidates = [
    numeric ? { at: numeric.index, month: Number(numeric[1]), year: numeric[2] } : null,
    named
      ? {
          at: named.index,
          month: monthNames.indexOf((named[1] ?? '').toLowerCase()) + 1,
          year: named[2],
        }
      : null,
  ].filter((entry): entry is { at: number; month: number; year: string } =>
    Boolean(entry && entry.month >= 1 && entry.month <= 12),
  );
  const first = candidates.sort((a, b) => a.at - b.at)[0];
  return first ? `${first.year}-${String(first.month).padStart(2, '0')}-01` : null;
}

export const offerAgreementKinds = ['zusage', 'protokoll', 'notiz'] as const;

export const offerCheckSchema = z.object({
  status: z.enum(['abweichung', 'passt']),
  material: z.string(),
  offeredBase: z.iso.date(),
  agreedBase: z.iso.date(),
  /** Woher die vereinbarte Basis stammt */
  agreedFrom: z.object({
    kind: z.enum(offerAgreementKinds),
    title: z.string(),
    id: z.string().nullable(),
  }),
  /** Index der Marktdaten, z. B. „Kupferindex (Demo-Daten)“ */
  source: z.string().nullable(),
  /** Änderung des Index zwischen vereinbarter und angebotener Basis */
  changePercent: z.number().nullable(),
  costSharePercent: z.number().nullable(),
  volumeCents: z.number().int().nullable(),
  /** Mehrkosten im Jahr mit der angebotenen Basis */
  amountCents: z.number().int().nullable(),
});
export type OfferCheck = z.infer<typeof offerCheckSchema>;

export interface OfferAgreement {
  kind: (typeof offerAgreementKinds)[number];
  id: string | null;
  title: string;
  text: string;
}

/**
 * Angebot gegen Vereinbarung: null, wenn die Mail keine Basis nennt oder keine Vereinbarung zum
 * Stoff eine Basis hat. Zusagen gehen vor Protokollpunkten und Notizen.
 */
export function offerCheckOf(input: {
  mailText: string;
  material: string;
  agreements: OfferAgreement[];
  series: { period: string; value: number }[];
  costSharePercent: number | null;
  volumeCents: number | null;
  source: string | null;
}): OfferCheck | null {
  const material = input.material.toLowerCase();
  if (!input.mailText.toLowerCase().includes(material)) return null;
  const offered = basePeriodIn(input.mailText);
  if (!offered) return null;
  const order = { zusage: 0, protokoll: 1, notiz: 2 } as const;
  const agreement = [...input.agreements]
    .sort((a, b) => order[a.kind] - order[b.kind])
    .find(
      (entry) => entry.text.toLowerCase().includes(material) && basePeriodIn(entry.text) !== null,
    );
  const agreed = agreement ? basePeriodIn(agreement.text) : null;
  if (!agreement || !agreed) return null;
  const base = {
    material: input.material,
    offeredBase: offered,
    agreedBase: agreed,
    agreedFrom: { kind: agreement.kind, title: agreement.title, id: agreement.id },
    source: input.source,
    costSharePercent: input.costSharePercent,
    volumeCents: input.volumeCents,
  };
  if (offered === agreed) {
    return { ...base, status: 'passt', changePercent: null, amountCents: null };
  }
  const value = (period: string) =>
    input.series.find((point) => point.period === period)?.value ?? null;
  const from = value(agreed);
  const to = value(offered);
  const change = from !== null && to !== null ? changePercentOf(from, to) : null;
  const amount =
    change !== null && input.costSharePercent !== null && input.volumeCents !== null
      ? Math.round((((input.volumeCents * input.costSharePercent) / 100) * change) / 100)
      : null;
  return { ...base, status: 'abweichung', changePercent: change, amountCents: amount };
}
