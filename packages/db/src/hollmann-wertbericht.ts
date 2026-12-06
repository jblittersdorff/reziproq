import { reportDueOn, type ValueReportFigures, valueReportBody } from '@reziproq/shared';
import { sql } from 'drizzle-orm';
import { orgSetting } from './schema/org-setting.js';
import { valueReport } from './schema/value-report.js';
import type { TenantTransaction } from './tenant.js';

// WB-01 (K4-f.1, E-K4-31, E-K0-34): Wertberichte bei Hollmann. Empfängerin in den Einstellungen
// „Wert“ ist Mara Weiß (E-K4-32). Der Bericht September ist am Mo 05.10. als Fassung gesendet, mit
// den Zahlen der Engine an diesem Tag (gesichert nach Bestätigung bis dahin, E-K4-9). Der Bericht
// Oktober ist ein Entwurf vom Mo 02.11., fortgeschrieben am Mo 23.11. um 06:00, Frist Mo 30.11.

const at = (value: string) => new Date(value);
const september = '2026-09-01';
const october = '2026-10-01';
const sentAt = '2026-10-05T09:12:00+02:00';

export interface ValueReportRefs {
  nid: (n: number) => string;
  orgId: string;
  sender: { id: string; name: string };
  recipient: { id: string; name: string };
}

/** Zahlen der Engine am Tag des Berichts September, aus den Buchungen des Seeds */
async function septemberFigures(tx: TenantTransaction, orgId: string): Promise<ValueReportFigures> {
  const sums = (
    await tx.execute<{ value_type: string; cents: string | number }>(sql`
      select b.value_type, sum(b.value_cents) as cents from value_booking b
      join relationship r on r.id = b.relationship_id
      where r.buyer_org_id = ${orgId} and b.state = 'bestaetigt'
        and b.confirmed_at >= '2026-01-01T00:00:00+01:00' and b.confirmed_at <= ${sentAt}::timestamptz
      group by b.value_type`)
  ).rows;
  const secured = (type: string) =>
    Number(sums.find((entry) => entry.value_type === type)?.cents ?? 0);
  const [target] = (
    await tx.execute<{ cents: string | number | null }>(sql`
      select sum(t.ebit_target_cents) as cents from relationship_ebit_target t
      join relationship r on r.id = t.relationship_id
      where r.buyer_org_id = ${orgId} and t.year = 2026`)
  ).rows;
  const name = sql`coalesce(side.display_name, supplier.name)`;
  const potentials = (
    await tx.execute<{ title: string; name: string; low: string | number; high: string | number }>(
      sql`select o.title, ${name} as name, o.buyer_low_cents as low, o.buyer_high_cents as high
        from value_opportunity o join relationship r on r.id = o.relationship_id
        join organization supplier on supplier.id = r.supplier_org_id
        left join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
        where r.buyer_org_id = ${orgId} and o.impact_type = 'ebit' and o.confidence <> 'low'
          and o.created_at >= '2026-09-01T00:00:00+02:00' and o.created_at <= ${sentAt}::timestamptz
        order by o.buyer_low_cents desc, o.title`,
    )
  ).rows;
  const [friction] = (
    await tx.execute<{
      relationship_id: string;
      name: string;
      count: string | number;
      low: string | number;
      high: string | number;
    }>(sql`select e.relationship_id, ${name} as name, count(*) as count,
        sum(e.low_cents) as low, sum(e.high_cents) as high
      from friction_event e join relationship r on r.id = e.relationship_id
      join organization supplier on supplier.id = r.supplier_org_id
      left join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
      where r.buyer_org_id = ${orgId} and e.kind = 'eilabruf'
        and e.occurred_at > ${sentAt}::timestamptz - interval '12 months'
        and e.occurred_at <= ${sentAt}::timestamptz
      group by e.relationship_id, side.display_name, supplier.name
      order by count(*) desc limit 1`)
  ).rows;
  const [replacement] = friction
    ? (
        await tx.execute<{ title: string }>(sql`select title from value_opportunity
          where relationship_id = ${friction.relationship_id} and template_key = 'forecast_sharing'
          order by created_at, id limit 1`)
      ).rows
    : [];
  return {
    period: september,
    fiscalYear: 2026,
    currency: 'EUR',
    securedEbitCents: secured('ebit'),
    reviewEbitCents: 0,
    costAvoidanceCents: secured('cost_avoidance'),
    cashCents: secured('cash'),
    targetCents: target?.cents ? Number(target.cents) : null,
    previous: null,
    review: null,
    potentials: potentials.map((entry) => ({
      title: entry.title,
      relationshipName: entry.name,
      lowCents: Number(entry.low),
      highCents: Number(entry.high),
    })),
    friction: friction
      ? {
          name: friction.name,
          rushOrders: Number(friction.count),
          lowCents: Number(friction.low),
          highCents: Number(friction.high),
          replacedBy: replacement?.title ?? null,
        }
      : null,
    supplierEstimate: null,
    // Der Bericht September entstand vor der Strategie Leiterplatten (Freigabe im Dezember)
    strategy: null,
  };
}

export async function seedValueReports(tx: TenantTransaction, refs: ValueReportRefs) {
  const { nid, orgId, sender, recipient } = refs;
  await tx
    .insert(orgSetting)
    .values({
      orgId,
      key: 'value_report_recipient',
      value: { userId: recipient.id },
      updatedBy: sender.id,
    })
    .onConflictDoUpdate({
      target: [orgSetting.orgId, orgSetting.key],
      set: { value: { userId: recipient.id }, updatedBy: sender.id },
    });
  const { body, facts } = valueReportBody(await septemberFigures(tx, orgId));
  await tx.insert(valueReport).values([
    {
      id: nid(2690),
      orgId,
      period: september,
      status: 'gesendet',
      draftedAt: at('2026-10-05T06:00:00+02:00'),
      updatedAt: at('2026-10-05T06:00:00+02:00'),
      dueOn: reportDueOn(september),
      body,
      facts,
      recipients: [recipient.id],
      recipientNames: [recipient.name],
      sentAt: at(sentAt),
      sentBy: sender.id,
      sentByName: sender.name,
    },
    {
      id: nid(2691),
      orgId,
      period: october,
      status: 'entwurf',
      draftedAt: at('2026-11-02T06:00:00+01:00'),
      updatedAt: at('2026-11-23T06:00:00+01:00'),
      dueOn: reportDueOn(october),
    },
  ]);
}
