import { sql } from 'drizzle-orm';
import {
  initiative,
  initiativeBaseline,
  initiativeImpact,
  initiativeInputMonth,
  initiativeValidation,
  jbp,
  maturityStep,
  relationshipEbitTarget,
  valuePeriodClose,
} from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// WK-01, E-K4-6, E-K4-7 (K4-a.3): die Wertzahlen des Drehbuchs K4 im Seed, gerechnet von der Engine.
// Am Mo 23.11.2026 sind 412 von 600 T€ EBIT gesichert (69 %), je Quartal 64, 98, 141 und 109 T€ (Q4/25
// bis Q3/26); Kostenvermeidung 85 T€ und Cash 120 T€ stehen getrennt daneben. „Preis Leiterplatten“
// mit Rheintal hat sein erstes Quartal Juli bis September in Prüfung: 8.190 + 8.050 + 7.750 = 23.990 €
// gegen die Baseline 12,34 €; die Ersparnis je Stück sinkt seit Juli. Der Seed legt Wirkung, Baseline,
// Ist-Werte je Monat, Monatsabschlüsse bis September und die Freigaben des Controllings an; die Beträge
// und Buchungen rechnet die Engine (app_initiative_recompute), nie der Seed.

type Named = { id: string; name: string };
type Relationship = { relationshipId: string };

export interface ValueRefs {
  nid: (n: number) => string;
  orgId: string;
  janLuka: Named;
  relationships: Record<
    'rheintal' | 'nordwerk' | 'pearlRiver' | 'kessler' | 'silesia',
    Relationship
  >;
  /** Gemeinsame Pläne 2026, die es schon gibt (Rheintal, Silesia) */
  plans: { rheintal: string; silesia: string };
}

/** Monate Q4/25 bis Q3/26 */
const quarters = [
  ['2025-10', '2025-11', '2025-12'],
  ['2026-01', '2026-02', '2026-03'],
  ['2026-04', '2026-05', '2026-06'],
  ['2026-07', '2026-08', '2026-09'],
] as const;

/** Freigabe des Controllings je Quartal (drei Wochen nach Quartalsende) */
const decidedOn = ['2026-01-20', '2026-04-20', '2026-07-20', '2026-10-20'] as const;

/** Ein Quartal in ganzen Tausend Euro auf drei Monate, der Rest im letzten */
const split = (thousands: number) => {
  const base = Math.floor(thousands / 3);
  return [base, base, thousands - 2 * base];
};

const day = (date: string, time = '09:00') => new Date(`${date}T${time}:00+01:00`);
const firstOf = (month: string) => `${month}-01`;
const lastOf = (month: string) => {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
};

type Lever = 'price' | 'quality' | 'logistics' | 'cost_avoidance' | 'working_capital';
type Effect = 'ebit' | 'cost_avoidance' | 'cash';

interface Plan {
  n: number;
  relationship: keyof ValueRefs['relationships'];
  title: string;
  goal: string;
  supplierOwner: string;
  lever: Lever;
  effect: Effect;
  pnlLine: string;
  baseline: Record<string, string>;
  /** Ist-Werte je Monat (JJJJ-MM) */
  months: [string, Record<string, string>][];
  /** Quartale mit Freigabe des Controllings (0 = Q4/25 … 3 = Q3/26) */
  confirmed: number[];
  startsOn: string;
}

/** EBIT über den Preis: (Preis alt − Preis neu) × Menge, mit festem Abstand je Stück */
const priceMonths = (thousands: number[], oldCents: number, diffCents: number) =>
  thousands.flatMap((quarter, index) =>
    quarter === 0
      ? []
      : split(quarter).map((amount, position): [string, Record<string, string>] => [
          quarters[index]?.[position] ?? '',
          {
            price_new: String(oldCents - diffCents),
            quantity: String((amount * 100_000) / diffCents),
          },
        ]),
  );

