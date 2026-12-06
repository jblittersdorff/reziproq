import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, loadMaterialGroupDefaults, sql, type TenantTransaction } from '@reziproq/db';
import {
  confirmableParts,
  countsInStrategy,
  deriveMandateProposal,
  distinctSources,
  draftStrategyFromFacts,
  mandateGoalSchema,
  mandateLimitSchema,
  type StrategyAnswer,
  type StrategyDecision,
  type StrategyFacts,
  type StrategyFolder,
  type StrategyItem,
  type StrategyPart,
  type StrategyReadiness,
  type StrategyRelease,
  type StrategyView,
  strategyDraftDueOn,
  strategyFolderSchema,
  strategyItemBodySchema,
  strategyPartsDueOn,
  strategyReadinessSchema,
  strategySourceSchema,
  strategyStepParts,
  strategyValueOf,
  strategyViewSchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import { workerEnabled } from '../agents/worker-levels.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { applyPendingSignals } from '../market/apply-signal.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { berlinDate } from '../today/berlin.js';
import { createHypotheses } from './hypotheses-create.js';
import { prepareSourcing } from './sourcing.service.js';

// ST-01 (K6-a, E-K6-7, E-K6-8): Warengruppenstrategie als Version in vier Teilen, nur in der
// Organisation des Käufers. Das Team der Warengruppe übernimmt oder verwirft Vorschläge von
// Reziproq; Lead oder Commodity Manager bestätigen einen Teil, wenn er keine offenen Vorschläge hat
// und die Teile davor bestätigt sind (E-K0-28). Lieferanten erreichen nichts davon (T6-ST2).

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);
const day = (value: Date | string | null) =>
  value
    ? typeof value === 'string'
      ? value.slice(0, 10)
      : value.toISOString().slice(0, 10)
    : null;

/** Offene Versionen lassen sich bearbeiten; geltende und abgelöste nur lesen */
const openStatuses = ['entwurf', 'vorgelegt', 'wiedervorlage'];
/** ST-01 Werkzeuge: strategy.release bindet, nur Lead oder Vertretung, mit Token (E-K6-2) */
export const strategyReleaseTool = 'strategy.release';

type VersionRow = {
  id: string;
  year: number;
  version: number;
  status: StrategyView['versions'][number]['status'];
  previous_id: string | null;
  release_planned_on: string | Date | null;
  released_at: Date | string | null;
  continued_at: Date | string | null;
  continued_note: string | null;
  created_at: Date | string;
};

type Scope = {
  tx: TenantTransaction;
  group: { id: string; name: string };
  /** Im Team der Warengruppe (jede Rolle) */
  team: boolean;
  /** Lead oder Commodity Manager der Warengruppe (E-K0-28) */
  leads: boolean;
};

@Injectable()
export class StrategiesService {
  private readonly logger = new Logger(StrategiesService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(AccountStore) private readonly accounts: AccountStore,
  ) {}

