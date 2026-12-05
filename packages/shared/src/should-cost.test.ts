import { describe, expect, it } from 'vitest';
import { type CostActual, type CostFamilyModel, shouldCostOf } from './should-cost.js';

// WZ-01 (K8-b.1): Soll-Kosten Mehrlagen der Demo, Kupfer November 108 (Stand nach der Freigabe):
// 20,00 € je dm², Material 38 %, Prozess 41 %, Gemeinkosten 13 %, Marge 8 %; Saar +11 % mit den
// Treibern Galvanik +18 % und Ausschuss 6 % statt 3 %; über die Familie gewichtet 9 %.

const open = (label: string, certainty: 'hoch' | 'mittel' | 'niedrig' = 'mittel') => ({
  label,
  license: 'frei' as const,
  licensed: false,
  certainty,
});

const model: CostFamilyModel = {
  unit: 'dm²',
  materials: [
    {
      key: 'laminat',
      name: 'Laminat',
      baseCents: 400,
      index: 'Laminatindex (Demo-Daten)',
      source: open('Laminatindex (Demo-Daten)', 'hoch'),
    },
    {
      key: 'kupfer',
      name: 'Kupfer',
      baseCents: 240,
      index: 'Kupferindex (Demo-Daten)',
      source: open('Kupferindex (Demo-Daten)', 'hoch'),
    },
    {
      key: 'prepreg',
      name: 'Prepreg',
      baseCents: 101,
      index: null,
      source: open('Stücklisten', 'hoch'),
    },
  ],
  process: [
    { key: 'bohren', name: 'Bohren', minutes: 2.4, rateCents: 7500, source: open('Prozessmodell') },
    {
      key: 'galvanik',
      name: 'Galvanik',
      minutes: 3,
      rateCents: 6400,
      source: open('Prozessmodell'),
    },
    {
      key: 'loetstopp',
      name: 'Lötstopp',
      minutes: 1.2,
      rateCents: 6000,
      source: open('Prozessmodell'),
    },
    { key: 'pruefen', name: 'Prüfen', minutes: 1, rateCents: 4800, source: open('Prozessmodell') },
  ],
  overheadPercent: 13,
  marginPercent: 8,
  scrapPercent: 3,
  overheadSource: open('Branchenmodell'),
};

const actual = (
  supplier: string,
  unitCents: number,
  volumeCents: number,
  extra: Partial<CostActual> = {},
): CostActual => ({
  relationshipId: `00000000-0000-7000-8000-${String(unitCents).padStart(12, '0')}`,
  supplier,
  unitCents,
  volumeCents,
  scrapPercent: null,
  breakdown: {},
  ...extra,
});

const actuals = [
  actual('Saar Circuits', 2220, 130_000_000, {
    scrapPercent: 6,
    breakdown: { galvanik: 378, kupfer: 262 },
  }),
  actual('Weser PCB', 2120, 30_000_000),
  actual('Rheintal Elektronik', 2080, 10_000_000),
  actual('Moldau PCB', 2040, 5_000_000),
];
const indices = { 'Laminatindex (Demo-Daten)': 100, 'Kupferindex (Demo-Daten)': 108 };

describe('Soll-Kosten (WZ-01)', () => {
  it('Aufbau je dm²: 20,00 €, Material 38 %, Prozess 41 %, Gemeinkosten 13 %, Marge 8 %', () => {
    const result = shouldCostOf(model, indices, actuals);
    expect(result.shouldCents).toBe(2000);
    expect(result.blocks.map((block) => [block.key, block.cents, block.percent])).toEqual([
      ['material', 760, 38],
      ['prozess', 820, 41],
      ['gemeinkosten', 260, 13],
      ['marge', 160, 8],
    ]);
    expect(result.certainty).toBe('mittel');
  });

  it('Abstand je Lieferant und gewichtet 9 %; Treiber bei Saar Circuits', () => {
    const result = shouldCostOf(model, indices, actuals);
    expect(result.gaps.map((gap) => [gap.supplier, gap.gapPercent])).toEqual([
      ['Saar Circuits', 11],
      ['Weser PCB', 6],
      ['Rheintal Elektronik', 4],
      ['Moldau PCB', 2],
    ]);
    expect(Math.round(result.weightedGapPercent ?? 0)).toBe(9);
    const saar = result.gaps[0]?.drivers ?? [];
    expect(
      saar
        .filter((driver) => driver.driver)
        .map((driver) => [driver.name, driver.deviationPercent]),
    ).toEqual([
      ['Galvanik', 18.13],
      ['Ausschuss', 3],
    ]);
    expect(saar.find((driver) => driver.key === 'kupfer')?.driver).toBe(false);
  });

  it('T8-WZ1: gleiche Daten, dieselben Cent; der Index bewegt nur das Material', () => {
    expect(shouldCostOf(model, indices, actuals)).toEqual(shouldCostOf(model, indices, actuals));
    const nov105 = shouldCostOf(model, { ...indices, 'Kupferindex (Demo-Daten)': 105 }, actuals);
    expect(nov105.blocks[0]?.cents).toBe(753);
    expect(nov105.blocks[1]?.cents).toBe(820);
  });

  it('T8-WZ2: lizenzpflichtige Quelle ohne Lizenz zählt nicht', () => {
    const licensed = {
      ...model,
      process: [
        ...model.process,
        {
          key: 'roentgen',
          name: 'Röntgen',
          minutes: 1,
          rateCents: 6000,
          source: {
            label: 'Kostentabelle Anbieter X',
            license: 'lizenzpflichtig' as const,
            licensed: false,
            certainty: 'hoch' as const,
          },
        },
      ],
    };
    const result = shouldCostOf(licensed, indices, actuals);
    expect(result.skipped).toEqual(['Kostentabelle Anbieter X']);
    expect(result.shouldCents).toBe(2000);
  });
});
