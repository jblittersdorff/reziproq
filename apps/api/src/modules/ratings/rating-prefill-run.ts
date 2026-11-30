import { Inject, Injectable, Logger } from '@nestjs/common';
import { currentTime, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  needsRationale,
  type RatingPrefillContent,
  type RoundProposalContent,
  roundFocusMonths,
  roundMinRaters,
  roundMinSuppliers,
  roundProposalDays,
  roundProposalPauseDays,
  roundProposalSpendCents,
  roundStaleMonths,
  scaleOf,
  workerByKey,
} from '@reziproq/shared';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { workerEnabled, workerLevelFor } from '../agents/worker-levels.js';
import { workerLevelForRelationship } from '../mandates/mandates.service.js';
import { suggestAssignments } from '../rounds/rounds.service.js';
import { berlinDate } from '../today/berlin.js';
import { workerVersion } from '../today/erledigt.js';

// BZ-01, MA-01 (K2-e.2): Lauf „Bewertung vorausfüllen“. Für jeden offenen Auftrag einer laufenden
// Runde, der noch keinen Entwurf hat, rechnet der Code die Werte 1 bis 5 (G-6): zuerst die eigene
// Bewertung derselben Beziehung aus einer früheren Runde, sonst der gerundete Mittelwert der
// anderen Bewertungen dieser Runde. Ohne Daten entsteht kein Entwurf. Auf Stufe Vorbereiten liegt
// er in Kurz prüfen (K2-e.1); Vorschlagen wirkt noch nicht (liveLevels). Ein Modell formuliert hier
// nichts. Täglich um 06:00 in Berlin, im Demo-Mandanten über die Regie (E-K2-11).

const workerKey = 'rating_prefill';
const systemUser = 'system:rating-prefill';

interface Open {
  id: string;
  relationship_id: string;
  rater_user_id: string;
  round_id: string;
  round_name: string;
  model_version: number;
  supplier: string;
}

interface Proposal {
  values: Map<string, number>;
  source: { key: string; label: string; roundId: string };
  reason: string;
}

