import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type CascadeKind,
  type DueItem,
  runScenario,
  type ScenarioOption,
  type ScenarioPath,
  type ShareDecide,
  type ShareFolder,
  type ShareRule,
  scenarioPathSchema,
  shareFolderSchema,
  shareRuleSchema,
  strategyItemBodySchema,
  stressCaseSchema,
  stressOf,
} from '@reziproq/shared';
import { z } from 'zod';
import { TenantDatabase } from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { cascadeDraftsOf, cascadeReminders, draftCascade } from './share-cascade.js';

// SZ-01 (K8-c.1, K8-c.2, E-K8-14, E-K8-15): `scenario.run` und `share.prepare` legen die Mappe
// „Anteile anpassen“ an, sobald eine Hypothese mit Wirkung auf Versorgung oder Einzelquelle gefährdet
// ist. Entscheiden nur der Lead mit Token (`share.decide`, T8-05); danach gilt nichts automatisch,
// die Weitergabe legt nur Entwürfe in Kurz prüfen an (K8-c.3, `share-cascade.ts`).

export const shareDecideTool = 'share.decide';
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const suppliersSchema = z.array(
  z.object({ key: z.string(), name: z.string(), relationshipId: z.uuid().nullable() }),
);
const iso = (value: Date | string) =>
  (value instanceof Date ? value : new Date(value)).toISOString();

type ModelRow = {
  id: string;
  material_group_id: string;
  year: number;
  demand_cents: string | number;
  currency: string;
  suppliers: unknown;
  paths: unknown;
  stress: unknown;
};

/** Regeln für Anteile aus Teil 4 der geltenden Strategie (Aussage „regel“) */
export async function shareRulesOf(tx: TenantTransaction, groupId: string) {
  const rows = (
    await tx.execute<{ body: unknown }>(sql`
      select i.body from strategy_item i
      join strategy_part p on p.id = i.part_id
      join strategy_version v on v.id = p.version_id
      where v.material_group_id = ${groupId} and v.status = 'freigegeben' and i.kind = 'regel'
        and i.state in ('gewaehlt', 'bestaetigt')
      order by i.position, i.created_at, i.id`)
  ).rows;
  return rows.flatMap((row) => {
    const body = strategyItemBodySchema.safeParse(row.body).data;
    const rule = body?.rule ? shareRuleSchema.safeParse(body.rule).data : undefined;
    return body && rule ? [{ ...rule, title: body.title }] : [];
  });
}

const pathsOf = (raw: unknown): ScenarioPath[] =>
  z.array(scenarioPathSchema).safeParse(raw).data ?? [];