  private scope<T>(auth: AuthContext, groupId: string, work: (scope: Scope) => Promise<T>) {
    const organization = auth.organization;
    // T6-ST2: Für Lieferanten gibt es keine Warengruppe und keine Strategie
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) throw notFound();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      const [group] = (
        await tx.execute<{ id: string; name: string; team: boolean; leads: boolean }>(sql`
          select g.id, g.name,
            exists (select 1 from material_group_member m
              where m.material_group_id = g.id and m.user_id = ${auth.userId}) as team,
            (coalesce(g.lead_user_id = ${auth.userId}, false)
              or coalesce(g.commodity_manager_user_id = ${auth.userId}, false)
              or exists (select 1 from material_group_member m
                where m.material_group_id = g.id and m.user_id = ${auth.userId}
                  and m.role in ('lead', 'commodity_manager'))) as leads
          from material_group g where g.id = ${groupId}`)
      ).rows;
      if (!group) throw notFound();
      return work({
        tx,
        group: { id: group.id, name: group.name },
        team: group.team || group.leads,
        leads: group.leads,
      });
    });
  }

  view(auth: AuthContext, groupId: string, version?: number): Promise<StrategyView> {
    return this.scope(auth, groupId, (scope) => this.load(auth, scope, version));
  }

  /** Vorschlag übernehmen oder verwerfen; ein Hebel nimmt seine vorgeschlagenen Initiativen mit */
  decide(
    auth: AuthContext,
    groupId: string,
    itemId: string,
    body: StrategyDecision,
  ): Promise<StrategyView> {
    return this.scope(auth, groupId, async (scope) => {
      if (!this.mayDecide(auth, scope)) throw forbidden();
      const { tx } = scope;
      const [item] = (
        await tx.execute<{
          id: string;
          kind: string;
          state: string;
          body: unknown;
          version_id: string;
          version: number;
          part_state: string;
        }>(sql`
          select i.id, i.kind, i.state, i.body, p.version_id, v.version, p.state as part_state
          from strategy_item i
          join strategy_part p on p.id = i.part_id
          join strategy_version v on v.id = p.version_id
          where i.id = ${itemId} and v.material_group_id = ${groupId}
            and v.status in ('entwurf', 'vorgelegt', 'wiedervorlage')`)
      ).rows;
      if (!item) throw notFound();
      if (item.state !== 'vorschlag' || item.part_state === 'bestaetigt') {
        throw new ConflictException({ statusCode: 409, code: 'schon_entschieden' });
      }
      const state = body.decision === 'uebernehmen' ? 'gewaehlt' : 'verworfen';
      const now = currentTime();
      await tx.execute(sql`
        update strategy_item set state = ${state}, decided_by = ${auth.userId}, decided_at = ${now}
        where id = ${item.id}`);
      const pairing = strategyItemBodySchema.safeParse(item.body).data?.pairing;
      if (item.kind === 'hebel' && pairing && pairing.length > 0) {
        // Initiativen zum Hebel (Teil 4) folgen seiner Entscheidung
        await tx.execute(sql`
          update strategy_item i set state = ${state}, decided_by = ${auth.userId},
            decided_at = ${now}
          from strategy_part p
          where p.id = i.part_id and p.version_id = ${item.version_id} and p.part = 4
            and i.kind = 'initiative' and i.state = 'vorschlag'
            and i.body -> 'pairing' = ${JSON.stringify(pairing)}::jsonb`);
      }
      return this.load(auth, scope, item.version);
    });
  }

  /** Teil bestätigen (strategy.confirm_part, nur Mensch): Lead oder Commodity Manager */
  confirm(auth: AuthContext, groupId: string, partId: string): Promise<StrategyView> {
    return this.scope(auth, groupId, async (scope) => {
      if (!this.mayConfirm(auth, scope)) throw forbidden();
      const { tx } = scope;
      const [part] = (
        await tx.execute<{ id: string; part: number; version_id: string; version: number }>(sql`
          select p.id, p.part, p.version_id, v.version
          from strategy_part p join strategy_version v on v.id = p.version_id
          where p.id = ${partId} and v.material_group_id = ${groupId}
            and v.status in ('entwurf', 'vorgelegt', 'wiedervorlage')`)
      ).rows;
      if (!part) throw notFound();
      const parts = await strategyPartsOf(tx, part.version_id);
      if (!confirmableParts(parts).includes(part.part)) {
        throw new ConflictException({ statusCode: 409, code: 'nicht_bestaetigbar' });
      }
      const now = currentTime();
      await tx.execute(sql`
        update strategy_part set state = 'bestaetigt', confirmed_by = ${auth.userId},
          confirmed_at = ${now}
        where id = ${part.id}`);
      await tx.execute(sql`
        update strategy_item set state = 'bestaetigt'
        where part_id = ${part.id} and state = 'gewaehlt'`);
      // Danach ist der nächste offene Teil dran
      await tx.execute(sql`
        update strategy_part set state = 'jetzt'
        where version_id = ${part.version_id} and part = ${part.part + 1} and state = 'entwurf'`);
      return this.load(auth, scope, part.version);
    });
  }

  /** Frage an das Team beantworten: die angefragte Person, Lead oder Commodity Manager (E-K6-12) */
  answer(
    auth: AuthContext,
    groupId: string,
    questionId: string,
    body: StrategyAnswer,
  ): Promise<StrategyView> {
    return this.scope(auth, groupId, async (scope) => {
      if (!can(auth, 'warengruppenstrategie.bearbeiten')) throw forbidden();
      const { tx } = scope;
      const [question] = (
        await tx.execute<{ id: string; to_user_id: string; answered_at: unknown; version: number }>(
          sql`
          select q.id, q.to_user_id, q.answered_at, v.version
          from team_question q join strategy_version v on v.id = q.version_id
          where q.id = ${questionId} and v.material_group_id = ${groupId}
            and v.status in ('entwurf', 'vorgelegt', 'wiedervorlage')`,
        )
      ).rows;
      if (!question) throw notFound();
      if (question.to_user_id !== auth.userId && !scope.leads) throw forbidden();
      if (question.answered_at !== null) {
        throw new ConflictException({ statusCode: 409, code: 'schon_beantwortet' });
      }
      const unknown = 'unknown' in body && body.unknown === true;
      await tx.execute(sql`
        update team_question set answer = ${unknown ? null : (body as { answer: string }).answer},
          unknown = ${unknown}, answered_by = ${auth.userId}, answered_at = ${currentTime()}
        where id = ${question.id}`);
      return this.load(auth, scope, question.version);
    });
  }

  /**
   * „Entwurf fortschreiben“ (E-K6-1, E-K6-11): aus der geltenden Version eine neue im Entwurf. Die
   * Aussagen gelten als übernommen, die Teile sind neu zu bestätigen; Teil 1 ist dran.
   */
  continueDraft(auth: AuthContext, groupId: string): Promise<StrategyView> {
    return this.scope(auth, groupId, async (scope) => {
      if (!this.mayConfirm(auth, scope)) throw forbidden();
      const { tx } = scope;
      const [valid] = (
        await tx.execute<{ id: string; org_id: string; year: number; version: number }>(sql`
          select id, org_id, year, version from strategy_version
          where material_group_id = ${groupId} and status = 'freigegeben'
          order by year desc limit 1`)
      ).rows;
      if (!valid) throw new ConflictException({ statusCode: 409, code: 'keine_geltende_version' });
      const number = await createDraftFrom(tx, groupId, valid, auth.userId, null);
      if (number === null) throw new ConflictException({ statusCode: 409, code: 'entwurf_offen' });
      return this.load(auth, scope, number);
    });
  }

  /**
   * Lauf „Strategie fortschreiben“ (E-K6-18, täglich 06:00 nach den Marktsignalen): 10 Arbeitstage
   * vor dem Review einer geltenden Version ohne Entwurf legt Reziproq den Entwurf an, mit den
   * übernommenen Signalen seit der Freigabe. Aus in Mein Agent heißt kein Lauf.
   */
  async runDaily(organizationIds?: string[]): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let created = 0;
    for (const orgId of organizations) {
      try {
        created += await inOrgClock(this.accounts, orgId, () =>
          this.tenant.run({ userId: 'system:strategie', organizationId: orgId }, async (tx) => {
            if (!(await workerEnabled(tx, orgId, 'strategy_update'))) return 0;
            const today = berlinDate(currentTime());
            const due = (
              await tx.execute<{
                id: string;
                org_id: string;
                year: number;
                version: number;
                material_group_id: string;
                review_on: string;
              }>(sql`
                select v.id, v.org_id, v.year, v.version, v.material_group_id,
                  v.review_on::text as review_on
                from strategy_version v
                where v.status = 'freigegeben' and v.review_on is not null
                  and v.review_on >= ${today}
                  and not exists (select 1 from strategy_version o
                    where o.material_group_id = v.material_group_id and o.year = v.year
                      and o.status in ('entwurf', 'vorgelegt', 'wiedervorlage'))`)
            ).rows.filter((row) => (strategyDraftDueOn(row.review_on) ?? '9999') <= today);
            let count = 0;
            for (const row of due) {
              const note = `Von Reziproq 10 Arbeitstage vor dem Review am ${row.review_on.slice(8, 10)}.${row.review_on.slice(5, 7)}. angelegt`;
              if ((await createDraftFrom(tx, row.material_group_id, row, null, note)) !== null) {
                count += 1;
              }
            }
            return count;
          }),
        );
      } catch (error) {
        this.logger.warn(
          `Strategie fortschreiben ${orgId}: ${error instanceof Error ? error.message : 'Fehler'}`,
        );
      }
    }
    return created;
  }

  /** T6-22: Welche Daten bereitliegen oder fehlen, bevor der Autor startet (Vorlage K6-Autor) */
  readiness(auth: AuthContext, groupId: string): Promise<StrategyReadiness> {
    return this.scope(auth, groupId, async (scope) => {
      const facts = await this.facts(scope);
      return strategyReadinessSchema.parse({
        group: scope.group,
        year: facts.year,
        items: facts.readiness,
        lead: facts.lead,
        team: facts.team.length,
        canStart: facts.blocked === null && this.mayConfirm(auth, scope),
        blocked: !this.mayConfirm(auth, scope) ? 'keine_berechtigung' : facts.blocked,
      });
    });
  }

  /**
   * E-K6-10 (strategy.draft, Vorbereiten): Reziproq schreibt aus den Daten einen ersten Entwurf aller
   * vier Teile; was fehlt, wird eine Frage an den Lead. Nichts zählt, bis das Team übernimmt.
   */
  draft(auth: AuthContext, groupId: string): Promise<StrategyView> {
    return this.scope(auth, groupId, async (scope) => {
      if (!this.mayConfirm(auth, scope)) throw forbidden();
      const facts = await this.facts(scope);
      if (facts.blocked) throw new ConflictException({ statusCode: 409, code: facts.blocked });
      const { tx } = scope;
      const orgId = auth.organization?.id;
      if (!orgId) throw forbidden();
      const draft = draftStrategyFromFacts(facts);
      const now = currentTime();
      const [version] = (
        await tx.execute<{ id: string }>(sql`
          insert into strategy_version (org_id, material_group_id, year, version, status,
            continued_at, continued_note, created_at)
          values (${orgId}, ${groupId}, ${facts.year}, 1, 'entwurf', ${now},
            ${`Entwurf aus euren Daten, ${draft.questions.length} Fragen an das Team`}, ${now})
          returning id`)
      ).rows;
      if (!version) throw new ConflictException({ statusCode: 409, code: 'nicht_angelegt' });
      const parts = (
        await tx.execute<{ id: string; part: number }>(sql`
          insert into strategy_part (org_id, version_id, part, state)
          select ${orgId}, ${version.id}, part, case when part = 1 then 'jetzt' else 'entwurf' end
          from generate_series(1, 4) as part
          returning id, part`)
      ).rows;
      for (const [index, item] of draft.items.entries()) {
        const partId = parts.find((entry) => entry.part === item.part)?.id;
        if (!partId) continue;
        await tx.execute(sql`
          insert into strategy_item (org_id, part_id, kind, code, position, body, origin, sources,
            state, created_at)
          values (${orgId}, ${partId}, ${item.kind}, ${item.code ?? null}, ${index},
            ${JSON.stringify(item.body)}::jsonb, 'reziproq', ${JSON.stringify(item.sources)}::jsonb,
            'vorschlag', ${now})`);
      }
      const to = facts.lead?.id ?? auth.userId;
      for (const question of draft.questions) {
        await tx.execute(sql`
          insert into team_question (org_id, version_id, topic, to_user_id, question, asked_at)
          values (${orgId}, ${version.id}, ${question.topic}, ${to}, ${question.question}, ${now})`);
      }
      return this.load(auth, scope, 1);
    });
  }

  /** Daten der Warengruppe für Bereitschaft und Entwurf */
  private async facts(scope: Scope) {
    const { tx, group } = scope;
    const spendYear = Number(berlinDate(currentTime()).slice(0, 4));
    const year = spendYear + 1;
    const roles: Record<string, string> = {
      lead: 'Lead',
      commodity_manager: 'Commodity Manager',
      buyer: 'Einkauf',
      function: 'Fachbereich',
    };
    const team = (
      await tx.execute<{ name: string; role: string }>(sql`
        select u.name, m.role from material_group_member m join app_user u on u.id = m.user_id
        where m.material_group_id = ${group.id}
        order by array_position(array['lead', 'commodity_manager', 'buyer', 'function'], m.role),
          u.name`)
    ).rows.map((row) => ({ name: row.name, role: roles[row.role] ?? row.role }));
    const productGroups = (
      await tx.execute<{ name: string; description: string | null }>(sql`
        select name, description from material_group_product_group
        where material_group_id = ${group.id} order by position, name`)
    ).rows;
    const suppliers = (
      await tx.execute<{
        id: string;
        name: string;
        spend: string | number;
        before: string | number;
        rated: boolean;
      }>(sql`
        select r.id, coalesce(side.display_name, o.name) as name,
          coalesce((select t.amount_cents from relationship_spend_total t
            where t.relationship_id = r.id and t.year = ${spendYear}), 0) as spend,
          coalesce((select t.amount_cents from relationship_spend_total t
            where t.relationship_id = r.id and t.year = ${spendYear - 1}), 0) as before,
          exists (select 1 from segment_decision d where d.relationship_id = r.id) as rated
        from relationship_material_group rg
        join relationship r on r.id = rg.relationship_id and r.status = 'active'
        join organization o on o.id = r.supplier_org_id
        join relationship_side side on side.relationship_id = r.id
          and side.org_id = r.buyer_org_id
        where rg.material_group_id = ${group.id} and rg.is_primary`)
    ).rows;
    const spendNow = suppliers.reduce((sum, row) => sum + Number(row.spend), 0);
    const spendBefore = suppliers.reduce((sum, row) => sum + Number(row.before), 0);
    const ids = suppliers.map((row) => row.id);
    const initiatives =
      ids.length === 0
        ? []
        : (
            await tx.execute<{ title: string; supplier: string }>(sql`
              select i.title, coalesce(side.display_name, o.name) as supplier
              from initiative i
              join relationship r on r.id = i.relationship_id
              join organization o on o.id = r.supplier_org_id
              join relationship_side side on side.relationship_id = r.id
                and side.org_id = r.buyer_org_id
              where i.relationship_id in ${ids}
              order by i.title`)
          ).rows;
    const [lead] = (
      await tx.execute<{ id: string; name: string }>(sql`
        select u.id, u.name from material_group g join app_user u on u.id = g.lead_user_id
        where g.id = ${group.id}`)
    ).rows;
    const [open] = (
      await tx.execute<{ id: string }>(sql`
        select id from strategy_version where material_group_id = ${group.id} and year = ${year}`)
    ).rows;
    const rated = suppliers.some((row) => row.rated);
    const spendPresent = spendNow > 0 && spendBefore > 0;
    const missing: StrategyFacts['missing'] = [
      ...(rated ? [] : (['rating'] as const)),
      'parent',
      'costs',
      'roadmap',
    ];
    const readiness = [
      {
        key: 'spend' as const,
        present: spendPresent,
        required: true,
        spendCents: spendNow,
        suppliers: suppliers.length,
      },
      {
        key: 'rating' as const,
        present: rated,
        required: false,
        spendCents: null,
        suppliers: null,
      },
      ...(['parent', 'costs', 'roadmap'] as const).map((key) => ({
        key,
        present: false,
        required: false,
        spendCents: null,
        suppliers: null,
      })),
    ];
    const facts: StrategyFacts & {
      readiness: typeof readiness;
      lead: { id: string; name: string } | null;
      blocked: 'entwurf_offen' | 'spend_fehlt' | null;
    } = {
      group: group.name,
      year,
      team,
      productGroups,
      suppliers: suppliers
        .map((row) => ({ name: row.name, spendCents: Number(row.spend), segment: null }))
        .filter((row) => row.spendCents > 0)
        .sort((a, b) => b.spendCents - a.spendCents),
      spendYear,
      initiatives,
      missing,
      readiness,
      lead: lead ?? null,
      blocked: open ? 'entwurf_offen' : spendPresent ? null : 'spend_fehlt',
    };
    return facts;
  }

  /** Warengruppe und Nummer einer Version (für die Mappe, die über die Version adressiert ist) */
  private async versionRef(auth: AuthContext, versionId: string) {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) throw notFound();
    const [row] = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) =>
        (
          await tx.execute<{ material_group_id: string; version: number; year: number }>(sql`
            select material_group_id, version, year from strategy_version where id = ${versionId}`)
        ).rows,
    );
    if (!row) throw notFound();
    return row;
  }

  /** Mappe „Strategie freigeben“ (K6-c.2, Vorlage K6-Freigabe) */
  async folder(auth: AuthContext, versionId: string): Promise<StrategyFolder> {
    const ref = await this.versionRef(auth, versionId);
    return this.scope(auth, ref.material_group_id, (scope) =>
      this.folderIn(auth, scope, versionId, ref.version),
    );
  }

  async folderToken(auth: AuthContext, versionId: string): Promise<{ confirm: string }> {
    const ref = await this.versionRef(auth, versionId);
    return this.scope(auth, ref.material_group_id, async (scope) => {
      const lead = await this.leadOf(scope);
      if (lead?.id !== auth.userId) throw forbidden();
      const orgId = auth.organization?.id;
      if (!orgId) throw forbidden();
      return {
        confirm: await issueConfirmToken(scope.tx, {
          orgId,
          userId: auth.userId,
          purpose: strategyReleaseTool,
          objectType: 'strategy_version',
          objectId: versionId,
        }),
      };
    });
  }

  /**
   * Beschluss festhalten (E-K6-2, T6-ST1): freigegeben oder mit Auflagen nur mit vier bestätigten
   * Teilen, durch den Lead, mit Token; die vorige geltende Version wird abgelöst. Wiedervorlage mit
   * Datum lässt die Version im Entwurf.
   */
  async release(
    auth: AuthContext,
    versionId: string,
    body: StrategyRelease,
  ): Promise<StrategyFolder> {
    const ref = await this.versionRef(auth, versionId);
    return this.scope(auth, ref.material_group_id, async (scope) => {
      const { tx } = scope;
      const lead = await this.leadOf(scope);
      if (lead?.id !== auth.userId || !can(auth, 'warengruppenstrategie.bearbeiten')) {
        throw forbidden();
      }
      const [version] = (
        await tx.execute<{ status: string }>(sql`
          select status from strategy_version where id = ${versionId}`)
      ).rows;
      if (!version || !openStatuses.includes(version.status)) {
        throw new ConflictException({ statusCode: 409, code: 'nicht_offen' });
      }
      const parts = await strategyPartsOf(tx, versionId);
      const allConfirmed = parts.length === 4 && parts.every((part) => part.state === 'bestaetigt');
      if (body.decision !== 'wiedervorlage' && !allConfirmed) {
        throw new ConflictException({ statusCode: 409, code: 'teile_offen' });
      }
      if (
        !(await consumeConfirmToken(
          tx,
          body.token,
          strategyReleaseTool,
          'strategy_version',
          versionId,
        ))
      ) {
        throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
      }
      const decidedAt = new Date(body.decidedAt);
      if (body.decision === 'wiedervorlage') {
        await tx.execute(sql`
          update strategy_version set status = 'wiedervorlage', board = ${body.board},
            release_note = ${body.note ?? null}, resubmit_on = ${body.resubmitOn ?? null}
          where id = ${versionId}`);
      } else {
        await tx.execute(sql`
          update strategy_version set status = 'abgeloest'
          where material_group_id = ${scope.group.id} and year = ${ref.year}
            and status = 'freigegeben'`);
        await tx.execute(sql`
          update strategy_version set status = 'freigegeben', released_by = ${auth.userId},
            released_at = ${decidedAt}, board = ${body.board}, release_note = ${body.note ?? null},
            conditions = ${body.decision === 'auflagen' ? JSON.stringify(body.conditions ?? []) : null}::jsonb,
            resubmit_on = null
          where id = ${versionId}`);
      }
      const orgId = auth.organization?.id;
      if (orgId) {
        await tx.execute(sql`
          insert into strategy_signoff (org_id, version_id, user_id, role, signed_at)
          values (${orgId}, ${versionId}, ${auth.userId}, 'lead', ${currentTime()})
          on conflict (version_id, user_id) do nothing`);
        // MV-01 Ablauf 1: Erst die festgehaltene Freigabe erzeugt Mandat-Vorschläge
        if (body.decision !== 'wiedervorlage') {
          await this.proposeMandates(scope, versionId, orgId, lead?.id ?? auth.userId);
          // WT-01 (K8-a, E-K8-8): jede Initiative und jeder Hebel mit Angaben wird eine Hypothese
          await createHypotheses(tx, {
            orgId,
            groupId: scope.group.id,
            versionId,
            year: ref.year,
            leadId: lead?.id ?? auth.userId,
            releasedAt: decidedAt,
          });
          // VG-01 (K8-d.1, E-K8-19): Vergaben mit Hypothese und Familie bereitet Reziproq vor
          await prepareSourcing(tx, {
            orgId,
            groupId: scope.group.id,
            versionId,
            createdBy: auth.userId,
          });
        }
      }
      return this.folderIn(auth, scope, versionId, ref.version);
    });
  }

  /**
   * MV-01 Ablauf 2 und 3 (E-K6-14): je Lieferant aus Teil 4 (Aussage „mandat“) ein Vorschlag gegen
   * das geltende Mandat; zuständig ist die verantwortliche Person (SRO) der Beziehung, sonst der Lead.
   */
  private async proposeMandates(scope: Scope, versionId: string, orgId: string, lead: string) {
    const { tx, group } = scope;
    const items = (
      await tx.execute<{ body: unknown }>(sql`
        select i.body from strategy_item i join strategy_part p on p.id = i.part_id
        where p.version_id = ${versionId} and i.kind = 'mandat'
          and i.state in ('gewaehlt', 'bestaetigt')
        order by i.position`)
    ).rows;
    if (items.length === 0) return;
    const relationships = (
      await tx.execute<{
        id: string;
        name: string;
        sro: string | null;
        mandate_id: string | null;
        goals: unknown;
        limits: unknown;
      }>(sql`
        select r.id, coalesce(side.display_name, o.name) as name,
          (select m.user_id from relationship_member m where m.relationship_id = r.id
            and m.org_id = ${orgId} and m.team_role = 'sro' order by m.user_id limit 1) as sro,
          md.id as mandate_id, md.goals, md.limits
        from relationship_material_group rg
        join relationship r on r.id = rg.relationship_id and r.status = 'active'
        join organization o on o.id = r.supplier_org_id
        join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
        left join mandate md on md.relationship_id = r.id and md.status = 'confirmed'
        where rg.material_group_id = ${group.id} and rg.is_primary`)
    ).rows;
    for (const row of items) {
      const body = strategyItemBodySchema.parse(row.body);
      const relationship = relationships.find((entry) => entry.name === body.title);
      if (!relationship || !body.points || body.points.length === 0) continue;
      const goals = z.array(mandateGoalSchema).safeParse(relationship.goals);
      const limits = z.array(mandateLimitSchema).safeParse(relationship.limits);
      const mandate =
        relationship.mandate_id && goals.success && limits.success
          ? { goals: goals.data, limits: limits.data }
          : null;
      const points = deriveMandateProposal(mandate, body.points, body.keeps ?? []);
      await tx.execute(sql`
        insert into mandate_proposal (relationship_id, mandate_id, strategy_version_id, points,
          owner_user_id, created_at)
        values (${relationship.id}, ${relationship.mandate_id}, ${versionId},
          ${JSON.stringify(points)}::jsonb, ${relationship.sro ?? lead}, ${currentTime()})
        on conflict on constraint mandate_proposal_once do nothing`);
    }
  }

  private async leadOf(scope: Scope) {
    const [lead] = (
      await scope.tx.execute<{ id: string; name: string }>(sql`
        select u.id, u.name from material_group g join app_user u on u.id = g.lead_user_id
        where g.id = ${scope.group.id}`)
    ).rows;
    return lead ?? null;
  }

  private async folderIn(
    auth: AuthContext,
    scope: Scope,
    versionId: string,
    version: number,
  ): Promise<StrategyFolder> {
    const { tx } = scope;
    const [row] = (
      await tx.execute<{
        status: StrategyFolder['view']['versions'][number]['status'];
        board: string | null;
        released_at: Date | string | null;
        released_by: string | null;
        release_note: string | null;
        conditions: unknown;
        resubmit_on: string | Date | null;
        presenter: string | null;
        year: number;
      }>(sql`
        select v.status, v.board, v.released_at, r.name as released_by, v.release_note,
          v.conditions, v.resubmit_on, c.name as presenter, v.year
        from strategy_version v
        left join app_user r on r.id = v.released_by
        left join app_user c on c.id = v.created_by
        where v.id = ${versionId}`)
    ).rows;
    if (!row) throw notFound();
    const lead = await this.leadOf(scope);
    const view = await this.load(auth, scope, version);
    const allConfirmed =
      view.parts.length === 4 && view.parts.every((part) => part.state === 'bestaetigt');
    const decided = !openStatuses.includes(row.status) || row.status === 'wiedervorlage';
    return strategyFolderSchema.parse({
      view,
      lead,
      presenter: row.presenter,
      allConfirmed,
      canRelease:
        openStatuses.includes(row.status) &&
        lead?.id === auth.userId &&
        can(auth, 'warengruppenstrategie.bearbeiten'),
      decision: decided
        ? {
            status: row.status,
            board: row.board,
            releasedAt: iso(row.released_at),
            releasedBy: row.released_by,
            note: row.release_note,
            conditions: Array.isArray(row.conditions) ? row.conditions.map(String) : [],
            resubmitOn: day(row.resubmit_on),
          }
        : null,
    });
  }

  private mayDecide(auth: AuthContext, scope: Scope) {
    return can(auth, 'warengruppenstrategie.bearbeiten') && scope.team;
  }

  private mayConfirm(auth: AuthContext, scope: Scope) {
    return can(auth, 'warengruppenstrategie.bearbeiten') && scope.leads;
  }

  private async load(auth: AuthContext, scope: Scope, wanted?: number): Promise<StrategyView> {
    const { tx, group } = scope;
    const versions = (
      await tx.execute<VersionRow>(sql`
        select id, year, version, status, previous_id, release_planned_on, released_at,
          continued_at, continued_note, created_at
        from strategy_version where material_group_id = ${group.id}
        order by year desc, version desc`)
    ).rows;
    const newestYear = versions[0]?.year;
    const ofYear = versions.filter((row) => row.year === newestYear);
    const chosen =
      wanted !== undefined
        ? ofYear.find((row) => row.version === wanted)
        : (ofYear.find((row) => openStatuses.includes(row.status)) ??
          ofYear.find((row) => row.status === 'freigegeben') ??
          ofYear[0]);
    if (wanted !== undefined && !chosen) throw notFound();
    const list = versions.map((row) => ({
      version: row.version,
      year: row.year,
      status: row.status,
    }));
    if (!chosen) {
      return strategyViewSchema.parse({
        group,
        version: null,
        versions: list,
        parts: [],
        questions: [],
        value: { lines: [], totals: [] },
        guide: [[], [], [], []],
        can: { decide: false, confirm: false, continue: false },
      });
    }
    const open = openStatuses.includes(chosen.status);
    const mayDecide = open && this.mayDecide(auth, scope);
    const mayConfirm = open && this.mayConfirm(auth, scope);
    const parts = await strategyPartsOf(tx, chosen.id);
    const confirmable = mayConfirm ? confirmableParts(parts) : [];
    const previous = chosen.previous_id
      ? versions.find((row) => row.id === chosen.previous_id)
      : undefined;
    const questions = (
      await tx.execute<{
        id: string;
        question: string;
        to_id: string;
        to_name: string;
        topic: string | null;
        item_body: unknown;
        answer: string | null;
        unknown: boolean;
        answered_at: Date | string | null;
        answered_by: string | null;
      }>(sql`
        select q.id, q.question, u.id as to_id, u.name as to_name, q.topic, i.body as item_body,
          q.answer, q.unknown, q.answered_at, b.name as answered_by
        from team_question q
        join app_user u on u.id = q.to_user_id
        left join app_user b on b.id = q.answered_by
        left join strategy_item i on i.id = q.item_id
        where q.version_id = ${chosen.id}
        order by q.asked_at, q.id`)
    ).rows;
    return strategyViewSchema.parse({
      group,
      version: {
        id: chosen.id,
        year: chosen.year,
        version: chosen.version,
        status: chosen.status,
        previous: previous
          ? { version: previous.version, createdAt: iso(previous.created_at) }
          : null,
        releasePlannedOn: day(chosen.release_planned_on),
        releasedAt: iso(chosen.released_at),
        partsDueOn: open ? strategyPartsDueOn(day(chosen.release_planned_on)) : null,
        continuedAt: iso(chosen.continued_at),
        continuedNote: chosen.continued_note,
        sources: distinctSources(parts.flatMap((part) => part.items)),
      },
      versions: list,
      parts: parts.map((part) => ({ ...part, confirmable: confirmable.includes(part.part) })),
      questions: questions.map((row) => {
        const title = strategyItemBodySchema.safeParse(row.item_body).data?.title;
        return {
          id: row.id,
          question: row.question,
          to: { id: row.to_id, name: row.to_name },
          topic: title ? `„${title}“` : row.topic,
          answer: row.answer,
          unknown: row.unknown,
          answeredAt: iso(row.answered_at),
          answeredBy: row.answered_by,
          canAnswer:
            open &&
            row.answered_at === null &&
            can(auth, 'warengruppenstrategie.bearbeiten') &&
            (row.to_id === auth.userId || scope.leads),
        };
      }),
      value: valueOfParts(parts),
      guide: await this.guide(tx),
      can: {
        decide: mayDecide,
        confirm: mayConfirm,
        continue:
          chosen.status === 'freigegeben' &&
          !ofYear.some((row) => openStatuses.includes(row.status)) &&
          this.mayConfirm(auth, scope),
      },
    });
  }

  /**
   * Leitfragen je Teil aus den Schritten der bisherigen Strategie (ST-01: Hilfe am Teil): die der
   * Organisation, sonst die Startdaten; allgemeine vor denen einer Sicht, höchstens acht je Teil.
   */
  private async guide(tx: TenantTransaction): Promise<string[][]> {
    const own = (
      await tx.execute<{ step: number; view: string | null; text: string }>(sql`
        select step, view, text from material_group_question order by step, position`)
    ).rows;
    const questions = own.length > 0 ? own : loadMaterialGroupDefaults().questions;
    return ([1, 2, 3, 4] as const).map((part) =>
      questions
        .filter((question) => strategyStepParts[question.step] === part)
        .sort((a, b) => Number(a.view !== null) - Number(b.view !== null))
        .slice(0, 8)
        .map((question) => question.text),
    );
  }
}