@Injectable()
export class RatingPrefillService {
  private readonly logger = new Logger(RatingPrefillService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ActionDueStore) private readonly store: ActionDueStore,
    @Inject(AccountStore) private readonly accounts: AccountStore,
  ) {}

  /**
   * Ein Durchlauf über die Käufer ohne Demo-Mandanten (E-K2-11); für die Regie und Tests mit
   * ausdrücklichen Organisationen. Gibt die Zahl der Entwürfe zurück.
   */
  async runDaily(organizationIds?: string[]): Promise<number> {
    const organizations = organizationIds ?? (await this.store.hintOrganizations());
    let drafts = 0;
    for (const orgId of organizations) {
      drafts += await inOrgClock(this.accounts, orgId, () => this.processOrganization(orgId));
    }
    return drafts;
  }

  async processOrganization(orgId: string): Promise<number> {
    const open = await this.tenant.run(
      { userId: systemUser, organizationId: orgId },
      async (tx) => {
        if (!(await workerEnabled(tx, orgId, workerKey))) return [];
        return (
          await tx.execute<Open & Record<string, unknown>>(sql`
            select a.id, a.relationship_id, a.rater_user_id, a.round_id, r.name as round_name,
              r.model_version, coalesce(rs.display_name, o.name) as supplier
            from rating_assignment a
            join segmentation_round r on r.id = a.round_id
            join relationship rel on rel.id = a.relationship_id
            join organization o on o.id = rel.supplier_org_id
            left join relationship_side rs on rs.relationship_id = rel.id and rs.org_id = ${orgId}
            where r.org_id = ${orgId} and r.status = 'open' and r.model_version is not null
              and a.status = 'open' and a.rater_user_id is not null
              -- Ein Auftrag bekommt höchstens einen Entwurf, auch nach Verwerfen nicht noch einen
              and not exists (
                select 1 from ai_draft d
                where d.org_id = ${orgId} and d.kind = 'rating_prefill' and d.object_id = a.id
              )
            order by a.created_at, a.id`)
        ).rows;
      },
      { readOnly: true },
    );
    let created = 0;
    for (const assignment of open) {
      try {
        if (await this.prefill(orgId, assignment)) created += 1;
      } catch (error) {
        this.logger.warn(
          `Bewertung vorausfüllen ${assignment.id}: ${error instanceof Error ? error.message : 'Fehler'}`,
        );
      }
    }
    try {
      created += await this.proposeRound(orgId);
    } catch (error) {
      this.logger.warn(
        `Runde vorschlagen ${orgId}: ${error instanceof Error ? error.message : 'Fehler'}`,
      );
    }
    return created;
  }

  /**
   * K2-e.4c (E-K2-26 bis E-K2-28): Ist keine Runde offen oder angelegt und sind mindestens 3 aktive
   * Lieferanten fällig, liegt bei jedem Admin auf Stufe Vorbereiten ein Entwurf „Runde vorschlagen“
   * in Kurz prüfen. Nach einem Vorschlag 30 Tage keiner, auch nach Verwerfen nicht.
   */
  async proposeRound(orgId: string): Promise<number> {
    const plan = await this.tenant.run(
      { userId: systemUser, organizationId: orgId },
      async (tx) => {
        if (!(await workerEnabled(tx, orgId, workerKey))) return null;
        const [busy] = (
          await tx.execute<{ busy: boolean }>(sql`
            select exists (
              select 1 from segmentation_round
              where org_id = ${orgId} and scope = 'portfolio' and status in ('draft', 'open')
            ) or exists (
              select 1 from ai_draft
              where org_id = ${orgId} and kind = 'round_proposal'
                and created_at > app_now() - make_interval(days => ${roundProposalPauseDays})
            ) as busy`)
        ).rows;
        if (busy?.busy) return null;
        return roundPlan(tx, orgId);
      },
      { readOnly: true },
    );
    if (!plan) return 0;
    const admins = await this.tenant.run(
      { userId: systemUser, organizationId: orgId },
      async (tx) =>
        (
          await tx.execute<{ id: string }>(sql`
            select id from app_user
            where organization_id = ${orgId} and org_role = 'admin' order by name, id`)
        ).rows.map((row) => row.id),
      { readOnly: true },
    );
    let created = 0;
    for (const admin of admins) {
      if (await this.proposeFor(orgId, admin, plan)) created += 1;
    }
    return created;
  }

  /** Ein Admin: Stufe Vorbereiten, Lauf, Entwurf mit Aussagen und Quellen */
  private async proposeFor(orgId: string, admin: string, plan: RoundProposalContent) {
    return this.tenant.run({ userId: admin, organizationId: orgId }, async (tx) => {
      const level = await workerLevelFor(tx, { orgId, userId: admin }, workerKey);
      if (level !== 'prepare') return false;
      const now = currentTime();
      const versionId = await workerVersion(tx, orgId, workerKey);
      const [run] = await tx
        .insert(schema.agentRun)
        .values({
          orgId,
          agentVersionId: versionId,
          actingUserId: admin,
          startedBy: `system:${workerKey}`,
          trigger: 'schedule',
          contextType: 'organization',
          contextId: orgId,
          status: 'done',
          startedAt: now,
          finishedAt: now,
        })
        .returning({ id: schema.agentRun.id });
      if (!run) throw new Error('Lauf nicht angelegt');
      const claims = roundClaims(plan);
      const [draft] = await tx
        .insert(schema.aiDraft)
        .values({
          orgId,
          relationshipId: null,
          kind: 'round_proposal',
          objectType: 'organization',
          objectId: orgId,
          subject: `${plan.name} vorschlagen: ${plan.suppliers.length} Lieferanten bis ${dayMonth(plan.dueDate)}`,
          content: JSON.stringify(plan),
          claims: claims.map(({ key, text }) => ({ key, text })),
          model: workerKey,
          runId: run.id,
          createdBy: admin,
          createdAt: now,
          reviewSeconds: 90,
        })
        .returning({ id: schema.aiDraft.id });
      if (!draft) throw new Error('Entwurf nicht angelegt');
      await tx.insert(schema.aiSource).values(
        claims.map((claim) => ({
          orgId,
          draftId: draft.id,
          claimKey: claim.key,
          objectType: 'organization',
          objectId: orgId,
          targetType: 'organization',
          targetId: orgId,
          kind: 'own_data' as const,
          title: claim.source,
        })),
      );
      return true;
    });
  }

  /** Ein Auftrag: Stufe der bewertenden Person, Werte aus Daten, Lauf und Entwurf */
  private async prefill(orgId: string, assignment: Open): Promise<boolean> {
    const rater = assignment.rater_user_id;
    return this.tenant.run({ userId: rater, organizationId: orgId }, async (tx) => {
      // E-K2-54: das Mandat der Beziehung senkt die Stufe aus Mein Agent
      const level = await workerLevelForRelationship(
        tx,
        { orgId, userId: rater },
        workerKey,
        assignment.relationship_id,
      );
      if (level !== 'prepare') return false;
      const criteria = (
        await tx.execute<{ key: string; name: string }>(sql`
          select c.key, c.name from segment_criterion c
          join segment_model m on m.id = c.model_id
          where m.org_id = ${orgId} and m.version = ${assignment.model_version}
          order by c.axis, c.position`)
      ).rows;
      const proposal = (await ownEarlier(tx, assignment)) ?? (await othersNow(tx, assignment));
      if (!proposal || criteria.some((criterion) => !proposal.values.has(criterion.key))) {
        return false;
      }
      const source = { key: proposal.source.key, label: proposal.source.label };
      const content: RatingPrefillContent = {
        assignmentId: assignment.id,
        criteria: criteria.map((criterion) => {
          const value = proposal.values.get(criterion.key) as number;
          // Bei 1 oder 5 verlangt die Runde eine Begründung (T2-I17)
          return {
            key: criterion.key,
            value,
            reason: needsRationale(value) ? proposal.reason : null,
            sources: [source],
          };
        }),
      };
      const now = currentTime();
      const versionId = await workerVersion(tx, orgId, workerKey);
      const [run] = await tx
        .insert(schema.agentRun)
        .values({
          orgId,
          agentVersionId: versionId,
          actingUserId: rater,
          startedBy: `system:${workerKey}`,
          trigger: 'schedule',
          contextRelationshipId: assignment.relationship_id,
          contextType: 'rating_assignment',
          contextId: assignment.id,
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
          relationshipId: assignment.relationship_id,
          kind: 'rating_prefill',
          objectType: 'rating_assignment',
          objectId: assignment.id,
          subject: `Deine Bewertung von ${assignment.supplier}, vorausgefüllt`,
          content: JSON.stringify(content),
          claims: content.criteria.map((entry, index) => ({
            key: String(index + 1),
            text: `${criteria[index]?.name ?? entry.key} ${entry.value}`,
          })),
          model: workerKey,
          runId: run.id,
          createdBy: rater,
          createdAt: now,
          reviewSeconds: workerByKey(workerKey)?.reviewSeconds ?? 60,
        })
        .returning({ id: schema.aiDraft.id });
      if (!draft) throw new Error('Entwurf nicht angelegt');
      // Jede Aussage mit Quelle (KI-03)
      await tx.insert(schema.aiSource).values(
        content.criteria.map((_, index) => ({
          orgId,
          draftId: draft.id,
          claimKey: String(index + 1),
          objectType: 'segmentation_round',
          objectId: proposal.source.roundId,
          targetType: 'relationship',
          targetId: assignment.relationship_id,
          kind: 'own_data' as const,
          title: source.label,
        })),
      );
      return true;
    });
  }
}