@Injectable()
export class SharesService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  /**
   * `share.prepare`: ein Lauf des Rechners mit Anlass. Ohne Modell der Anteile keine Mappe; ein
   * offener Lauf (ohne Entscheidung) zum selben Anlass bleibt der eine.
   */
  async prepare(
    tx: TenantTransaction,
    orgId: string,
    groupId: string,
    triggerHypothesisId: string | null,
    at: Date,
  ): Promise<string | null> {
    const [model] = (
      await tx.execute<ModelRow>(sql`
        select id, material_group_id, year, demand_cents, currency, suppliers, paths, stress
        from share_model where material_group_id = ${groupId}
        order by year desc limit 1`)
    ).rows;
    if (!model) return null;
    if (triggerHypothesisId) {
      const [open] = (
        await tx.execute<{ id: string }>(sql`
          select r.id from scenario_run r
          where r.trigger_hypothesis_id = ${triggerHypothesisId}
            and not exists (select 1 from share_decision d where d.scenario_run_id = r.id)
          order by r.run_at desc limit 1`)
      ).rows;
      if (open) return open.id;
    }
    const rules = await shareRulesOf(tx, groupId);
    const suppliers = suppliersSchema.safeParse(model.suppliers).data ?? [];
    const paths = pathsOf(model.paths);
    const result = runScenario({
      suppliers,
      paths,
      rules: rules.map(({ kind, value }) => ({ kind, value })),
      step: 2,
    });
    const [version] = (
      await tx.execute<{ id: string }>(sql`
        select id from strategy_version
        where material_group_id = ${groupId} and status = 'freigegeben' limit 1`)
    ).rows;
    const [run] = (
      await tx.execute<{ id: string }>(sql`
        insert into scenario_run (org_id, material_group_id, model_id, version_id,
          trigger_hypothesis_id, inputs, rules, combinations, valid, options, run_at)
        values (${orgId}, ${groupId}, ${model.id}, ${version?.id ?? null}, ${triggerHypothesisId},
          ${JSON.stringify({ year: model.year, demandCents: Number(model.demand_cents), step: 2 })}::jsonb,
          ${JSON.stringify(rules)}::jsonb, ${result.combinations}, ${result.valid},
          ${JSON.stringify(result.options)}::jsonb, ${at})
        returning id`)
    ).rows;
    return run?.id ?? null;
  }

  private scope<T>(
    auth: AuthContext,
    work: (tx: TenantTransaction, orgId: string) => Promise<T>,
    readOnly = true,
  ) {
    const organization = auth.organization;
    // Für Lieferanten gibt es keine Anteile, Optionen oder Kosten
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) throw notFound();
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      (tx) => work(tx, organization.id),
      { readOnly },
    );
  }

  private async runOf(tx: TenantTransaction, runId: string) {
    const [row] = (
      await tx.execute<{
        id: string;
        material_group_id: string;
        group_name: string;
        lead_user_id: string | null;
        lead_name: string | null;
        model_id: string;
        version_id: string | null;
        trigger_hypothesis_id: string | null;
        rules: unknown;
        combinations: number;
        valid: number;
        options: unknown;
        run_at: Date | string;
      }>(sql`
        select r.id, r.material_group_id, g.name as group_name, g.lead_user_id,
          u.name as lead_name, r.model_id, r.version_id, r.trigger_hypothesis_id, r.rules,
          r.combinations,
          r.valid, r.options, r.run_at
        from scenario_run r
        join material_group g on g.id = r.material_group_id
        left join app_user u on u.id = g.lead_user_id
        where r.id = ${runId}`)
    ).rows;
    if (!row) throw notFound();
    return row;
  }

  /** Person je Folge: Mandat und JBP beim SRO, Plan bei der verantwortlichen Person des Anlasses
   *  (sonst SRO), Anfrage beim SRO der Beziehung, Strategie beim Lead (E-K8-16) */
  private async personFor(
    tx: TenantTransaction,
    orgId: string,
    kind: CascadeKind,
    relationshipId: string | null,
    trigger: { owner: string | null; relationshipId: string | null } | null,
    lead: { id: string; name: string } | null,
  ) {
    if (kind === 'strategie' || !relationshipId) return lead;
    if (kind === 'plan' && trigger?.owner && trigger.relationshipId === relationshipId) {
      const [owner] = (
        await tx.execute<{ id: string; name: string }>(sql`
          select id, name from app_user where id = ${trigger.owner}`)
      ).rows;
      if (owner) return owner;
    }
    const [sro] = (
      await tx.execute<{ id: string; name: string }>(sql`
        select u.id, u.name from relationship_member m join app_user u on u.id = m.user_id
        where m.relationship_id = ${relationshipId} and m.org_id = ${orgId} and m.team_role = 'sro'
        order by u.name limit 1`)
    ).rows;
    return sro ?? lead;
  }

  /** SZ-01 (K8-c.3, E-K8-16): liegen gebliebene Entwürfe der Weitergabe in Heute */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer) return [];
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      (tx) => cascadeReminders(tx, auth.userId),
      { readOnly: true },
    );
  }

  folder(auth: AuthContext, runId: string): Promise<ShareFolder> {
    return this.scope(auth, (tx, orgId) => this.load(auth, tx, orgId, runId));
  }

  private async load(
    auth: AuthContext,
    tx: TenantTransaction,
    orgId: string,
    runId: string,
  ): Promise<ShareFolder> {
    const run = await this.runOf(tx, runId);
    const [model] = (
      await tx.execute<ModelRow>(sql`
        select id, material_group_id, year, demand_cents, currency, suppliers, paths, stress
        from share_model where id = ${run.model_id}`)
    ).rows;
    if (!model) throw notFound();
    const suppliers = suppliersSchema.safeParse(model.suppliers).data ?? [];
    const paths = pathsOf(model.paths);
    const options = z.array(z.unknown()).parse(run.options) as ScenarioOption[];
    const rules =
      z.array(shareRuleSchema.extend({ title: z.string() })).safeParse(run.rules).data ?? [];
    const [decision] = (
      await tx.execute<{
        option_code: string;
        decided_by_name: string;
        decided_at: Date | string;
        valid_until: string | null;
        cascade: unknown;
      }>(sql`
        select d.option_code, u.name as decided_by_name, d.decided_at,
          d.valid_until::text as valid_until, d.cascade
        from share_decision d join app_user u on u.id = d.decided_by
        where d.scenario_run_id = ${runId}`)
    ).rows;
    const chosen =
      options.find((option) => option.key === decision?.option_code) ??
      options.find((option) => option.recommended) ??
      null;
    const [trigger] = run.trigger_hypothesis_id
      ? (
          await tx.execute<{
            code: string;
            claim: string;
            owner_user_id: string | null;
            group_id: string;
            assumption: string | null;
            relationship_id: string | null;
          }>(sql`
            select h.code, h.claim, h.owner_user_id, h.material_group_id as group_id,
              (select a.text from assumption a
                join lateral (select x.state from assumption_check x where x.assumption_id = a.id
                  order by x.checked_at desc, x.id desc limit 1) c on c.state = 'verletzt'
                where a.hypothesis_id = h.id order by a.code limit 1) as assumption,
              (select nullif(a.rule ->> 'relationshipId', '')::uuid from assumption a
                where a.hypothesis_id = h.id and a.rule ? 'relationshipId'
                order by a.code limit 1) as relationship_id
            from hypothesis h where h.id = ${run.trigger_hypothesis_id}`)
        ).rows
      : [];
    const [capacity] = (
      await tx.execute<{ value: string | number }>(sql`
        select value from kpi_reading
        where material_group_id = ${run.material_group_id} and key = 'kapazitaet_2028'
          and measured_on <= ${currentTime().toISOString().slice(0, 10)}
        order by measured_on desc limit 1`)
    ).rows;
    const lead =
      run.lead_user_id && run.lead_name ? { id: run.lead_user_id, name: run.lead_name } : null;
    const path = chosen ? paths.find((entry) => entry.key === chosen.key) : undefined;
    const drafts =
      z
        .array(z.object({ kind: z.string(), supplier: z.string().nullable(), draftId: z.uuid() }))
        .safeParse(decision?.cascade).data ?? [];
    const made = decision ? await cascadeDraftsOf(tx, runId) : [];
    const cascade = [];
    for (const hint of path?.cascade ?? []) {
      const supplier = hint.supplier
        ? (suppliers.find((entry) => entry.key === hint.supplier) ?? null)
        : null;
      const person = await this.personFor(
        tx,
        orgId,
        hint.kind,
        supplier?.relationshipId ?? null,
        trigger ? { owner: trigger.owner_user_id, relationshipId: trigger.relationship_id } : null,
        lead,
      );
      const draftId =
        drafts.find((entry) => entry.kind === hint.kind && entry.supplier === hint.supplier)
          ?.draftId ?? null;
      const draft = made.find((entry) => entry.id === draftId);
      cascade.push({
        kind: hint.kind,
        title: hint.text,
        supplier: supplier?.name ?? null,
        // Nach der Entscheidung die Person, bei der der Entwurf liegt
        person: draft ? draft.person : person,
        draftId,
        state: draft?.state ?? null,
        // Eigener offener Entwurf: Kurz prüfen; übernommen: wo es weitergeht
        href: !draft
          ? null
          : draft.state === 'uebernommen'
            ? draft.result
            : draft.state === 'offen' && draft.person.id === auth.userId
              ? `/kurz-pruefen?entwurf=${draft.id}`
              : null,
      });
    }
    const stress = chosen
      ? stressOf(
          chosen,
          z.array(stressCaseSchema).safeParse(model.stress).data ?? [],
          rules.map(({ kind, value }): ShareRule => ({ kind, value })),
        )
      : [];
    return shareFolderSchema.parse({
      id: run.id,
      group: { id: run.material_group_id, name: run.group_name },
      year: model.year,
      demandCents: Number(model.demand_cents),
      currency: model.currency,
      runAt: iso(run.run_at),
      trigger: trigger
        ? {
            code: trigger.code,
            claim: trigger.claim,
            assumption: trigger.assumption,
            href: `/warengruppen/${trigger.group_id}/hypothesen/${trigger.code}`,
          }
        : null,
      confirmedCapacity: capacity ? Number(capacity.value) : null,
      rules,
      combinations: run.combinations,
      valid: run.valid,
      suppliers: suppliers.map(({ key, name }) => ({ key, name })),
      options,
      stress,
      cascade,
      lead,
      canDecide: !decision && lead?.id === auth.userId,
      decision: decision
        ? {
            option: decision.option_code,
            by: decision.decided_by_name,
            at: iso(decision.decided_at),
            validUntil: decision.valid_until,
          }
        : null,
    });
  }

  token(auth: AuthContext, runId: string): Promise<{ confirm: string }> {
    return this.scope(
      auth,
      async (tx, orgId) => {
        const run = await this.runOf(tx, runId);
        if (run.lead_user_id !== auth.userId) throw forbidden();
        return {
          confirm: await issueConfirmToken(tx, {
            orgId,
            userId: auth.userId,
            purpose: shareDecideTool,
            objectType: 'scenario_run',
            objectId: runId,
          }),
        };
      },
      false,
    );
  }

  /** `share.decide`: nur der Lead, nur mit Token, nur eine Option, die alle Regeln hält (T8-05) */
  decide(auth: AuthContext, runId: string, body: ShareDecide): Promise<ShareFolder> {
    return this.scope(
      auth,
      async (tx, orgId) => {
        const run = await this.runOf(tx, runId);
        if (run.lead_user_id !== auth.userId) throw forbidden();
        const options = z.array(z.unknown()).parse(run.options) as ScenarioOption[];
        const option = options.find((entry) => entry.key === body.option);
        if (!option) throw notFound();
        if (option.violated.length > 0) {
          throw new ConflictException({ statusCode: 409, code: 'regel_verletzt' });
        }
        const [decided] = (
          await tx.execute<{ id: string }>(sql`
            select id from share_decision where scenario_run_id = ${runId}`)
        ).rows;
        if (decided) throw new ConflictException({ statusCode: 409, code: 'schon_entschieden' });
        // Ein Token ist eine UUID; alles andere ist kein Token (403, nicht 500)
        if (
          !uuidPattern.test(body.token) ||
          !(await consumeConfirmToken(tx, body.token, shareDecideTool, 'scenario_run', runId))
        ) {
          throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
        }
        const [model] = (
          await tx.execute<{ paths: unknown }>(sql`
            select paths from share_model where id = ${run.model_id}`)
        ).rows;
        const path = pathsOf(model?.paths).find((entry) => entry.key === option.key);
        const [decision] = (
          await tx.execute<{ id: string }>(sql`
            insert into share_decision (org_id, material_group_id, scenario_run_id,
              trigger_hypothesis_id, option_code, shares, valid_until, decided_by, decided_at)
            values (${orgId}, ${run.material_group_id}, ${runId}, ${run.trigger_hypothesis_id},
              ${option.key}, ${JSON.stringify(option.shares)}::jsonb, ${path?.validUntil ?? null},
              ${auth.userId}, ${currentTime()})
            returning id`)
        ).rows;
        // SZ-01 Weitergabe (K8-c.3, E-K8-16): je Folge ein Entwurf bei der zuständigen Person
        if (decision && path) {
          const [model] = (
            await tx.execute<{ suppliers: unknown; year: number }>(sql`
              select suppliers, year from share_model where id = ${run.model_id}`)
          ).rows;
          const [trigger] = run.trigger_hypothesis_id
            ? (
                await tx.execute<{
                  owner_user_id: string | null;
                  relationship_id: string | null;
                }>(sql`
                  select h.owner_user_id,
                    (select nullif(a.rule ->> 'relationshipId', '')::uuid from assumption a
                      where a.hypothesis_id = h.id and a.rule ? 'relationshipId'
                      order by a.code limit 1) as relationship_id
                  from hypothesis h where h.id = ${run.trigger_hypothesis_id}`)
              ).rows
            : [];
          const [decider] = (
            await tx.execute<{ name: string }>(sql`
              select name from app_user where id = ${auth.userId}`)
          ).rows;
          const lead =
            run.lead_user_id && run.lead_name
              ? { id: run.lead_user_id, name: run.lead_name }
              : null;
          const drafts = await draftCascade(tx, {
            orgId,
            run,
            year: model?.year ?? 0,
            decisionId: decision.id,
            option: option.key,
            path,
            decidedBy: decider?.name ?? '',
            lead,
            suppliers: suppliersSchema.safeParse(model?.suppliers).data ?? [],
            personFor: (kind, relationshipId) =>
              this.personFor(
                tx,
                orgId,
                kind,
                relationshipId,
                trigger
                  ? { owner: trigger.owner_user_id, relationshipId: trigger.relationship_id }
                  : null,
                lead,
              ),
          });
          await tx.execute(sql`
            update share_decision set cascade = ${JSON.stringify(drafts)}::jsonb
            where id = ${decision.id}`);
        }
        return this.load(auth, tx, orgId, runId);
      },
      false,
    );
  }
}
