import { sql } from 'drizzle-orm';
import {
  initiative,
  initiativeBaseline,
  initiativeImpact,
  initiativeInputMonth,
  initiativeValidation,
  jbp,
  maturityStep,
  orgSetting,
  relationshipEbitTarget,
  valuePeriodClose,
} from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// WK-01 (K4-a.3, K4-b.1): die Wertzahlen der Vorlagen Uebersicht und W-Initiative und des Drehbuchs K4
// im Seed, gerechnet von der Engine. Am Mo 23.11.2026 sind 412 von 600 T€ EBIT gesichert (69 %). Ein
// Wert zählt im Quartal seiner Bestätigung durch das Controlling (E-K4-9): Q1 64, Q2 98, Q3 141 und
// Q4 bis heute 109 T€. Je Beziehung: Nordwerk 96, Rheintal 74, Silesia 58, Lombardia 26, Baltic 18,
// Kessler 0 (ohne freigegebenen Plan), neun weitere zusammen 140 T€. Kostenvermeidung 85 T€ und Cash
// 120 T€ stehen getrennt daneben. „Preis Leiterplatten“ mit Rheintal hat Juli bis September in Prüfung:
// 8.190 + 8.050 + 7.750 = 23.990 € gegen die Baseline 12,34 €, 8 % über Plan; das Controlling wartet seit
// dem Quartalsabschluss am Fr 20.11. Oktober und November sind offen und „gebucht“. Der Seed legt
// Wirkung, Baseline, Plan- und Ist-Werte je Monat, Abschlüsse und Freigaben an; Beträge und Buchungen
// rechnet die Engine (app_initiative_recompute), nie der Seed.

type Named = { id: string; name: string };
type Relationship = { relationshipId: string; name: string };

export const valueKeys = [
  'rheintal',
  'nordwerk',
  'silesia',
  'lombardia',
  'baltic',
  'kessler',
  'pearlRiver',
  'saar',
  'alpenSensorik',
  'alpenKunststoff',
  'moravia',
  'weser',
  'moldau',
  'hanse',
  'donau',
  'elbe',
] as const;
type Key = (typeof valueKeys)[number];

export interface ValueRefs {
  nid: (n: number) => string;
  orgId: string;
  janLuka: Named;
  /** Lead Leiterplatten: verantwortlich für Preis Leiterplatten, Nachweis Rahmenvertrag (W-Pruefung) */
  saraOst: Named;
  /** E-K4-12: Empfänger Controlling (Einstellungen) */
  controlling: { name: string; email: string };
  relationships: Record<Key, Relationship>;
  /** Gemeinsame Pläne 2026, die es schon gibt (Rheintal, Silesia) */
  plans: { rheintal: string; silesia: string };
}

/** Quartale der Wirkung Q4/25 bis Q3/26; bestätigt wird jeweils im Quartal danach (E-K4-9) */
const quarters = [
  ['2025-10', '2025-11', '2025-12'],
  ['2026-01', '2026-02', '2026-03'],
  ['2026-04', '2026-05', '2026-06'],
  ['2026-07', '2026-08', '2026-09'],
] as const;

/** Quartalsabschluss (ERP-Import, E-K4-7) und Bestätigung durch das Controlling */
const closedOn = ['2026-01-15', '2026-04-15', '2026-07-15', '2026-11-20'] as const;
const decidedOn = ['2026-01-20', '2026-04-20', '2026-07-20', '2026-11-20'] as const;

const day = (date: string, time = '09:00') => new Date(`${date}T${time}:00+01:00`);
const firstOf = (month: string) => `${month}-01`;
const lastOf = (month: string) => {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
};

type Lever = 'price' | 'quality' | 'logistics' | 'cost_avoidance' | 'working_capital';
type Effect = 'ebit' | 'cost_avoidance' | 'cash';
type Inputs = Record<string, string>;
type Month = [string, Inputs];

interface Plan {
  n: number;
  relationship: Key;
  title: string;
  goal: string;
  lever: Lever;
  effect: Effect;
  pnlLine: string;
  baseline: Inputs;
  /** Ist-Werte je Monat (JJJJ-MM) */
  months: Month[];
  /** Planwerte je Monat, für „x % über Plan“ */
  planMonths?: Month[];
  /** Quartale der Wirkung mit Freigabe des Controllings (0 = Q4/25 … 3 = Q3/26) */
  confirmed: number[];
  /** Reifegrad: 4 umgesetzt, 5 realisiert */
  level: 4 | 5;
  startsOn: string;
  /** Verantwortlich beim Käufer; ohne Angabe Jan-Luka */
  owner?: 'saraOst';
  /** Nachweis der Stufe R4 (Umgesetzt), mit Person und Tag */
  evidence?: { text: string; on: string };
  /** Tag, an dem die Baseline eingefroren wurde; ohne Angabe der Start */
  frozenOn?: string;
  /** Ist-Werte, die die Engine an einem Tag gerechnet hat (Monat → Tag) */
  enteredOn?: Record<string, string>;
}

