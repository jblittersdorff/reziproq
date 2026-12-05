import { describe, expect, it } from 'vitest';
import {
  runScenario,
  type ScenarioInput,
  type ScenarioPath,
  scenarioMetrics,
  shareCombinations,
} from './share-scenarios.js';

// SZ-01 (K8-c.1): Demo Leiterplatten 2028, Anlass H2 (Moldau später). Regeln: Versorgung
// mindestens 95 %, kein Lieferant über 60 %, Einzelquelle höchstens 15 %, Erstmuster mindestens 8
// Wochen nach Anfrage. A verfehlt Versorgung und Einzelquelle, B ist empfohlen, C hält die Regeln
// mit Sicherheit mittel.

const suppliers = [
  { key: 're', name: 'Rheintal Elektronik' },
  { key: 'sc', name: 'Saar Circuits' },
  { key: 'mp', name: 'Moldau PCB' },
  { key: 'we', name: 'Weser PCB' },
  { key: 'kl', name: 'Drei kleinere' },
];
const families = (starrflexSingle: number, weser: boolean, hdiBridge: boolean) => [
  { key: 'mehrlagen', share: 60, sources: ['re', 'sc', 'mp', 'kl'] },
  { key: 'einfach', share: 19 - (weser ? 0 : 0), sources: ['sc', 'kl'] },
  { key: 'starrflex', share: starrflexSingle, sources: ['re'] },
  ...(weser
    ? [{ key: 'starrflex_weser', share: 14 - starrflexSingle, sources: ['re', 'we'] }]
    : []),
  { key: 'hdi', share: 7, sources: hdiBridge ? ['re', 'sc'] : ['re'] },
];
const path = (key: string, extra: Partial<ScenarioPath>): ScenarioPath => ({
  key,
  title: key,
  detail: key,
  ranges: {},
  preferred: {},
  capacity: {},
  families: [],
  ebit: { annualCents: 0, oneTimeCents: 0, basis: null },
  certainty: 'hoch',
  qualificationWeeks: null,
  cascade: [],
  validUntil: null,
  ...extra,
});
const input: ScenarioInput = {
  suppliers,
  rules: [
    { kind: 'versorgung_min', value: 95 },
    { kind: 'anteil_max', value: 60 },
    { kind: 'einzelquelle_max', value: 15 },
    { kind: 'erstmuster_wochen_min', value: 8 },
  ],
  step: 2,
  paths: [
    path('A', {
      ranges: {
        re: { min: 52, max: 52 },
        sc: { min: 23, max: 23 },
        mp: { min: 20, max: 20 },
        we: { min: 0, max: 0 },
        kl: { min: 5, max: 5 },
      },
      preferred: { re: 52, sc: 23, mp: 20, kl: 5 },
      capacity: { re: 52, sc: 23, mp: 6, kl: 5 },
      families: families(14, false, false),
    }),
    path('B', {
      ranges: {
        re: { min: 52, max: 56 },
        sc: { min: 21, max: 25 },
        mp: { min: 14, max: 20 },
        we: { min: 0, max: 0 },
        kl: { min: 3, max: 7 },
      },
      preferred: { re: 56, sc: 23, mp: 16, kl: 5 },
      capacity: { re: 56, sc: 23, mp: 13, kl: 5 },
      families: families(14, false, true),
      ebit: { annualCents: -1_880_000, oneTimeCents: 0, basis: '0,376 Mio. € × 5 %' },
    }),
    path('C', {
      ranges: {
        re: { min: 52, max: 52 },
        sc: { min: 23, max: 23 },
        mp: { min: 14, max: 18 },
        we: { min: 2, max: 6 },
        kl: { min: 5, max: 5 },
      },
      preferred: { re: 52, sc: 23, mp: 16, we: 4, kl: 5 },
      capacity: { re: 52, sc: 23, mp: 15, we: 4, kl: 5 },
      families: families(9, true, true),
      ebit: { annualCents: 0, oneTimeCents: -2_500_000, basis: 'Qualifizierung Weser PCB' },
      certainty: 'mittel',
      qualificationWeeks: 14,
    }),
  ],
};

describe('Anteile-Rechner (SZ-01)', () => {
  it('Kombinationen in Schritten von 2 Prozentpunkten summieren auf 100', () => {
    const all = shareCombinations(
      ['a', 'b'],
      { a: { min: 40, max: 60 }, b: { min: 40, max: 60 } },
      2,
    );
    expect(all.every((entry) => (entry.a ?? 0) + (entry.b ?? 0) === 100)).toBe(true);
    expect(all).toHaveLength(11);
  });

  it('Optionen A bis C wie in der Vorlage: Versorgung, Einzelquelle, EBIT nebeneinander', () => {
    const result = runScenario(input);
    expect(
      result.options.map((option) => [
        option.key,
        option.supply,
        option.singleSource,
        option.violated,
        option.recommended,
      ]),
    ).toEqual([
      ['A', 86, 21, ['versorgung_min', 'einzelquelle_max'], false],
      ['B', 97, 14, [], true],
      ['C', 99, 9, [], false],
    ]);
    expect(result.options[1]?.shares).toEqual({ re: 56, sc: 23, mp: 16, we: 0, kl: 5 });
    expect(result.options[2]?.shares).toEqual({ re: 52, sc: 23, mp: 16, we: 4, kl: 5 });
  });

  it('T8-04: gleiche Eingaben, gleiche Optionen; eine Option mit verletzter Regel ist nie empfohlen', () => {
    expect(runScenario(input)).toEqual(runScenario(input));
    const onlyA = runScenario({ ...input, paths: [input.paths[0] as ScenarioPath] });
    expect(onlyA.options[0]?.recommended).toBe(false);
  });

  it('T8-SZ1: keine Punktzahl, keine Summe über die drei Größen', () => {
    const result = runScenario(input);
    for (const option of result.options) {
      expect(Object.keys(option)).not.toContain('score');
      expect(Object.keys(option)).not.toContain('total');
    }
    expect(scenarioMetrics({ re: 100 }, { capacity: { re: 60 }, families: [] }).supply).toBe(60);
  });
});
