import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import type {
  ValueBookingState,
  ValueFinder,
  ValueFrictionEvent,
  ValueInitiative,
  ValueType,
} from '@reziproq/shared';
import type {
  BookingFact,
  Calendar,
  InitiativeFact,
  MonthValueFact,
  PotentialFact,
  RelationshipFact,
} from './value-figures.js';

// WK-01 (K4-b.2): liest, was die Session des Käufers sieht (RLS), für Ergebnisse und Wertkonto.
// Eine Beziehung grenzt alle Abfragen auf sie ein.

const iso = (value: Date | string | null) =>
  value === null ? null : (value instanceof Date ? value : new Date(value)).toISOString();
/** Währung der meisten Buchungen der Organisation, sonst Euro */
export async function currencyOf(tx: TenantTransaction): Promise<string> {
  const [row] = (
    await tx.execute<{ currency: string }>(sql`select currency from value_booking
      group by currency order by count(*) desc, currency limit 1`)
  ).rows;
  return row?.currency ?? 'EUR';
}

/** WB-01 (K4-f.2): der neueste Wertbericht der Organisation für Ergebnisse (Vorlage Uebersicht) */
export async function latestReportOf(tx: TenantTransaction, orgId: string) {
  const [row] = (
    await tx.execute<{
      period: string;
      status: 'entwurf' | 'gesendet';
      due_on: Date | string;
      recipient: string | null;
      sent_at: Date | string | null;
      user_name: string | null;
    }>(sql`select r.period::text as period, r.status, r.due_on, r.recipient_names[1] as recipient,
        r.sent_at, u.name as user_name
      from value_report r
      left join org_setting s on s.org_id = r.org_id and s.key = 'value_report_recipient'
      left join app_user u on u.id = s.value->>'userId' and u.organization_id = r.org_id
      where r.org_id = ${orgId} order by r.period desc limit 1`)
  ).rows;
  if (!row) return null;
  const day = (value: Date | string) =>
    value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  return {
    period: row.period,
    status: row.status,
    dueOn: day(row.due_on),
    recipientName: row.status === 'gesendet' ? row.recipient : row.user_name,
    sentAt: row.sent_at ? new Date(row.sent_at).toISOString() : null,
  };
}

/** Liste von UUIDs als ein Parameter (Postgres-Array), nicht als Liste von Parametern */
const uuids = (ids: string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;
const dateOf = (value: Date | string) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);

export async function calendarOf(tx: TenantTransaction, orgId: string): Promise<Calendar> {
  const [row] = (
    await tx.execute<{ value: unknown }>(sql`select value from org_setting
      where org_id = ${orgId} and key = 'fiscal_year_start_month'`)
  ).rows;
  return {
    today: currentTime().toISOString().slice(0, 10),
    startMonth: typeof row?.value === 'number' ? row.value : 1,
  };
}

/** Jahresziel EBIT der Organisation (AW-01, Admin oder Lead), sonst null */
export async function annualGoalOf(
  tx: TenantTransaction,
  orgId: string,
  fiscalYear: number,
): Promise<number | null> {
  const [row] = (
    await tx.execute<{ value: unknown }>(sql`select value from org_setting
      where org_id = ${orgId} and key = 'goal_ebit_year'`)
  ).rows;
  const goals = row?.value;
  if (!goals || typeof goals !== 'object') return null;
  const goal = (goals as Record<string, unknown>)[String(fiscalYear)];
  return typeof goal === 'number' ? goal : null;
}

export async function relationshipsOf(
  tx: TenantTransaction,
  orgId: string,
  fiscalYear: number,
  only?: string,
): Promise<RelationshipFact[]> {
  const rows = (
    await tx.execute<{
      id: string;
      name: string;
      material_group: string | null;
      target_cents: string | number | null;
      plan_approved: boolean;
    }>(sql`select r.id, coalesce(side.display_name, o.name) as name,
        (select g.name from relationship_material_group rg
          join material_group g on g.id = rg.material_group_id
          where rg.relationship_id = r.id and rg.is_primary limit 1) as material_group,
        (select t.ebit_target_cents from relationship_ebit_target t
          where t.relationship_id = r.id and t.year = ${fiscalYear}) as target_cents,
        exists (select 1 from jbp j where j.relationship_id = r.id and j.status = 'approved')
          as plan_approved
      from relationship r
      join organization o on o.id = r.supplier_org_id
      join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
      where r.buyer_org_id = ${orgId} and r.status = 'active'
        and (${only ?? null}::uuid is null or r.id = ${only ?? null}::uuid)
      order by name`)
  ).rows;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    materialGroup: row.material_group,
    targetCents: row.target_cents === null ? null : Number(row.target_cents),
    planApproved: row.plan_approved,
  }));
}