/** Teile einer Version mit ihren Aussagen */
export async function strategyPartsOf(
  tx: TenantTransaction,
  versionId: string,
): Promise<Omit<StrategyPart, 'confirmable'>[]> {
  const parts = (
    await tx.execute<{
      id: string;
      part: 1 | 2 | 3 | 4;
      state: StrategyPart['state'];
      confirmed_at: Date | string | null;
      confirmed_by: string | null;
    }>(sql`
      select p.id, p.part, p.state, p.confirmed_at, u.name as confirmed_by
      from strategy_part p left join app_user u on u.id = p.confirmed_by
      where p.version_id = ${versionId} order by p.part`)
  ).rows;
  const items = (
    await tx.execute<{
      id: string;
      part_id: string;
      kind: StrategyItem['kind'];
      code: string | null;
      body: unknown;
      origin: StrategyItem['origin'];
      state: StrategyItem['state'];
      sources: unknown;
      changed_since_previous: boolean;
      change_note: string | null;
    }>(sql`
      select i.id, i.part_id, i.kind, i.code, i.body, i.origin, i.state, i.sources,
        i.changed_since_previous, i.change_note
      from strategy_item i join strategy_part p on p.id = i.part_id
      where p.version_id = ${versionId}
      order by i.position, i.created_at, i.id`)
  ).rows;
  return parts.map((part) => ({
    id: part.id,
    part: part.part,
    state: part.state,
    confirmedAt: iso(part.confirmed_at),
    confirmedBy: part.confirmed_by,
    items: items
      .filter((item) => item.part_id === part.id)
      .map((item) => ({
        id: item.id,
        kind: item.kind,
        code: item.code,
        body: strategyItemBodySchema.parse(item.body),
        origin: item.origin,
        state: item.state,
        sources: z.array(strategySourceSchema).parse(item.sources),
        changedSincePrevious: item.changed_since_previous,
        changeNote: item.change_note,
      })),
  }));
}

