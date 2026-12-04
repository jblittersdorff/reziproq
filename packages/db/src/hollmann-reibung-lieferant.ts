import { supplierFriction } from './schema/supplier-friction.js';
import type { TenantTransaction } from './tenant.js';

// DM-01 K5 (K5-e.2, LA-01 KN-48, E-K5-21): Rheintal rechnet die Reibung mit Hollmann aus den
// eigenen Daten. 23 Eilabrufe in den 12 Monaten bis zum 19.11.2026 (wie die Eilabrufe beim Käufer,
// K4-d.3a), je Kostenart mit Quelle: Sonderschichten 38 bis 52 T€ (Fertigungsdaten), Expressfracht
// 18 bis 26 T€ (Rechnungen Spedition), Rüsten und Ausschuss 14 bis 22 T€ (Fertigungsdaten), gerundet
// ≈ 70 bis 100 T€ im Jahr. Untergrenze für einen Deal: 1,5 % gegen 3 Monate verbindliche Prognose
// (LA-01: „B gegen 3 Monate = Untergrenze“). Nur Rheintal sieht das; in die Mitte geht höchstens die
// Spanne, und nur durch Kim Kaiser oder Tom Weber.

export interface SupplierFrictionRefs {
  nid: (n: number) => string;
  /** Beziehung Hollmann – Rheintal */
  hollmann: string;
}

export async function seedSupplierFriction(tx: TenantTransaction, refs: SupplierFrictionRefs) {
  await tx.insert(supplierFriction).values({
    id: refs.nid(2720),
    relationshipId: refs.hollmann,
    periodFrom: '2025-11-20',
    periodTo: '2026-11-19',
    events: 23,
    parts: [
      {
        key: 'sonderschichten',
        lowCents: 3_800_000,
        highCents: 5_200_000,
        source: 'Fertigungsdaten',
      },
      {
        key: 'expressfracht',
        lowCents: 1_800_000,
        highCents: 2_600_000,
        source: 'Rechnungen Spedition',
      },
      {
        key: 'ruesten_ausschuss',
        lowCents: 1_400_000,
        highCents: 2_200_000,
        source: 'Fertigungsdaten',
      },
    ],
    lowCents: 7_000_000,
    highCents: 10_000_000,
    floor: { discountPercent: 1.5, bindingMonths: 3 },
    computedBy: 'reziproq',
    computedAt: new Date('2026-11-20T05:00:00.000Z'),
  });
}