/** Ganze Tausend Euro eines Quartals auf drei Monate, der Rest im letzten */
const split = (thousands: number) => {
  const base = Math.floor(thousands / 3);
  return [base, base, thousands - 2 * base];
};

/** Tausend Euro je Quartal (Q4/25 bis Q3/26) als Ist-Werte je Monat; leere Monate fallen weg */
const monthly = (thousands: number[], inputs: (amount: number) => Inputs): Month[] =>
  thousands.flatMap((quarter, index) =>
    split(quarter).flatMap((amount, position): Month[] =>
      amount === 0 ? [] : [[quarters[index]?.[position] ?? '', inputs(amount)]],
    ),
  );

/** (Preis alt − Preis neu) × Menge mit festem Abstand je Stück in Cent */
const price = (oldCents: number, diffCents: number) => (amount: number) => ({
  price_new: String(oldCents - diffCents),
  quantity: String((amount * 100_000) / diffCents),
});
/** (Kosten vorher − Kosten nachher) × Menge */
const logistics = (diffCents: number, afterCents: number) => (amount: number) => ({
  unit_cost_after: String(afterCents),
  quantity: String((amount * 100_000) / diffCents),
});
/** (Fehler vorher − Fehler nachher) × Kosten je Fehler (100 €) */
const quality = (before: number) => (amount: number) => ({
  defects_after: String(before - amount * 10),
});
/** (Preis angefragt − Preis vereinbart) × Menge */
const avoided = (agreedCents: number, diffCents: number) => (amount: number) => ({
  price_agreed: String(agreedCents),
  quantity: String((amount * 100_000) / diffCents),
});

