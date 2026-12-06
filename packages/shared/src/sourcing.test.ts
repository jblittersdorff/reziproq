import { describe, expect, it } from 'vitest';
import {
  type OfferInput,
  offerMetrics,
  type SourcingPath,
  shortlistOf,
  sourcingOptions,
} from './sourcing.js';

// VG-01 (K8-d.1, E-K8-18, E-K8-19): Wert-Engine der Vergabe mit den Zahlen der Demo (Vorlagen
// K8-Vergabe und K8-Vergabe-Mappe): Soll 20,00 € je dm², heute Rheintal 20,80, Saar 22,20, Moldau
// 20,40, Weser 21,20.

const ids = {
  re: '00000000-0000-7000-8000-000000000001',
  sc: '00000000-0000-7000-8000-000000000002',
  mp: '00000000-0000-7000-8000-000000000003',
  we: '00000000-0000-7000-8000-000000000004',
  dp: '00000000-0000-7000-8000-000000000005',
};
const mio = (value: number) => Math.round(value * 100_000_000);

const offers = (saarCents: number): OfferInput[] => [
  {
    relationshipId: ids.re,
    name: 'Rheintal Elektronik',
    priceCents: 2036,
    todayCents: 2080,
    capacityCents: mio(2.4),
    reserved: null,
  },
  {
    relationshipId: ids.sc,
    name: 'Saar Circuits',
    priceCents: saarCents,
    todayCents: 2220,
    capacityCents: mio(1.6),
    reserved: null,
  },
  {
    relationshipId: ids.mp,
    name: 'Moldau PCB',
    priceCents: 1978,
    todayCents: 2040,
    capacityCents: mio(0.4),
    reserved: { hypothesis: 'H2', for: 'Starrflex' },
  },
  {
    relationshipId: ids.we,
    name: 'Weser PCB',
    priceCents: 2046,
    todayCents: 2120,
    capacityCents: mio(0.4),
    reserved: null,
  },
];

const paths: SourcingPath[] = [
  {
    key: 'A',
    title: 'Drei Lieferanten',
    allocation: [
      { relationshipId: ids.re, volumeCents: mio(2) },
      { relationshipId: ids.sc, volumeCents: mio(1.2) },
      { relationshipId: ids.we, volumeCents: mio(0.4) },
    ],
  },
  {
    key: 'B',
    title: 'Ohne Saar Circuits',
    allocation: [
      { relationshipId: ids.re, volumeCents: mio(2.8) },
      { relationshipId: ids.we, volumeCents: mio(0.8) },
    ],
  },
  {
    key: 'C',
    title: 'Moldau einbeziehen',
    allocation: [
      { relationshipId: ids.re, volumeCents: mio(2) },
      { relationshipId: ids.sc, volumeCents: mio(0.8) },
      { relationshipId: ids.mp, volumeCents: mio(0.4) },
      { relationshipId: ids.we, volumeCents: mio(0.4) },
    ],
  },
];

