import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentTime, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  calculateSegment,
  pointsOf,
  type SegmentDecide,
  type SegmentDecideToken,
  type SegmentMappe,
  type SegmentProposalDecision,
  type SegmentSettle,
  type SentenceFact,
  scaleOf,
  segmentMappeSchema,
  segmentProposalContentSchema,
} from '@reziproq/shared';
import { type AccountOrganization, TenantDatabase } from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { ownRelationship, sroOf } from '../suppliers/team.service.js';
import { berlinDate } from '../today/berlin.js';

// BZ-01 (K2-e.3, Vorlage K2-Segment-Mappe, E-K2-20, E-K2-22): Segment-Mappe einer Beziehung. Liegen
// die Bewertungen eines Kriteriums der letzten Runde 2 Stufen oder mehr auseinander, legt die
// verantwortliche Person (SRO) oder ein Admin den Wert fest. Reziproq empfiehlt den abgerundeten
// Mittelwert; die Folge je Option rechnet der Code aus dem Segmentmodell. Entscheiden geht nur mit
// Token (segment.decide) und mit Begründung; die Entscheidung gilt für alle Gruppen der Runde.

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const tokenMissing = () => new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
const decideTool = 'segment.decide';

interface Assignment {
  id: string;
  round_id: string;
  round_name: string;
  due_date: string;
  model_version: number;
  status: string;
  function: string;
  rater: string | null;
  business_unit_id: string;
  material_group_id: string | null;
  submitted_at: Date | string | null;
}

interface Model {
  id: string;
  version: number;
  gridSize: 2 | 3;
  lowMax: number;
  midMax: number;
  threshold: number;
  criteria: {
    key: string;
    axis: 'impact' | 'quality';
    name: string;
    description: string;
    weight: number;
    position: number;
  }[];
  types: { impactLevel: number; qualityLevel: number; name: string; description: string }[];
}

const mean = (numbers: number[]) => numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const dayOf = (value: Date | string) => berlinDate(new Date(value));

/** Segmentmodell einer Version (auch für „Segment vorschlagen“) */
export async function modelOf(
  tx: TenantTransaction,
  orgId: string,
  version: number,
): Promise<Model> {
  const [header] = (
    await tx.execute<{
      id: string;
      grid_size: number;
      low_max: number;
      mid_max: number;
      deviation_threshold: number;
    }>(sql`
      select id, grid_size, low_max, mid_max, deviation_threshold from segment_model
      where org_id = ${orgId} and version = ${version}`)
  ).rows;
  if (!header) throw notFound();
  const criteria = (
    await tx.execute<Model['criteria'][number] & Record<string, unknown>>(sql`
      select key, axis, name, description, weight::float as weight, position
      from segment_criterion where model_id = ${header.id} order by axis, position`)
  ).rows;
  const types = (
    await tx.execute<{
      impact_level: number;
      quality_level: number;
      name: string;
      description: string;
    }>(sql`
      select impact_level, quality_level, name, description from segment_type
      where model_id = ${header.id}`)
  ).rows;
  return {
    id: header.id,
    version,
    gridSize: header.grid_size === 2 ? 2 : 3,
    lowMax: header.low_max,
    midMax: header.mid_max,
    threshold: header.deviation_threshold,
    criteria: criteria.map((row) => ({ ...row, weight: Number(row.weight) })),
    types: types.map((row) => ({
      impactLevel: row.impact_level,
      qualityLevel: row.quality_level,
      name: row.name,
      description: row.description,
    })),
  };
}

