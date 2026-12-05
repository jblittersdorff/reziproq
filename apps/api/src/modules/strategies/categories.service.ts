import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type CategoryBoard,
  type CategoryDate,
  type CategoryNext,
  type CategoryOverview,
  type CategoryStrategyState,
  type CategoryValue,
  categoryBoardSchema,
  categoryOverviewSchema,
  strategyItemBodySchema,
  strategyPartsDueOn,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { MarketSignalsService } from '../market/market-signals.service.js';
import { readCategoryLabel } from '../material-groups/category-label.js';
import { berlinDate } from '../today/berlin.js';
import { ValueService } from '../value/value.service.js';

// ST-01 (K6-f, Vorlagen WG-Uebersicht und WG-Start, E-K6-9): Warengruppen mit Spend, Stand der
// Strategie und Wert gegen Ziel; eine Warengruppe mit Supplier Map, Zielen, Team und Terminen.
// Wert je Warengruppe: gesichertes EBIT ihrer Beziehungen mit eigenem Ziel (wie „Läuft“ in
// Ergebnisse), Ziel aus `material_group_target` (E-K0-18), sonst die Summe der Ziele der Beziehungen.

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const day = (value: Date | string | null) =>
  value
    ? typeof value === 'string'
      ? value.slice(0, 10)
      : value.toISOString().slice(0, 10)
    : null;

type GroupRow = {
  id: string;
  name: string;
  code: string;
  lead_id: string | null;
  lead_name: string | null;
  spend_cents: string | number;
  suppliers: number;
  target_cents: string | number | null;
};

type VersionRow = {
  id: string;
  material_group_id: string;
  year: number;
  version: number;
  status: string;
  release_planned_on: string | Date | null;
  review_on: string | Date | null;
  created_by: string | null;
  open_suggestions: number;
  questions: number;
};