export async function initiativesOf(
  tx: TenantTransaction,
  relationshipIds: string[],
): Promise<InitiativeFact[]> {
  if (relationshipIds.length === 0) return [];
  const rows = (
    await tx.execute<{
      id: string;
      relationship_id: string;
      title: string;
      goal: string;
      level: number | null;
      lever: string | null;
      effect_type: string | null;
      excluded: boolean;
    }>(sql`select i.id, i.relationship_id, i.title, i.goal,
        exists (select 1 from savings_reference s where s.initiative_id = i.id) as excluded,
        (select s.to_level from maturity_step s where s.initiative_id = i.id
          order by s.decided_at desc, s.to_level desc limit 1) as level,
        imp.lever, imp.effect_type
      from initiative i
      left join initiative_impact imp on imp.initiative_id = i.id
      where i.relationship_id = any(${uuids(relationshipIds)})
      order by i.starts_on, i.title`)
  ).rows;
  return rows.map((row) => ({
    id: row.id,
    relationshipId: row.relationship_id,
    title: row.title,
    goal: row.goal,
    level: row.level ?? 1,
    lever: (row.lever ?? null) as ValueInitiative['lever'],
    valueType:
      row.effect_type === 'ebit' ||
      row.effect_type === 'cost_avoidance' ||
      row.effect_type === 'cash'
        ? row.effect_type
        : null,
    excluded: row.excluded,
  }));
}

/**
 * Buchungen der Beziehungen. Initiativen mit Savings-Referenz zählen nirgends (PNL-10): ihr Wert steht
 * schon im Savings-Tracking.
 */
export async function bookingsOf(
  tx: TenantTransaction,
  relationshipIds: string[],
  currency: string,
): Promise<BookingFact[]> {
  if (relationshipIds.length === 0) return [];
  const rows = (
    await tx.execute<{
      id: string;
      relationship_id: string;
      initiative_id: string;
      value_type: ValueType;
      state: ValueBookingState;
      month: string | Date;
      value_cents: string | number;
      closed_at: Date | string | null;
      confirmed_on: string | null;
    }>(sql`select id, relationship_id, initiative_id, value_type, state, month, value_cents, closed_at,
        to_char(confirmed_at at time zone 'Europe/Berlin', 'YYYY-MM-DD') as confirmed_on
      from value_booking
      where relationship_id = any(${uuids(relationshipIds)}) and currency = ${currency}
        and not exists (select 1 from savings_reference s
          where s.initiative_id = value_booking.initiative_id)`)
  ).rows;
  return rows.map((row) => ({
    id: row.id,
    relationshipId: row.relationship_id,
    initiativeId: row.initiative_id,
    valueType: row.value_type,
    state: row.state,
    month: dateOf(row.month),
    cents: Number(row.value_cents),
    closedAt: iso(row.closed_at),
    confirmedOn: row.confirmed_on,
  }));
}

export async function valuesOf(
  tx: TenantTransaction,
  initiativeIds: string[],
): Promise<MonthValueFact[]> {
  if (initiativeIds.length === 0) return [];
  const rows = (
    await tx.execute<{
      initiative_id: string;
      month: string | Date;
      kind: 'plan' | 'actual';
      value_cents: string | number;
    }>(sql`select initiative_id, month, kind, value_cents from initiative_value
      where initiative_id = any(${uuids(initiativeIds)})`)
  ).rows;
  return rows.map((row) => ({
    initiativeId: row.initiative_id,
    month: dateOf(row.month),
    kind: row.kind,
    cents: Number(row.value_cents),
  }));
}

export interface PotentialRow extends PotentialFact {
  id: string;
  title: string;
  reason: string;
  foundAt: string;
  supplierLowCents: number | null;
  supplierHighCents: number | null;
}

/** Potenziale aus dem Wertfinder (KI-11), die noch offen sind */
export async function potentialsOf(
  tx: TenantTransaction,
  relationshipIds: string[],
): Promise<PotentialRow[]> {
  if (relationshipIds.length === 0) return [];
  const rows = (
    await tx.execute<{
      id: string;
      relationship_id: string;
      title: string;
      reason: string;
      impact_type: ValueType;
      buyer_low_cents: string | number;
      buyer_high_cents: string | number;
      supplier_low_cents: string | number | null;
      supplier_high_cents: string | number | null;
      confidence: 'high' | 'medium' | 'low';
      created_at: Date | string;
    }>(sql`select id, relationship_id, title, reason, impact_type, buyer_low_cents,
        buyer_high_cents, supplier_low_cents, supplier_high_cents, confidence, created_at
      from value_opportunity
      where relationship_id = any(${uuids(relationshipIds)}) and status = 'new'
      -- K4-d.2 (Vorlage W-Initiative): EBIT vor anderen Wertarten, niedrige Sicherheit zuletzt in
      -- ihrer Wertart, sonst nach dem unteren Wert
      order by (impact_type = 'ebit') desc, (confidence = 'low'), buyer_low_cents desc, title`)
  ).rows;
  return rows.map((row) => ({
    id: row.id,
    relationshipId: row.relationship_id,
    title: row.title,
    reason: row.reason,
    valueType: row.impact_type,
    lowCents: Number(row.buyer_low_cents),
    highCents: Number(row.buyer_high_cents),
    confidence: row.confidence,
    foundAt: iso(row.created_at) ?? '',
    supplierLowCents: row.supplier_low_cents === null ? null : Number(row.supplier_low_cents),
    supplierHighCents: row.supplier_high_cents === null ? null : Number(row.supplier_high_cents),
  }));
}