describe('VG-01 Wert-Engine der Vergabe', () => {
  it('Angebote gegen heute und gegen Soll, eine Nachkommastelle (K8-Vergabe)', () => {
    expect(offerMetrics(2036, 2080, 2000)).toEqual({ vsTodayPercent: -2.1, vsShouldPercent: 1.8 });
    expect(offerMetrics(2132, 2220, 2000)).toEqual({ vsTodayPercent: -4, vsShouldPercent: 6.6 });
    expect(offerMetrics(1978, 2040, 2000)).toEqual({ vsTodayPercent: -3, vsShouldPercent: -1.1 });
    expect(offerMetrics(2046, 2120, 2000)).toEqual({ vsTodayPercent: -3.5, vsShouldPercent: 2.3 });
    // Nach der Verhandlung (K8-e): Saar −4,5 %, 6,0 % über Soll
    expect(offerMetrics(2120, 2220, 2000)).toEqual({ vsTodayPercent: -4.5, vsShouldPercent: 6 });
  });

  it('T8-11: A bringt 110 T€ EBIT im Jahr (3,1 %), ab April 83 T€, 3,3 % über Soll; empfohlen', () => {
    const [a, b, c] = sourcingOptions(paths, offers(2120), 2000, 60, '2027-04-01');
    expect(a?.allocation.map((entry) => Math.round(entry.ebitCents / 100_000))).toEqual([
      42, 54, 14,
    ]);
    expect(Math.round((a?.ebitYearCents ?? 0) / 100_000)).toBe(110);
    expect(a).toMatchObject({
      ebitPercent: 3.1,
      gapToShouldPercent: 3.3,
      violated: [],
      against: [],
      recommended: true,
    });
    expect(Math.round((a?.startYearCents ?? 0) / 100_000)).toBe(83);
    // B: 87 T€, 1,9 % über Soll, verletzt Kapazität und Anteil
    expect(Math.round((b?.ebitYearCents ?? 0) / 100_000)).toBe(87);
    expect(b?.gapToShouldPercent).toBe(1.9);
    // Die Vorlage nennt zwei Gründe; Rheintal hat zudem nur 2,4 Mio. € frei (Angebot vom 01.02.)
    expect(b?.violated.map((entry) => entry.text)).toEqual([
      'Rheintal Elektronik hat nur 2,4 Mio. € frei',
      'Rheintal Elektronik über 60 %',
      'Weser PCB hat nur 0,4 Mio. € frei',
    ]);
    expect(b?.recommended).toBe(false);
    // C: 104 T€, 2,5 % über Soll, gegen H2
    expect(Math.round((c?.ebitYearCents ?? 0) / 100_000)).toBe(104);
    expect(c?.gapToShouldPercent).toBe(2.5);
    expect(c?.violated).toEqual([]);
    expect(c?.against).toEqual([{ hypothesis: 'H2', text: 'nimmt Starrflex die Kapazität' }]);
    expect(c?.recommended).toBe(false);
  });

  it('Vor der Verhandlung rechnet A mit dem ersten Angebot von Saar (104 T€, 3,5 %)', () => {
    const [a] = sourcingOptions(paths, offers(2132), 2000, 60, '2027-04-01');
    expect(Math.round((a?.ebitYearCents ?? 0) / 100_000)).toBe(104);
    expect(a?.gapToShouldPercent).toBe(3.5);
  });

  it('Ohne Angebot ist eine Option nie empfohlen', () => {
    const [a] = sourcingOptions(
      [paths[0] as SourcingPath],
      offers(2120).filter((offer) => offer.relationshipId !== ids.sc),
      2000,
      60,
      '2027-04-01',
    );
    expect(a?.violated.map((entry) => entry.kind)).toEqual(['kein_angebot']);
    expect(a?.recommended).toBe(false);
  });

  it('E-K8-19: Shortlist aus Warengruppe und Supplier Map, Ausstieg nicht angefragt', () => {
    expect(
      shortlistOf(
        [
          { relationshipId: ids.re, name: 'Rheintal Elektronik' },
          { relationshipId: ids.sc, name: 'Saar Circuits' },
          { relationshipId: ids.dp, name: 'Donau Print' },
          { relationshipId: ids.mp, name: 'Moldau PCB' },
          { relationshipId: ids.we, name: 'Weser PCB' },
        ],
        [
          { title: 'Rheintal Elektronik', targetType: 'hoch', relation: 'stark' },
          { title: 'Saar Circuits', targetType: 'mittel', relation: 'stark' },
          { title: 'Donau Print', targetType: 'beenden', relation: 'schwach' },
          { title: 'Moldau PCB', targetType: 'hoch', relation: 'ausbaufaehig' },
        ],
        3,
      ).map((entry) => [entry.name, entry.group, entry.reason]),
    ).toEqual([
      ['Rheintal Elektronik', 'bestand', 'Bestand · Soll-Typ hoch'],
      ['Saar Circuits', 'bestand', 'Bestand · Soll-Typ mittel'],
      ['Moldau PCB', 'ausbau', 'Ausbau · Soll-Typ hoch'],
      ['Weser PCB', 'ausbau', 'Ausbau · ohne Ziel in der Supplier Map'],
      ['Donau Print', 'nicht', 'Ausstieg laut Strategie V3'],
    ]);
  });
});
