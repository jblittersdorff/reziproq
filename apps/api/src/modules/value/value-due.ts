import { sql, type TenantTransaction } from '@reziproq/db';
import type { DueItem } from '@reziproq/shared';

// WK-01 (K4-c.5, E-K4-13, E-K4-16, E-K4-17): Fristen der Wert-Engine für Heute.
// - „Wirkung freigeben“ je Initiative mit Monaten in Prüfung, beim SRO der Beziehung (ohne SRO bei
//   den Admins), drei Tage nach dem Monatsabschluss fällig (Vorlage Main: „Controlling wartet seit
//   Freitag“). Nach „Zurückstellen“ schweigt sie eine Woche, oder bis ein weiterer Monat in Prüfung
//   kommt; die Monate selbst stehen fest (E-K4-13).
// - Der Grund aus „Zurückstellen“ oder „Etwas stimmt nicht“ geht an die verantwortliche Person der
//   Initiative, solange die Monate in Prüfung stehen (E-K4-13).
// - K4-d.4 (E-K4-23, Vorlagen Main und K1-Mappe): „Wertpotenzial fürs JBP“ je Beziehung mit einem
//   JBP in den nächsten 30 Tagen, bei der Person, die freigibt. Gewählt wird das offene Potenzial in
//   EBIT mit Sicherheit hoch oder mittel und Nutzen für beide Seiten, das uns am meisten bringt.
//   Fällig am Tag, an dem der Wertfinder es gerechnet hat („Du entscheidest heute“): So bleibt bis
//   zur Frist der Beiträge Zeit, erst mit dem Lieferanten zu sprechen.

/** Wer in einer Beziehung freigibt: der SRO, ohne SRO die Admins (E-K4-16) */
const releases = (
  viewer: { userId: string; admin: boolean },
  relationship: ReturnType<typeof sql>,
) => sql`(exists (select 1 from relationship_member m where m.relationship_id = ${relationship}
    and m.user_id = ${viewer.userId} and m.team_role = 'sro')
  or (${viewer.admin} and not exists (select 1 from relationship_member m
    where m.relationship_id = ${relationship} and m.team_role = 'sro')))`;

/** Tage nach dem Monatsabschluss bis zur Frist von „Wirkung freigeben“ */
export const releaseDays = 3;
/** So lange schweigt „Wirkung freigeben“ nach „Zurückstellen“ */
export const deferDays = 7;
/** K4-d.4: So weit voraus sucht „Wertpotenzial fürs JBP“ das nächste JBP */
export const jbpDays = 30;

const plusDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

type ReviewRow = {
  relationship_id: string;
  initiative_id: string;
  title: string;
  supplier: string;
  booking_id: string;
  waiting_on: string;
  releaser: boolean;
  owner: boolean;
  deferred_recently: boolean | null;
  reason_id: string | null;
  reason_kind: 'deferred' | 'rejected' | null;
  reason_by: string | null;
  reason_text: string | null;
  reason_on: string | null;
};

export async function valueDueItems(
  tx: TenantTransaction,
  viewer: { orgId: string; userId: string; admin: boolean },
): Promise<DueItem[]> {
  const rows = (
    await tx.execute<ReviewRow>(sql`
      with open as (
        select b.relationship_id, b.initiative_id,
          (array_agg(b.id order by b.month))[1] as booking_id,
          min(b.month) as first_month, max(b.month) as last_month,
          max(b.closed_at) as closed_at, max(b.booked_at) as booked_at
        from value_booking b
        where b.state = 'in_pruefung'
          and not exists (select 1 from savings_reference s where s.initiative_id = b.initiative_id)
        group by b.relationship_id, b.initiative_id),
      reasons as (
        select d.id, d.initiative_id, 'deferred' as kind, d.deferred_by_name as by_name,
          d.reason as text, d.deferred_at as at, d.period_from, d.period_to
        from value_deferral d
        union all
        select v.id, v.initiative_id, 'rejected', v.decided_by_name, v.comment, v.decided_at,
          v.period_from, v.period_to
        from initiative_validation v where v.status = 'rejected' and v.decided_at is not null)
      select o.relationship_id, o.initiative_id, i.title,
        coalesce(side.display_name, org.name) as supplier, o.booking_id,
        to_char(coalesce(o.closed_at, o.booked_at) at time zone 'Europe/Berlin', 'YYYY-MM-DD')
          as waiting_on,
        ${releases(viewer, sql`o.relationship_id`)} as releaser,
        i.owner_buyer_user_id = ${viewer.userId} as owner,
        (last.kind = 'deferred' and last.at > coalesce(o.closed_at, o.booked_at)
          and last.at > app_now() - make_interval(days => ${deferDays}::int)) as deferred_recently,
        last.id as reason_id, last.kind as reason_kind, last.by_name as reason_by,
        last.text as reason_text,
        to_char(last.at at time zone 'Europe/Berlin', 'YYYY-MM-DD') as reason_on
      from open o
      join initiative i on i.id = o.initiative_id
      join relationship r on r.id = o.relationship_id
      join organization org on org.id = r.supplier_org_id
      left join relationship_side side on side.relationship_id = r.id and side.org_id = ${viewer.orgId}
      left join lateral (select * from reasons x where x.initiative_id = o.initiative_id
          and x.period_from <= o.last_month and x.period_to >= o.first_month
        -- Gleiche Zeit (Demo-Uhr steht): die ID (uuidv7) nennt die Reihenfolge
        order by x.at desc, x.id desc limit 1) last on true
      where r.buyer_org_id = ${viewer.orgId} and r.status = 'active'
      order by o.booking_id`)
  ).rows;
  const items: DueItem[] = [];
  for (const row of rows) {
    const href = `/mappe/wert/${row.booking_id}`;
    if (row.releaser && !row.deferred_recently) {
      items.push({
        id: row.booking_id,
        kind: 'value_release',
        supplier: row.supplier,
        detail: row.title,
        dueDate:
          row.reason_kind === 'deferred' && row.reason_on
            ? plusDays(row.reason_on, deferDays)
            : plusDays(row.waiting_on, releaseDays),
        href,
        relationshipId: row.relationship_id,
      });
    }
    if (row.owner && row.reason_id && row.reason_kind && row.reason_on) {
      items.push({
        id: row.reason_id,
        kind: row.reason_kind === 'deferred' ? 'value_deferred' : 'value_rejected',
        supplier: row.supplier,
        detail: row.title,
        dueDate: plusDays(row.reason_on, releaseDays),
        href,
        relationshipId: row.relationship_id,
        ...(row.reason_by ? { person: row.reason_by } : {}),
        ...(row.reason_text ? { note: row.reason_text } : {}),
      });
    }
  }
  return [...items, ...(await potentialDueItems(tx, viewer))];
}

