import { describe, expect, it } from 'vitest';
import {
  changePercentOf,
  type MarketTermInput,
  marketEffectOf,
  marketProposalsOf,
  sortEffects,
} from './market-signals.js';

// MS-01 (K6-e, E-K6-16): Wirkung je Beziehung mit Rechenweg, Demo Kupfer +8 % seit Oktober

const term = (overrides: Partial<MarketTermInput>): MarketTermInput => ({
  relationshipId: '4e0a0000-0000-7000-8000-000000000301',
  supplier: 'Rheintal Elektronik',
  kind: 'keine',
  basePeriod: null,
  thresholdPercent: null,
  startsOn: null,
  fixedUntil: null,
  volumeCents: null,
  note: null,
  sourceLabel: 'Rahmenvertrag',
  ...overrides,
});
const copper = { costSharePercent: 12, changePercent: 8, detectedOn: '2026-11-23' };

describe('Marktsignal je Beziehung', () => {
  it('Klausel: Volumen × Kostenanteil × (Änderung − Schwelle), ≈ 11 T€ und +0,36 %', () => {
    const effect = marketEffectOf(
      term({
        kind: 'klausel',
        basePeriod: '2026-10-01',
        thresholdPercent: 5,
        startsOn: '2027-01-01',
        volumeCents: 310_000_000,
      }),
      copper,
    );
    expect(effect.status).toBe('klausel');
    expect(effect.pointCents).toBe(1_116_000);
    expect(effect.lowCents).toBe(effect.highCents);
    expect(effect.pricePercent).toBeCloseTo(0.36);
  });

  it('ohne Klausel: Spanne ±25 % auf 5 T€, ≈ 15 bis 25 T€, Nachforderung im Q1', () => {
    const effect = marketEffectOf(
      term({ supplier: 'Saar Circuits', volumeCents: 220_000_000 }),
      copper,
    );
    expect(effect.status).toBe('risiko');
    expect(effect.pointCents).toBe(2_112_000);
    expect([effect.lowCents, effect.highCents]).toEqual([1_500_000, 2_500_000]);
    expect(effect.claimQuarter).toBe(1);
  });

  it('Festpreis über den Tag hinaus schützt; ausgelaufen zählt er wie keine Klausel', () => {
    const fixed = term({ supplier: 'Moldau PCB', kind: 'festpreis', fixedUntil: '2027-06-30' });
    expect(marketEffectOf(fixed, copper).status).toBe('geschuetzt');
    const expired = { ...fixed, fixedUntil: '2026-09-30', volumeCents: 100_000_000 };
    expect(marketEffectOf(expired, copper).status).toBe('risiko');
  });

  it('unter der Schwelle greift die Klausel nicht; sinkt der Index ohne Klausel, nur beobachten', () => {
    const clause = term({ kind: 'klausel', basePeriod: '2026-10-01', thresholdPercent: 5 });
    const small = marketEffectOf(
      { ...clause, volumeCents: 310_000_000 },
      { ...copper, changePercent: 4 },
    );
    expect(small.pointCents).toBe(0);
    const falling = marketEffectOf(term({ volumeCents: 220_000_000 }), {
      ...copper,
      changePercent: -6,
    });
    expect(falling.status).toBe('beobachten');
    expect(falling.lowCents).toBeNull();
  });

  it('ordnet Klausel, Risiko, geschützt, beobachten und leitet Hinweis, Teil 4 und Teil 3 ab', () => {
    const effects = sortEffects([
      marketEffectOf(term({ supplier: 'Donau Print', kind: 'beobachten' }), copper),
      marketEffectOf(
        term({ supplier: 'Moldau PCB', kind: 'festpreis', fixedUntil: '2027-06-30' }),
        copper,
      ),
      marketEffectOf(term({ supplier: 'Saar Circuits', volumeCents: 220_000_000 }), copper),
      marketEffectOf(
        term({ kind: 'klausel', basePeriod: '2026-10-01', thresholdPercent: 5, volumeCents: 1 }),
        copper,
      ),
    ]);
    expect(effects.map((effect) => effect.supplier)).toEqual([
      'Rheintal Elektronik',
      'Saar Circuits',
      'Moldau PCB',
      'Donau Print',
    ]);
    const proposals = marketProposalsOf(effects, { basePeriod: '2026-10-01', thresholdPercent: 5 });
    expect(proposals.map((proposal) => [proposal.kind, proposal.supplier])).toEqual([
      ['hinweis', 'Rheintal Elektronik'],
      ['teil4', 'Saar Circuits'],
      ['teil3', null],
    ]);
    expect(proposals[1]?.basePeriod).toBe('2026-10-01');
  });

  it('ohne betroffene Beziehung keine Vorschläge; Änderung mit einer Nachkommastelle', () => {
    expect(
      marketProposalsOf([marketEffectOf(term({ kind: 'beobachten' }), copper)], {
        basePeriod: '2026-10-01',
        thresholdPercent: 5,
      }),
    ).toEqual([]);
    expect(changePercentOf(100, 108)).toBe(8);
    expect(changePercentOf(97.5, 101.2)).toBe(3.8);
  });
});
