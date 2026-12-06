import { Inject, Injectable, Logger } from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type AssumptionObservation,
  type AssumptionRule,
  type AssumptionState,
  assumptionRuleSchema,
  assumptionStateOf,
  certaintyAfter,
  certaintyCap,
  goalWatchOf,
  type HypothesisCertainty,
  type HypothesisState,
  hypothesisStateOf,
  raiseProposalOf,
  strategyItemBodySchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { workerEnabled } from '../agents/worker-levels.js';
import { berlinDate } from '../today/berlin.js';
import { recordDone } from '../today/erledigt.js';
import { ReviewPackService } from './review-pack.service.js';
import { SharesService } from './shares.service.js';

// WT-01 Ablauf (K8-a.2, E-K8-9, E-K8-11): Täglich um 06:00 prüft `hypothesis.check_assumptions` alle
// Annahmen der geltenden Strategien und setzt den Stand mit Beleg; eine verletzte Annahme senkt die
// Sicherheit, die Hypothese wird gefährdet, Lead der Warengruppe und verantwortliche Person bekommen
// das Fokus-Thema (über `HypothesesService.dueItems`) und den Eintrag in Erledigt. Anheben schlägt
// der Lauf nur vor (T8-WT1). Im selben Lauf rechnet `goal.watch` die Zielwächter neu.

export const hypothesisWorkerKey = 'hypothesis_check';
const systemUser = 'system:hypothesen';

type HypothesisRow = {
  id: string;
  org_id: string;
  material_group_id: string;
  version_id: string;
  code: string;
  claim: string;
  certainty: HypothesisCertainty;
  state: HypothesisState;
  maturity: number;
  owner_user_id: string | null;
  lead_user_id: string | null;
  links: unknown;
  effects: unknown;
  created_at: Date | string;
};

type AssumptionRow = {
  id: string;
  hypothesis_id: string;
  code: string;
  text: string;
  rule: unknown;
  due_on: string;
  previous: AssumptionState | null;
};

const linksSchema = z.object({ goals: z.array(z.uuid()).default([]) });
const germanDay = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** Beleg einer Prüfung: was Reziproq gesehen hat, mit Quelle */
export type AssumptionEvidence = {
  source: string;
  reason: string;
  observed: AssumptionObservation | null;
  /** Mail, aus der eine Verschiebung kam */
  mail?: { subject: string; from: string; sentOn: string };
};

@Injectable()
export class HypothesisCheckService {
  private readonly logger = new Logger(HypothesisCheckService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(AccountStore) private readonly accounts: AccountStore,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(SharesService) private readonly shares: SharesService,
    @Inject(ReviewPackService) private readonly reviews: ReviewPackService,
  ) {}

