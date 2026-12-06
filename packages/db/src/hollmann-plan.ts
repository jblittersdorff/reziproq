import { sql } from 'drizzle-orm';
import { jbpApproval, jbpTopic, jbpVersion } from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// GP-01 (K4-e.1, E-K4-28, Vorlage P-Freigabe): Der Gemeinsame Plan Rheintal 2026 gilt als Version 2,
// intern freigegeben von der Sponsorin Mara Weiß am 09.01.2026 und von Rheintal (Kim Kaiser) am
// 12.01.2026; Version 1 (2025) ist davor eingefroren. Die eingefrorene Version 2 trägt den Inhalt des
// Plans, wie beide Seiten ihn sehen (Themen, Initiativen, Zusagen). Version 3 (2027) entsteht erst
// nach dem JBP am 04.12. aus dem Protokoll (K4-e.5).

type Person = { id: string; name: string };

export interface PlanRefs {
  hollmannOrgId: string;
  rheintal: { orgId: string; relationshipId: string };
  plan: string;
  sponsor: Person;
  supplierLead: Person;
}

/** Mittags in UTC, in Berlin immer derselbe Tag */
const day = (date: string) => new Date(`${date}T11:00:00.000Z`);

export async function seedPlanVersions(tx: TenantTransaction, refs: PlanRefs) {
  const { hollmannOrgId, rheintal, plan, sponsor, supplierLead } = refs;
  await tx.execute(sql`update jbp set version = 2, year = 2026 where id = ${plan}`);
  const shared = {
    relationshipId: rheintal.relationshipId,
    visibility: 'shared' as const,
    jbpId: plan,
  };
  const approval = (version: number, side: 'buyer' | 'supplier', person: Person, date: string) => ({
    ...shared,
    ownerOrgId: side === 'buyer' ? hollmannOrgId : rheintal.orgId,
    version,
    side,
    userId: person.id,
    userName: person.name,
    decision: 'approved' as const,
    decidedAt: day(date),
  });
  await tx
    .insert(jbpApproval)
    .values([
      approval(1, 'buyer', sponsor, '2025-01-14'),
      approval(1, 'supplier', supplierLead, '2025-01-17'),
      approval(2, 'buyer', sponsor, '2026-01-09'),
      approval(2, 'supplier', supplierLead, '2026-01-12'),
    ]);
  // Z-b (Inventar T4-05, Vorlage P-Freigabe): ein Thema von Hollmann, geparkt seit Version 1
  await tx.insert(jbpTopic).values({
    ...shared,
    ownerOrgId: hollmannOrgId,
    side: 'buyer',
    title: 'Verpackung ohne Einweg',
    description: 'Mehrweg-Ladungsträger für Leiterplatten statt Einwegkartons.',
    priority: 1,
    status: 'parked',
    parkReason: 'Erst mit dem Verpackungskonzept von Hollmann 2027',
    parkedInVersion: 1,
    createdBy: sponsor.id,
    createdByName: sponsor.name,
    createdAt: day('2025-03-10'),
    updatedAt: day('2025-06-02'),
  });
  // Inhalt von Version 2, wie beide Seiten ihn sehen: aus den Zeilen des Plans
  const [content] = (
    await tx.execute<{ content: unknown }>(sql`select jsonb_build_object(
        'topics', coalesce((select jsonb_agg(jsonb_build_object('title', t.title, 'side', t.side,
            'status', t.status) order by t.side, t.priority)
          from jbp_topic t where t.jbp_id = ${plan}), '[]'::jsonb),
        'initiatives', coalesce((select jsonb_agg(jsonb_build_object('title', i.title,
            'goal', i.goal, 'benefitBuyer', i.benefit_buyer, 'benefitSupplier', i.benefit_supplier,
            'ownerBuyerName', i.owner_buyer_name, 'ownerSupplierName', i.owner_supplier_name,
            'startsOn', i.starts_on, 'endsOn', i.ends_on) order by i.starts_on, i.title)
          from initiative i where i.jbp_id = ${plan}), '[]'::jsonb),
        'commitments', coalesce((select jsonb_agg(jsonb_build_object('title', c.title,
            'side', c.side, 'ownerName', c.owner_name, 'dueOn', c.due_on) order by c.side, c.due_on)
          from commitment c where c.jbp_id = ${plan}), '[]'::jsonb)) as content`)
  ).rows;
  await tx.insert(jbpVersion).values([
    {
      ...shared,
      ownerOrgId: hollmannOrgId,
      version: 1,
      year: 2025,
      content: { topics: [], initiatives: [], commitments: [] },
      approvedAt: day('2025-01-17'),
      confirmState: 'both_confirmed',
    },
    {
      ...shared,
      ownerOrgId: hollmannOrgId,
      version: 2,
      year: 2026,
      content: content?.content ?? { topics: [], initiatives: [], commitments: [] },
      approvedAt: day('2026-01-12'),
      confirmState: 'both_confirmed',
    },
  ]);
}