const plans: Plan[] = [
  {
    n: 1910,
    relationship: 'rheintal',
    title: 'Rahmenvertrag Baugruppen',
    goal: 'Preis je Baugruppe aus dem Rahmenvertrag 2026',
    supplierOwner: 'Tom Weber',
    lever: 'price',
    effect: 'ebit',
    pnlLine: 'material',
    baseline: { price_old: '2480' },
    months: priceMonths([0, 25, 25, 24], 2480, 50),
    confirmed: [1, 2, 3],
    startsOn: '2026-01-01',
  },
  {
    // Erstes Quartal in Prüfung: Mappe „Wirkung freigeben“ (K4-c)
    n: 1911,
    relationship: 'rheintal',
    title: 'Preis Leiterplatten',
    goal: 'Preis je Leiterplatte gegen die Baseline 12,34 €',
    supplierOwner: 'Tom Weber',
    lever: 'price',
    effect: 'ebit',
    pnlLine: 'material',
    baseline: { price_old: '1234' },
    months: [
      ['2026-07', { price_new: '1169', quantity: '12600' }],
      ['2026-08', { price_new: '1178', quantity: '14375' }],
      ['2026-09', { price_new: '1184', quantity: '15500' }],
    ],
    confirmed: [],
    startsOn: '2026-07-01',
  },
  {
    n: 1912,
    relationship: 'nordwerk',
    title: 'Preis Gussteile 2026',
    goal: 'Preis je Gussteil nach der Neuverhandlung',
    supplierOwner: 'Nordwerk Guss',
    lever: 'price',
    effect: 'ebit',
    pnlLine: 'material',
    baseline: { price_old: '1840' },
    months: priceMonths([0, 30, 33, 33], 1840, 40),
    confirmed: [1, 2, 3],
    startsOn: '2026-01-01',
  },
  {
    n: 1913,
    relationship: 'pearlRiver',
    title: 'Seefracht gebündelt',
    goal: 'Frachtkosten je Stück durch gebündelte Seefracht',
    supplierOwner: 'Pearl River Components',
    lever: 'logistics',
    effect: 'ebit',
    pnlLine: 'logistics',
    baseline: { unit_cost_before: '310' },
    months: [25, 15, 30, 20].flatMap((quarter, index) =>
      split(quarter).map((amount, position): [string, Record<string, string>] => [
        quarters[index]?.[position] ?? '',
        { unit_cost_after: '285', quantity: String((amount * 100_000) / 25) },
      ]),
    ),
    confirmed: [0, 1, 2, 3],
    startsOn: '2025-10-01',
  },
  {
    n: 1914,
    relationship: 'kessler',
    title: 'Ausschuss Drehteile senken',
    goal: 'Weniger Ausschuss je Monat, je Fehler 100 €',
    supplierOwner: 'Kessler Präzision',
    lever: 'quality',
    effect: 'ebit',
    pnlLine: 'quality',
    baseline: { defects_before: '200', cost_per_defect: '10000' },
    months: [22, 14, 28, 16].flatMap((quarter, index) =>
      split(quarter).map((amount, position): [string, Record<string, string>] => [
        quarters[index]?.[position] ?? '',
        { defects_after: String(200 - amount * 10) },
      ]),
    ),
    confirmed: [0, 1, 2, 3],
    startsOn: '2025-10-01',
  },
  {
    n: 1915,
    relationship: 'silesia',
    title: 'Preis Gussteile Silesia',
    goal: 'Preis je Gussteil nach dem Wechsel der Legierung',
    supplierOwner: 'Silesia Guss',
    lever: 'price',
    effect: 'ebit',
    pnlLine: 'material',
    baseline: { price_old: '1620' },
    months: priceMonths([17, 14, 25, 16], 1620, 50),
    confirmed: [0, 1, 2, 3],
    startsOn: '2025-10-01',
  },
  {
    n: 1916,
    relationship: 'kessler',
    title: 'Preiserhöhung Drehteile abgewehrt',
    goal: 'Angefragte Erhöhung gegen den vereinbarten Preis',
    supplierOwner: 'Kessler Präzision',
    lever: 'cost_avoidance',
    effect: 'cost_avoidance',
    pnlLine: 'material',
    baseline: { price_requested: '2650' },
    months: [30, 30, 25].flatMap((quarter, index) =>
      split(quarter).map((amount, position): [string, Record<string, string>] => [
        quarters[index + 1]?.[position] ?? '',
        { price_agreed: '2525', quantity: String((amount * 100_000) / 125) },
      ]),
    ),
    confirmed: [1, 2, 3],
    startsOn: '2026-01-01',
  },
  {
    n: 1917,
    relationship: 'pearlRiver',
    title: 'Konsignationslager Pearl River',
    goal: 'Weniger gebundenes Kapital im Lager',
    supplierOwner: 'Pearl River Components',
    lever: 'working_capital',
    effect: 'cash',
    pnlLine: 'inventory',
    baseline: { inventory_before: '48000000' },
    months: [['2026-03', { inventory_after: '36000000' }]],
    confirmed: [1],
    startsOn: '2026-01-01',
  },
];

