import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type AssumptionState,
  assumptionRuleSchema,
  type CategorySteering,
  type CertaintyDecision,
  categorySteeringSchema,
  type DueItem,
  type GoalWatchRow,
  type HypothesisCertainty,
  type HypothesisEffect,
  type HypothesisRow,
  type HypothesisState,
  type HypothesisUpdate,
  type HypothesisView,
  hypothesisEffectSchema,
  hypothesisStateOf,
  hypothesisViewSchema,
  pipelineOf,
  strategyItemBodySchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { TenantDatabase } from '../../common/database.module.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { berlinDate } from '../today/berlin.js';

// WT-01 (K8-a): Warengruppe nach der Freigabe (Pipeline, Hypothesen, Zielwächter) und Hypothese mit
// Annahmen, Verlauf der Sicherheit und dem, was daran hängt. Nur für den Käufer: Lieferanten
// erreichen nichts davon (T8-14).

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });

const iso = (value: Date | string | null) =>
  value === null ? null : (value instanceof Date ? value : new Date(value)).toISOString();
const day = (value: Date | string) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
const effectsOf = (raw: unknown): HypothesisEffect[] =>
  z.array(hypothesisEffectSchema).safeParse(raw).data ?? [];
const codeOrder = (code: string) => Number(code.replace(/\D/g, '')) || 0;

type Group = {
  id: string;
  name: string;
  /** Lead oder Commodity Manager */
  leads: boolean;
};

type HypothesisDbRow = {
  id: string;
  code: string;
  claim: string;
  breaks_if: string | null;
  certainty: HypothesisCertainty;
  state: HypothesisState;
  maturity: number;
  effects: unknown;
  links: unknown;
  owner_user_id: string | null;
  owner_name: string | null;
  version_id: string;
};

type AssumptionDbRow = {
  id: string;
  hypothesis_id: string;
  code: string;
  text: string;
  rule: unknown;
  due_on: string | Date;
  state: AssumptionState | null;
  checked_at: Date | string | null;
  evidence: unknown;
};

const linksSchema = z.object({
  items: z.array(z.uuid()).default([]),
  goals: z.array(z.uuid()).default([]),
});