@Injectable()
export class SegmentMappeService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  private organization(auth: AuthContext): AccountOrganization {
    const organization = auth.organization;
    if (!organization?.buyer) throw forbidden();
    return organization;
  }

  /** Nur die verantwortliche Person (SRO) und Admins sehen die Mappe und entscheiden */
  private async allowed(
    tx: TenantTransaction,
    auth: AuthContext,
    organization: AccountOrganization,
    relationshipId: string,
  ) {
    await ownRelationship(tx, organization, relationshipId);
    const sro = await sroOf(tx, organization, relationshipId);
    if (auth.orgRole !== 'admin' && sro?.userId !== auth.userId) throw forbidden();
  }

  view(auth: AuthContext, relationshipId: string): Promise<SegmentMappe> {
    const organization = this.organization(auth);
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) => {
        await this.allowed(tx, auth, organization, relationshipId);
        return (await this.read(tx, organization.id, relationshipId)).view;
      },
      { readOnly: true },
    );
  }

  token(auth: AuthContext, relationshipId: string): Promise<SegmentDecideToken> {
    const organization = this.organization(auth);
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      await this.allowed(tx, auth, organization, relationshipId);
      return {
        decide: await issueConfirmToken(tx, {
          orgId: organization.id,
          userId: auth.userId,
          purpose: decideTool,
          objectType: 'relationship',
          objectId: relationshipId,
        }),
      };
    });
  }

  /**
   * T2-11: Festlegen geht nur mit Token. Der Wert gilt für das strittige Kriterium; daraus rechnet
   * der Code die Felder der Matrix und legt die Entscheidung für das Ganze und jede Gruppe an.
   */
  decide(auth: AuthContext, relationshipId: string, input: SegmentDecide): Promise<SegmentMappe> {
    const organization = this.organization(auth);
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      await this.allowed(tx, auth, organization, relationshipId);
      const read = await this.read(tx, organization.id, relationshipId);
      if (read.view.state !== 'open' || !read.view.disputed) {
        throw new ConflictException({ statusCode: 409, code: 'nicht_strittig' });
      }
      if (
        !(await consumeConfirmToken(tx, input.token, decideTool, 'relationship', relationshipId))
      ) {
        throw tokenMissing();
      }
      const key = read.view.disputed.key;
      const result = read.segmentFor(key, input.value);
      const [latest] = (
        await tx.execute<{ version: number }>(sql`
          select coalesce(max(version), 0)::int as version from segment_decision
          where relationship_id = ${relationshipId} and scope <> 'category'`)
      ).rows;
      const base = {
        relationshipId,
        modelVersion: read.model.version,
        decidedBy: auth.userId,
        decidedAt: currentTime(),
        version: (latest?.version ?? 0) + 1,
        origin: 'round' as const,
        reason: input.reason,
        consolidated: { [key]: input.value },
        istImpactLevel: result.impactLevel,
        istQualityLevel: result.qualityLevel,
        // E-K2-19: Soll entfällt in der Bewertung; das Ziel entspricht dem festgelegten Feld
        sollImpactLevel: result.impactLevel,
        sollQualityLevel: result.qualityLevel,
      };
      await tx.insert(schema.segmentDecision).values([
        { ...base, scope: 'total' as const },
        ...read.groups.map((group) => ({
          ...base,
          scope: 'bu_mg' as const,
          businessUnitId: group.businessUnitId,
          materialGroupId: group.materialGroupId,
        })),
      ]);
      return (await this.read(tx, organization.id, relationshipId)).view;
    });
  }

  /**
   * K2-e.5b (E-K2-32, SEG-07): Sind die Bewertungen einig, legt die verantwortliche Person das
   * Segment aus den Mitteln fest, nur mit Token und Begründung, für das Ganze und jede Gruppe.
   */
  settle(auth: AuthContext, relationshipId: string, input: SegmentSettle): Promise<SegmentMappe> {
    const organization = this.organization(auth);
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      await this.allowed(tx, auth, organization, relationshipId);
      const read = await this.read(tx, organization.id, relationshipId);
      const result = read.view.settle ? read.meansSegment() : null;
      if (!result) throw new ConflictException({ statusCode: 409, code: 'nichts_festzulegen' });
      if (
        !(await consumeConfirmToken(tx, input.token, decideTool, 'relationship', relationshipId))
      ) {
        throw tokenMissing();
      }
      const [latest] = (
        await tx.execute<{ version: number }>(sql`
          select coalesce(max(version), 0)::int as version from segment_decision
          where relationship_id = ${relationshipId} and scope <> 'category'`)
      ).rows;
      const base = {
        relationshipId,
        modelVersion: read.model.version,
        decidedBy: auth.userId,
        decidedAt: currentTime(),
        version: (latest?.version ?? 0) + 1,
        origin: 'round' as const,
        reason: input.reason,
        consolidated: null,
        istImpactLevel: result.impactLevel,
        istQualityLevel: result.qualityLevel,
        sollImpactLevel: result.impactLevel,
        sollQualityLevel: result.qualityLevel,
      };
      await tx.insert(schema.segmentDecision).values([
        { ...base, scope: 'total' as const },
        ...read.groups.map((group) => ({
          ...base,
          scope: 'bu_mg' as const,
          businessUnitId: group.businessUnitId,
          materialGroupId: group.materialGroupId,
        })),
      ]);
      return (await this.read(tx, organization.id, relationshipId)).view;
    });
  }

  /**
   * E-K2-24: Einen Vorschlag „Segment vorschlagen“ übernehmen (nur mit Token und Begründung) oder
   * verwerfen (mit Begründung). Übernehmen legt die Entscheidung mit dem vorgeschlagenen Segment und
   * den geänderten Werten an, für das Ganze und dieselben Gruppen wie zuletzt.
   */
  decideProposal(
    auth: AuthContext,
    relationshipId: string,
    input: SegmentProposalDecision,
  ): Promise<SegmentMappe> {
    const organization = this.organization(auth);
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      await this.allowed(tx, auth, organization, relationshipId);
      const read = await this.read(tx, organization.id, relationshipId);
      const proposal = read.view.proposal;
      if (read.view.state !== 'proposal' || !proposal) {
        throw new ConflictException({ statusCode: 409, code: 'kein_vorschlag' });
      }
      const now = currentTime();
      if (input.decision === 'verwerfen') {
        await tx
          .update(schema.aiDraft)
          .set({
            status: 'discarded',
            dismissReason: input.reason,
            decidedBy: auth.userId,
            decidedAt: now,
          })
          .where(sql`${schema.aiDraft.id} = ${proposal.draftId}`);
        return (await this.read(tx, organization.id, relationshipId)).view;
      }
      if (
        !(await consumeConfirmToken(tx, input.token, decideTool, 'relationship', relationshipId))
      ) {
        throw tokenMissing();
      }
      const [draft] = (
        await tx.execute<{ content: string }>(sql`
          select content from ai_draft where id = ${proposal.draftId}`)
      ).rows;
      const content = segmentProposalContentSchema.parse(JSON.parse(draft?.content ?? '{}'));
      const [latest] = (
        await tx.execute<{ version: number }>(sql`
          select coalesce(max(version), 0)::int as version from segment_decision
          where relationship_id = ${relationshipId} and scope <> 'category'`)
      ).rows;
      const groups = (
        await tx.execute<{ business_unit_id: string | null; material_group_id: string | null }>(sql`
          select business_unit_id, material_group_id from segment_decision
          where relationship_id = ${relationshipId} and scope = 'bu_mg'
            and version = ${latest?.version ?? 0}`)
      ).rows;
      const base = {
        relationshipId,
        modelVersion: read.model.version,
        decidedBy: auth.userId,
        decidedAt: now,
        version: (latest?.version ?? 0) + 1,
        origin: 'manual' as const,
        reason: input.reason,
        consolidated: Object.fromEntries(
          content.criteria
            .filter((entry) => entry.basis !== 'decision')
            .map((entry) => [entry.key, entry.to]),
        ),
        istImpactLevel: content.to.impactLevel,
        istQualityLevel: content.to.qualityLevel,
        sollImpactLevel: content.to.impactLevel,
        sollQualityLevel: content.to.qualityLevel,
      };
      await tx.insert(schema.segmentDecision).values([
        { ...base, scope: 'total' as const },
        ...groups.map((group) => ({
          ...base,
          scope: 'bu_mg' as const,
          businessUnitId: group.business_unit_id,
          materialGroupId: group.material_group_id,
        })),
      ]);
      await tx
        .update(schema.aiDraft)
        .set({ status: 'accepted', decidedBy: auth.userId, decidedAt: now })
        .where(sql`${schema.aiDraft.id} = ${proposal.draftId}`);
      return (await this.read(tx, organization.id, relationshipId)).view;
    });
  }

  /** Lesen und rechnen: Runde, Bewertungen, Mittel und Spanne, Empfehlung und Optionen (auch für die Rundenkarte, ohne Rechteprüfung) */
  async read(tx: TenantTransaction, orgId: string, relationshipId: string) {
    const [facts] = (
      await tx.execute<{
        name: string;
        groups: string[];
        amount: string | null;
        currency: string | null;
      }>(sql`
        select coalesce(rs.display_name, o.name) as name,
          coalesce((
            select array_agg(g.name order by rg.is_primary desc, g.name)
            from relationship_material_group rg
            join material_group g on g.id = rg.material_group_id
            where rg.relationship_id = r.id
          ), '{}') as groups,
          (select sum(s.amount_cents)::text from relationship_spend s
            where s.relationship_id = r.id and s.kind = 'actual'
              and s.year = ${Number(berlinDate(currentTime()).slice(0, 4))}) as amount,
          (select min(s.currency) from relationship_spend s
            where s.relationship_id = r.id and s.kind = 'actual'
              and s.year = ${Number(berlinDate(currentTime()).slice(0, 4))}) as currency
        from relationship r
        join organization o on o.id = r.supplier_org_id
        left join relationship_side rs on rs.relationship_id = r.id and rs.org_id = ${orgId}
        where r.id = ${relationshipId}`)
    ).rows;
    if (!facts) throw notFound();
    // Die letzte Runde des Portfolios mit Aufträgen für diese Beziehung
    const assignments = (
      await tx.execute<Assignment & Record<string, unknown>>(sql`
        select a.id, a.round_id, r.name as round_name, r.due_date::text as due_date,
          r.model_version, a.status, a.function, u.name as rater, a.business_unit_id,
          a.material_group_id,
          (select max(x.submitted_at) from rating x where x.assignment_id = a.id) as submitted_at
        from rating_assignment a
        join segmentation_round r on r.id = a.round_id
        left join app_user u on u.id = a.rater_user_id
        where a.relationship_id = ${relationshipId} and r.org_id = ${orgId}
          and r.scope = 'portfolio' and r.model_version is not null
          and r.id = (
            select r2.id from segmentation_round r2
            join rating_assignment a2 on a2.round_id = r2.id
            where a2.relationship_id = ${relationshipId} and r2.org_id = ${orgId}
              and r2.scope = 'portfolio' and r2.model_version is not null
            order by r2.created_at desc limit 1)
        order by a.created_at, a.id`)
    ).rows;
    const spend =
      facts.amount && facts.currency
        ? { amountCents: Number(facts.amount), currency: facts.currency }
        : null;
    const relationship = { id: relationshipId, name: facts.name, groups: facts.groups, spend };
    const [decision] = (
      await tx.execute<{
        ist_impact_level: number;
        ist_quality_level: number;
        decided_at: Date | string;
        reason: string;
        consolidated: Record<string, number> | null;
        by: string | null;
        model_version: number;
      }>(sql`
        select d.ist_impact_level, d.ist_quality_level, d.decided_at, d.reason, d.consolidated,
          d.model_version, u.name as by
        from segment_decision d left join app_user u on u.id = d.decided_by
        where d.relationship_id = ${relationshipId} and d.scope = 'total'
        order by d.version desc limit 1`)
    ).rows;
    const first = assignments[0];
    if (!first) {
      const view = segmentMappeSchema.parse({
        relationship,
        round: null,
        state: 'none',
        threshold: 2,
        submitted: 0,
        total: 0,
        lastSubmittedOn: null,
        criteria: [],
        disputed: null,
        current: null,
        recommendation: null,
        options: [],
        outcomes: [],
        decision: null,
        proposal: null,
        settle: null,
        criteriaRatings: [],
        history: await historyOf(tx, orgId, relationshipId),
        canDecide: false,
      });
      return {
        view,
        model: null as unknown as Model,
        groups: [],
        segmentFor: () => null as never,
        meansSegment: () => null,
      };
    }
    const model = await modelOf(tx, orgId, first.model_version);
    const submitted = assignments.filter((row) => row.status === 'submitted');
    const ratings = submitted.length
      ? (
          await tx.execute<{
            assignment_id: string;
            criterion_key: string;
            ist: number | null;
            rationale: string | null;
          }>(sql`
            select assignment_id, criterion_key, ist, rationale from rating
            where assignment_id = any(${sql`${`{${submitted.map((row) => row.id).join(',')}}`}::uuid[]`})`)
        ).rows
      : [];
    const valuesOf = (key: string) =>
      ratings
        .filter((row) => row.criterion_key === key && row.ist !== null)
        .map((row) => row.ist as number);
    const criteria = model.criteria.flatMap((criterion) => {
      const points = valuesOf(criterion.key);
      if (points.length === 0) return [];
      const steps = points.map(scaleOf);
      return [
        {
          key: criterion.key,
          label: criterion.name,
          axis: criterion.axis,
          mean: oneDecimal(mean(steps)),
          meanPoints: mean(points),
          min: Math.min(...steps),
          max: Math.max(...steps),
          span: Math.max(...steps) - Math.min(...steps),
        },
      ];
    });
    const lastSubmitted = submitted
      .map((row) => (row.submitted_at ? new Date(row.submitted_at) : null))
      .filter((value): value is Date => value !== null)
      .sort((a, b) => b.getTime() - a.getTime())[0];
    const complete = submitted.length === assignments.length;
    const decidedAfter =
      decision && lastSubmitted ? new Date(decision.decided_at) >= lastSubmitted : false;
    const widest = [...criteria].sort((a, b) => b.span - a.span)[0];
    const disputedCriterion = widest && widest.span >= model.threshold && complete ? widest : null;
    const roundState: SegmentMappe['state'] =
      submitted.length === 0
        ? 'none'
        : !complete
          ? 'waiting'
          : decidedAfter
            ? 'decided'
            : disputedCriterion
              ? 'open'
              : 'agreed';
    // K2-e.4b (E-K2-24): Ein offener Vorschlag „Segment vorschlagen“ wird hier entschieden, solange
    // die Runde nichts offen hat
    const proposal =
      roundState === 'decided' || roundState === 'agreed'
        ? await openProposal(tx, orgId, relationshipId, model)
        : null;
    const state: SegmentMappe['state'] = proposal ? 'proposal' : roundState;
    // Feld der Matrix, wenn das strittige Kriterium den Wert value bekommt (Mittel in Punkten sonst)
    const segmentFor = (key: string, value: number) => {
      const scores = Object.fromEntries(
        criteria.map((entry) => [
          entry.key,
          entry.key === key ? pointsOf(value) : entry.meanPoints,
        ]),
      );
      return calculateSegment(model, scores);
    };
    // K2-e.5b: Segment aus den Mitteln (Bewertungen einig), wenn jedes Kriterium bewertet ist
    const meansSegment = () =>
      model.criteria.every((criterion) => criteria.some((entry) => entry.key === criterion.key))
        ? calculateSegment(
            model,
            Object.fromEntries(criteria.map((entry) => [entry.key, entry.meanPoints])),
          )
        : null;
    const currentType = decision
      ? model.types.find(
          (type) =>
            type.impactLevel === decision.ist_impact_level &&
            type.qualityLevel === decision.ist_quality_level,
        )
      : undefined;
    const current = decision
      ? { segment: currentType?.name ?? '–', impactLevel: decision.ist_impact_level }
      : null;
    const disputedKey = disputedCriterion?.key ?? null;
    let recommendation: SegmentMappe['recommendation'] = null;
    let options: SegmentMappe['options'] = [];
    let outcomes: SegmentMappe['outcomes'] = [];
    if (disputedCriterion && state === 'open') {
      // E-K2-20: abgerundeter Mittelwert
      const recommended = Math.max(1, Math.floor(disputedCriterion.mean));
      const optionFor = (value: number) => {
        const result = segmentFor(disputedCriterion.key, value);
        return {
          value,
          segment: result.type.name,
          description: result.type.description,
          rulesKept: current ? result.impactLevel === current.impactLevel : true,
          changesSegment: current ? result.type.name !== current.segment : true,
          recommended: value === recommended,
        };
      };
      const first = optionFor(recommended);
      // Dazu je anderem erreichbaren Segment der Wert der Spanne, der der Empfehlung am nächsten liegt
      const others = new Map<string, ReturnType<typeof optionFor>>();
      const span = Array.from(
        { length: disputedCriterion.max - disputedCriterion.min + 1 },
        (_, index) => disputedCriterion.min + index,
      ).sort((a, b) => Math.abs(a - recommended) - Math.abs(b - recommended) || a - b);
      for (const value of span) {
        const option = optionFor(value);
        if (option.segment !== first.segment && !others.has(option.segment)) {
          others.set(option.segment, option);
        }
      }
      options = [first, ...others.values()];
      // „Anders entscheiden“: die Folge für jeden Wert der Skala
      outcomes = [1, 2, 3, 4, 5].map((value) => {
        const option = optionFor(value);
        return { value, segment: option.segment, rulesKept: option.rulesKept };
      });
      const de = (value: number) => String(value).replace('.', ',');
      const facts: SentenceFact[] = [
        {
          key: 'mean',
          value: de(disputedCriterion.mean),
          source: { objectType: 'segmentation_round', label: 'Bewertungen' },
        },
        {
          key: 'recommended',
          value: recommended,
          source: { objectType: 'segment_model', label: 'Segmentmodell' },
        },
      ];
      const stays = current && first.segment === current.segment;
      const outcome = stays
        ? `bleibt ${relationship.name} in „${first.segment}“`
        : `wird ${relationship.name} „${first.segment}“`;
      recommendation = {
        value: recommended,
        // Den Titel „Qualität mit 3 festlegen“ setzt die Seite; der Satz begründet und nennt die Folge
        sentence: `Abgerundet aus dem Mittel ${de(disputedCriterion.mean)}. Mit ${recommended} ${outcome}.`,
        facts,
      };
    }
    // K2-e.5b (E-K2-32, SEG-07): einig, aber noch nicht festgelegt
    const settled = state === 'agreed' ? meansSegment() : null;
    const settle: SegmentMappe['settle'] = settled
      ? {
          segment: settled.type.name,
          description: settled.type.description,
          rulesKept: current ? settled.impactLevel === current.impactLevel : true,
          changesSegment: current ? settled.type.name !== current.segment : true,
        }
      : null;
    const view = segmentMappeSchema.parse({
      relationship,
      round: { id: first.round_id, name: first.round_name, dueDate: first.due_date },
      state,
      threshold: model.threshold,
      submitted: submitted.length,
      total: assignments.length,
      lastSubmittedOn: lastSubmitted ? dayOf(lastSubmitted) : null,
      criteria: criteria.map(({ meanPoints: _points, axis: _axis, ...entry }) => entry),
      disputed: disputedCriterion
        ? {
            key: disputedCriterion.key,
            label: disputedCriterion.label,
            ratings: submitted.flatMap((row) => {
              const rating = ratings.find(
                (entry) => entry.assignment_id === row.id && entry.criterion_key === disputedKey,
              );
              return rating?.ist == null
                ? []
                : [
                    {
                      rater: row.rater ?? '–',
                      function: row.function,
                      value: scaleOf(rating.ist),
                      rationale: rating.rationale,
                    },
                  ];
            }),
          }
        : null,
      current,
      recommendation,
      options,
      outcomes,
      decision:
        decision && decidedAfter
          ? {
              value: disputedKey ? (decision.consolidated?.[disputedKey] ?? null) : null,
              segment: current?.segment ?? '–',
              by: decision.by ?? '–',
              at: new Date(decision.decided_at).toISOString(),
              reason: decision.reason,
            }
          : null,
      proposal,
      settle,
      criteriaRatings: model.criteria.flatMap((criterion) => {
        const entries = submitted.flatMap((row) => {
          const rating = ratings.find(
            (entry) => entry.assignment_id === row.id && entry.criterion_key === criterion.key,
          );
          return rating?.ist == null
            ? []
            : [
                {
                  rater: row.rater ?? '–',
                  function: row.function,
                  value: scaleOf(rating.ist),
                  rationale: rating.rationale,
                },
              ];
        });
        return entries.length
          ? [{ key: criterion.key, label: criterion.name, ratings: entries }]
          : [];
      }),
      history: await historyOf(tx, orgId, relationshipId),
      canDecide: state === 'open' || state === 'proposal' || settle !== null,
    });
    const groups = [
      ...new Map(
        submitted.map((row) => [
          `${row.business_unit_id}:${row.material_group_id ?? ''}`,
          { businessUnitId: row.business_unit_id, materialGroupId: row.material_group_id },
        ]),
      ).values(),
    ];
    return { view, model, groups, segmentFor, meansSegment };
  }
}