/** Die eigene, zuletzt abgegebene Bewertung derselben Beziehung aus einer früheren Runde */
async function ownEarlier(tx: TenantTransaction, assignment: Open): Promise<Proposal | null> {
  const [earlier] = (
    await tx.execute<{ id: string; round_id: string; round_name: string }>(sql`
      select a.id, a.round_id, r.name as round_name
      from rating_assignment a
      join segmentation_round r on r.id = a.round_id
      where a.relationship_id = ${assignment.relationship_id}
        and a.rater_user_id = ${assignment.rater_user_id} and a.round_id <> ${assignment.round_id}
        and a.status = 'submitted'
      order by (select max(x.submitted_at) from rating x where x.assignment_id = a.id) desc nulls last
      limit 1`)
  ).rows;
  if (!earlier) return null;
  const rows = (
    await tx.execute<{ criterion_key: string; ist: number }>(sql`
      select criterion_key, ist from rating
      where assignment_id = ${earlier.id} and ist is not null`)
  ).rows;
  if (rows.length === 0) return null;
  return {
    values: new Map(rows.map((row) => [row.criterion_key, scaleOf(row.ist)])),
    source: { key: 'eigene-runde', label: earlier.round_name, roundId: earlier.round_id },
    reason: `Wie deine Bewertung in der ${earlier.round_name}.`,
  };
}