@Injectable()
export class CategoriesService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ValueService) private readonly value: ValueService,
    @Inject(MarketSignalsService) private readonly market: MarketSignalsService,
  ) {}

  private run<T>(auth: AuthContext, work: (tx: TenantTransaction, orgId: string) => Promise<T>) {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) throw notFound();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, (tx) =>
      work(tx, organization.id),
    );
  }

  /** Gesichertes EBIT je Warengruppe (Name) aus dem Wertkonto des Jahres */
  private async securedByGroup(auth: AuthContext) {
    const results = await this.value.results(auth, 'jahr');
    const secured = new Map<string, { securedCents: number; targetCents: number }>();
    for (const row of results.relationships) {
      if (!row.materialGroup) continue;
      const entry = secured.get(row.materialGroup) ?? { securedCents: 0, targetCents: 0 };
      entry.securedCents += row.securedCents;
      entry.targetCents += row.targetCents ?? 0;
      secured.set(row.materialGroup, entry);
    }
    // Kopf der Liste: EBIT gesichert und Ziel der ganzen Organisation wie in Ergebnisse
    const ebit = results.totals.find((total) => total.valueType === 'ebit');
    return {
      currency: results.currency,
      secured,
      total: { securedCents: ebit?.securedCents ?? 0, targetCents: ebit?.targetCents ?? 0 },
    };
  }

  async board(auth: AuthContext): Promise<CategoryBoard> {
    const { currency, secured, total } = await this.securedByGroup(auth);
    return this.run(auth, async (tx, orgId) => {
      const year = Number(berlinDate(currentTime()).slice(0, 4));
      const groups = await this.groups(tx, year);
      const versions = await this.versions(tx);
      const rows = groups.map((group) => {
        const value = groupValue(group, secured.get(group.name));
        return {
          id: group.id,
          name: group.name,
          code: group.code,
          lead:
            group.lead_id && group.lead_name ? { id: group.lead_id, name: group.lead_name } : null,
          spendCents: Number(group.spend_cents),
          suppliers: group.suppliers,
          strategy: stateOf(versions.filter((entry) => entry.material_group_id === group.id)),
          value,
        };
      });
      const next = await this.nextOf(tx, versions, groups);
      return categoryBoardSchema.parse({
        label: await readCategoryLabel(tx, orgId),
        canManage: can(auth, 'stammdaten.verwalten'),
        year,
        currency,
        totals: {
          groups: rows.length,
          spendCents: rows.reduce((sum, row) => sum + row.spendCents, 0),
          securedCents: total.securedCents,
          targetCents: total.targetCents,
        },
        // Mit Strategie oder Ziel zuerst, dann nach Spend
        groups: rows.sort(
          (a, b) =>
            Number(b.strategy.kind !== 'keine' || b.value !== null) -
              Number(a.strategy.kind !== 'keine' || a.value !== null) ||
            b.spendCents - a.spendCents,
        ),
        next,
        dates: datesOf(versions, groups),
        signals: await this.market.items(tx, {}),
      });
    });
  }

  async overview(auth: AuthContext, groupId: string): Promise<CategoryOverview> {
    const { currency, secured } = await this.securedByGroup(auth);
    return this.run(auth, async (tx, orgId) => {
      const year = Number(berlinDate(currentTime()).slice(0, 4));
      const group = (await this.groups(tx, year)).find((entry) => entry.id === groupId);
      if (!group) throw notFound();
      const versions = (await this.versions(tx)).filter(
        (entry) => entry.material_group_id === groupId,
      );
      const newest = versions[0];
      const valid = versions.find((entry) => entry.status === 'freigegeben');
      const suppliers = (
        await tx.execute<{
          relationship_id: string;
          name: string;
          spend_cents: string | number;
          mandate: string | null;
        }>(sql`
          select r.id as relationship_id, coalesce(side.display_name, o.name) as name,
            coalesce((select t.amount_cents from relationship_spend_total t
              where t.relationship_id = r.id and t.year = ${year}), 0) as spend_cents,
            (select m.status from mandate m where m.relationship_id = r.id
              and m.status in ('confirmed', 'draft')
              order by (m.status = 'confirmed') desc, m.version desc limit 1) as mandate
          from relationship_material_group rg
          join relationship r on r.id = rg.relationship_id and r.status = 'active'
          join organization o on o.id = r.supplier_org_id
          join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
          where rg.material_group_id = ${groupId} and rg.is_primary
          order by spend_cents desc, name`)
      ).rows.map((row) => ({
        relationshipId: row.relationship_id,
        name: row.name,
        spendCents: Number(row.spend_cents),
        mandate:
          row.mandate === 'confirmed'
            ? ('gilt' as const)
            : row.mandate === 'draft'
              ? ('entwurf' as const)
              : ('keins' as const),
      }));
      const items = newest
        ? (
            await tx.execute<{
              kind: string;
              code: string | null;
              body: unknown;
              state: string;
            }>(sql`
              select i.kind, i.code, i.body, i.state from strategy_item i
              join strategy_part p on p.id = i.part_id
              where p.version_id = ${newest.id} and i.kind in ('map', 'ziel')
                and i.state <> 'verworfen'
              order by i.position`)
          ).rows
        : [];
      const bodies = items.map((item) => ({
        ...item,
        body: strategyItemBodySchema.parse(item.body),
      }));
      const team = (
        await tx.execute<{ user_id: string; name: string; role: string }>(sql`
          select m.user_id, u.name, m.role from material_group_member m
          join app_user u on u.id = m.user_id
          where m.material_group_id = ${groupId}
          order by array_position(array['lead', 'commodity_manager', 'buyer', 'function'], m.role),
            u.name`)
      ).rows;
      const mapRows = bodies.filter((item) => item.kind === 'map');
      return categoryOverviewSchema.parse({
        label: await readCategoryLabel(tx, orgId),
        year,
        currency,
        group: {
          id: group.id,
          name: group.name,
          code: group.code,
          lead:
            group.lead_id && group.lead_name ? { id: group.lead_id, name: group.lead_name } : null,
        },
        spendCents: Number(group.spend_cents),
        suppliers: group.suppliers,
        strategy: stateOf(versions),
        next: await this.nextOf(tx, versions, [group]),
        map:
          newest && mapRows.length > 0
            ? {
                version: newest.version,
                targetYear: newest.year + 1,
                rows: mapRows.map((item) => {
                  const supplier = suppliers.find((entry) => entry.name === item.body.title);
                  return {
                    name: item.body.title,
                    code: item.code,
                    relationshipId: supplier?.relationshipId ?? null,
                    shareNow: item.body.shareNow ?? 0,
                    shareTarget: item.body.shareTarget ?? 0,
                    targetType: item.body.targetType ?? null,
                    relation: item.body.relation ?? null,
                    mandate: supplier?.mandate ?? null,
                  };
                }),
              }
            : null,
        supplierRows: suppliers,
        goals: bodies
          .filter((item) => item.kind === 'ziel' && !item.body.deferredReason)
          .map((item) => ({
            title: item.body.title,
            dimension: item.body.dimension ?? null,
            metric: item.body.metric ?? null,
            values: [item.body.ist, item.body.next, item.body.soll].filter(Boolean).join(' → '),
            due: item.body.due ?? null,
          })),
        value: groupValue(group, secured.get(group.name)),
        team: team.map((row) => ({ userId: row.user_id, name: row.name, role: row.role })),
        dates: datesOf(valid || newest ? versions : [], [group]),
        signals: await this.market.items(tx, { groupId }),
      });
    });
  }

  private async groups(tx: TenantTransaction, year: number): Promise<GroupRow[]> {
    return (
      await tx.execute<GroupRow>(sql`
        select g.id, g.name, g.code, g.lead_user_id as lead_id, u.name as lead_name,
          coalesce((select sum(t.amount_cents) from relationship_material_group rg
            join relationship r on r.id = rg.relationship_id and r.status = 'active'
            join relationship_spend_total t on t.relationship_id = r.id and t.year = ${year}
            where rg.material_group_id = g.id and rg.is_primary), 0) as spend_cents,
          (select count(*)::int from relationship_material_group rg
            join relationship r on r.id = rg.relationship_id and r.status = 'active'
            where rg.material_group_id = g.id and rg.is_primary) as suppliers,
          (select mt.ebit_target_cents from material_group_target mt
            where mt.material_group_id = g.id and mt.year = ${year}) as target_cents
        from material_group g
        left join app_user u on u.id = g.lead_user_id
        where g.parent_id is null and g.active
        order by g.name`)
    ).rows;
  }

  /** Versionen aller Warengruppen, je Warengruppe die neueste zuerst */
  private async versions(tx: TenantTransaction): Promise<VersionRow[]> {
    return (
      await tx.execute<VersionRow>(sql`
        select v.id, v.material_group_id, v.year, v.version, v.status, v.release_planned_on,
          v.review_on, v.created_by,
          (select count(*)::int from strategy_item i join strategy_part p on p.id = i.part_id
            where p.version_id = v.id and i.state = 'vorschlag' and i.kind = 'hebel')
            as open_suggestions,
          (select count(*)::int from team_question q
            where q.version_id = v.id and q.answered_at is null) as questions
        from strategy_version v
        where v.status <> 'abgeloest'
        order by v.material_group_id, v.year desc, v.version desc`)
    ).rows;
  }

  /** Als Nächstes: die erste offene Version mit vorgeschlagenen Hebeln */
  private async nextOf(
    tx: TenantTransaction,
    versions: VersionRow[],
    groups: GroupRow[],
  ): Promise<CategoryNext | null> {
    const open = versions.find(
      (entry) =>
        ['entwurf', 'vorgelegt', 'wiedervorlage'].includes(entry.status) &&
        entry.open_suggestions > 0,
    );
    if (!open) return null;
    const group = groups.find((entry) => entry.id === open.material_group_id);
    if (!group) return null;
    const levers = (
      await tx.execute<{ body: unknown }>(sql`
        select i.body from strategy_item i join strategy_part p on p.id = i.part_id
        where p.version_id = ${open.id} and i.kind = 'hebel' and i.state = 'vorschlag'
        order by i.position`)
    ).rows.map((row) => strategyItemBodySchema.parse(row.body).title);
    const releasePlannedOn = day(open.release_planned_on);
    return {
      groupId: group.id,
      groupName: group.name,
      levers,
      partsDueOn: strategyPartsDueOn(releasePlannedOn),
      releasePlannedOn,
    };
  }
}