@Injectable()
export class HypothesesService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  private scope<T>(
    auth: AuthContext,
    groupId: string,
    work: (tx: TenantTransaction, group: Group) => Promise<T>,
    readOnly = true,
  ) {
    const organization = auth.organization;
    // T8-14: Für Lieferanten gibt es keine Warengruppe, keine Hypothese und keinen Zielwächter
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) throw notFound();
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) => {
        const [group] = (
          await tx.execute<Group>(sql`
            select g.id, g.name,
              (coalesce(g.lead_user_id = ${auth.userId}, false)
                or coalesce(g.commodity_manager_user_id = ${auth.userId}, false)
                or exists (select 1 from material_group_member m
                  where m.material_group_id = g.id and m.user_id = ${auth.userId}
                    and m.role in ('lead', 'commodity_manager'))) as leads
            from material_group g where g.id = ${groupId}`)
        ).rows;
        if (!group) throw notFound();
        return work(tx, group);
      },
      { readOnly },
    );
  }

  /** Geltende Version mit Hypothesen, sonst die jüngste Version mit Hypothesen */
  private async versionOf(tx: TenantTransaction, groupId: string) {
    const [row] = (
      await tx.execute<{ id: string; year: number; version: number; released_at: Date | null }>(sql`
        select v.id, v.year, v.version, v.released_at from strategy_version v
        where v.material_group_id = ${groupId}
          and exists (select 1 from hypothesis h where h.version_id = v.id)
        order by (v.status = 'freigegeben') desc, v.year desc, v.version desc
        limit 1`)
    ).rows;
    return row ?? null;
  }

  private async hypothesesOf(tx: TenantTransaction, versionId: string) {
    const rows = (
      await tx.execute<HypothesisDbRow>(sql`
        select h.id, h.code, h.claim, h.breaks_if, h.certainty, h.state, h.maturity, h.effects,
          h.links, h.owner_user_id, u.name as owner_name, h.version_id
        from hypothesis h left join app_user u on u.id = h.owner_user_id
        where h.version_id = ${versionId}`)
    ).rows;
    return rows.sort((a, b) => codeOrder(a.code) - codeOrder(b.code));
  }

  private async assumptionsOf(tx: TenantTransaction, hypothesisIds: string[]) {
    if (hypothesisIds.length === 0) return [];
    return (
      await tx.execute<AssumptionDbRow>(sql`
        select a.id, a.hypothesis_id, a.code, a.text, a.rule, a.due_on,
          c.state, c.checked_at, c.evidence
        from assumption a
        left join lateral (
          select x.state, x.checked_at, x.evidence from assumption_check x
          where x.assumption_id = a.id order by x.checked_at desc, x.id desc limit 1
        ) c on true
        where a.hypothesis_id in (${sql.join(
          hypothesisIds.map((id) => sql`${id}`),
          sql`, `,
        )})
        order by a.hypothesis_id, a.code`)
    ).rows.sort((a, b) => codeOrder(a.code) - codeOrder(b.code));
  }

  /** Zielwächter: Ziele aus Teil 1 mit Kennzahl, ohne zurückgestellte; letzter Lauf */
  private async goalsOf(tx: TenantTransaction, versionId: string): Promise<GoalWatchRow[]> {
    const rows = (
      await tx.execute<{
        id: string;
        body: unknown;
        state: GoalWatchRow['state'] | null;
        actual: number | string | null;
        planned: number | string | null;
        reason: string | null;
        checked_at: Date | string | null;
      }>(sql`
        select i.id, i.body, w.state, w.actual, w.planned, w.reason, w.checked_at
        from strategy_item i join strategy_part p on p.id = i.part_id
        left join lateral (
          select x.state, x.actual, x.planned, x.reason, x.checked_at from goal_watch x
          where x.item_id = i.id order by x.checked_at desc, x.id desc limit 1
        ) w on true
        where p.version_id = ${versionId} and i.kind = 'ziel'
          and i.state in ('gewaehlt', 'bestaetigt')
        order by i.position, i.created_at, i.id`)
    ).rows;
    const number = (value: number | string | null) => (value === null ? null : Number(value));
    return rows.flatMap((row) => {
      const body = strategyItemBodySchema.safeParse(row.body).data;
      if (!body?.watch || body.deferredReason) return [];
      return [
        {
          itemId: row.id,
          title: body.title,
          dimension: body.dimension ?? null,
          metric: body.metric ?? null,
          start: body.watch.start,
          actual: number(row.actual),
          planned: number(row.planned),
          target: body.watch.target,
          accumulates: body.watch.accumulates ?? false,
          state: row.state ?? 'offen',
          reason: row.reason ?? 'noch_nicht_geprueft',
          checkedAt: iso(row.checked_at),
        },
      ];
    });
  }

  /** Warengruppe nach der Freigabe: Pipeline, Hypothesen, Zielwächter */
  steering(auth: AuthContext, groupId: string): Promise<CategorySteering> {
    return this.scope(auth, groupId, (tx) => this.steeringOf(tx, groupId));
  }

  /** Dasselbe in einer offenen Sitzung, z. B. für die Review-Vorlage (RV-01, K8-f) */
  async steeringOf(tx: TenantTransaction, groupId: string): Promise<CategorySteering> {
    {
      const version = await this.versionOf(tx, groupId);
      if (!version) {
        return categorySteeringSchema.parse({
          version: null,
          pipeline: [],
          hypotheses: [],
          goals: [],
          checkedAt: null,
        });
      }
      const hypotheses = await this.hypothesesOf(tx, version.id);
      const assumptions = await this.assumptionsOf(
        tx,
        hypotheses.map((row) => row.id),
      );
      const rows: HypothesisRow[] = hypotheses.map((row) => {
        const own = assumptions.filter((entry) => entry.hypothesis_id === row.id);
        const states = own.map((entry) => entry.state ?? 'offen');
        const critical =
          own.find((entry) => entry.state === 'verletzt') ??
          [...own]
            .filter((entry) => (entry.state ?? 'offen') === 'offen')
            .sort((a, b) => day(a.due_on).localeCompare(day(b.due_on)))[0] ??
          null;
        return {
          id: row.id,
          code: row.code,
          claim: row.claim,
          certainty: row.certainty,
          state: row.state,
          effects: effectsOf(row.effects),
          assumptions: {
            total: own.length,
            inPlan: states.filter((state) => state === 'im_plan').length,
          },
          critical: critical
            ? { code: critical.code, text: critical.text, state: critical.state ?? 'offen' }
            : null,
        };
      });
      const checks = assumptions
        .map((entry) => iso(entry.checked_at))
        .filter((value): value is string => value !== null)
        .sort();
      return categorySteeringSchema.parse({
        version: {
          id: version.id,
          year: version.year,
          version: version.version,
          releasedAt: iso(version.released_at),
        },
        pipeline: pipelineOf(
          hypotheses.map((row) => ({
            certainty: row.certainty,
            maturity: row.maturity,
            state: row.state,
            effects: effectsOf(row.effects),
          })),
        ),
        hypotheses: rows,
        goals: await this.goalsOf(tx, version.id),
        checkedAt: checks.at(-1) ?? null,
      });
    }
  }

  /**
   * WT-01 Ablauf 2 (K8-a.2): gefährdete Hypothesen der geltenden Strategien als Fokus-Thema bei
   * Lead der Warengruppe und verantwortlicher Person, mit der verletzten Annahme und ihrem Beleg
   */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) return [];
    const rows = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) =>
        (
          await tx.execute<{
            id: string;
            code: string;
            claim: string;
            group_id: string;
            group_name: string;
            assumption: string | null;
            relationship_id: string | null;
            supplier: string | null;
            evidence: unknown;
            from_level: 'hoch' | 'mittel' | 'niedrig' | null;
            to_level: 'hoch' | 'mittel' | 'niedrig' | null;
            lead_user_id: string | null;
            run_id: string | null;
            run_year: number | null;
          }>(sql`
            select h.id, h.code, h.claim, g.id as group_id, g.name as group_name,
              a.code || ' „' || a.text || '“' as assumption,
              nullif(a.rule ->> 'relationshipId', '')::uuid as relationship_id,
              coalesce(side.display_name, o.name) as supplier,
              c.evidence, ch.from_level, ch.to_level, g.lead_user_id, run.id as run_id,
              run.year as run_year
            from hypothesis h
            join strategy_version v on v.id = h.version_id and v.status = 'freigegeben'
            join material_group g on g.id = h.material_group_id
            left join lateral (
              select a.code, a.text, a.rule, a.id from assumption a
              join lateral (select x.state from assumption_check x where x.assumption_id = a.id
                order by x.checked_at desc, x.id desc limit 1) last on last.state = 'verletzt'
              where a.hypothesis_id = h.id order by a.code limit 1
            ) a on true
            left join lateral (select x.evidence from assumption_check x
              where x.assumption_id = a.id order by x.checked_at desc, x.id desc limit 1) c on true
            left join lateral (select x.from_level, x.to_level from certainty_change x
              where x.hypothesis_id = h.id and x.status = 'wirksam' and x.from_level is not null
              order by x.changed_at desc, x.id desc limit 1) ch on true
            -- SZ-01 (K8-c.2): offene Mappe „Anteile anpassen“ zu dieser Hypothese
            left join lateral (select x.id, m.year from scenario_run x
              join share_model m on m.id = x.model_id
              where x.trigger_hypothesis_id = h.id
                and not exists (select 1 from share_decision d where d.scenario_run_id = x.id)
              order by x.run_at desc limit 1) run on true
            left join relationship r on r.id = nullif(a.rule ->> 'relationshipId', '')::uuid
            left join organization o on o.id = r.supplier_org_id
            left join relationship_side side on side.relationship_id = r.id
              and side.org_id = ${organization.id}
            where h.state = 'gefaehrdet'
              and (g.lead_user_id = ${auth.userId} or h.owner_user_id = ${auth.userId})
            order by g.name, h.code`)
        ).rows,
      { readOnly: true },
    );
    const today = berlinDate(currentTime());
    return rows.map((row) => {
      const observed = z
        .object({ observed: z.object({ kind: z.string(), on: z.string().optional() }).nullable() })
        .safeParse(row.evidence).data?.observed;
      const moved =
        observed?.kind === 'termin' && observed.on
          ? `${observed.on.slice(8, 10)}.${observed.on.slice(5, 7)}.${observed.on.slice(0, 4)}`
          : null;
      // Beim Lead führt das Thema in die Mappe „Anteile anpassen“, sonst zur Hypothese (E-K8-15)
      const folder =
        row.run_id && row.run_year && row.lead_user_id === auth.userId
          ? { runId: row.run_id, year: row.run_year }
          : null;
      return {
        id: row.id,
        kind: 'hypothesis_risk' as const,
        supplier: row.supplier ?? '',
        detail: `${row.code} · ${row.claim}`,
        dueDate: today,
        href: folder
          ? `/mappe/anteile/${folder.runId}`
          : `/warengruppen/${row.group_id}/hypothesen/${row.code}`,
        ...(row.relationship_id ? { relationshipId: row.relationship_id } : {}),
        hypothesis: {
          code: row.code,
          group: row.group_name,
          assumption: row.assumption ?? '',
          moved,
          from: row.from_level ?? row.to_level ?? 'mittel',
          to: row.to_level ?? 'niedrig',
          ...(folder ? { folder: { year: folder.year } } : {}),
        },
      };
    });
  }

  /** Hypothese mit Annahmen, Verlauf der Sicherheit und dem, was daran hängt */
  view(auth: AuthContext, groupId: string, code: string): Promise<HypothesisView> {
    return this.scope(auth, groupId, (tx, group) => this.load(auth, tx, group, code));
  }

  private async load(
    auth: AuthContext,
    tx: TenantTransaction,
    group: Group,
    code: string,
  ): Promise<HypothesisView> {
    const version = await this.versionOf(tx, group.id);
    if (!version) throw notFound();
    const hypothesis = (await this.hypothesesOf(tx, version.id)).find((row) => row.code === code);
    if (!hypothesis) throw notFound();
    const assumptions = await this.assumptionsOf(tx, [hypothesis.id]);
    const changes = (
      await tx.execute<{
        id: string;
        from_level: HypothesisCertainty | null;
        to_level: HypothesisCertainty;
        reason: string;
        status: 'wirksam' | 'vorgeschlagen' | 'verworfen';
        changed_at: Date | string;
        confirmed_by: string | null;
      }>(sql`
        select c.id, c.from_level, c.to_level, c.reason, c.status, c.changed_at,
          u.name as confirmed_by
        from certainty_change c left join app_user u on u.id = c.confirmed_by
        where c.hypothesis_id = ${hypothesis.id}
        order by c.changed_at desc, c.id desc`)
    ).rows.map((row) => ({
      id: row.id,
      from: row.from_level,
      to: row.to_level,
      reason: row.reason,
      status: row.status,
      at: iso(row.changed_at) ?? '',
      confirmedBy: row.confirmed_by,
    }));
    const links = linksSchema.safeParse(hypothesis.links).data ?? { items: [], goals: [] };
    const goals = await this.goalsOf(tx, version.id);
    const linkedIds = [...links.items, ...links.goals];
    const linked = linkedIds.length
      ? (
          await tx.execute<{ id: string; kind: string; code: string | null; body: unknown }>(sql`
            select i.id, i.kind, i.code, i.body from strategy_item i
            where i.id in (${sql.join(
              linkedIds.map((id) => sql`${id}`),
              sql`, `,
            )})`)
        ).rows
      : [];
    const linkedItems = linked.filter((row) => links.items.includes(row.id));
    // Hebel und Initiative nennen ihre SWOT-Paarung (z. B. W1 · O1); die Aussagen kommen mit
    const pairing = linkedItems.flatMap(
      (row) => strategyItemBodySchema.safeParse(row.body).data?.pairing ?? [],
    );
    const swot = pairing.length
      ? (
          await tx.execute<{ id: string; kind: string; code: string | null; body: unknown }>(sql`
            select i.id, i.kind, i.code, i.body from strategy_item i
            join strategy_part p on p.id = i.part_id
            where p.version_id = ${version.id} and i.kind = 'swot'
              and i.code in (${sql.join(
                pairing.map((entry) => sql`${entry}`),
                sql`, `,
              )})
            order by i.code`)
        ).rows
      : [];
    const titleOf = (body: unknown) => strategyItemBodySchema.safeParse(body).data?.title ?? '';
    const proposal = changes.find((change) => change.status === 'vorgeschlagen') ?? null;
    return hypothesisViewSchema.parse({
      id: hypothesis.id,
      code: hypothesis.code,
      claim: hypothesis.claim,
      breaksIf: hypothesis.breaks_if,
      certainty: hypothesis.certainty,
      state: hypothesis.state,
      maturity: hypothesis.maturity,
      effects: effectsOf(hypothesis.effects),
      owner:
        hypothesis.owner_user_id && hypothesis.owner_name
          ? { id: hypothesis.owner_user_id, name: hypothesis.owner_name }
          : null,
      group: { id: group.id, name: group.name },
      version: { id: version.id, year: version.year, version: version.version },
      assumptions: assumptions.map((entry) => ({
        id: entry.id,
        code: entry.code,
        text: entry.text,
        dueOn: day(entry.due_on),
        rule: assumptionRuleSchema.parse(entry.rule),
        state: entry.state ?? 'offen',
        checkedAt: iso(entry.checked_at),
        evidence:
          entry.evidence && typeof entry.evidence === 'object'
            ? (entry.evidence as Record<string, unknown>)
            : null,
      })),
      history: changes.filter((change) => change.status === 'wirksam'),
      proposal,
      canConfirm: proposal !== null && hypothesis.owner_user_id === auth.userId,
      // Ziele in der Reihenfolge der Verknüpfung; ohne Kennzahl ohne Stand des Wächters
      goals: links.goals.flatMap((itemId) => {
        const row = linked.find((entry) => entry.id === itemId);
        if (!row) return [];
        const goal = goals.find((entry) => entry.itemId === itemId);
        return [{ itemId, title: titleOf(row.body), state: goal?.state ?? null }];
      }),
      items: [...linkedItems, ...swot].map((row) => ({
        id: row.id,
        kind: row.kind,
        code: row.code,
        title: titleOf(row.body),
      })),
    });
  }

  /**
   * `hypothesis.raise_certainty` (T8-WT1): Den Vorschlag des Laufs bestätigt oder verwirft nur die
   * verantwortliche Person; erst dann ändert sich die Sicherheit.
   */
  decideRaise(
    auth: AuthContext,
    groupId: string,
    code: string,
    body: CertaintyDecision,
  ): Promise<HypothesisView> {
    return this.scope(
      auth,
      groupId,
      async (tx, group) => {
        const version = await this.versionOf(tx, group.id);
        if (!version) throw notFound();
        const hypothesis = (await this.hypothesesOf(tx, version.id)).find(
          (row) => row.code === code,
        );
        if (!hypothesis) throw notFound();
        if (hypothesis.owner_user_id !== auth.userId) throw forbidden();
        const [change] = (
          await tx.execute<{ to_level: HypothesisCertainty }>(sql`
            select to_level from certainty_change
            where id = ${body.changeId} and hypothesis_id = ${hypothesis.id}
              and status = 'vorgeschlagen'`)
        ).rows;
        if (!change) throw new ConflictException({ statusCode: 409, code: 'kein_vorschlag' });
        const now = currentTime();
        if (body.decision === 'verwerfen') {
          await tx.execute(sql`
            update certainty_change set status = 'verworfen', confirmed_by = ${auth.userId},
              changed_at = ${now}
            where id = ${body.changeId}`);
          return this.load(auth, tx, group, code);
        }
        await tx.execute(sql`
          update certainty_change set status = 'wirksam', confirmed_by = ${auth.userId},
            changed_at = ${now}
          where id = ${body.changeId}`);
        const states = (await this.assumptionsOf(tx, [hypothesis.id])).map(
          (entry) => entry.state ?? 'offen',
        );
        await tx.execute(sql`
          update hypothesis set certainty = ${change.to_level},
            state = ${hypothesisStateOf({ certainty: change.to_level, states })}
          where id = ${hypothesis.id} and state <> 'verworfen'`);
        return this.load(auth, tx, group, code);
      },
      false,
    );
  }

  /**
   * `hypothesis.update` (Mensch): Behauptung, „kippt, wenn“ und Annahmen; ohne Annahme lässt sich
   * eine Hypothese nicht speichern (T8-01, im Schema). Lead, Commodity Manager oder verantwortlich.
   */
  update(
    auth: AuthContext,
    groupId: string,
    code: string,
    body: HypothesisUpdate,
  ): Promise<HypothesisView> {
    return this.scope(
      auth,
      groupId,
      async (tx, group) => {
        if (!can(auth, 'warengruppenstrategie.bearbeiten')) throw forbidden();
        const version = await this.versionOf(tx, group.id);
        if (!version) throw notFound();
        const hypothesis = (await this.hypothesesOf(tx, version.id)).find(
          (row) => row.code === code,
        );
        if (!hypothesis) throw notFound();
        if (!group.leads && hypothesis.owner_user_id !== auth.userId) throw forbidden();
        const codes = body.assumptions.map((entry) => entry.code);
        if (new Set(codes).size !== codes.length || body.assumptions.length === 0) {
          throw new ConflictException({ statusCode: 409, code: 'annahmen_ungueltig' });
        }
        const orgId = auth.organization?.id;
        if (!orgId) throw forbidden();
        await tx.execute(sql`
          update hypothesis set claim = ${body.claim}, breaks_if = ${body.breaksIf}
          where id = ${hypothesis.id}`);
        // Annahmen mit gleichem Code und gleicher Regel behalten ihre Prüfungen
        const existing = await this.assumptionsOf(tx, [hypothesis.id]);
        for (const entry of existing) {
          const kept = body.assumptions.find((next) => next.code === entry.code);
          if (!kept) {
            await tx.execute(sql`delete from assumption where id = ${entry.id}`);
          } else {
            await tx.execute(sql`
              update assumption set text = ${kept.text}, rule = ${JSON.stringify(kept.rule)}::jsonb,
                due_on = ${kept.dueOn}
              where id = ${entry.id}`);
          }
        }
        for (const next of body.assumptions) {
          if (existing.some((entry) => entry.code === next.code)) continue;
          await tx.execute(sql`
            insert into assumption (org_id, hypothesis_id, code, text, rule, due_on)
            values (${orgId}, ${hypothesis.id}, ${next.code}, ${next.text},
              ${JSON.stringify(next.rule)}::jsonb, ${next.dueOn})`);
        }
        const states = (await this.assumptionsOf(tx, [hypothesis.id])).map(
          (entry) => entry.state ?? 'offen',
        );
        await tx.execute(sql`
          update hypothesis set state = ${hypothesisStateOf({ certainty: hypothesis.certainty, states })}
          where id = ${hypothesis.id} and state <> 'verworfen'`);
        return this.load(auth, tx, group, code);
      },
      false,
    );
  }
}