/** Gerundeter Mittelwert der anderen abgegebenen Bewertungen dieser Runde */
async function othersNow(tx: TenantTransaction, assignment: Open): Promise<Proposal | null> {
  const rows = (
    await tx.execute<{ criterion_key: string; ist: number; raters: number }>(sql`
      select x.criterion_key, round(avg(x.ist))::int as ist, count(distinct a.id)::int as raters
      from rating x
      join rating_assignment a on a.id = x.assignment_id
      where a.round_id = ${assignment.round_id} and a.relationship_id = ${assignment.relationship_id}
        and a.id <> ${assignment.id} and a.status = 'submitted' and x.ist is not null
      group by x.criterion_key`)
  ).rows;
  if (rows.length === 0) return null;
  const raters = Math.max(...rows.map((row) => row.raters));
  const label = raters === 1 ? 'Eine Bewertung dieser Runde' : `${raters} Bewertungen dieser Runde`;
  return {
    values: new Map(rows.map((row) => [row.criterion_key, scaleOf(row.ist)])),
    source: { key: 'runde', label, roundId: assignment.round_id },
    reason:
      raters === 1
        ? 'Wie die andere Bewertung dieser Runde.'
        : `Wie im Mittel die ${raters} anderen Bewertungen dieser Runde.`,
  };
}

