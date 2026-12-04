import { describe, expect, it } from 'vitest';
import { type DealValueInputs, valueDealVariant } from './deal-value.js';

// DL-01 Demo-Zahlen (K5-d.2, T5-DL2): Rheintal mit 4,2 Mio. € Volumen, 23 Eilabrufen zu 3.044 bis
// 4.348 € (Branchenwerte, also 70 bis 100 T€ im Jahr), Nachlass ab April 2027

const inputs: DealValueInputs = {
  volumeCents: 420_000_000,
  supplierCost: { lowCents: 23 * 304_400, highCents: 23 * 434_800, basis: 'branchenwerte' },
  startMonth: 4,
};
/** In T€ gerundet, wie die Mappe sie zeigt */
const k = (cents: number | null) => (cents === null ? null : Math.round(cents / 100_000));

describe('Bewertung eines Deals (DL-01 Demo-Zahlen)', () => {
  it('ergibt genau die Varianten der Tabelle', () => {
    const rows = [
      // Vorschlag: 1,5 % · 6 Monate verbindlich
      { discountPercent: 1.5, bindingMonths: 6, preview: false },
      // A: 1,5 % · 3 Monate · Laminatvorschau (Empfehlung)
      { discountPercent: 1.5, bindingMonths: 3, preview: true },
      // C: 1,8 % · 3 Monate · Laminatvorschau
      { discountPercent: 1.8, bindingMonths: 3, preview: true },
      // 2,0 % · 3 Monate · Laminatvorschau
      { discountPercent: 2, bindingMonths: 3, preview: true },
    ].map((variant) => valueDealVariant(inputs, variant));
    expect(
      rows.map((row) => [
        k(row.ownCentsPerYear),
        k(row.counterpartLowCents),
        k(row.counterpartHighCents),
        row.counterpartTrend,
      ]),
    ).toEqual([
      [63, 7, 37, 'plus'],
      [63, 5, 35, 'plus'],
      [76, -8, 22, 'kann_minus'],
      [84, -16, 14, 'meist_minus'],
    ]);
    // 2027 ab April: 47 T€, bei 1,8 %: 57 T€
    expect(rows.map((row) => k(row.ownCentsFirstYear))).toEqual([47, 47, 57, 63]);
  });

  it('jede Zahl hat ihren Beleg im Rechenweg', () => {
    const value = valueDealVariant(inputs, {
      discountPercent: 1.5,
      bindingMonths: 3,
      preview: true,
    });
    expect(value.calc).toEqual([
      '4,2 Mio. € × 1,5 % = 63 T€ im Jahr',
      'Branchenwerte: 70 T€ bis 100 T€ Kosten der Eilabrufe im Jahr',
      'mit 3 statt 6 Monaten verbindlich ≈ 2 T€ weniger Ersparnis',
      'im ersten Jahr ab Monat 4: 47 T€',
    ]);
    const shared = valueDealVariant(
      { ...inputs, supplierCost: { ...inputs.supplierCost, basis: 'spanne' } },
      { discountPercent: 1.5, bindingMonths: 6, preview: false },
    );
    expect(shared.calc[1]).toBe(
      'Spanne des Lieferanten: 70 T€ bis 100 T€ Kosten der Eilabrufe im Jahr',
    );
  });

  it('ohne Vorschau dieselbe Zahl: je fehlendem Monat ≈ 0,67 T€ (Vorlage L5-Deal-Mappe, Option B)', () => {
    const value = valueDealVariant(inputs, {
      discountPercent: 1.5,
      bindingMonths: 3,
      preview: false,
    });
    expect([k(value.counterpartLowCents), k(value.counterpartHighCents)]).toEqual([5, 35]);
    expect(value.counterpartTrend).toBe('plus');
  });
});
