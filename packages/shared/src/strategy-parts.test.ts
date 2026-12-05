import { describe, expect, it } from 'vitest';
import {
  confirmableParts,
  countsInStrategy,
  distinctSources,
  draftStrategyFromFacts,
  strategyPartsDueOn,
} from './strategy-parts.js';

// ST-01 (K6-a, E-K6-8): Regeln der Strategie in vier Teilen

describe('Strategie in vier Teilen', () => {
  const part = (
    number: number,
    state: 'entwurf' | 'jetzt' | 'bestaetigt',
    items: ('vorschlag' | 'gewaehlt' | 'bestaetigt' | 'verworfen')[] = [],
  ) => ({ part: number, state, items: items.map((itemState) => ({ state: itemState })) });

  it('bestätigt wird ein Teil ohne offene Vorschläge, wenn die Teile davor bestätigt sind', () => {
    // Demo Leiterplatten: Teil 3 hat zwei vorgeschlagene Hebel, Teil 4 wartet auf Teil 3
    const demo = [
      part(1, 'bestaetigt', ['bestaetigt']),
      part(2, 'bestaetigt', ['bestaetigt']),
      part(3, 'jetzt', ['bestaetigt', 'gewaehlt', 'vorschlag', 'vorschlag']),
      part(4, 'entwurf', ['vorschlag']),
    ];
    expect(confirmableParts(demo)).toEqual([]);
    // Nach der Übernahme beider Hebel ist Teil 3 fertig; Teil 4 folgt nach Teil 3
    const decided = [
      ...demo.slice(0, 2),
      part(3, 'jetzt', ['bestaetigt', 'gewaehlt', 'gewaehlt', 'verworfen']),
      part(4, 'entwurf', ['gewaehlt']),
    ];
    expect(confirmableParts(decided)).toEqual([3]);
    expect(
      confirmableParts([
        ...decided.slice(0, 2),
        part(3, 'bestaetigt'),
        part(4, 'jetzt', ['gewaehlt']),
      ]),
    ).toEqual([4]);
  });

  it('nur übernommene und bestätigte Aussagen zählen (T6-19)', () => {
    expect(
      (['vorschlag', 'gewaehlt', 'bestaetigt', 'verworfen'] as const).map((state) =>
        countsInStrategy({ state }),
      ),
    ).toEqual([false, true, true, false]);
  });

  it('die Teile sind drei Arbeitstage vor der Freigabe fällig', () => {
    // Freigabe Mi 09.12.2026 → Fr 04.12.2026 (über das Wochenende)
    expect(strategyPartsDueOn('2026-12-09')).toBe('2026-12-04');
    expect(strategyPartsDueOn('2026-12-11')).toBe('2026-12-08');
    expect(strategyPartsDueOn(null)).toBeNull();
  });

  it('zählt jede Quelle einmal', () => {
    expect(
      distinctSources([
        { sources: [{ label: 'Lieferantenanalyse', kind: 'daten' }] },
        {
          sources: [
            { label: 'Lieferantenanalyse', kind: 'daten' },
            { label: 'Marktsignale', kind: 'signal' },
          ],
        },
      ]),
    ).toBe(2);
  });

  it('der Autor schreibt aus Daten, jede Aussage mit Quelle; was fehlt, wird eine Frage (E-K6-10)', () => {
    const draft = draftStrategyFromFacts({
      group: 'Logistik',
      year: 2027,
      team: [{ name: 'Max Klein', role: 'Lead' }],
      productGroups: [{ name: 'Seefracht', description: null }],
      suppliers: [
        { name: 'Baltic Logistics', spendCents: 110_000_000, segment: 'Leistung' },
        { name: 'Weser Spedition', spendCents: 90_000_000, segment: null },
      ],
      spendYear: 2026,
      initiatives: [{ title: 'Frachtbündelung Ostsee', supplier: 'Baltic Logistics' }],
      missing: ['parent', 'costs'],
    });
    expect(draft.items.every((item) => item.sources.length > 0)).toBe(true);
    expect(draft.items.map((item) => [item.part, item.kind, item.body.title])).toEqual([
      [1, 'team', 'Max Klein'],
      [1, 'produktgruppe', 'Seefracht'],
      [2, 'lage', 'Umsatz 2026: 2,0 Mio. € bei 2 Lieferanten'],
      [2, 'lage', 'Umsatzverteilung: Baltic Logistics 55 %, Weser Spedition 45 %'],
      [2, 'lage', 'Segmente aus der Bewertungsrunde: Baltic Logistics Leistung'],
      [3, 'map', 'Baltic Logistics'],
      [3, 'map', 'Weser Spedition'],
      [4, 'initiative', 'Frachtbündelung Ostsee'],
    ]);
    expect(draft.questions.map((question) => question.key)).toEqual(['parent', 'costs']);
  });
});
