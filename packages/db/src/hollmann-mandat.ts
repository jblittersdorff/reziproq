import type { MandateGoal, MandateLimit, MandateSource } from '@reziproq/shared';
import { eq } from 'drizzle-orm';
import {
  cycle,
  mandate,
  objectiveCategory,
  planApproval,
  planObjective,
  supplierPlan,
} from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// MD-01 (K2-g.1, E-K2-51, E-K2-52, Vorlage K2-Mandat): Lieferantenplan 2027 für Rheintal und das
// Mandat als Entwurf. Version 1 des Plans ist abgelöst, Version 2 von Sara Ost am Sa 03.10.
// freigegeben (Ziele und Preisrahmen). Daraus und aus den geteilten Spielregeln „Strategisch“
// (Prognosen 12 Monate, Rahmenvertrag drei Jahre) hat Reziproq am Fr 20.11. das Mandat abgeleitet; es
// wartet auf Bestätigung (DM-01 „Mandat Rheintal als Entwurf“). Der Zyklus 2027 hat noch keinen
// JBP-Termin, damit keine Schritte des Jahreszyklus fällig werden.

type Person = { id: string; name: string };

export interface MandateRefs {
  nid: (n: number) => string;
  hollmannOrgId: string;
  rheintal: { relationshipId: string };
  /** Leiterplatten, Haupt-Warengruppe von Rheintal; Lead Sara Ost */
  materialGroupId: string;
  /** Spielregeln „Strategisch“ Fassung 1, geteilt (hollmann-akte.ts, nid 1740) */
  ruleSetId: string;
  saraOst: Person;
  janLuka: Person;
  maraWeiss: Person;
}

/** Ziele des Plans in Version 2; die Texte liest Reziproq für das Mandat (E-K2-52) */
export const rheintalPlanObjectives = [
  { key: 'capacity', text: 'Kapazität 2028 sichern: zweite SMT-Linie bei Rheintal ab Q1 2028' },
  {
    key: 'cost',
    text: 'Stückpreis −3 % bis Ende 2027. Preisrahmen −1,5 bis −3 %, Nachlass nur gegen Gegenleistung, etwa eine Prognose',
  },
  { key: 'quality', text: 'Reklamationen von 42 auf 20 ppm' },
  { key: 'supply', text: 'Prognosen bis 12 Monate teilen, verbindlich höchstens 3 Monate' },
  {
    key: 'supply',
    text: 'Volumengarantie über 70 % des Bedarfs und Exklusivität nur mit der Leitung Leiterplatten',
  },
] as const;

/** Mandat-Entwurf nach Vorlage K2-Mandat */
export function rheintalMandateDraft(refs: { planId: string; ruleSetId: string; lead: string }): {
  goals: MandateGoal[];
  limits: MandateLimit[];
  sources: MandateSource[];
} {
  return {
    goals: [
      { key: 'capacity', text: 'Kapazität 2028 sichern', source: 'plan' },
      { key: 'price', text: 'Stückpreis −3 % bis Ende 2027', source: 'plan' },
      { key: 'quality', text: 'Reklamationen von 42 auf 20 ppm', source: 'plan' },
    ],
    limits: [
      {
        key: 'price',
        label: 'Preis',
        kind: 'range',
        min: -3,
        max: -1.5,
        unit: 'percent',
        text: 'Zielkorridor −1,5 bis −3 % · Nachlass nur gegen Gegenleistung, etwa eine Prognose',
        source: 'plan',
      },
      {
        key: 'forecast_share',
        label: 'Prognose',
        kind: 'max',
        min: null,
        max: 12,
        unit: 'months',
        text: 'bis 12 Monate teilen',
        source: 'rules',
      },
      {
        key: 'forecast_binding',
        label: 'Prognose',
        kind: 'max',
        min: null,
        max: 3,
        unit: 'months',
        text: 'verbindlich höchstens 3 Monate',
        source: 'plan',
      },
      {
        key: 'term',
        label: 'Laufzeit',
        kind: 'max',
        min: null,
        max: 3,
        unit: 'years',
        text: 'Rahmenvertrag höchstens 3 Jahre',
        source: 'rules',
      },
      {
        key: 'volume_guarantee',
        label: `Nie ohne ${refs.lead}`,
        kind: 'never_without',
        min: null,
        max: null,
        unit: null,
        text: 'Volumengarantie über 70 % des Bedarfs',
        source: 'plan',
      },
      {
        key: 'exclusivity',
        label: `Nie ohne ${refs.lead}`,
        kind: 'never_without',
        min: null,
        max: null,
        unit: null,
        text: 'Exklusivität',
        source: 'plan',
      },
    ],
    sources: [
      {
        key: 'plan',
        type: 'supplier_plan',
        id: refs.planId,
        title: 'Lieferantenplan 2027 · Version 2',
        detail: `${refs.lead}, 03.10. · Ziele und Preisrahmen`,
      },
      {
        key: 'rules',
        type: 'rule_set',
        id: refs.ruleSetId,
        title: 'Spielregeln „Strategisch“',
        detail: 'mehrjährige Rahmenverträge möglich',
      },
      {
        key: 'agent',
        type: 'mein_agent',
        id: null,
        title: 'Mein Agent',
        detail: 'deine Stufen als Obergrenze',
      },
    ],
  };
}