const plans: Plan[] = [
  // ——— Rheintal Elektronik: 56 + 12 + 6 = 74 T€ (Vorlage W-Initiative)
  {
    n: 1911,
    relationship: 'rheintal',
    title: 'Preis Leiterplatten',
    goal: 'Preis je Leiterplatte gegen die Baseline 12,34 €',
    lever: 'price',
    effect: 'ebit',
    pnlLine: 'material',
    baseline: { price_old: '1234' },
    months: [
      ...monthly([0, 26, 30, 0], price(1234, 80)),
      // Juli bis September in Prüfung (Mappe „Wirkung freigeben“, Vorlage W-Pruefung): 11,95 € ×
      // 21.000, 11,99 € × 23.000, 12,03 € × 25.000 Stück; die Ersparnis je Stück sinkt von 0,39 auf 0,31 €
      ['2026-07', { price_new: '1195', quantity: '21000' }],
      ['2026-08', { price_new: '1199', quantity: '23000' }],
      ['2026-09', { price_new: '1203', quantity: '25000' }],
      // Oktober und November offen: gebucht aus Bestellungen und Preisen
      ['2026-10', { price_new: '1203', quantity: '25000' }],
      ['2026-11', { price_new: '1203', quantity: '12000' }],
    ],
    planMonths: [
      ...['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'].map(
        (month): Month => [month, { price_new: '1154', quantity: '10800' }],
      ),
      // Plan Juli bis September 7.000, 7.400 und 7.900 € (Vorlage W-Pruefung)
      ['2026-07', { price_new: '1194', quantity: '17500' }],
      ['2026-08', { price_new: '1194', quantity: '18500' }],
      ['2026-09', { price_new: '1194', quantity: '19750' }],
    ],
    confirmed: [1, 2],
    level: 4,
    startsOn: '2026-01-01',
    owner: 'saraOst',
    evidence: { text: 'Neuer Rahmenvertrag seit Januar 2026', on: '2026-02-01' },
    frozenOn: '2026-01-10',
    enteredOn: { '2026-07': '2026-10-02', '2026-08': '2026-10-02', '2026-09': '2026-10-02' },
  },
  {
    n: 1912,
    relationship: 'rheintal',
    title: 'Logistik bündeln',
    goal: 'Zwei Lieferungen je Woche statt fünf',
    lever: 'logistics',
    effect: 'ebit',
    pnlLine: 'logistics',
    baseline: { unit_cost_before: '180' },
    months: monthly([0, 0, 6, 6], logistics(40, 140)),
    confirmed: [2, 3],
    level: 5,
    startsOn: '2026-04-01',
  },
  {
    n: 1913,
    relationship: 'rheintal',
    title: 'Fehlerkosten senken',
    goal: '28 statt 42 ppm seit Juni',
    lever: 'quality',
    effect: 'ebit',
    pnlLine: 'quality',
    baseline: { defects_before: '60', cost_per_defect: '10000' },
    months: monthly([0, 0, 2, 4], quality(60)),
    confirmed: [2, 3],
    level: 5,
    startsOn: '2026-06-01',
  },
  // ——— Nordwerk Guss: 56 + 40 = 96 T€ EBIT, dazu 50 T€ Kostenvermeidung
  {
    n: 1914,
    relationship: 'nordwerk',
    title: 'Preis Gussteile 2026',
    goal: 'Preis je Gussteil nach der Neuverhandlung',
    lever: 'price',
    effect: 'ebit',
    pnlLine: 'material',
    baseline: { price_old: '1840' },
    months: [
      ...monthly([12, 14, 18, 12], price(1840, 40)),
      ['2026-10', { price_new: '1800', quantity: '10000' }],
      ['2026-11', { price_new: '1800', quantity: '5000' }],
    ],
    confirmed: [0, 1, 2, 3],
    level: 4,
    startsOn: '2025-10-01',
  },
  {
    n: 1915,
    relationship: 'nordwerk',
    title: 'Ausschuss Gussteile senken',
    goal: 'Weniger Ausschuss je Monat, je Fehler 100 €',
    lever: 'quality',
    effect: 'ebit',
    pnlLine: 'quality',
    baseline: { defects_before: '200', cost_per_defect: '10000' },
    months: monthly([8, 10, 12, 10], quality(200)),
    confirmed: [0, 1, 2, 3],
    level: 4,
    startsOn: '2025-10-01',
  },
  {
    n: 1916,
    relationship: 'nordwerk',
    title: 'Energiezuschlag abgewehrt',
    goal: 'Angefragter Zuschlag gegen den vereinbarten Preis',
    lever: 'cost_avoidance',
    effect: 'cost_avoidance',
    pnlLine: 'material',
    baseline: { price_requested: '1990' },
    months: monthly([0, 20, 15, 15], avoided(1940, 50)),
    confirmed: [1, 2, 3],
    level: 4,
    startsOn: '2026-01-01',
  },
  // ——— Silesia Guss: 58 T€ EBIT, dazu 35 T€ Kostenvermeidung
  {
    n: 1917,
    relationship: 'silesia',
    title: 'Preis Gussteile Silesia',
    goal: 'Preis je Gussteil nach dem Wechsel der Legierung',
    lever: 'price',
    effect: 'ebit',
    pnlLine: 'material',
    baseline: { price_old: '1620' },
    months: [
      ...monthly([12, 14, 18, 14], price(1620, 50)),
      ['2026-10', { price_new: '1570', quantity: '10000' }],
      ['2026-11', { price_new: '1570', quantity: '4000' }],
    ],
    confirmed: [0, 1, 2, 3],
    level: 4,
    startsOn: '2025-10-01',
  },
  {
    n: 1918,
    relationship: 'silesia',
    title: 'Legierungszuschlag abgewehrt',
    goal: 'Angefragter Zuschlag gegen den vereinbarten Preis',
    lever: 'cost_avoidance',
    effect: 'cost_avoidance',
    pnlLine: 'material',
    baseline: { price_requested: '1700' },
    months: monthly([0, 10, 15, 10], avoided(1650, 50)),
    confirmed: [1, 2, 3],
    level: 4,
    startsOn: '2026-01-01',
  },
  // ——— Lombardia 26, Baltic 18 T€
  {
    n: 1919,
    relationship: 'lombardia',
    title: 'Preis Großguss',
    goal: 'Preis je Getriebegehäuse nach der Neuverhandlung',
    lever: 'price',
    effect: 'ebit',
    pnlLine: 'material',
    baseline: { price_old: '2900' },
    months: monthly([6, 6, 8, 6], price(2900, 100)),
    confirmed: [0, 1, 2, 3],
    level: 4,
    startsOn: '2025-10-01',
  },
  {
    n: 1920,
    relationship: 'baltic',
    title: 'Frachtbündelung Ostsee',
    goal: 'Volle Ladungen über die Ostsee statt Teilladungen',
    lever: 'logistics',
    effect: 'ebit',
    pnlLine: 'logistics',
    baseline: { unit_cost_before: '420' },
    months: monthly([4, 4, 6, 4], logistics(40, 380)),
    confirmed: [0, 1, 2, 3],
    level: 4,
    startsOn: '2025-10-01',
  },
  // ——— Pearl River: Cash einmalig 120 T€ (Working Capital)
  {
    n: 1921,
    relationship: 'pearlRiver',
    title: 'Konsignationslager Pearl River',
    goal: 'Weniger gebundenes Kapital im Lager',
    lever: 'working_capital',
    effect: 'cash',
    pnlLine: 'inventory',
    baseline: { inventory_before: '48000000' },
    months: [['2026-03', { inventory_after: '36000000' }]],
    confirmed: [1],
    level: 5,
    startsOn: '2026-01-01',
  },
  // ——— Neun weitere Beziehungen, zusammen 140 T€
  ...(
    [
      [1922, 'saar', 'Preis Steuerungsplatinen', 980, 40, [4, 4, 7, 9]],
      [1923, 'alpenSensorik', 'Preis Drucksensoren', 2150, 50, [3, 4, 6, 7]],
      [1924, 'alpenKunststoff', 'Preis Spritzgussteile', 640, 20, [3, 3, 5, 7]],
      [1925, 'moravia', 'Preis Kunststoffgehäuse', 520, 20, [2, 3, 5, 6]],
      [1926, 'weser', 'Preis Einlagen-Platinen', 410, 20, [2, 2, 4, 6]],
      [1927, 'moldau', 'Preis Platinen Moldau', 450, 25, [2, 2, 4, 6]],
      [1928, 'hanse', 'Preis Mehrwegverpackung', 180, 20, [2, 2, 4, 4]],
      [1929, 'donau', 'Preis Leiterplatten Donau', 300, 20, [2, 2, 3, 5]],
      [1930, 'elbe', 'Preis Kabelsätze', 1250, 50, [2, 2, 3, 3]],
    ] as const
  ).map(
    ([n, relationship, title, oldCents, diffCents, thousands]): Plan => ({
      n,
      relationship,
      title,
      goal: 'Preis je Stück nach der Verhandlung 2026',
      lever: 'price',
      effect: 'ebit',
      pnlLine: 'material',
      baseline: { price_old: String(oldCents) },
      months: monthly([...thousands], price(oldCents, diffCents)),
      confirmed: [0, 1, 2, 3],
      level: 4,
      startsOn: '2025-10-01',
    }),
  ),
];

