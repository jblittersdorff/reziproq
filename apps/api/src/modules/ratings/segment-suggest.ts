import { Inject, Injectable, Logger } from '@nestjs/common';
import { currentTime, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  calculateSegment,
  pointsOf,
  proposalCriteria,
  proposalMinCommitments,
  proposalSpendChange,
  quotaStep,
  type SegmentProposalContent,
  scaleOf,
  spendChange,
  workerByKey,
} from '@reziproq/shared';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { workerEnabled, workerLevelFor } from '../agents/worker-levels.js';
import { berlinDate } from '../today/berlin.js';
import { workerVersion } from '../today/erledigt.js';
import { modelOf } from './segment-mappe.js';

// BZ-01, MA-01 (K2-e.4b, E-K2-23, E-K2-24): Aufgabe „Segment vorschlagen“, nur auf Stufe
// Vorschlagen. Vierteljährlich rechnet der Code je Lieferant mit Segment die Werte neu (G-6):
// Qualität aus der Zusagequote des Lieferanten in 12 Monaten (ab 8 fälligen Zusagen), Wertbeitrag
// eine Stufe höher oder tiefer bei ±25 % Spend zum Vorjahr, die übrigen Werte aus der letzten
// Entscheidung. Ergibt das Segmentmodell ein anderes Segment, entsteht ein Entwurf
// `segment_proposal` der verantwortlichen Person (SRO). Angenommen wird er in der Segment-Mappe,
// nur mit Token. Ein Modell formuliert hier nichts.

const workerKey = 'segment_suggest';
const systemUser = 'system:segment-suggest';

/** Gründe des Vorschlags als Aussagen mit Quelle (KI-03) */
export interface ProposalClaim {
  key: string;
  text: string;
  source: { objectType: string; objectId: string; title: string };
}

/**
 * Vorschlag für eine Beziehung oder null. Kein Vorschlag, solange eine laufende Runde für sie offen
 * ist (Aufträge offen oder Bewertungen nach der letzten Entscheidung), ohne Entscheidung oder wenn
 * die Daten dasselbe Segment ergeben.
 */