const monthsDe = [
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
const dayMonth = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.`;
const plusDays = (date: string, days: number) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const minusMonths = (date: string, months: number) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() - months);
  return value.toISOString().slice(0, 10);
};

/**
 * E-K2-27, E-K2-28: fällige aktive Lieferanten mit Grund, Bewertende wie im bisherigen Ablauf
 * (SEG-03); unter 2 Bewertenden bleibt ein Lieferant mit Grund draußen. Null unter 3 Lieferanten.
 */
async function roundPlan(
  tx: TenantTransaction,
  orgId: string,
): Promise<RoundProposalContent | null> {
  const today = berlinDate(currentTime());
  const year = Number(today.slice(0, 4));
  const rows = (
    await tx.execute<{
      id: string;
      name: string;
      is_focus: boolean;
      decided_on: string | null;
      spend: string | null;
    }>(sql`
      select r.id, coalesce(rs.display_name, o.name) as name,
        coalesce(rs.is_focus, false) as is_focus,
        (select max(d.decided_at)::date::text from segment_decision d
          where d.relationship_id = r.id and d.scope = 'total') as decided_on,
        (select sum(s.amount_cents)::text from relationship_spend s
          where s.relationship_id = r.id and s.kind = 'actual' and s.year = ${year}) as spend
      from relationship r
      join organization o on o.id = r.supplier_org_id
      left join relationship_side rs on rs.relationship_id = r.id and rs.org_id = ${orgId}
      where r.buyer_org_id = ${orgId} and r.status = 'active'`)
  ).rows;
  const focusBefore = minusMonths(today, roundFocusMonths);
  const staleBefore = minusMonths(today, roundStaleMonths);
  const order = { focus: 0, unrated: 1, stale: 2 } as const;
  const due = rows
    .flatMap((row) => {
      const spend = Number(row.spend ?? 0);
      const reason =
        row.is_focus && (!row.decided_on || row.decided_on < focusBefore)
          ? ('focus' as const)
          : !row.decided_on && spend >= roundProposalSpendCents
            ? ('unrated' as const)
            : row.decided_on && row.decided_on < staleBefore
              ? ('stale' as const)
              : null;
      return reason ? [{ ...row, reason, spend }] : [];
    })
    .sort(
      (a, b) =>
        order[a.reason] - order[b.reason] ||
        b.spend - a.spend ||
        a.name.localeCompare(b.name, 'de'),
    );
  const names = new Map(
    (
      await tx.execute<{ id: string; name: string }>(sql`
        select id, name from app_user where organization_id = ${orgId}`)
    ).rows.map((row) => [row.id, row.name]),
  );
  const suppliers: RoundProposalContent['suppliers'] = [];
  const skipped: RoundProposalContent['skipped'] = [];
  for (const entry of due) {
    const slots = (await suggestAssignments(tx, orgId, entry.id)).flatMap((slot) =>
      slot.raterUserId ? [{ ...slot, raterUserId: slot.raterUserId }] : [],
    );
    const raters = new Set(slots.map((slot) => slot.raterUserId)).size;
    if (raters < roundMinRaters) {
      skipped.push({ relationshipId: entry.id, name: entry.name, reason: entry.reason, raters });
      continue;
    }
    suppliers.push({
      relationshipId: entry.id,
      name: entry.name,
      reason: entry.reason,
      assignments: slots.map((slot) => ({
        businessUnitId: slot.businessUnitId,
        materialGroupId: slot.materialGroupId,
        function: slot.function,
        raterUserId: slot.raterUserId,
        raterName: names.get(slot.raterUserId) ?? slot.raterUserId,
      })),
    });
  }
  if (suppliers.length < roundMinSuppliers) return null;
  const dueDate = plusDays(today, roundProposalDays);
  return {
    name: `Bewertungsrunde ${monthsDe[Number(dueDate.slice(5, 7)) - 1]} ${dueDate.slice(0, 4)}`,
    dueDate,
    suppliers,
    skipped,
  };
}

/** Aussagen des Entwurfs mit Quelle: je Grund die Lieferanten, Bewertende, wer fehlt, Frist */
function roundClaims(plan: RoundProposalContent) {
  const list = (names: string[]) =>
    names.length <= 3
      ? names.join(', ')
      : `${names.slice(0, 3).join(', ')} und ${names.length - 3} weitere`;
  const byReason = (reason: 'focus' | 'unrated' | 'stale') =>
    plan.suppliers
      .filter((supplier) => supplier.reason === reason)
      .map((supplier) => supplier.name);
  const claims: { key: string; text: string; source: string }[] = [];
  const focus = byReason('focus');
  if (focus.length) {
    claims.push({
      key: 'focus',
      text: `${focus.length} ${focus.length === 1 ? 'Fokuslieferant' : 'Fokuslieferanten'} mit Segment älter als 12 Monate: ${list(focus)}`,
      source: 'Segmente',
    });
  }
  const unrated = byReason('unrated');
  if (unrated.length) {
    claims.push({
      key: 'unrated',
      text: `${unrated.length} ohne Bewertung über 300 T€: ${list(unrated)}`,
      source: 'Spend',
    });
  }
  const stale = byReason('stale');
  if (stale.length) {
    claims.push({
      key: 'stale',
      text: `${stale.length} mit Segment älter als 2 Jahre: ${list(stale)}`,
      source: 'Segmente',
    });
  }
  const raters = new Set(
    plan.suppliers.flatMap((supplier) => supplier.assignments.map((slot) => slot.raterUserId)),
  ).size;
  claims.push({
    key: 'raters',
    text: `${raters} Bewertende aus den Teams, je Lieferant mindestens 2`,
    source: 'Teams',
  });
  if (plan.skipped.length) {
    claims.push({
      key: 'skipped',
      text: `Nicht dabei, weil weniger als 2 Bewertende: ${list(plan.skipped.map((entry) => entry.name))}`,
      source: 'Teams',
    });
  }
  claims.push({
    key: 'due',
    text: `Frist ${dayMonth(plan.dueDate)}${plan.dueDate.slice(0, 4)}`,
    source: 'Segmentmodell',
  });
  return claims;
}