/** Ziele 2026 je Beziehung, zusammen 600 T€ EBIT */
const targets: Record<keyof ValueRefs['relationships'], number> = {
  rheintal: 100,
  nordwerk: 120,
  pearlRiver: 130,
  kessler: 120,
  silesia: 130,
};

export async function seedValue(tx: TenantTransaction, refs: ValueRefs) {
  const { nid, orgId, janLuka } = refs;
  const created = { createdBy: janLuka.id, createdByName: janLuka.name };
  const shared = { ownerOrgId: orgId, visibility: 'shared' as const };

  // Gemeinsame Pläne 2026, an denen die Initiativen hängen (Rheintal und Silesia haben schon einen)
  const plan2026: Record<keyof ValueRefs['relationships'], string> = {
    rheintal: refs.plans.rheintal,
    silesia: refs.plans.silesia,
    nordwerk: nid(1900),
    pearlRiver: nid(1901),
    kessler: nid(1902),
  };
  for (const key of ['nordwerk', 'pearlRiver', 'kessler'] as const) {
    await tx.insert(jbp).values({
      id: plan2026[key],
      relationshipId: refs.relationships[key].relationshipId,
      ...shared,
      status: 'approved',
      ...created,
      createdAt: day('2025-09-25'),
    });
  }

  for (const [key, thousands] of Object.entries(targets) as [
    keyof ValueRefs['relationships'],
    number,
  ][]) {
    await tx.insert(relationshipEbitTarget).values({
      orgId,
      relationshipId: refs.relationships[key].relationshipId,
      year: 2026,
      ebitTargetCents: thousands * 100_000,
      proposedBy: janLuka.id,
      approvedBy: janLuka.id,
      approvedAt: day('2025-12-10'),
      createdAt: day('2025-12-10'),
    });
  }

  // Monatsabschlüsse Oktober 2025 bis September 2026 (Import des Abschlusses, E-K4-7)
  for (const month of quarters.flat()) {
    await tx
      .insert(valuePeriodClose)
      .values({
        orgId,
        month: firstOf(month),
        source: 'erp_import',
        closedAt: day(lastOf(month), '20:00'),
        closedBy: 'system:erp',
        closedByName: 'ERP-Import',
      })
      .onConflictDoNothing();
  }

  const ids: string[] = [];
  const approvals: { quarter: number; plan: Plan; id: string; relationshipId: string }[] = [];
  for (const plan of plans) {
    const id = nid(plan.n);
    ids.push(id);
    const relationshipId = refs.relationships[plan.relationship].relationshipId;
    const confirmed = plan.confirmed.length > 0;
    await tx.insert(initiative).values({
      id,
      relationshipId,
      ...shared,
      jbpId: plan2026[plan.relationship],
      title: plan.title,
      goal: plan.goal,
      benefitBuyer: 'Geringere Materialkosten',
      benefitSupplier: 'Planbare Mengen und weniger Abstimmung',
      ownerBuyerUserId: janLuka.id,
      ownerBuyerName: janLuka.name,
      ownerSupplierName: plan.supplierOwner,
      startsOn: plan.startsOn,
      endsOn: '2026-12-31',
      status: 'running',
      source: 'jbp',
      ...created,
      createdAt: day(plan.startsOn),
    });
    await tx.insert(initiativeImpact).values({
      relationshipId,
      initiativeId: id,
      lever: plan.lever,
      leverTemplateVersion: 1,
      pnlLineKey: plan.pnlLine,
      effectType: plan.effect,
      effectiveFrom: plan.startsOn,
      createdBy: janLuka.id,
      createdAt: day(plan.startsOn),
      updatedAt: day(plan.startsOn),
    });
    await tx.insert(initiativeBaseline).values({
      relationshipId,
      initiativeId: id,
      version: 1,
      leverTemplateVersion: 1,
      inputs: plan.baseline,
      frozenAt: day(plan.startsOn, '10:00'),
      frozenBy: janLuka.id,
      frozenByName: janLuka.name,
    });
    for (const [month, inputs] of plan.months) {
      await tx.insert(initiativeInputMonth).values({
        relationshipId,
        initiativeId: id,
        month: firstOf(month),
        kind: 'actual',
        inputs,
        source: 'csv',
        enteredBy: 'system:erp',
        enteredByName: 'ERP-Import',
        enteredAt: day(lastOf(month), '20:00'),
      });
    }
    // Reifegrad: umgesetzt (R4); mit Freigabe des Controllings realisiert (R5)
    const steps = confirmed ? 4 : 3;
    for (let from = 1; from <= steps; from += 1) {
      await tx.insert(maturityStep).values({
        relationshipId,
        ...shared,
        initiativeId: id,
        fromLevel: from,
        toLevel: from + 1,
        evidence:
          from === 4 ? 'Freigabe durch das Controlling' : `Stufe ${from + 1} im Gemeinsamen Plan`,
        decidedBy: janLuka.id,
        decidedByName: from === 4 ? 'Controlling Hollmann' : janLuka.name,
        decidedAt: day(
          from === 4 ? (decidedOn[plan.confirmed[0] ?? 0] ?? plan.startsOn) : plan.startsOn,
          '11:00',
        ),
      });
    }
    approvals.push(...plan.confirmed.map((quarter) => ({ quarter, plan, id, relationshipId })));
  }

  // Die Engine rechnet Beträge und Buchungen, als Käufer (Hollmann) in dieser Transaktion: erst alle
  // Monate, dann kommen die Freigaben des Controllings, dann bucht sie die freigegebenen als bestätigt
  // (sonst ließe die Rechnung die gesperrten Monate in initiative_value aus)
  await tx.execute(sql`select set_config('app.org_id', ${orgId}, true),
    set_config('app.user_id', ${janLuka.id}, true)`);
  for (const id of ids) await tx.execute(sql`select app_initiative_recompute(${id}::uuid)`);
  for (const { quarter, plan, id, relationshipId } of approvals) {
    const months = plan.months
      .map(([month]) => month)
      .filter((month) => (quarters[quarter] as readonly string[]).includes(month));
    if (months.length === 0) continue;
    await tx.insert(initiativeValidation).values({
      relationshipId,
      initiativeId: id,
      periodFrom: firstOf(months[0] ?? ''),
      periodTo: firstOf(months.at(-1) ?? ''),
      status: 'approved',
      requestedBy: janLuka.id,
      requestedByName: janLuka.name,
      requestedAt: day(decidedOn[quarter] ?? '', '08:00'),
      decidedBy: 'controlling-hollmann',
      decidedByName: 'Controlling Hollmann',
      decidedAt: day(decidedOn[quarter] ?? '', '15:00'),
    });
  }
  for (const id of ids) await tx.execute(sql`select app_initiative_recompute(${id}::uuid)`);
  await tx.execute(
    sql`select set_config('app.org_id', '', true), set_config('app.user_id', '', true)`,
  );
}