export async function proposalFor(
  tx: TenantTransaction,
  orgId: string,
  relationshipId: string,
): Promise<{ content: SegmentProposalContent; claims: ProposalClaim[] } | null> {
  const [decision] = (
    await tx.execute<{
      id: string;
      ist_impact_level: number;
      ist_quality_level: number;
      consolidated: Record<string, number> | null;
      decided_at: Date | string;
      model_version: number;
    }>(sql`
      select id, ist_impact_level, ist_quality_level, consolidated, decided_at, model_version
      from segment_decision
      where relationship_id = ${relationshipId} and scope = 'total'
      order by version desc limit 1`)
  ).rows;
  if (!decision) return null;
  const decidedAt = new Date(decision.decided_at);
  // Die laufende Runde entscheidet selbst (BZ-01): offene Aufträge oder neuere Bewertungen
  const [busy] = (
    await tx.execute<{ busy: boolean }>(sql`
      select exists (
        select 1 from rating_assignment a
        join segmentation_round r on r.id = a.round_id
        where a.relationship_id = ${relationshipId} and r.org_id = ${orgId} and r.status = 'open'
          and (a.status <> 'submitted' or exists (
            select 1 from rating x
            where x.assignment_id = a.id and x.submitted_at > ${decidedAt.toISOString()}::timestamptz))
      ) as busy`)
  ).rows;
  if (busy?.busy) return null;
  const model = await modelOf(tx, orgId, decision.model_version);
  // Werte der letzten Entscheidung: Mittel der jüngsten Runde, festgelegte Werte gehen vor
  const means = (
    await tx.execute<{ criterion_key: string; points: number }>(sql`
      select x.criterion_key, avg(x.ist)::float as points
      from rating x
      join rating_assignment a on a.id = x.assignment_id
      where a.relationship_id = ${relationshipId} and a.status = 'submitted' and x.ist is not null
        and a.round_id = (
          select a2.round_id from rating_assignment a2
          join segmentation_round r2 on r2.id = a2.round_id
          where a2.relationship_id = ${relationshipId} and r2.org_id = ${orgId}
            and r2.scope = 'portfolio' and a2.status = 'submitted'
          order by r2.created_at desc limit 1)
      group by x.criterion_key`)
  ).rows;
  const base = new Map(means.map((row) => [row.criterion_key, Number(row.points)]));
  for (const [key, value] of Object.entries(decision.consolidated ?? {})) {
    base.set(key, pointsOf(value));
  }
  if (model.criteria.some((criterion) => !base.has(criterion.key))) return null;

  const today = berlinDate(currentTime());
  const [kept] = (
    await tx.execute<{ kept: number; due: number }>(sql`
      select count(*) filter (where status = 'kept')::int as kept,
        count(*) filter (where status in ('kept', 'missed'))::int as due
      from commitment
      where relationship_id = ${relationshipId} and side = 'supplier'
        and confirm_state = 'both_confirmed'
        and due_on > (${today}::date - interval '12 months') and due_on <= ${today}::date`)
  ).rows;
  const year = Number(today.slice(0, 4));
  const spends = (
    await tx.execute<{ year: number; amount: string }>(sql`
      select year, sum(amount_cents)::text as amount from relationship_spend
      where relationship_id = ${relationshipId} and kind = 'actual' and year in (${year}, ${year - 1})
      group by year`)
  ).rows;
  const amountOf = (y: number) => Number(spends.find((row) => row.year === y)?.amount ?? 0);
  const change = spendChange(amountOf(year), amountOf(year - 1));

  const changed = new Map<string, { to: number; basis: 'commitments' | 'spend' }>();
  const commitments =
    kept && kept.due >= proposalMinCommitments ? { kept: kept.kept, due: kept.due } : null;
  if (commitments && base.has(proposalCriteria.quality)) {
    const to = quotaStep(commitments.kept, commitments.due);
    if (to !== scaleOf(base.get(proposalCriteria.quality) as number)) {
      changed.set(proposalCriteria.quality, { to, basis: 'commitments' });
    }
  }
  if (change !== null && Math.abs(change) >= proposalSpendChange && base.has(proposalCriteria.value)) {
    const from = scaleOf(base.get(proposalCriteria.value) as number);
    const to = Math.min(5, Math.max(1, from + (change > 0 ? 1 : -1)));
    if (to !== from) changed.set(proposalCriteria.value, { to, basis: 'spend' });
  }
  if (changed.size === 0) return null;

  const scores = Object.fromEntries(
    model.criteria.map((criterion) => {
      const next = changed.get(criterion.key);
      return [criterion.key, next ? pointsOf(next.to) : (base.get(criterion.key) as number)];
    }),
  );
  const result = calculateSegment(model, scores);
  const fromType = model.types.find(
    (type) =>
      type.impactLevel === decision.ist_impact_level &&
      type.qualityLevel === decision.ist_quality_level,
  );
  if (!fromType || result.type.name === fromType.name) return null;

  const criteria = model.criteria.map((criterion) => {
    const from = scaleOf(base.get(criterion.key) as number);
    const next = changed.get(criterion.key);
    return {
      key: criterion.key,
      label: criterion.name,
      from,
      to: next?.to ?? from,
      basis: next?.basis ?? ('decision' as const),
    };
  });
  const content: SegmentProposalContent = {
    relationshipId,
    from: {
      segment: fromType.name,
      impactLevel: decision.ist_impact_level,
      qualityLevel: decision.ist_quality_level,
    },
    to: {
      segment: result.type.name,
      impactLevel: result.impactLevel,
      qualityLevel: result.qualityLevel,
    },
    criteria,
    commitments: changed.has(proposalCriteria.quality) ? commitments : null,
    spendChange: changed.has(proposalCriteria.value) ? change : null,
  };
  const claims: ProposalClaim[] = criteria.flatMap((entry) => {
    if (entry.basis === 'decision') return [];
    const reason =
      entry.basis === 'commitments' && commitments
        ? `${commitments.kept} von ${commitments.due} Zusagen in 12 Monaten gehalten`
        : `Spend ${change !== null && change > 0 ? '+' : ''}${change} % zum Vorjahr`;
    return [
      {
        key: String(entry.key),
        text: `${entry.label} ${entry.to} statt ${entry.from}: ${reason}`,
        source:
          entry.basis === 'commitments'
            ? { objectType: 'relationship', objectId: relationshipId, title: 'Zusagen' }
            : { objectType: 'relationship', objectId: relationshipId, title: `Spend ${year}` },
      },
    ];
  });
  claims.push({
    key: 'segment',
    text: `Segment „${result.type.name}“ statt „${fromType.name}“`,
    source: { objectType: 'segment_decision', objectId: decision.id, title: 'Segmentmodell' },
  });
  return { content, claims };
}

@Injectable()
export class SegmentSuggestService {
  private readonly logger = new Logger(SegmentSuggestService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(AccountStore) private readonly accounts: AccountStore,
  ) {}

