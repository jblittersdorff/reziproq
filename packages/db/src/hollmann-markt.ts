import {
  marketExposure,
  marketSeriesPoint,
  marketSignal,
  marketSource,
  marketTerm,
} from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// MS-01 (K6-e, E-K6-5, E-K6-16): Marktsignale im Demo-Mandanten. Die Quelle heißt „Kupferindex
// (Demo-Daten)“ und nennt keine Börse; die Kurve ist synthetisch. Oktober 2026 ist der Basismonat der
// Verträge (100); den Novemberwert 108 spielt die Regie „Kupferpreis +8 %“ ein (Drehbuch K6, Schritt
// 2), der Lauf um 06:00 erkennt dann das Signal. Kupfer macht rund 12 % der Kosten einer Leiterplatte
// aus. Vertragsangaben je Beziehung nach MS-01: Rheintal Klausel (Zusage aus dem JBP), Saar Circuits
// ohne Klausel, Moldau PCB Festpreis bis 06/2027, Donau Print beobachten. Die Volumen folgen MS-01
// (38 % und 27 % von 8,2 Mio. €), nicht dem Spend 2026 der Beziehungen (E-K6-16).

export interface MarketRefs {
  nid: (n: number) => string;
  orgId: string;
  /** Leiterplatten */
  materialGroupId: string;
  /** zuständig für die Quelle: Jonas Feld (Commodity Manager Leiterplatten) */
  owner: string;
  relationships: { rheintal: string; saar: string; moldau: string; donau: string };
}

/** Basismonat der Verträge und die Demo-Kurve bis Oktober (November spielt die Regie ein) */
export const copperBasePeriod = '2026-10-01';
export const copperNovember = { period: '2026-11-01', value: 108 } as const;
const copperCurve: [string, number][] = [
  ['2026-04-01', 96.2],
  ['2026-05-01', 97.4],
  ['2026-06-01', 98.9],
  ['2026-07-01', 99.6],
  ['2026-08-01', 101.3],
  ['2026-09-01', 100.8],
  [copperBasePeriod, 100],
];

export const copperSourceName = 'Kupferindex (Demo-Daten)';

export async function seedMarket(tx: TenantTransaction, refs: MarketRefs) {
  const { nid, orgId, materialGroupId, relationships } = refs;
  const source = nid(3600);
  await tx.insert(marketSource).values({
    id: source,
    orgId,
    name: copperSourceName,
    kind: 'demo',
    material: 'Kupfer',
    license: 'frei',
    licensed: false,
    schedule: 'täglich 06:00',
    ownerUserId: refs.owner,
  });
  await tx.insert(marketSeriesPoint).values(
    copperCurve.map(([period, value], index) => ({
      id: nid(3610 + index),
      orgId,
      sourceId: source,
      period,
      value,
    })),
  );
  await tx.insert(marketExposure).values({
    id: nid(3620),
    orgId,
    sourceId: source,
    materialGroupId,
    costSharePercent: 12,
    basePeriod: copperBasePeriod,
    thresholdPercent: 5,
    note: 'Kupfer macht rund 12 % der Kosten einer Leiterplatte aus',
    sourceLabel: 'Kostenstruktur',
  });
  await tx.insert(marketTerm).values([
    {
      id: nid(3630),
      orgId,
      sourceId: source,
      relationshipId: relationships.rheintal,
      kind: 'klausel',
      basePeriod: copperBasePeriod,
      thresholdPercent: 5,
      startsOn: '2027-01-01',
      volumeCents: 310_000_000,
      note: 'Kupferklausel kommt bis 19.12.',
      sourceLabel: 'Zusage aus dem JBP',
    },
    {
      id: nid(3631),
      orgId,
      sourceId: source,
      relationshipId: relationships.saar,
      kind: 'keine',
      volumeCents: 220_000_000,
      sourceLabel: 'Rahmenvertrag Saar Circuits',
    },
    {
      id: nid(3632),
      orgId,
      sourceId: source,
      relationshipId: relationships.moldau,
      kind: 'festpreis',
      fixedUntil: '2027-06-30',
      sourceLabel: 'Rahmenvertrag Moldau PCB',
    },
    {
      id: nid(3633),
      orgId,
      sourceId: source,
      relationshipId: relationships.donau,
      kind: 'beobachten',
      note: 'läuft aus, finanziell kritisch',
      sourceLabel: 'Lieferantenanalyse',
    },
  ]);
  // Weitere Signale in der Liste (MS-01): Laminat neu, ohne Vorschläge; neue Abnehmer stehen schon
  // als Risiko T2 in der Strategie
  await tx.insert(marketSignal).values([
    {
      id: nid(3640),
      orgId,
      materialGroupId,
      kind: 'vorlauf',
      title: 'Laminat: 5 Monate Vorlauf',
      detail: 'knapp bis März',
      detectedAt: new Date('2026-11-16T06:00:00+01:00'),
      sources: [{ label: 'Lieferzeiten der Laminat-Hersteller', kind: 'oeffentlich' }],
      state: 'neu',
    },
    {
      id: nid(3641),
      orgId,
      materialGroupId,
      kind: 'kapazitaet',
      title: 'Neue Abnehmer binden Kapazität ab 2028',
      detail: 'Risiko in der Strategie',
      detectedAt: new Date('2026-11-09T06:00:00+01:00'),
      sources: [{ label: 'Branchenbericht Leiterplatten Europa 2026', kind: 'oeffentlich' }],
      state: 'uebernommen',
      decidedBy: refs.owner,
      decidedAt: new Date('2026-11-13T10:00:00+01:00'),
    },
  ]);
}