/**
 * K6-c (T6-18): Wert der Strategie aus den übernommenen Initiativen mit Rechenweg; der Wertbericht
 * zählt auch Vorschläge mit (E-K8-24, `countsInReport`)
 */
export function valueOfParts(
  parts: Omit<StrategyPart, 'confirmable'>[],
  counts: (item: Pick<StrategyItem, 'state'>) => boolean = countsInStrategy,
) {
  const initiatives = parts
    .flatMap((part) => part.items)
    .filter(
      (item) =>
        item.kind === 'initiative' &&
        counts(item) &&
        item.body.basis !== undefined &&
        item.body.certainty !== undefined,
    );
  const value = strategyValueOf(
    initiatives.map((item) => ({
      title: item.body.title,
      valueType: item.body.valueType ?? 'ebit',
      certainty: item.body.certainty ?? 'niedrig',
      basis: item.body.basis as NonNullable<typeof item.body.basis>,
    })),
  );
  return {
    lines: value.lines.map((line, index) => ({
      itemId: initiatives[index]?.id as string,
      title: line.title,
      valueType: line.valueType,
      certainty: line.certainty,
      basis: line.basis,
      lowCents: line.lowCents,
      highCents: line.highCents,
      counted: line.counted,
    })),
    totals: value.totals,
  };
}

