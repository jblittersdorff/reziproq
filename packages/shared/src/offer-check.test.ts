import { describe, expect, it } from 'vitest';
import { basePeriodIn, offerCheckOf } from './offer-check.js';

// PO-01 Ablauf 7 (K7-b.1, T7-12): Angebot gegen Zusage und Protokoll, Demo Kupferangebot Rheintal

const mail =
  'Hallo Herr Feld, wie im JBP zugesagt, anbei unser Angebot für die Preisgleitklausel Kupfer. Als Basis schlagen wir den November 2026 vor, Schwelle 5 %, Anpassung quartalsweise in beide Richtungen.';
const series = [
  { period: '2026-10-01', value: 100 },
  { period: '2026-11-01', value: 105 },
];

describe('Angebot prüfen', () => {
  it('liest die Basis aus Text und Zahl', () => {
    expect(basePeriodIn(mail)).toBe('2026-11-01');
    expect(basePeriodIn('Angebot Preisgleitklausel Kupfer, Basis 10/2026')).toBe('2026-10-01');
    expect(basePeriodIn('ohne Angabe')).toBeNull();
  });

  it('Basis November statt Oktober: 3,1 Mio. € × 12 % × 5 % ≈ 19 T€ Mehrkosten im Jahr', () => {
    const check = offerCheckOf({
      mailText: mail,
      material: 'Kupfer',
      agreements: [
        {
          kind: 'notiz',
          id: null,
          title: 'Linie Kupfer',
          text: 'Linie Kupfer: Basis 10/2026, Anpassung ab 5 % Indexänderung, beide Richtungen.',
        },
        {
          kind: 'zusage',
          id: 'z1',
          title: 'Angebot Preisgleitklausel Kupfer, Basis 10/2026',
          text: 'Angebot Preisgleitklausel Kupfer, Basis 10/2026',
        },
      ],
      series,
      costSharePercent: 12,
      volumeCents: 310_000_000,
      source: 'Kupferindex (Demo-Daten)',
    });
    expect(check).toMatchObject({
      status: 'abweichung',
      offeredBase: '2026-11-01',
      agreedBase: '2026-10-01',
      agreedFrom: { kind: 'zusage', id: 'z1' },
      changePercent: 5,
      amountCents: 1_860_000,
    });
  });

  it('gleiche Basis passt; ohne Basis oder ohne Vereinbarung zum Stoff keine Prüfung', () => {
    const agreements = [
      { kind: 'protokoll' as const, id: 'p1', title: 'Kupfer', text: 'Kupfer: Basis 11/2026' },
    ];
    const input = {
      series,
      costSharePercent: 12,
      volumeCents: 1,
      source: null,
      material: 'Kupfer',
    };
    expect(offerCheckOf({ ...input, mailText: mail, agreements })?.status).toBe('passt');
    expect(offerCheckOf({ ...input, mailText: 'Angebot Kupfer anbei', agreements })).toBeNull();
    expect(offerCheckOf({ ...input, mailText: mail, agreements: [] })).toBeNull();
    expect(offerCheckOf({ ...input, material: 'Laminat', mailText: mail, agreements })).toBeNull();
  });
});
