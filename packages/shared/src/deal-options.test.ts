import { describe, expect, it } from 'vitest';
import { dealOptions, dealVariants, previewLabelOf } from './deal-options.js';
import type { MandateLimit } from './mandate.js';

// DL-01 Vorlage K5-Deal-Mappe (K5-d.2): Optionen auf den Vorschlag von Rheintal, gerechnet mit den
// Demo-Zahlen; A im Mandat und empfohlen, B nur mit Sara Ost, C eher abgelehnt, D null

const limits: MandateLimit[] = [
  {
    key: 'price',
    label: 'Preis',
    kind: 'range',
    min: -3,
    max: -1.5,
    unit: 'percent',
    text: 'Zielkorridor −1,5 bis −3 %',
    source: 'plan',
  },
  {
    key: 'forecast_binding',
    label: 'Prognose',
    kind: 'max',
    min: null,
    max: 3,
    unit: 'months',
    text: 'verbindlich höchstens 3 Monate',
    source: 'plan',
  },
];
const proposal = [
  { side: 'supplier' as const, text: 'Preis −1,5 % auf alle Teile', from: 'ab 01.04.2027' },
  { side: 'supplier' as const, text: 'Lieferzeit 6 statt 8 Wochen', from: 'ab 01.04.2027' },
  {
    side: 'buyer' as const,
    text: 'Prognose 12 Monate, rollierend, davon 6 Monate verbindlich',
    from: null,
  },
];
const k = (cents: number | null | undefined) =>
  cents === null || cents === undefined ? null : Math.round(cents / 100_000);

describe('Optionen auf einen Vorschlag (K5-d.2)', () => {
  const options = dealOptions({
    proposal,
    reason: 'Laminat ist bis März knapp und muss 5 Monate im Voraus bestellt werden.',
    limits,
    value: {
      volumeCents: 420_000_000,
      supplierCost: { lowCents: 23 * 304_400, highCents: 23 * 434_800, basis: 'branchenwerte' },
      startMonth: 4,
    },
  });

  it('A bis D mit Wert für euch, Spanne für Rheintal und Mandat-Stand', () => {
    expect(
      options.map((entry) => [
        entry.code,
        entry.kind,
        k(entry.ownCentsPerYear),
        k(entry.counterpart?.lowCents),
        k(entry.counterpart?.highCents),
        entry.outside,
        entry.recommended,
      ]),
    ).toEqual([
      ['A', 'annahme_mit_bedingung', 63, 5, 35, false, true],
      ['B', 'annahme', 63, 7, 37, true, false],
      ['C', 'gegenvorschlag', 76, -8, 22, false, false],
      ['D', 'ablehnung', 0, 0, 0, false, false],
    ]);
  });

  it('A setzt verbindlich auf 3 Monate und ergänzt die Laminatvorschau; C bietet 1,8 %', () => {
    const [a, , c] = options;
    expect(a?.terms.map((term) => term.text)).toEqual([
      'Preis −1,5 % auf alle Teile',
      'Lieferzeit 6 statt 8 Wochen',
      'Prognose 12 Monate, rollierend, davon 3 Monate verbindlich',
      'Laminatbedarf 6 Monate als Vorschau',
    ]);
    expect(a).toMatchObject({
      binding: { proposed: 6, option: 3 },
      preview: 'Laminatbedarf 6 Monate als Vorschau',
    });
    expect(c?.terms[0]?.text).toBe('Preis −1,8 % auf alle Teile');
    expect(c?.counterpart?.trend).toBe('kann_minus');
    expect(k(a?.ownCentsFirstYear)).toBe(47);
  });

  it('ohne Daten der Wert-Engine bleiben die Optionen, nur ohne Zahlen; ohne Grund eine allgemeine Vorschau', () => {
    const plain = dealOptions({ proposal, reason: null, limits, value: null });
    expect(plain.map((entry) => [entry.code, entry.ownCentsPerYear, entry.recommended])).toEqual([
      ['A', null, false],
      ['B', null, false],
      ['C', null, false],
      ['D', 0, false],
    ]);
    expect(plain[0]?.preview).toBe('Bedarfsvorschau 6 Monate');
  });
});

describe('Varianten für das Blatt (K5-d.4, Vorlage K5-Szenarien)', () => {
  const input = {
    proposal,
    reason: 'Laminat ist bis März knapp und muss 5 Monate im Voraus bestellt werden.',
    limits,
    value: {
      volumeCents: 420_000_000,
      supplierCost: {
        lowCents: 23 * 304_400,
        highCents: 23 * 434_800,
        basis: 'branchenwerte' as const,
      },
      startMonth: 4,
    },
  };
  const rows = dealVariants(input);
  const pick = (percent: number, months: number, preview: boolean) =>
    rows.find(
      (row) =>
        row.discountPercent === percent && row.bindingMonths === months && row.preview === preview,
    );

  it('drei Stufen Nachlass, verbindlich 3 oder 6 Monate, mit oder ohne Vorschau', () => {
    expect(rows).toHaveLength(12);
    expect(pick(1.5, 6, false)).toMatchObject({
      proposal: true,
      outside: true,
      recommended: false,
    });
    expect(pick(1.5, 3, true)).toMatchObject({
      proposal: false,
      outside: false,
      recommended: true,
    });
    expect(rows.filter((row) => row.recommended)).toHaveLength(1);
    expect(previewLabelOf(input.reason)).toBe('Laminat');
    expect(previewLabelOf(null)).toBeNull();
  });

  it('rechnet wie die Vorlage: 1,8 % kann ins Minus, 2,0 % meist im Minus', () => {
    const c = pick(1.8, 3, true);
    expect([k(c?.ownCentsPerYear), k(c?.ownCentsFirstYear)]).toEqual([76, 57]);
    expect([k(c?.savingLowCents), k(c?.savingHighCents)]).toEqual([68, 98]);
    expect(c?.counterpart.trend).toBe('kann_minus');
    expect(pick(2, 3, true)?.counterpart.trend).toBe('meist_minus');
    expect(pick(2, 3, true)?.outside).toBe(false);
  });
});
