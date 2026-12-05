import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  changePercentOf,
  type MarketEffect,
  type MarketProposal,
  type MarketSignalDecision,
  type MarketSignalItem,
  type MarketSignalView,
  type MarketTermInput,
  marketEffectOf,
  marketProposalsOf,
  marketSignalItemSchema,
  marketSignalViewSchema,
  type StrategySource,
  sortEffects,
} from '@reziproq/shared';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { workerEnabled } from '../agents/worker-levels.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { berlinDate, berlinTime } from '../today/berlin.js';
import {
  type AppliedSignal,
  applySignal,
  largestAward,
  nextThreatCode,
  openVersionOf,
} from './apply-signal.js';

// MS-01 (K6-e, E-K6-16 ff.): Marktsignale. Der Lauf `market.signal` prüft täglich um 06:00 je
// Warengruppe die Reihen gegen den Basismonat und bildet ein Signal je Beziehung ab (Wert-Engine in
// packages/shared/src/market-signals.ts). Nur in der Organisation des Käufers: Lieferanten
// erreichen nichts davon (T6-20). Ein Signal ändert keinen Plan, kein Mandat, keinen Deal (T6-MS1).

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const systemUser = 'system:marktsignale';
export const marketWorkerKey = 'market_signals';
/** Wie lange ein Signal in der Liste der Warengruppen steht */
const listDays = 60;

const months = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];
const number = (value: number) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(value);
const monthStart = (date: Date) => `${berlinDate(date).slice(0, 7)}-01`;
const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);

type ExposureRow = {
  source_id: string;
  material_group_id: string;
  cost_share_percent: string | number;
  base_period: string;
  threshold_percent: string | number;
  note: string;
  source_label: string;
  source_name: string;
  material: string;
};

type TermRow = {
  relationship_id: string;
  supplier: string;
  kind: MarketTermInput['kind'];
  base_period: string | null;
  threshold_percent: string | number | null;
  starts_on: string | null;
  fixed_until: string | null;
  volume_cents: string | number | null;
  note: string | null;
  source_label: string;
};

type SignalRow = {
  id: string;
  org_id: string;
  kind: MarketSignalView['kind'];
  title: string;
  detail: string | null;
  state: MarketSignalView['state'];
  change_percent: string | number | null;
  detected_at: Date | string;
  sentence: string | null;
  sources: StrategySource[];
  effects: MarketEffect[];
  proposals: MarketProposal[];
  decided_by_name: string | null;
  decided_at: Date | string | null;
  decline_reason: string | null;
  applied_version: number | null;
  group_id: string;
  group_name: string;
  source_name: string | null;
  material: string | null;
  license: 'frei' | 'eigene' | 'lizenzpflichtig' | null;
  schedule: string | null;
  owner_name: string | null;
  cost_share_percent: string | number | null;
};

const asNumber = (value: string | number | null) => (value === null ? null : Number(value));

@Injectable()
export class MarketSignalsService {
  private readonly logger = new Logger(MarketSignalsService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(AccountStore) private readonly accounts: AccountStore,
  ) {}