type PotentialRow = {
  id: string;
  relationship_id: string;
  supplier: string;
  title: string;
  currency: string;
  buyer_low_cents: string | number;
  buyer_high_cents: string | number;
  supplier_low_cents: string | number;
  supplier_high_cents: string | number;
  inputs: Record<string, unknown>;
  found_on: string;
  meeting_on: string;
};

/** Zahl einer Eingabe des Rechenwegs (untere und obere Grenze), sonst null */
const inputRange = (inputs: Record<string, unknown>, key: string) => {
  const input = inputs[key] as { low?: unknown; high?: unknown } | undefined;
  const low = Number(input?.low);
  const high = Number(input?.high);
  return Number.isFinite(low) && Number.isFinite(high) && input ? { low, high } : null;
};

/**
 * K4-d.4 (E-K4-23): Wertpotenzial fürs JBP. Bei „Prognose gegen Preis“ nennt der Satz in Heute auch,
 * was die Eilabrufe den Lieferanten kosten (Eilabrufe × Mehrkosten aus dem Rechenweg).
 */
async function potentialDueItems(
  tx: TenantTransaction,
  viewer: { orgId: string; userId: string; admin: boolean },
): Promise<DueItem[]> {
  const rows = (
    await tx.execute<PotentialRow>(sql`
      select distinct on (o.relationship_id) o.id, o.relationship_id, o.title, o.currency,
        coalesce(side.display_name, org.name) as supplier,
        o.buyer_low_cents, o.buyer_high_cents, o.supplier_low_cents, o.supplier_high_cents, o.inputs,
        to_char(coalesce(run.started_at, o.created_at) at time zone 'Europe/Berlin', 'YYYY-MM-DD')
          as found_on,
        to_char(m.starts_at at time zone 'Europe/Berlin', 'YYYY-MM-DD') as meeting_on
      from value_opportunity o
      join relationship r on r.id = o.relationship_id
      join organization org on org.id = r.supplier_org_id
      left join relationship_side side on side.relationship_id = r.id and side.org_id = ${viewer.orgId}
      left join agent_run run on run.id = o.run_id
      join lateral (select x.starts_at from meeting x where x.relationship_id = o.relationship_id
          and x.type = 'jbp' and x.status = 'planned' and x.starts_at >= app_now()
          and x.starts_at < app_now() + make_interval(days => ${jbpDays}::int)
        order by x.starts_at limit 1) m on true
      where o.org_id = ${viewer.orgId} and o.status = 'new' and o.impact_type = 'ebit'
        and o.confidence in ('high', 'medium') and o.supplier_high_cents > 0
        and r.buyer_org_id = ${viewer.orgId} and r.status = 'active'
        and ${releases(viewer, sql`o.relationship_id`)}
      order by o.relationship_id, o.buyer_low_cents desc, o.id`)
  ).rows;
  return rows.map((row) => {
    const rush = inputRange(row.inputs, 'rush_orders');
    const cost = inputRange(row.inputs, 'cost_per_rush_cents');
    return {
      id: row.id,
      kind: 'value_potential',
      supplier: row.supplier,
      detail: row.title,
      dueDate: row.found_on,
      href: `/mappe/potenzial/${row.id}`,
      relationshipId: row.relationship_id,
      potential: {
        currency: row.currency,
        buyerLowCents: Number(row.buyer_low_cents),
        buyerHighCents: Number(row.buyer_high_cents),
        supplierLowCents: Number(row.supplier_low_cents),
        supplierHighCents: Number(row.supplier_high_cents),
        frictionLowCents: rush && cost ? Math.round(rush.low * cost.low) : null,
        frictionHighCents: rush && cost ? Math.round(rush.high * cost.high) : null,
        meetingOn: row.meeting_on,
      },
    } satisfies DueItem;
  });
}

/**
 * K4-c.5 (E-K4-16): Beziehungen, in denen die Person „Wirkung freigeben“ bekommt. Ergebnisse und
 * Wertkonto zeigen dafür „Morgen erinnern“.
 */
export async function releaserOf(
  tx: TenantTransaction,
  viewer: { orgId: string; userId: string; admin: boolean },
): Promise<Set<string>> {
  const rows = (
    await tx.execute<{ id: string }>(sql`select r.id from relationship r
      where r.buyer_org_id = ${viewer.orgId} and r.status = 'active'
        and ${releases(viewer, sql`r.id`)}`)
  ).rows;
  return new Set(rows.map((row) => row.id));
}
