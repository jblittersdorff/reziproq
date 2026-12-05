import { describe, expect, it } from 'vitest';
import { roundedThousands, strategyValueOf } from './strategy-value.js';

// ST-01 „Wert der Strategie“ (K6-c, T6-18): Demo Leiterplatten 2027 nach Vorlage K6-Freigabe

const mio = (value: number) => Math.round(value * 100_000_000);
const thousand = (value: number) => value * 100_000;

describe('Wert der Strategie', () => {
  const value = strategyValueOf([
    {
      title: 'Rahmenvertrag Mehrlagen neu ausschreiben',
      valueType: 'ebit',
      certainty: 'mittel',
      basis: { kind: 'volume', volumeCents: mio(3.6), lowPercent: 2, highPercent: 3 },
    },
    {
      title: 'Kupferklausel mit Rheintal',
      valueType: 'ebit',
      certainty: 'hoch',
      basis: {
        kind: 'range',
        lowCents: thousand(60),
        highCents: thousand(90),
        source: 'aus dem JBP',
      },
    },
    {
      title: 'Laminat direkt kaufen',
      valueType: 'ebit',
      certainty: 'mittel',
      basis: { kind: 'volume', volumeCents: mio(0.9), lowPercent: 3, highPercent: 7 },
    },
    {
      title: 'Prognose gegen Preis, Anteil Leiterplatten',
      valueType: 'ebit',
      certainty: 'hoch',
      basis: {
        kind: 'share',
        amountCents: thousand(63),
        sharePercent: 74,
        of: 'Leiterplatten am Volumen von Rheintal',
      },
    },
    {
      title: 'Starrflex auf Marktstandard',
      valueType: 'ebit',
      certainty: 'niedrig',
      basis: {
        kind: 'range',
        lowCents: thousand(20),
        highCents: thousand(30),
        source: 'Schätzung',
      },
    },
    {
      title: 'Kapazität 2028',
      valueType: 'versorgung',
      certainty: 'hoch',
      basis: { kind: 'range', lowCents: 0, highCents: 0, source: 'Versorgung' },
    },
  ]);

  it('rechnet je Initiative die Spanne nach ihrem Rechenweg', () => {
    expect(value.lines.map((line) => [line.lowCents / 100_000, line.highCents / 100_000])).toEqual([
      [72, 108],
      [60, 90],
      [27, 63],
      [46.62, 46.62],
      [20, 30],
      [0, 0],
    ]);
  });

  it('summiert nur Sicherheit hoch und mittel, je Wertart; Versorgung ist kein EBIT (T6-18)', () => {
    expect(value.totals).toHaveLength(1);
    const [ebit] = value.totals;
    expect(ebit?.valueType).toBe('ebit');
    expect(ebit?.initiatives).toBe(4);
    expect([roundedThousands(ebit?.lowCents ?? 0), roundedThousands(ebit?.highCents ?? 0)]).toEqual(
      [210, 310],
    );
    expect(value.uncounted.map((line) => line.title)).toEqual([
      'Starrflex auf Marktstandard',
      'Kapazität 2028',
    ]);
  });
});