/**
 * K4-d.3a (E-K4-10, E-K4-22): Wert für Lieferanten im Jahr, geschätzt, je Beziehung. Initiativen mit
 * Savings-Referenz zählen nirgends (PNL-10).
 */
export async function supplierEstimatesOf(
  tx: TenantTransaction,
  relationshipIds: string[],
  year: number,
): Promise<Map<string, { lowCents: number; highCents: number }>> {
  if (relationshipIds.length === 0) return new Map();
  const rows = (
    await tx.execute<{
      relationship_id: string;
      low: string | number;
      high: string | number;
    }>(sql`select e.relationship_id, sum(e.low_cents) as low, sum(e.high_cents) as high
      from value_supplier_estimate e
      where e.relationship_id = any(${uuids(relationshipIds)}) and e.year = ${year}
        and not exists (select 1 from savings_reference s where s.initiative_id = e.initiative_id)
      group by e.relationship_id`)
  ).rows;
  return new Map(
    rows.map((row) => [
      row.relationship_id,
      { lowCents: Number(row.low), highCents: Number(row.high) },
    ]),
  );
}

/** K4-d.3a (KN-16): Eilabrufe je Beziehung in den 12 Monaten bis heute und ihre Spanne dort */
export async function rushOrdersOf(
  tx: TenantTransaction,
  relationshipIds: string[],
  today: string,
): Promise<Map<string, { rushOrders: number; lowCents: number; highCents: number }>> {
  if (relationshipIds.length === 0) return new Map();
  const rows = (
    await tx.execute<{
      relationship_id: string;
      count: number;
      low: string | number;
      high: string | number;
    }>(sql`select relationship_id, count(*)::int as count, sum(low_cents) as low,
        sum(high_cents) as high
      from friction_event
      where relationship_id = any(${uuids(relationshipIds)}) and kind = 'eilabruf'
        and occurred_at > (${today}::date + 1) - interval '12 months'
        and occurred_at < ${today}::date + 1
      group by relationship_id`)
  ).rows;
  return new Map(
    rows.map((row) => [
      row.relationship_id,
      { rushOrders: row.count, lowCents: Number(row.low), highCents: Number(row.high) },
    ]),
  );
}

/** Die jüngsten Ereignisse der Reibung einer Beziehung bis heute, je Art das letzte */
export async function frictionEventsOf(
  tx: TenantTransaction,
  relationshipId: string,
  today: string,
): Promise<ValueFrictionEvent[]> {
  const rows = (
    await tx.execute<{
      id: string;
      kind: ValueFrictionEvent['kind'];
      occurred_at: Date | string;
      source: ValueFrictionEvent['source'];
      lead_days: number | null;
      reference: string | null;
      low_cents: string | number;
      high_cents: string | number;
    }>(sql`select distinct on (kind) id, kind, occurred_at, source, lead_days, reference,
        low_cents, high_cents
      from friction_event
      where relationship_id = ${relationshipId} and occurred_at < ${today}::date + 1
      order by kind, occurred_at desc, id desc`)
  ).rows;
  return rows
    .map((row) => ({
      id: row.id,
      kind: row.kind,
      occurredAt: iso(row.occurred_at) ?? '',
      source: row.source,
      leadDays: row.lead_days,
      reference: row.reference,
      lowCents: Number(row.low_cents),
      highCents: Number(row.high_cents),
    }))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

/**
 * Was der Wertfinder zuletzt für die Beziehung geprüft hat (Vorlage W-Initiative): alle Hebel, die
 * Marktsignale und offenen Datenlücken seines letzten Laufs
 */
export async function finderOf(
  tx: TenantTransaction,
  relationshipId: string,
  levers: number,
): Promise<ValueFinder | null> {
  const [run] = (
    await tx.execute<{ id: string; at: Date | string }>(sql`select r.id,
        coalesce(r.finished_at, r.created_at) as at
      from agent_run r
      join agent_version v on v.id = r.agent_version_id
      join agent a on a.id = v.agent_id
      where a.key = 'value_finder' and r.context_relationship_id = ${relationshipId}
        and r.status = 'done'
      order by coalesce(r.finished_at, r.created_at) desc limit 1`)
  ).rows;
  if (!run) return null;
  const [signals] = (
    await tx.execute<{ count: number }>(sql`select count(*)::int as count
      from value_market_signal where run_id = ${run.id}`)
  ).rows;
  const gaps = (
    await tx.execute<{ description: string }>(sql`select description from value_data_gap
      where run_id = ${run.id} and status = 'open' order by created_at, description`)
  ).rows;
  return {
    runAt: iso(run.at) ?? '',
    levers,
    signals: signals?.count ?? 0,
    gaps: gaps.map((row) => row.description),
  };
}
