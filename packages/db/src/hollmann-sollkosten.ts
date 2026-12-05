import { costFamily, costPrice, marketSeriesPoint, marketSource } from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// WZ-01 (K8-b.1, E-K8-12, Vorlage K8-Soll-Kosten): Kostenmodell Mehrlagen (4 bis 8 Lagen, FR4; 312
// von 1.420 Teilen) mit Laminat- und Kupferindex (Demo-Daten), Prozesszeiten aus öffentlichen
// Kostentabellen und Branchenmodell. Ist je Lieferant aus Bestellungen, Wareneingang und Angeboten
// der letzten 12 Monate. Mit Kupfer November 108 (Stand nach der Freigabe) ergibt die Wert-Engine
// 20,00 € je dm²: Saar Circuits +11 % (Galvanik +18 %, Ausschuss 6 % statt 3 %), Weser PCB +6 %,
// Rheintal +4 %, Moldau PCB +2 %; gewichtet 9 %. Donau Print läuft aus und ist nicht gerechnet.

export interface ShouldCostRefs {
  nid: (n: number) => string;
  orgId: string;
  /** Leiterplatten */
  materialGroupId: string;
  owner: string;
  relationships: { rheintal: string; saar: string; moldau: string; weser: string };
}

export const laminateSourceName = 'Laminatindex (Demo-Daten)';

const open = (label: string, certainty: 'hoch' | 'mittel' | 'niedrig') => ({
  label,
  license: 'frei' as const,
  licensed: false,
  certainty,
});

/** Kostenmodell Mehrlagen nach `costFamilyModelSchema` */
export const multilayerModel = {
  unit: 'dm²',
  materials: [
    {
      key: 'laminat',
      name: 'Laminat',
      baseCents: 400,
      index: laminateSourceName,
      source: open(laminateSourceName, 'hoch'),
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
      source: open('Teilestamm und Stücklisten', 'hoch'),
    },
  ],
  process: [
    {
      key: 'bohren',
      name: 'Bohren',
      minutes: 2.4,
      rateCents: 7500,
      source: open('Prozessmodell', 'mittel'),
    },
    {
      key: 'galvanik',
      name: 'Galvanik',
      minutes: 3,
      rateCents: 6400,
      source: open('Prozessmodell', 'mittel'),
    },
    {
      key: 'loetstopp',
      name: 'Lötstopp',
      minutes: 1.2,
      rateCents: 6000,
      source: open('Prozessmodell', 'mittel'),
    },
    {
      key: 'pruefen',
      name: 'Prüfen',
      minutes: 1,
      rateCents: 4800,
      source: open('Prozessmodell', 'mittel'),
    },
  ],
  overheadPercent: 13,
  marginPercent: 8,
  scrapPercent: 3,
  overheadSource: open('Branchenmodell', 'mittel'),
};

export async function seedShouldCost(tx: TenantTransaction, refs: ShouldCostRefs) {
  const { nid, orgId, materialGroupId, relationships } = refs;
  const laminate = nid(3800);
  await tx.insert(marketSource).values({
    id: laminate,
    orgId,
    name: laminateSourceName,
    kind: 'demo',
    material: 'Laminat',
    license: 'frei',
    licensed: false,
    schedule: 'monatlich',
    ownerUserId: refs.owner,
  });
  await tx.insert(marketSeriesPoint).values(
    ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01'].map((period, index) => ({
      id: nid(3801 + index),
      orgId,
      sourceId: laminate,
      period,
      value: 100,
    })),
  );
  const family = nid(3810);
  await tx.insert(costFamily).values({
    id: family,
    orgId,
    materialGroupId,
    key: 'mehrlagen',
    name: 'Mehrlagen',
    description: '4 bis 8 Lagen, FR4',
    parts: 312,
    partsTotal: 1420,
    model: multilayerModel,
  });
  const prices: [string, number, number, number | null, Record<string, number>][] = [
    [relationships.saar, 2220, 130_000_000, 6, { galvanik: 378, kupfer: 262 }],
    [relationships.weser, 2120, 30_000_000, 3, {}],
    [relationships.rheintal, 2080, 10_000_000, 2.5, {}],
    [relationships.moldau, 2040, 5_000_000, null, {}],
  ];
  await tx.insert(costPrice).values(
    prices.map(([relationshipId, unitCents, volumeCents, scrapPercent, breakdown], index) => ({
      id: nid(3811 + index),
      orgId,
      familyId: family,
      relationshipId,
      measuredOn: '2026-11-15',
      unitCents,
      volumeCents,
      scrapPercent,
      breakdown,
      source: 'Bestellungen 12 Monate, Wareneingang, Angebote',
    })),
  );
}