export async function seedMandate(tx: TenantTransaction, refs: MandateRefs) {
  const { nid } = refs;
  const relationshipId = refs.rheintal.relationshipId;
  const keys = [
    'cost',
    'quality',
    'technology',
    'supply',
    'sustainability',
    'capacity',
    'location',
  ];
  const names: Record<string, string> = {
    cost: 'Kosten',
    quality: 'Qualität',
    technology: 'Technologie',
    supply: 'Versorgung',
    sustainability: 'Nachhaltigkeit',
    capacity: 'Kapazität',
    location: 'Standort',
  };
  await tx
    .insert(objectiveCategory)
    .values(
      keys.map((key, index) => ({
        id: nid(2350 + index),
        orgId: refs.hollmannOrgId,
        key,
        name: names[key] ?? key,
        position: index + 1,
      })),
    )
    .onConflictDoNothing();
  const cycleId = nid(2360);
  await tx.insert(cycle).values({
    id: cycleId,
    relationshipId,
    label: '2027',
    startedAt: new Date('2026-09-01T06:00:00.000Z'),
  });
  const v1 = nid(2361);
  const v2 = nid(2362);
  // Ziele sind nur im Entwurf änderbar (app_plan_content_locked): erst als Entwurf mit Zielen
  // anlegen, dann den Stand setzen; nur ein Entwurf je Zyklus
  const objective = (planId: string, key: string, text: string, index: number) => ({
    id: nid(index),
    relationshipId,
    planId,
    categoryKey: key,
    materialGroupId: refs.materialGroupId,
    text,
    ownerUserId: refs.saraOst.id,
    targetYear: 2027,
  });
  const plans = [
    {
      id: v1,
      version: 1,
      status: 'superseded' as const,
      summary: 'Kapazität sichern, Preis und Qualität verbessern.',
      created: '2026-09-07',
      submitted: '2026-09-10',
      approved: '2026-09-14',
      objectives: [
        objective(v1, 'capacity', 'Kapazität 2028 sichern', 2363),
        objective(v1, 'cost', 'Stückpreis −2 % bis Ende 2027', 2364),
        objective(v1, 'quality', 'Reklamationen von 42 auf 25 ppm', 2365),
      ],
    },
    {
      id: v2,
      version: 2,
      status: 'approved' as const,
      summary: 'Kapazität 2028 sichern, Stückpreis −3 % mit Preisrahmen, Reklamationen halbieren.',
      created: '2026-09-28',
      submitted: '2026-10-01',
      approved: '2026-10-03',
      objectives: rheintalPlanObjectives.map((entry, index) =>
        objective(v2, entry.key, entry.text, 2366 + index),
      ),
    },
  ];
  for (const plan of plans) {
    await tx.insert(supplierPlan).values({
      id: plan.id,
      relationshipId,
      cycleId,
      version: plan.version,
      status: 'draft',
      summary: plan.summary,
      createdAt: new Date(`${plan.created}T08:00:00.000Z`),
      reviewRound: 1,
    });
    await tx.insert(planObjective).values(plan.objectives);
    await tx
      .update(supplierPlan)
      .set({
        status: plan.status,
        submittedAt: new Date(`${plan.submitted}T08:00:00.000Z`),
        approvedAt: new Date(`${plan.approved}T08:00:00.000Z`),
      })
      .where(eq(supplierPlan.id, plan.id));
  }
  await tx.insert(planApproval).values(
    [
      { plan: v1, round: 1, user: refs.janLuka, role: 'sro' as const, at: '2026-09-14' },
      { plan: v1, round: 1, user: refs.maraWeiss, role: 'sponsor' as const, at: '2026-09-14' },
      { plan: v2, round: 1, user: refs.janLuka, role: 'sro' as const, at: '2026-10-03' },
      { plan: v2, round: 1, user: refs.maraWeiss, role: 'sponsor' as const, at: '2026-10-03' },
    ].map((entry, index) => ({
      id: nid(2372 + index),
      relationshipId,
      planId: entry.plan,
      round: entry.round,
      userId: entry.user.id,
      userName: entry.user.name,
      role: entry.role,
      decision: 'approved' as const,
      decidedAt: new Date(`${entry.at}T08:00:00.000Z`),
    })),
  );
  const draft = rheintalMandateDraft({
    planId: v2,
    ruleSetId: refs.ruleSetId,
    lead: refs.saraOst.name,
  });
  await tx.insert(mandate).values({
    id: nid(2380),
    relationshipId,
    version: 1,
    status: 'draft',
    goals: draft.goals,
    limits: draft.limits,
    autonomyCaps: {},
    sources: draft.sources,
    sourcePlanId: v2,
    sourcePlanVersion: 2,
    sourceRuleSetVersion: 1,
    // Fr 20.11., 06:00 in Berlin
    derivedAt: new Date('2026-11-20T05:00:00.000Z'),
    createdBy: 'system:mandate',
    createdByName: 'Reziproq',
    createdAt: new Date('2026-11-20T05:00:00.000Z'),
  });
}