/** Der offene Vorschlag „Segment vorschlagen“ einer Beziehung (K2-e.4b), sonst null */
async function openProposal(
  tx: TenantTransaction,
  orgId: string,
  relationshipId: string,
  model: Model,
): Promise<SegmentMappe['proposal']> {
  const [draft] = (
    await tx.execute<{ id: string; content: string; created_at: Date | string }>(sql`
      select id, content, created_at from ai_draft
      where org_id = ${orgId} and kind = 'segment_proposal' and object_id = ${relationshipId}
        and status = 'draft'
      order by created_at desc limit 1`)
  ).rows;
  if (!draft) return null;
  const parsed = segmentProposalContentSchema.safeParse(JSON.parse(draft.content));
  if (!parsed.success) return null;
  const content = parsed.data;
  const target = model.types.find(
    (type) =>
      type.impactLevel === content.to.impactLevel && type.qualityLevel === content.to.qualityLevel,
  );
  return {
    draftId: draft.id,
    createdOn: dayOf(draft.created_at),
    from: content.from.segment,
    to: content.to.segment,
    toDescription: target?.description ?? '',
    rulesKept: content.to.impactLevel === content.from.impactLevel,
    criteria: content.criteria,
    commitments: content.commitments,
    spendChange: content.spendChange,
  };
}

/** K2-e.5b: Verlauf der Entscheidungen (Ganzes), neueste zuerst, mit Segment der jeweiligen Version */
async function historyOf(
  tx: TenantTransaction,
  orgId: string,
  relationshipId: string,
): Promise<SegmentMappe['history']> {
  const rows = (
    await tx.execute<{
      version: number;
      decided_at: Date | string;
      by: string | null;
      reason: string;
      origin: 'round' | 'manual' | 'merged';
      segment: string | null;
    }>(sql`
      select d.version, d.decided_at, u.name as by, d.reason, d.origin,
        (select t.name from segment_type t
          join segment_model m on m.id = t.model_id
          where m.org_id = ${orgId} and m.version = d.model_version
            and t.impact_level = d.ist_impact_level and t.quality_level = d.ist_quality_level
          limit 1) as segment
      from segment_decision d
      left join app_user u on u.id = d.decided_by
      where d.relationship_id = ${relationshipId} and d.scope = 'total'
      order by d.version desc`)
  ).rows;
  return rows.map((row) => ({
    version: row.version,
    decidedAt: new Date(row.decided_at).toISOString(),
    by: row.by ?? '–',
    segment: row.segment ?? '–',
    reason: row.reason,
    origin: row.origin,
  }));
}
