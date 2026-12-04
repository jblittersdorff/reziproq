import { describe, expect, it } from 'vitest';
import { floorStatus, supplierDealValue, supplierOptions } from './supplier-deal-value.js';

// Vorlagen L5-Deal-Mappe und L5-Bestaetigen-Mobil (K5-e.3): Rheintal mit 4,2 Mio. € Umsatz mit
// Hollmann, Reibung 70 bis 100 T€, Untergrenze 1,5 % gegen 3 Monate

const inputs = {
  revenueCents: 420_000_000,
  friction: { lowCents: 7_000_000, highCents: 10_000_000 },
  floor: { discountPercent: 1.5, bindingMonths: 3 },
};
const k = (cents: number | null | undefined) =>
  cents === null || cents === undefined ? null : Math.round(cents / 100_000);
const price = {
  side: 'supplier' as const,
  text: 'Preis −1,5 % auf alle Teile',
  from: 'ab 01.04.2027',
};
const buyer = (text: string) => ({ side: 'buyer' as const, text, from: null });

describe('Rechnung des Lieferanten', () => {
  it('Optionen beim Vorschlagen wie in L5-Deal-Mappe: A empfohlen, B Untergrenze, C abwarten', () => {
    const options = supplierOptions(inputs, [
      price,
      buyer('Prognose 12 Monate, davon 6 verbindlich'),
    ]);
    expect(
      options.map((option) => [
        option.code,
        k(option.value?.ownLowCents ?? option.waitHighCents),
        k(option.value?.ownHighCents ?? option.waitLowCents),
        k(option.value?.customerCentsPerYear ?? 0),
        option.value?.floor ?? null,
        option.recommended,
      ]),
    ).toEqual([
      ['A', 7, 37, 63, 'ueber', true],
      ['B', 5, 35, 63, 'auf', false],
      ['C', -70, -100, 0, null, false],
    ]);
  });

  it('beim Bestätigen (L5-Bestaetigen-Mobil): mit Laminatvorschau über der Untergrenze, netto ≈ 5 bis 35 T€', () => {
    const value = supplierDealValue(inputs, [
      price,
      buyer('Prognose 12 Monate, davon 3 verbindlich'),
      buyer('Laminatbedarf 6 Monate als Vorschau'),
    ]);
    expect(value).toMatchObject({ floor: 'ueber', preview: true, bindingMonths: 3 });
    expect([k(value?.ownLowCents), k(value?.ownHighCents)]).toEqual([5, 35]);
  });

  it('mehr Nachlass oder weniger Monate liegen unter der Untergrenze; ohne Preis keine Rechnung', () => {
    expect(
      floorStatus(inputs.floor, { discountPercent: 1.8, bindingMonths: 3, preview: true }),
    ).toBe('unter');
    expect(
      floorStatus(inputs.floor, { discountPercent: 1.5, bindingMonths: 2, preview: true }),
    ).toBe('unter');
    expect(
      floorStatus(null, { discountPercent: 1.5, bindingMonths: 3, preview: false }),
    ).toBeNull();
    expect(supplierDealValue(inputs, [buyer('Prognose 12 Monate')])).toBeNull();
  });
});