function groupValue(
  group: GroupRow,
  secured: { securedCents: number; targetCents: number } | undefined,
): CategoryValue | null {
  const targetCents =
    group.target_cents !== null ? Number(group.target_cents) : (secured?.targetCents ?? 0);
  if (targetCents <= 0) return null;
  return { securedCents: secured?.securedCents ?? 0, targetCents };
}

/** Stand der Strategie aus den Versionen einer Warengruppe (neueste zuerst) */
function stateOf(versions: VersionRow[]): CategoryStrategyState {
  const open = versions.find((entry) =>
    ['entwurf', 'vorgelegt', 'wiedervorlage'].includes(entry.status),
  );
  const valid = versions.find((entry) => entry.status === 'freigegeben');
  const shown = open ?? valid;
  if (!shown) {
    return {
      kind: 'keine',
      year: null,
      version: null,
      releasePlannedOn: null,
      reviewOn: null,
      openSuggestions: 0,
      questions: 0,
      draftByReziproq: false,
    };
  }
  const releasePlannedOn = open ? day(open.release_planned_on) : null;
  return {
    kind: open ? (releasePlannedOn ? 'freigabe' : 'entwurf') : 'gilt',
    year: shown.year,
    version: shown.version,
    releasePlannedOn,
    reviewOn: valid ? day(valid.review_on) : null,
    openSuggestions: open?.open_suggestions ?? 0,
    questions: open?.questions ?? 0,
    draftByReziproq: Boolean(open && open.created_by === null),
  };
}

/** Termine: geplante Freigaben und Reviews der Strategien */
function datesOf(versions: VersionRow[], groups: GroupRow[]): CategoryDate[] {
  const dates: CategoryDate[] = [];
  for (const version of versions) {
    const group = groups.find((entry) => entry.id === version.material_group_id);
    if (!group) continue;
    const href = `/warengruppen/${group.id}/strategie`;
    const planned = day(version.release_planned_on);
    if (planned && ['entwurf', 'vorgelegt', 'wiedervorlage'].includes(version.status)) {
      dates.push({ date: planned, kind: 'freigabe', groupName: group.name, href });
    }
    const review = day(version.review_on);
    if (review && version.status === 'freigegeben') {
      dates.push({ date: review, kind: 'review', groupName: group.name, href });
    }
  }
  return dates.sort((a, b) => a.date.localeCompare(b.date));
}