/**
 * Neue Version im Entwurf aus der geltenden (E-K6-1, E-K6-11): Aussagen gelten als übernommen, die
 * Teile sind neu zu bestätigen, Teil 1 ist dran. Übernommene Marktsignale ohne Version kommen mit
 * (E-K6-17). null, wenn schon ein Entwurf offen ist.
 */
export async function createDraftFrom(
  tx: TenantTransaction,
  groupId: string,
  valid: { id: string; org_id: string; year: number; version: number },
  createdBy: string | null,
  note: string | null,
): Promise<number | null> {
  const [open] = (
    await tx.execute<{ id: string }>(sql`
      select id from strategy_version where material_group_id = ${groupId}
        and year = ${valid.year} and status in ('entwurf', 'vorgelegt', 'wiedervorlage')`)
  ).rows;
  if (open) return null;
  const [next] = (
    await tx.execute<{ version: number }>(sql`
      select coalesce(max(version), 0) + 1 as version from strategy_version
      where material_group_id = ${groupId} and year = ${valid.year}`)
  ).rows;
  const number = next?.version ?? valid.version + 1;
  const [created] = (
    await tx.execute<{ id: string }>(sql`
      insert into strategy_version (org_id, material_group_id, year, version, status,
        previous_id, created_by, continued_at, continued_note)
      values (${valid.org_id}, ${groupId}, ${valid.year}, ${number}, 'entwurf', ${valid.id},
        ${createdBy}, ${note ? currentTime().toISOString() : null}, ${note})
      returning id`)
  ).rows;
  if (!created) throw new ConflictException({ statusCode: 409, code: 'nicht_angelegt' });
  await tx.execute(sql`
    insert into strategy_part (org_id, version_id, part, state)
    select ${valid.org_id}, ${created.id}, p.part,
      case when p.part = 1 then 'jetzt' else 'entwurf' end
    from strategy_part p where p.version_id = ${valid.id}`);
  await tx.execute(sql`
    insert into strategy_item (org_id, part_id, kind, code, position, body, origin, sources,
      state, changed_since_previous, initiative_id)
    select i.org_id, np.id, i.kind, i.code, i.position, i.body, i.origin, i.sources,
      'gewaehlt', false, i.initiative_id
    from strategy_item i
    join strategy_part op on op.id = i.part_id and op.version_id = ${valid.id}
    join strategy_part np on np.version_id = ${created.id} and np.part = op.part
    where i.state in ('gewaehlt', 'bestaetigt')`);
  await applyPendingSignals(tx, groupId, created.id);
  return number;
}
