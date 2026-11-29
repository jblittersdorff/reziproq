import { Inject, Injectable, Logger } from '@nestjs/common';
import { currentTime, schema, sql, type TenantTransaction } from '@reziproq/db';
import { needsRationale, type RatingPrefillContent, scaleOf, workerByKey } from '@reziproq/shared';
import { AccountStore, ActionDueStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { workerEnabled, workerLevelFor } from '../agents/worker-levels.js';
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
    return created;
  }

  /** Ein Auftrag: Stufe der bewertenden Person, Werte aus Daten, Lauf und Entwurf */
  private async prefill(orgId: string, assignment: Open): Promise<boolean> {
    const rater = assignment.rater_user_id;
    return this.tenant.run({ userId: rater, organizationId: orgId }, async (tx) => {
      const level = await workerLevelFor(tx, { orgId, userId: rater }, workerKey);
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