  /** Lauf `market.signal` über alle Käufer (Betrieb) oder die genannten (Regie, Tests) */
  async runDaily(organizationIds?: string[]): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let created = 0;
    for (const orgId of organizations) {
      try {
        created += await inOrgClock(this.accounts, orgId, () =>
          this.tenant.run({ userId: systemUser, organizationId: orgId }, async (tx) =>
            (await workerEnabled(tx, orgId, marketWorkerKey))
              ? this.detect(tx, orgId, lastMorningRun(currentTime()))
              : 0,
          ),
        );
      } catch (error) {
        this.logger.warn(
          `Marktsignale ${orgId}: ${error instanceof Error ? error.message : 'Fehler'}`,
        );
      }
    }
    return created;
  }

  /**
   * Je Warengruppe und Quelle: letzter Monatswert gegen den Basismonat; ab der Schwelle ein Signal
   * je Quelle, Warengruppe und Monat. Lizenzpflichtige Quellen ohne Lizenz bleiben aus (T6-MS2).
   */
  async detect(tx: TenantTransaction, orgId: string, at: Date): Promise<number> {
    const exposures = (
      await tx.execute<ExposureRow>(sql`
        select e.source_id, e.material_group_id, e.cost_share_percent,
          e.base_period::text as base_period, e.threshold_percent, e.note, e.source_label,
          s.name as source_name, s.material
        from market_exposure e
        join market_source s on s.id = e.source_id
        where e.org_id = ${orgId} and (s.license <> 'lizenzpflichtig' or s.licensed)
        order by s.name`)
    ).rows;
    let created = 0;
    for (const exposure of exposures) {
      const points = (
        await tx.execute<{ period: string; value: string | number }>(sql`
          select period::text as period, value from market_series_point
          where source_id = ${exposure.source_id} and period <= ${monthStart(at)}
          order by period`)
      ).rows;
      const valueAt = (period: string) => {
        const point = points.find((entry) => entry.period === period);
        return point ? Number(point.value) : null;
      };
      const base = valueAt(exposure.base_period);
      const latest = points.at(-1);
      if (base === null || !latest || latest.period <= exposure.base_period) continue;
      const change = changePercentOf(base, Number(latest.value));
      const threshold = Number(exposure.threshold_percent);
      if (Math.abs(change) < threshold) continue;
      const share = Number(exposure.cost_share_percent);
      const terms = (
        await tx.execute<TermRow>(sql`
          select t.relationship_id, coalesce(side.display_name, o.name) as supplier, t.kind,
            t.base_period::text as base_period, t.threshold_percent,
            t.starts_on::text as starts_on, t.fixed_until::text as fixed_until, t.volume_cents,
            t.note, t.source_label
          from market_term t
          join relationship r on r.id = t.relationship_id and r.status = 'active'
          join relationship_material_group rg on rg.relationship_id = r.id
            and rg.material_group_id = ${exposure.material_group_id} and rg.is_primary
          join organization o on o.id = r.supplier_org_id
          join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
          where t.source_id = ${exposure.source_id} and t.org_id = ${orgId}`)
      ).rows;
      const detectedOn = berlinDate(at);
      const effects = sortEffects(
        terms.map((term) => {
          const termBase = term.base_period ? valueAt(term.base_period) : null;
          return marketEffectOf(
            {
              relationshipId: term.relationship_id,
              supplier: term.supplier,
              kind: term.kind,
              basePeriod: term.base_period,
              thresholdPercent: asNumber(term.threshold_percent),
              startsOn: term.starts_on,
              fixedUntil: term.fixed_until,
              volumeCents: asNumber(term.volume_cents),
              note: term.note,
              sourceLabel: term.source_label,
            },
            {
              costSharePercent: share,
              changePercent:
                termBase === null ? change : changePercentOf(termBase, Number(latest.value)),
              detectedOn,
            },
          );
        }),
      );
      const proposals = marketProposalsOf(effects, {
        basePeriod: exposure.base_period,
        thresholdPercent: threshold,
      });
      const rising = change > 0;
      const monthName = months[Number(exposure.base_period.slice(5, 7)) - 1] ?? '';
      const title = `${exposure.material} ${rising ? '+' : '−'}${number(Math.abs(change))} % seit ${monthName}`;
      const pressure = Math.round((share * Math.abs(change)) / 10) / 10;
      const sentence = `${exposure.note}. ${rising ? 'Plus' : 'Minus'} ${number(Math.abs(change))} % heißen etwa ${number(pressure)} % ${rising ? 'Preisdruck' : 'Preissenkung'}.`;
      const sources: StrategySource[] = [
        { label: exposure.source_name, kind: 'oeffentlich' },
        { label: exposure.source_label, kind: 'daten' },
        ...(terms.length > 0 ? [{ label: 'Verträge', kind: 'daten' as const }] : []),
      ];
      const inserted = await tx.execute(sql`
        insert into market_signal (org_id, source_id, material_group_id, kind, title,
          change_percent, base_period, period, detected_at, sentence, sources, effects, proposals)
        values (${orgId}, ${exposure.source_id}, ${exposure.material_group_id}, 'rohstoff',
          ${title}, ${change}, ${exposure.base_period}, ${latest.period}, ${at.toISOString()},
          ${sentence}, ${JSON.stringify(sources)}::jsonb, ${JSON.stringify(effects)}::jsonb,
          ${JSON.stringify(proposals)}::jsonb)
        on conflict (source_id, material_group_id, period) do nothing`);
      created += inserted.rowCount ?? 0;
    }
    return created;
  }

  private run<T>(auth: AuthContext, work: (tx: TenantTransaction, orgId: string) => Promise<T>) {
    const organization = auth.organization;
    // T6-20: Für Lieferanten gibt es keine Marktsignale
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) throw notFound();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, (tx) =>
      work(tx, organization.id),
    );
  }

  view(auth: AuthContext, id: string): Promise<MarketSignalView> {
    return this.run(auth, (tx) => this.load(auth, tx, id));
  }

  /** „Vorschläge übernehmen“ oder „Verwerfen“ mit Grund (market.accept_proposals, nur Mensch) */
  decide(auth: AuthContext, id: string, body: MarketSignalDecision): Promise<MarketSignalView> {
    return this.run(auth, async (tx) => {
      const signal = await this.row(tx, id);
      if (!(await this.mayDecide(auth, tx, signal.group_id))) throw forbidden();
      if (signal.state !== 'neu' || signal.proposals.length === 0) {
        throw new ConflictException({ statusCode: 409, code: 'schon_entschieden' });
      }
      const now = currentTime();
      if (body.decision === 'verwerfen') {
        await tx.execute(sql`
          update market_signal set state = 'verworfen', decline_reason = ${body.reason ?? ''},
            decided_by = ${auth.userId}, decided_at = ${now.toISOString()}
          where id = ${id}`);
        return this.load(auth, tx, id);
      }
      await tx.execute(sql`
        update market_signal set state = 'uebernommen', decided_by = ${auth.userId},
          decided_at = ${now.toISOString()}
        where id = ${id}`);
      const open = await openVersionOf(tx, signal.group_id);
      if (open) {
        // Kürzel und Vergabe festhalten, damit das Blatt nach der Übernahme dasselbe zeigt
        const proposals = await this.withTargets(tx, signal.proposals, open.id, signal.group_name);
        await tx.execute(sql`
          update market_signal set proposals = ${JSON.stringify(proposals)}::jsonb where id = ${id}`);
        const applied: AppliedSignal = {
          id,
          org_id: signal.org_id,
          title: signal.title,
          material: signal.material,
          change_percent: signal.change_percent,
          proposals,
          sources: signal.sources,
        };
        await applySignal(tx, applied, open.id);
      }
      return this.load(auth, tx, id);
    });
  }

  /** Signale für die Liste der Warengruppen (alle Warengruppen) oder eine Warengruppe (nur neue) */
  async items(tx: TenantTransaction, filter: { groupId?: string }): Promise<MarketSignalItem[]> {
    const since = new Date(currentTime().getTime() - listDays * 86_400_000);
    const rows = (
      await tx.execute<{
        id: string;
        group_id: string;
        group_name: string;
        title: string;
        detail: string | null;
        state: MarketSignalItem['state'];
        effects: MarketEffect[];
        proposals: MarketProposal[];
        detected_at: Date | string;
      }>(sql`
        select m.id, m.material_group_id as group_id, g.name as group_name, m.title, m.detail,
          m.state, m.effects, m.proposals, m.detected_at
        from market_signal m join material_group g on g.id = m.material_group_id
        where m.state <> 'verworfen' and m.detected_at >= ${since.toISOString()}
          ${filter.groupId ? sql`and m.material_group_id = ${filter.groupId} and m.state = 'neu'` : sql``}
        order by m.detected_at desc limit 5`)
    ).rows;
    return rows.map((row) =>
      marketSignalItemSchema.parse({
        id: row.id,
        groupId: row.group_id,
        groupName: row.group_name,
        title: row.title,
        detail: row.detail,
        affected: row.effects
          .filter((effect) => effect.status === 'klausel' || effect.status === 'risiko')
          .map((effect) => effect.supplier),
        state: row.state,
        open: row.state === 'neu' && row.proposals.length > 0,
        detectedAt: iso(row.detected_at),
      }),
    );
  }

  private async row(tx: TenantTransaction, id: string): Promise<SignalRow> {
    const [row] = (
      await tx.execute<SignalRow>(sql`
        select m.id, m.org_id, m.kind, m.title, m.detail, m.state, m.change_percent, m.detected_at,
          m.sentence, m.sources, m.effects, m.proposals, decider.name as decided_by_name,
          m.decided_at, m.decline_reason, applied.version as applied_version,
          g.id as group_id, g.name as group_name, s.name as source_name, s.material, s.license,
          s.schedule, owner.name as owner_name,
          (select e.cost_share_percent from market_exposure e
            where e.source_id = m.source_id and e.material_group_id = m.material_group_id
            order by e.base_period desc limit 1) as cost_share_percent
        from market_signal m
        join material_group g on g.id = m.material_group_id
        left join market_source s on s.id = m.source_id
        left join app_user owner on owner.id = s.owner_user_id
        left join app_user decider on decider.id = m.decided_by
        left join strategy_version applied on applied.id = m.applied_version_id
        where m.id = ${id}`)
    ).rows;
    if (!row) throw notFound();
    return row;
  }

  /** Team der Warengruppe mit Recht, Strategien zu bearbeiten (wie Vorschläge, E-K6-8) */
  private async mayDecide(auth: AuthContext, tx: TenantTransaction, groupId: string) {
    if (!can(auth, 'warengruppenstrategie.bearbeiten')) return false;
    const [row] = (
      await tx.execute<{ team: boolean }>(sql`
        select (coalesce(g.lead_user_id = ${auth.userId}, false)
          or coalesce(g.commodity_manager_user_id = ${auth.userId}, false)
          or exists (select 1 from material_group_member m
            where m.material_group_id = g.id and m.user_id = ${auth.userId})) as team
        from material_group g where g.id = ${groupId}`)
    ).rows;
    return row?.team ?? false;
  }

  /** Kürzel des Risikos und Vergabe der Klausel in der Version im Entwurf */
  private async withTargets(
    tx: TenantTransaction,
    proposals: MarketProposal[],
    versionId: string,
    groupName: string,
  ): Promise<MarketProposal[]> {
    const code = await nextThreatCode(tx, versionId);
    const award = await largestAward(tx, versionId);
    const awardName = award?.title ? shortAward(award.title, groupName) : null;
    return proposals.map((proposal) =>
      proposal.kind === 'teil3'
        ? { ...proposal, code: proposal.code ?? code }
        : proposal.kind === 'teil4'
          ? { ...proposal, award: proposal.award ?? awardName }
          : proposal,
    );
  }

  private async load(auth: AuthContext, tx: TenantTransaction, id: string) {
    const row = await this.row(tx, id);
    const open = await openVersionOf(tx, row.group_id);
    const proposals =
      row.state === 'neu' && open
        ? await this.withTargets(tx, row.proposals, open.id, row.group_name)
        : row.proposals;
    return marketSignalViewSchema.parse({
      id: row.id,
      kind: row.kind,
      title: row.title,
      detail: row.detail,
      state: row.state,
      material: row.material,
      changePercent: asNumber(row.change_percent),
      costSharePercent: asNumber(row.cost_share_percent),
      detectedAt: iso(row.detected_at),
      group: { id: row.group_id, name: row.group_name },
      source:
        row.source_name && row.license
          ? {
              name: row.source_name,
              license: row.license,
              schedule: row.schedule ?? '',
              owner: row.owner_name,
            }
          : null,
      sentence: row.sentence,
      sources: row.sources,
      effects: row.effects,
      proposals: proposals.map((proposal) => ({
        ...proposal,
        code: proposal.code ?? null,
        award: proposal.award ?? null,
      })),
      openVersion: open?.version ?? null,
      appliedVersion: row.applied_version,
      decidedBy: row.decided_by_name,
      decidedAt: iso(row.decided_at),
      declineReason: row.decline_reason,
      canDecide:
        row.state === 'neu' &&
        row.proposals.length > 0 &&
        (await this.mayDecide(auth, tx, row.group_id)),
    });
  }
}

/** „Mehrlagen-Leiterplatten“ in der Warengruppe Leiterplatten heißt „Mehrlagen“ */
export function shortAward(title: string, groupName: string) {
  const suffix = `-${groupName}`;
  return title.endsWith(suffix) ? title.slice(0, -suffix.length) : title;
}

/** Der letzte 06:00-Lauf in Berlin bis at (Signale tragen die Zeit des Laufs, MS-01 Ablauf 1) */
export function lastMorningRun(at: Date): Date {
  const date = berlinDate(at);
  const today = berlinTime(date, 6);
  if (today <= at) return today;
  const previous = new Date(`${date}T12:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return berlinTime(previous.toISOString().slice(0, 10), 6);
}