  /** Ein Durchlauf über die Käufer ohne Demo-Mandanten; gibt die Zahl der Vorschläge zurück */
  async runQuarterly(organizationIds?: string[]): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let proposals = 0;
    for (const orgId of organizations) {
      proposals += await inOrgClock(this.accounts, orgId, () => this.processOrganization(orgId));
    }
    return proposals;
  }

  async processOrganization(orgId: string): Promise<number> {
    const candidates = await this.tenant.run(
      { userId: systemUser, organizationId: orgId },
      async (tx) => {
        if (!(await workerEnabled(tx, orgId, workerKey))) return [];
        return (
          await tx.execute<{ id: string; sro: string; name: string }>(sql`
            select r.id, m.user_id as sro, coalesce(rs.display_name, o.name) as name
            from relationship r
            join organization o on o.id = r.supplier_org_id
            join relationship_member m on m.relationship_id = r.id and m.org_id = ${orgId}
              and m.team_role = 'sro'
            left join relationship_side rs on rs.relationship_id = r.id and rs.org_id = ${orgId}
            where r.buyer_org_id = ${orgId} and r.status = 'active'
              and exists (select 1 from segment_decision d
                where d.relationship_id = r.id and d.scope = 'total')
              -- Ein Vorschlag je Entscheidung, auch nach Verwerfen nicht noch einer
              and not exists (
                select 1 from ai_draft x
                where x.org_id = ${orgId} and x.kind = 'segment_proposal' and x.object_id = r.id
                  and x.created_at > (select max(d.decided_at) from segment_decision d
                    where d.relationship_id = r.id and d.scope = 'total'))
            order by r.id`)
        ).rows;
      },
      { readOnly: true },
    );
    let created = 0;
    for (const candidate of candidates) {
      try {
        if (await this.suggest(orgId, candidate)) created += 1;
      } catch (error) {
        this.logger.warn(
          `Segment vorschlagen ${candidate.id}: ${error instanceof Error ? error.message : 'Fehler'}`,
        );
      }
    }
    return created;
  }

  /** Eine Beziehung: Stufe der verantwortlichen Person, Vorschlag aus Daten, Lauf und Entwurf */
  private async suggest(
    orgId: string,
    candidate: { id: string; sro: string; name: string },
  ): Promise<boolean> {
    return this.tenant.run({ userId: candidate.sro, organizationId: orgId }, async (tx) => {
      const level = await workerLevelFor(tx, { orgId, userId: candidate.sro }, workerKey);
      if (level !== 'suggest') return false;
      const proposal = await proposalFor(tx, orgId, candidate.id);
      if (!proposal) return false;
      const now = currentTime();
      const versionId = await workerVersion(tx, orgId, workerKey);
      const [run] = await tx
        .insert(schema.agentRun)
        .values({
          orgId,
          agentVersionId: versionId,
          actingUserId: candidate.sro,
          startedBy: `system:${workerKey}`,
          trigger: 'schedule',
          contextRelationshipId: candidate.id,
          contextType: 'relationship',
          contextId: candidate.id,
          status: 'done',
          startedAt: now,
          finishedAt: now,
        })
        .returning({ id: schema.agentRun.id });
      if (!run) throw new Error('Lauf nicht angelegt');
      const [draft] = await tx
        .insert(schema.aiDraft)
        .values({
          orgId,
          relationshipId: candidate.id,
          kind: 'segment_proposal',
          objectType: 'relationship',
          objectId: candidate.id,
          subject: `${candidate.name}: Segment „${proposal.content.to.segment}“ vorgeschlagen`,
          content: JSON.stringify(proposal.content),
          claims: proposal.claims.map((claim) => ({ key: claim.key, text: claim.text })),
          model: workerKey,
          runId: run.id,
          createdBy: candidate.sro,
          createdAt: now,
          reviewSeconds: workerByKey(workerKey)?.reviewSeconds ?? 30,
        })
        .returning({ id: schema.aiDraft.id });
      if (!draft) throw new Error('Entwurf nicht angelegt');
      await tx.insert(schema.aiSource).values(
        proposal.claims.map((claim) => ({
          orgId,
          draftId: draft.id,
          claimKey: claim.key,
          objectType: claim.source.objectType,
          objectId: claim.source.objectId,
          targetType: 'relationship',
          targetId: candidate.id,
          kind: 'own_data' as const,
          title: claim.source.title,
        })),
      );
      return true;
    });
  }
}