/**
 * Ziele 2026 je Beziehung, zusammen 600 T€ EBIT. Guss zusammen 220 T€ (Nordwerk, Silesia, Lombardia):
 * 180 T€ gesichert sind 82 % (Vorlage Uebersicht). Kessler hat ein Ziel, aber keinen freigegebenen Plan
 */
const targets: Partial<Record<Key, number>> = {
  nordwerk: 120,
  rheintal: 100,
  silesia: 70,
  lombardia: 30,
  baltic: 30,
  kessler: 250,
};

/** Freigegebene Pläne 2026 für Beziehungen mit Initiativen, die noch keinen haben */
const newPlans: Partial<Record<Key, number>> = {
  nordwerk: 1900,
  pearlRiver: 1901,
  lombardia: 1902,
  baltic: 1903,
  saar: 1904,
  alpenSensorik: 1905,
  alpenKunststoff: 1906,
  moravia: 1907,
  weser: 1908,
  moldau: 1909,
  hanse: 1931,
  donau: 1932,
  elbe: 1933,
};

export async function seedValue(tx: TenantTransaction, refs: ValueRefs) {
  const { nid, orgId, janLuka } = refs;
  const created = { createdBy: janLuka.id, createdByName: janLuka.name };
  const shared = { ownerOrgId: orgId, visibility: 'shared' as const };
  const relationshipOf = (key: Key) => refs.relationships[key].relationshipId;

  // Gemeinsame Pläne 2026, an denen die Initiativen hängen (Rheintal und Silesia haben schon einen)
  const plan2026: Partial<Record<Key, string>> = {
    rheintal: refs.plans.rheintal,
    silesia: refs.plans.silesia,
  };
  for (const [key, n] of Object.entries(newPlans) as [Key, number][]) {
    plan2026[key] = nid(n);
    await tx.insert(jbp).values({
      id: nid(n),
      relationshipId: relationshipOf(key),
      ...shared,
      status: 'approved',
      ...created,
      createdAt: day('2025-09-25'),
    });
  }

  for (const [key, thousands] of Object.entries(targets) as [Key, number][]) {
    await tx.insert(relationshipEbitTarget).values({
      orgId,
      relationshipId: relationshipOf(key),
      year: 2026,
      ebitTargetCents: thousands * 100_000,
      proposedBy: janLuka.id,
      approvedBy: janLuka.id,
      approvedAt: day('2025-12-10'),
      createdAt: day('2025-12-10'),
    });
  }

  // E-K4-12: Empfänger Controlling für den Bestätigungslink (Einstellungen)
  await tx.insert(orgSetting).values({
    orgId,
    key: 'controlling_contact',
    // Nur Name und Mail, wie die Einstellung „Wert“ sie speichert (K4-c.6)
    value: { name: refs.controlling.name, email: refs.controlling.email },
    updatedBy: janLuka.id,
  });

  // Abschlüsse Oktober 2025 bis September 2026 je Quartal (Import des Abschlusses, E-K4-7)
  for (const [index, months] of quarters.entries()) {
    for (const month of months) {
      await tx
        .insert(valuePeriodClose)
        .values({
          orgId,
          month: firstOf(month),
          source: 'erp_import',
          closedAt: day(closedOn[index] ?? '', '09:00'),
          closedBy: 'system:erp',
          closedByName: 'ERP-Import',
        })
        .onConflictDoNothing();
    }
  }

  const ids: string[] = [];
  const approvals: { quarter: number; plan: Plan; id: string; relationshipId: string }[] = [];
  for (const plan of plans) {
    const id = nid(plan.n);
    ids.push(id);
    const relationshipId = relationshipOf(plan.relationship);
    const jbpId = plan2026[plan.relationship];
    if (!jbpId) throw new Error(`Plan 2026 für ${plan.relationship} fehlt`);
    await tx.insert(initiative).values({
      id,
      relationshipId,
      ...shared,
      jbpId,
      title: plan.title,
      goal: plan.goal,
      benefitBuyer: 'Geringere Kosten',
      benefitSupplier: 'Planbare Mengen und weniger Abstimmung',
      ownerBuyerUserId: plan.owner ? refs[plan.owner].id : janLuka.id,
      ownerBuyerName: plan.owner ? refs[plan.owner].name : janLuka.name,
      ownerSupplierName:
        plan.relationship === 'rheintal' ? 'Tom Weber' : refs.relationships[plan.relationship].name,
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
      frozenAt: day(plan.frozenOn ?? plan.startsOn, '10:00'),
      frozenBy: janLuka.id,
      frozenByName: janLuka.name,
    });
    const inputRows = [
      ...plan.months.map(([month, inputs]) => ({ month, inputs, kind: 'actual' as const })),
      ...(plan.planMonths ?? []).map(([month, inputs]) => ({
        month,
        inputs,
        kind: 'plan' as const,
      })),
    ];
    for (const { month, inputs, kind } of inputRows) {
      await tx.insert(initiativeInputMonth).values({
        relationshipId,
        initiativeId: id,
        month: firstOf(month),
        kind,
        inputs,
        source: 'csv',
        enteredBy: 'system:erp',
        enteredByName: 'ERP-Import',
        enteredAt:
          kind === 'plan'
            ? day(plan.startsOn, '10:00')
            : plan.enteredOn?.[month]
              ? day(plan.enteredOn[month] ?? '', '08:00')
              : day(lastOf(month), '20:00'),
      });
    }
    // Reifegrad bis „umgesetzt“ (R4); realisiert (R5) vergibt das Controlling
    for (let from = 1; from < plan.level; from += 1) {
      const controlling = from === 4;
      const proof = from === 3 ? plan.evidence : undefined;
      const owner = plan.owner ? refs[plan.owner] : janLuka;
      await tx.insert(maturityStep).values({
        relationshipId,
        ...shared,
        initiativeId: id,
        fromLevel: from,
        toLevel: from + 1,
        evidence: controlling
          ? 'Freigabe durch das Controlling'
          : (proof?.text ?? `Stufe ${from + 1} im Plan`),
        decidedBy: proof ? owner.id : janLuka.id,
        decidedByName: controlling ? 'Controlling Hollmann' : proof ? owner.name : janLuka.name,
        // Je Stufe eine eigene Minute: der Reifegrad ist die zuletzt entschiedene Stufe
        decidedAt: day(
          controlling
            ? (decidedOn[plan.confirmed.at(-1) ?? 0] ?? plan.startsOn)
            : (proof?.on ?? plan.startsOn),
          `16:0${from}`,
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
      requestedAt: day(decidedOn[quarter] ?? '', '10:00'),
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