  async runDaily(organizationIds?: string[]): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let checked = 0;
    for (const orgId of organizations) {
      try {
        checked += await inOrgClock(this.accounts, orgId, () =>
          this.tenant.run({ userId: systemUser, organizationId: orgId }, async (tx) => {
            if (!(await workerEnabled(tx, orgId, hypothesisWorkerKey))) return 0;
            const checked = await this.check(tx, orgId, currentTime());
            // RV-01 (K8-f, E-K8-7): Review-Vorlage 10 Arbeitstage vor dem Review
            await this.reviews.draftDue(tx, orgId, berlinDate(currentTime()));
            return checked;
          }),
        );
      } catch (error) {
        this.logger.warn(
          `Hypothesen ${orgId}: ${error instanceof Error ? error.message : 'Fehler'}`,
        );
      }
    }
    return checked;
  }

  /** Eine Beobachtung je Quelle (E-K8-9); andere Quellen wirken nur über die Frist */
  private async observe(
    tx: TenantTransaction,
    orgId: string,
    rule: AssumptionRule,
    hypothesis: HypothesisRow,
    today: string,
  ): Promise<{ observation: AssumptionObservation | null; mail?: AssumptionEvidence['mail'] }> {
    const subject = rule.subject ?? '';
    if (rule.source === 'termin' && rule.relationshipId && subject) {
      const [meeting] = (
        await tx.execute<{ title: string; starts_at: Date | string; status: string }>(sql`
          select m.title, m.starts_at, m.status from meeting m
          where m.relationship_id = ${rule.relationshipId} and m.status <> 'cancelled'
            and m.title ilike ${`%${subject}%`}
          order by m.starts_at desc limit 1`)
      ).rows;
      if (!meeting) return { observation: null };
      const [mail] = (
        await tx.execute<{ subject: string; from_name: string | null; sent_at: Date | string }>(sql`
          select f.subject, f.from_name, f.sent_at from filed_mail f
          where f.relationship_id = ${rule.relationshipId}
            and (f.subject ilike ${`%${subject}%`} or f.body_text ilike ${`%${subject}%`})
            and f.sent_at <= ${currentTime()}
          order by f.sent_at desc limit 1`)
      ).rows;
      const on = berlinDate(new Date(meeting.starts_at));
      return {
        observation: {
          kind: 'termin',
          on,
          held: meeting.status === 'held' || meeting.status === 'closed',
          title: meeting.title,
        },
        ...(mail
          ? {
              mail: {
                subject: mail.subject,
                from: mail.from_name ?? '',
                sentOn: berlinDate(new Date(mail.sent_at)),
              },
            }
          : {}),
      };
    }
    if ((rule.source === 'kennzahl' || rule.source === 'wareneingang') && subject) {
      const [reading] = (
        await tx.execute<{ value: string | number; count: number | null; measured_on: string }>(sql`
          select value, count, measured_on::text as measured_on from kpi_reading
          where org_id = ${orgId} and key = ${subject} and measured_on <= ${today}
            and (${rule.relationshipId ?? null}::uuid is null
              or relationship_id = ${rule.relationshipId ?? null}::uuid)
            and (material_group_id is null or material_group_id = ${hypothesis.material_group_id})
          order by measured_on desc, created_at desc limit 1`)
      ).rows;
      return {
        observation: reading
          ? {
              kind: 'kennzahl',
              value: Number(reading.value),
              count: reading.count,
              on: reading.measured_on,
            }
          : null,
      };
    }
    if (rule.source === 'zusage' && rule.relationshipId && subject) {
      const [commitment] = (
        await tx.execute<{ title: string; status: string; done_at: Date | string | null }>(sql`
          select c.title, c.status, c.done_at from commitment c
          where c.relationship_id = ${rule.relationshipId} and c.title ilike ${`%${subject}%`}
            and c.status <> 'replaced'
          order by c.created_at desc, c.id desc limit 1`)
      ).rows;
      if (!commitment) return { observation: null };
      // Die Frist der Annahme zählt, nicht die der Zusage: offen bleibt offen bis dahin
      const status =
        commitment.status === 'kept'
          ? 'gehalten'
          : commitment.status === 'missed' || commitment.status === 'withdrawn'
            ? 'gebrochen'
            : 'offen';
      return {
        observation: {
          kind: 'zusage',
          status,
          title: commitment.title,
          on: commitment.done_at ? berlinDate(new Date(commitment.done_at)) : null,
        },
      };
    }
    if (rule.source === 'initiative') {
      return { observation: { kind: 'initiative', level: hypothesis.maturity } };
    }
    // WZ-01 (K8-b.3, E-K8-13): Die beantwortete Roadmap-Anfrage ist der Lieferantenplan der Beziehung
    if (rule.source === 'lieferantenplan' && rule.relationshipId) {
      const [roadmap] = (
        await tx.execute<{ title: string; answered_at: Date | string }>(sql`
          select title, answered_at from roadmap_request
          where relationship_id = ${rule.relationshipId} and status = 'beantwortet'
            and answered_at <= ${currentTime()}
          order by answered_at desc limit 1`)
      ).rows;
      if (roadmap) {
        return {
          observation: {
            kind: 'zusage',
            status: 'gehalten',
            title: roadmap.title,
            on: berlinDate(new Date(roadmap.answered_at)),
          },
        };
      }
    }
    return { observation: null };
  }

  /** Ein Lauf für eine Organisation; gibt die Zahl geprüfter Annahmen zurück */
  async check(tx: TenantTransaction, orgId: string, at: Date): Promise<number> {
    const today = berlinDate(at);
    const hypotheses = (
      await tx.execute<HypothesisRow>(sql`
        select h.id, h.org_id, h.material_group_id, h.version_id, h.code, h.claim, h.certainty,
          h.state, h.maturity, h.owner_user_id, g.lead_user_id, h.links, h.effects, h.created_at
        from hypothesis h
        join strategy_version v on v.id = h.version_id and v.status = 'freigegeben'
        join material_group g on g.id = h.material_group_id
        where h.org_id = ${orgId} and h.state <> 'verworfen'
        order by h.material_group_id, h.code`)
    ).rows;
    if (hypotheses.length === 0) return 0;
    const [run] = (await tx.execute<{ id: string }>(sql`select uuidv7() as id`)).rows;
    const runId = run?.id ?? null;
    let checked = 0;
    const results = new Map<string, { state: HypothesisState; acting: boolean }>();
    for (const hypothesis of hypotheses) {
      const assumptions = (
        await tx.execute<AssumptionRow>(sql`
          select a.id, a.hypothesis_id, a.code, a.text, a.rule, a.due_on::text as due_on,
            (select c.state from assumption_check c where c.assumption_id = a.id
              order by c.checked_at desc, c.id desc limit 1) as previous
          from assumption a where a.hypothesis_id = ${hypothesis.id}
          order by a.code`)
      ).rows;
      const since = berlinDate(new Date(hypothesis.created_at));
      const standings: { state: AssumptionState; dueOn: string; since: string }[] = [];
      const violated: { row: AssumptionRow; evidence: AssumptionEvidence }[] = [];
      let newEvidence = false;
      for (const assumption of assumptions) {
        const rule = assumptionRuleSchema.safeParse(assumption.rule).data;
        if (!rule) continue;
        const { observation, mail } = await this.observe(tx, orgId, rule, hypothesis, today);
        const verdict = assumptionStateOf(rule, assumption.due_on, observation, today);
        const evidence: AssumptionEvidence = {
          source: rule.label,
          reason: verdict.reason,
          observed: observation,
          ...(mail ? { mail } : {}),
        };
        await tx.execute(sql`
          insert into assumption_check (org_id, assumption_id, run_id, checked_at, state, evidence)
          values (${orgId}, ${assumption.id}, ${runId}, ${at}, ${verdict.state},
            ${JSON.stringify(evidence)}::jsonb)`);
        checked += 1;
        standings.push({ state: verdict.state, dueOn: assumption.due_on, since });
        if (verdict.state === 'verletzt' && assumption.previous !== 'verletzt') {
          violated.push({ row: assumption, evidence });
        }
        if (verdict.state === 'im_plan' && assumption.previous !== 'im_plan') newEvidence = true;
      }
      const certainty = certaintyAfter(hypothesis.certainty, certaintyCap(standings, today));
      if (certainty !== hypothesis.certainty) {
        const first = violated[0]?.row;
        const reason = first
          ? `Annahme ${first.code} verletzt`
          : 'zwei Annahmen offen nach der halben Frist';
        await tx.execute(sql`
          update hypothesis set certainty = ${certainty} where id = ${hypothesis.id}`);
        await tx.execute(sql`
          insert into certainty_change (org_id, hypothesis_id, from_level, to_level, reason,
            status, by_run_id, changed_at)
          values (${orgId}, ${hypothesis.id}, ${hypothesis.certainty}, ${certainty}, ${reason},
            'wirksam', ${runId}, ${at})`);
      }
      const state = hypothesisStateOf({
        certainty,
        states: standings.map((entry) => entry.state),
      });
      if (state !== hypothesis.state) {
        await tx.execute(sql`update hypothesis set state = ${state} where id = ${hypothesis.id}`);
      }
      results.set(hypothesis.id, {
        state,
        acting: hypothesis.maturity >= 3 || standings.some((entry) => entry.state === 'im_plan'),
      });
      // T8-WT1: Anheben nur als Vorschlag; wirksam erst mit Bestätigung der verantwortlichen Person
      const raise = raiseProposalOf(certainty, standings, newEvidence);
      if (raise) {
        await tx.execute(sql`
          insert into certainty_change (org_id, hypothesis_id, from_level, to_level, reason,
            status, by_run_id, changed_at)
          select ${orgId}, ${hypothesis.id}, ${certainty}, ${raise},
            'alle Annahmen im Plan, neuer Beleg', 'vorgeschlagen', ${runId}, ${at}
          where not exists (select 1 from certainty_change c
            where c.hypothesis_id = ${hypothesis.id} and c.status = 'vorgeschlagen')`);
      }
      // SZ-01 (K8-c.2, E-K8-15): Berührt die gefährdete Hypothese Versorgung oder Einzelquelle,
      // legt `share.prepare` die Mappe „Anteile anpassen“ an
      if (
        state === 'gefaehrdet' &&
        violated.length > 0 &&
        (Array.isArray(hypothesis.effects) ? hypothesis.effects : []).some(
          (effect) =>
            typeof effect === 'object' &&
            effect !== null &&
            'kind' in effect &&
            (effect.kind === 'versorgung' || effect.kind === 'einzelquelle'),
        )
      ) {
        await this.shares.prepare(tx, orgId, hypothesis.material_group_id, hypothesis.id, at);
      }
      // Erledigt mit Beleg für Lead und verantwortliche Person, je neu verletzte Annahme
      for (const { row, evidence } of violated) {
        const people = [
          ...new Set([hypothesis.lead_user_id, hypothesis.owner_user_id].filter(Boolean)),
        ] as string[];
        for (const userId of people) {
          await recordDone(tx, {
            orgId,
            userId,
            workerKey: hypothesisWorkerKey,
            relationshipId: null,
            contextType: 'hypothesis',
            contextId: hypothesis.id,
            undo: {
              kind: 'hypothesis_check',
              hypothesisId: hypothesis.id,
              groupId: hypothesis.material_group_id,
              code: hypothesis.code,
              claim: hypothesis.claim,
              assumption: { code: row.code, text: row.text },
              from: hypothesis.certainty,
              to: certainty,
              evidence: evidenceText(evidence),
            },
          });
        }
      }
    }
    await this.watchGoals(tx, orgId, at, hypotheses, results);
    return checked;
  }

  /** `goal.watch` (E-K8-11): je Ziel mit Kennzahl der geltenden Versionen */
  private async watchGoals(
    tx: TenantTransaction,
    orgId: string,
    at: Date,
    hypotheses: HypothesisRow[],
    results: Map<string, { state: HypothesisState; acting: boolean }>,
  ) {
    const today = berlinDate(at);
    const versions = [...new Set(hypotheses.map((row) => row.version_id))];
    for (const versionId of versions) {
      const [version] = (
        await tx.execute<{ released_at: Date | string | null; year: number; group: string }>(sql`
          select released_at, year, material_group_id as group from strategy_version
          where id = ${versionId}`)
      ).rows;
      if (!version) continue;
      const goals = (
        await tx.execute<{ id: string; body: unknown }>(sql`
          select i.id, i.body from strategy_item i join strategy_part p on p.id = i.part_id
          where p.version_id = ${versionId} and i.kind = 'ziel'
            and i.state in ('gewaehlt', 'bestaetigt')`)
      ).rows;
      // E-K8-11: Der Pfad beginnt am 1. Januar des Strategiejahres, bei späterer Freigabe an ihrem Tag
      const yearStart = `${version.year}-01-01`;
      const released = version.released_at ? berlinDate(new Date(version.released_at)) : yearStart;
      // ISO-Tage als Text: der spätere der beiden
      const startOn = [released, yearStart].sort().at(-1) ?? yearStart;
      for (const goal of goals) {
        const body = strategyItemBodySchema.safeParse(goal.body).data;
        if (!body?.watch || body.deferredReason) continue;
        const [reading] = (
          await tx.execute<{ value: string | number }>(sql`
            select value from kpi_reading
            where org_id = ${orgId} and key = ${body.watch.kpi} and measured_on <= ${today}
              and (material_group_id is null or material_group_id = ${version.group})
              -- Ein Ziel misst über alle Lieferanten; Werte je Lieferant zählen hier nicht (K8-f)
              and relationship_id is null
            order by measured_on desc, created_at desc limit 1`)
        ).rows;
        const linked = hypotheses
          .filter(
            (row) =>
              row.version_id === versionId &&
              (linksSchema.safeParse(row.links).data?.goals ?? []).includes(goal.id),
          )
          .flatMap((row) => results.get(row.id) ?? []);
        const result = goalWatchOf({
          start: body.watch.start,
          target: body.watch.target,
          startOn,
          targetOn: `${version.year}-12-31`,
          ...(body.watch.accumulates ? { accumulates: true } : {}),
          actual: reading ? Number(reading.value) : null,
          today,
          linked,
        });
        await tx.execute(sql`
          insert into goal_watch (org_id, version_id, item_id, checked_at, actual, planned, state,
            reason)
          values (${orgId}, ${versionId}, ${goal.id}, ${at},
            ${reading ? Number(reading.value) : null}, ${result.planned}, ${result.state},
            ${result.reason})`);
      }
    }
  }
}

/** Beleg in einem Satz, z. B. „Mail Moldau PCB vom 15.01.2027: Erstmusterprüfung jetzt 31.05.2027“ */
export function evidenceText(evidence: AssumptionEvidence): string {
  const observed = evidence.observed;
  const prefix = evidence.mail
    ? `Mail ${evidence.mail.from ? `${evidence.mail.from} ` : ''}vom ${germanDay(evidence.mail.sentOn)}: `
    : `${evidence.source}: `;
  if (!observed) return `${evidence.source}: kein Beleg bis zur Frist`;
  switch (observed.kind) {
    case 'termin':
      return `${prefix}${observed.title} am ${germanDay(observed.on)}`;
    case 'kennzahl':
      return `${prefix}${String(observed.value).replace('.', ',')}${observed.count ? ` aus ${observed.count} Messungen` : ''}`;
    case 'zusage':
      return `${prefix}Zusage „${observed.title}“ ${observed.status}`;
    case 'initiative':
      return `${prefix}Reifegrad R${observed.level}`;
  }
}
