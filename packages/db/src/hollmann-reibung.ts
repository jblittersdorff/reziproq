import { frictionEvent, frictionRate } from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// WK-01 (K4-d.1, KN-16, E-K4-3): Reibung bei Hollmann nach den Vorlagen W-Initiative, Uebersicht,
// K1-Mappe und K1-Warum. Kostensätze je Ereignisart als Startwerte (Branchenwerte, Version 1) und
// die Ereignisse bei Rheintal in den 12 Monaten bis Mo 23.11.2026: 23 Eilabrufe (Abruf mit weniger
// als 10 Tagen Vorlauf, aus dem ERP), zuletzt Baureihe X am 19.11. mit 6 Tagen Vorlauf, und die
// Abrufänderung ohne Vorwarnung am 12.11. aus dem Feedback.
// Der Satz je Eilabruf ist 3.044 bis 4.348 € (angezeigt ≈ 3,0 bis 4,3 T€); 23 Eilabrufe kosten
// Rheintal so ≈ 70 bis 100 T€, netto nach 1,5 % Preis ≈ 7 bis 37 T€ (E-K4-20).

export interface FrictionRefs {
  nid: (n: number) => string;
  orgId: string;
  rheintal: { relationshipId: string };
}

/** Startwerte je Ereignisart in Cent, was ein Ereignis den Lieferanten kostet */
export const frictionStartRates = {
  eilabruf: {
    low: 304_400,
    high: 434_800,
    source: 'Branchenwerte Eilfertigung Leiterplatten 2025',
  },
  abrufaenderung: { low: 50_000, high: 120_000, source: 'Branchenwerte Umplanung Fertigung 2025' },
  reklamation: { low: 150_000, high: 400_000, source: 'Branchenwerte Reklamation und 8D 2025' },
  wartezeit: { low: 8_000, high: 15_000, source: 'Branchenwerte Wartezeit an der Rampe 2025' },
} as const;

/**
 * Tage vor dem 23.11.2026 und Vorlauf je Eilabruf; der letzte ist Baureihe X am 19.11. Der älteste
 * liegt nach dem 21.12.2025, damit nach „Monat vorspulen“ (Mo 21.12.2026) alle 23 im 12-Monats-
 * Fenster bleiben und mit den zwei neuen 25 sind (DM-01 Drehbuch K4, E-K4-35)
 */
const rushOrders: { daysAgo: number; leadDays: number; reference: string | null }[] = [
  { daysAgo: 335, leadDays: 7, reference: null },
  { daysAgo: 333, leadDays: 5, reference: null },
  { daysAgo: 331, leadDays: 8, reference: null },
  { daysAgo: 316, leadDays: 6, reference: null },
  { daysAgo: 298, leadDays: 4, reference: null },
  { daysAgo: 283, leadDays: 9, reference: null },
  { daysAgo: 269, leadDays: 7, reference: null },
  { daysAgo: 251, leadDays: 5, reference: null },
  { daysAgo: 236, leadDays: 6, reference: null },
  { daysAgo: 220, leadDays: 8, reference: null },
  { daysAgo: 204, leadDays: 3, reference: null },
  { daysAgo: 189, leadDays: 7, reference: null },
  { daysAgo: 171, leadDays: 6, reference: null },
  { daysAgo: 157, leadDays: 9, reference: null },
  { daysAgo: 140, leadDays: 5, reference: null },
  { daysAgo: 122, leadDays: 7, reference: null },
  { daysAgo: 106, leadDays: 4, reference: null },
  { daysAgo: 91, leadDays: 8, reference: null },
  { daysAgo: 74, leadDays: 6, reference: null },
  { daysAgo: 58, leadDays: 5, reference: null },
  { daysAgo: 41, leadDays: 7, reference: null },
  { daysAgo: 23, leadDays: 6, reference: null },
  { daysAgo: 4, leadDays: 6, reference: 'Baureihe X' },
];

/** Ids der Ereignisse; der letzte Eilabruf (Baureihe X, 19.11.) belegt die Zahl im Wertfinder */
export const frictionEventIds = (nid: (n: number) => string) => ({
  last: nid(2610 + rushOrders.length - 1),
});

const today = Date.parse('2026-11-23T08:00:00+01:00');
const daysBefore = (days: number) => new Date(today - days * 86_400_000);

export async function seedFriction(tx: TenantTransaction, refs: FrictionRefs) {
  const { nid, orgId, rheintal } = refs;
  const startedAt = new Date('2026-01-05T09:00:00+01:00');
  await tx.insert(frictionRate).values(
    Object.entries(frictionStartRates).map(([kind, rate], index) => ({
      id: nid(2600 + index),
      orgId,
      kind: kind as keyof typeof frictionStartRates,
      version: 1,
      lowCents: rate.low,
      highCents: rate.high,
      source: rate.source,
      changedBy: 'reziproq',
      changedByName: 'Reziproq, Startwert',
      changedAt: startedAt,
    })),
  );
  const rush = frictionStartRates.eilabruf;
  await tx.insert(frictionEvent).values([
    ...rushOrders.map((entry, index) => ({
      id: nid(2610 + index),
      relationshipId: rheintal.relationshipId,
      kind: 'eilabruf' as const,
      occurredAt: daysBefore(entry.daysAgo),
      source: 'erp_import' as const,
      leadDays: entry.leadDays,
      reference: entry.reference,
      rateVersion: 1,
      lowCents: rush.low,
      highCents: rush.high,
    })),
    {
      id: nid(2640),
      relationshipId: rheintal.relationshipId,
      kind: 'abrufaenderung' as const,
      occurredAt: new Date('2026-11-12T10:00:00+01:00'),
      source: 'feedback' as const,
      leadDays: null,
      reference: 'Baureihe X',
      rateVersion: 1,
      lowCents: frictionStartRates.abrufaenderung.low,
      highCents: frictionStartRates.abrufaenderung.high,
    },
  ]);
}
