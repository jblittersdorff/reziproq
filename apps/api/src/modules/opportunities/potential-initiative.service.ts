import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, auditedChange, currentTime, desc, eq, schema, sql } from '@reziproq/db';
import {
  type CreatedPotentialInitiative,
  createdPotentialInitiativeSchema,
  leverTemplates,
  type OpportunityTemplateKey,
  type PotentialInitiative,
  type PotentialInitiativeProposal,
  potentialInitiativeSchema,
} from '@reziproq/shared';
import { actorOf } from '../audit/actor.js';
import { valueOpportunityAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { ImpactService } from '../impact/impact.service.js';
import { type JbpScope, JbpService } from '../jbp/jbp.service.js';
import { JbpInitiativesService } from '../jbp/jbp-initiatives.service.js';
import { JbpTopicsService } from '../jbp/jbp-topics.service.js';
import { berlinDate } from '../today/berlin.js';
import { templateBenefits, templateGoals, templateImpact, templateShareText } from './templates.js';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const conflict = (code: string) => new ConflictException({ statusCode: 409, code });

type OpportunityRow = typeof schema.valueOpportunity.$inferSelect;

/** Stand des Vorschlags: Anlegen gilt nur für genau diesen (wie Mappe und Wertbericht) */
const proposalToken = (proposal: PotentialInitiativeProposal) =>
  createHash('sha256').update(JSON.stringify(proposal)).digest('base64url').slice(0, 24);

/**
 * WK-01 (K4-f.3, E-K4-34, Drehbuch K4 Schritt 3, T4-06): Reziproq bereitet aus einem Potenzial
 * des Wertfinders eine Initiative vor, mit Rechenregel (Hebel der Vorlage), GuV-Zeile, Wirkungsart
 * und Baseline aus der jüngsten eingefrorenen Baseline desselben Hebels der Beziehung. Anlegen
 * ist bindend (Token) und nur für Admin oder SRO: Das Potenzial wird, falls noch nicht geschehen,
 * als Thema übernommen (E-K4-24); im Entwurf des Plans entsteht die Initiative geteilt aus dem
 * Thema, sonst intern, und der Plan bleibt, wie er freigegeben ist. Der Lieferant sieht nur das
 * Thema, nie Zahlen (E-K0-31). Gerechnet wird hier nichts: Die Baseline ist ein vorhandener Wert.
 */
@Injectable()
export class PotentialInitiativeService {
  constructor(
    @Inject(JbpService) private readonly jbp: JbpService,
    @Inject(JbpTopicsService) private readonly topics: JbpTopicsService,
    @Inject(JbpInitiativesService) private readonly initiatives: JbpInitiativesService,
    @Inject(ImpactService) private readonly impact: ImpactService,
  ) {}

  private scope<T>(
    auth: AuthContext,
    relationshipId: string,
    work: (scope: JbpScope) => Promise<T>,
  ) {
    if (!auth.organization?.buyer || !can(auth, 'wirkung.sehen')) throw forbidden();
    return this.jbp.buyer(auth, relationshipId, work);
  }

  /** Wie beim Übernehmen: SRO der Beziehung oder Admin; dazu Initiativen und Wirkung bearbeiten */
  private canCreate(scope: JbpScope) {
    return (
      !scope.auth.supportOrganization &&
      (scope.auth.orgRole === 'admin' || scope.teamRole === 'sro') &&
      this.initiatives.canEdit(scope) &&
      can(scope.auth, 'wirkung.bearbeiten', { teamRole: scope.teamRole })
    );
  }

  proposal(auth: AuthContext, relationshipId: string, id: string): Promise<PotentialInitiative> {
    return this.scope(auth, relationshipId, async (scope) => (await this.prepare(scope, id)).view);
  }

  async create(
    auth: AuthContext,
    relationshipId: string,
    id: string,
    token: string,
  ): Promise<CreatedPotentialInitiative> {
    return this.scope(auth, relationshipId, async (scope) => {
      const { view, row, open } = await this.prepare(scope, id);
      if (!open) throw conflict('nicht_offen');
      if (!view.canCreate || !view.plan) throw forbidden();
      if (view.token !== token) throw conflict('stand_geaendert');
      const key = row.templateKey as OpportunityTemplateKey;
      const topicId =
        row.adoptedTopicId ??
        (await this.topics.propose(scope, {
          // wie „Als Thema übernehmen“ in der Mappe (K4-d.4): Titel des Potenzials, Text ohne Zahl
          title: row.title,
          description: templateShareText[key],
        }));
      const internal = view.visibility === 'internal';
      const created = await this.initiatives.create(
        scope,
        {
          title: view.title,
          goal: view.goal,
          benefitBuyer: view.benefitBuyer,
          benefitSupplier: view.benefitSupplier,
          ownerBuyerName: view.ownerBuyerName,
          ownerSupplierName: view.ownerSupplierName,
          ownerUserId: scope.auth.userId,
          startsOn: view.startsOn,
          endsOn: view.endsOn,
          // Im Entwurf führt die Initiative das Thema zusammen; intern bleibt das Thema im Plan
          ...(internal ? {} : { topicIds: [topicId] }),
        },
        { internal },
      );
      const initiativeId = created.initiative.id;
      await this.impact.setup(scope, initiativeId, {
        lever: view.lever,
        pnlLineKey: view.pnlLine.key,
        effectType: view.effectType,
        effectiveFrom: null,
      });
      if (view.baseline) {
        await this.impact.freeze(scope, initiativeId, {
          inputs: view.baseline.inputs,
          changeReason: null,
        });
      }
      const actor = await actorOf(scope.tx, auth, scope.orgId);
      await auditedChange(scope.tx, actor, valueOpportunityAudit, async () => {
        await scope.tx
          .update(schema.valueOpportunity)
          .set({
            status: 'adopted',
            adoptedTopicId: topicId,
            initiativeId,
            decidedBy: row.decidedBy ?? auth.userId,
            decidedAt: row.decidedAt ?? currentTime(),
          })
          .where(eq(schema.valueOpportunity.id, row.id));
        return {
          objectId: row.id,
          relationshipId: scope.relationshipId,
          action: 'updated' as const,
          before: { status: row.status, initiative_id: null },
          after: { status: 'adopted', adopted_topic_id: topicId, initiative_id: initiativeId },
          result: undefined,
        };
      });
      return createdPotentialInitiativeSchema.parse({
        initiativeId,
        relationshipId: scope.relationshipId,
        visibility: view.visibility,
        baselineFrozen: Boolean(view.baseline),
      });
    });
  }

  private async prepare(scope: JbpScope, id: string) {
    const { tx } = scope;
    const [row] = await tx
      .select()
      .from(schema.valueOpportunity)
      .where(
        and(
          eq(schema.valueOpportunity.id, id),
          eq(schema.valueOpportunity.orgId, scope.orgId),
          eq(schema.valueOpportunity.relationshipId, scope.relationshipId),
        ),
      );
    if (!row) throw notFound();
    // Offen ist ein neues Potenzial oder eines, das als Thema übernommen ist und noch keine
    // Initiative hat (Mappe „Wertpotenzial fürs JBP“, E-K4-24)
    const open = row.status === 'new' || (row.status === 'adopted' && !row.initiativeId);
    const key = row.templateKey as OpportunityTemplateKey;
    const impact = templateImpact[key];
    const [plan] = await tx
      .select({
        id: schema.jbp.id,
        status: schema.jbp.status,
        version: schema.jbp.version,
        year: schema.jbp.year,
      })
      .from(schema.jbp)
      .where(eq(schema.jbp.relationshipId, scope.relationshipId))
      .orderBy(desc(schema.jbp.version))
      .limit(1);
    const [relationship] = await tx
      .select({ name: schema.organization.name })
      .from(schema.relationship)
      .innerJoin(schema.organization, eq(schema.organization.id, schema.relationship.supplierOrgId))
      .where(eq(schema.relationship.id, scope.relationshipId));
    const lines = await this.impact.ensureLines(tx, scope.orgId);
    const line = lines.find((entry) => entry.key === impact.pnlLineKey);
    const today = berlinDate(currentTime());
    // Gilt der Plan oder liegt er zur Freigabe, ändert die Initiative ihn nicht (E-K4-34): Sie
    // entsteht intern und kommt mit dem nächsten Plan ins JBP, daher bis Ende des Folgejahrs
    const visibility: 'internal' | 'shared' = plan?.status === 'draft' ? 'shared' : 'internal';
    const planYear = plan?.year ?? Number(today.slice(0, 4));
    const endYear = Math.max(
      visibility === 'internal' ? planYear + 1 : planYear,
      Number(today.slice(0, 4)),
    );
    const actor = await actorOf(tx, scope.auth, scope.orgId);
    const view: PotentialInitiativeProposal = {
      potentialId: row.id,
      relationshipId: scope.relationshipId,
      supplier: relationship?.name ?? '',
      title: row.title,
      goal: templateGoals[key],
      benefitBuyer: templateBenefits[key].buyer,
      benefitSupplier: templateBenefits[key].supplier,
      lever: impact.lever,
      effectType: impact.effectType,
      pnlLine: { key: impact.pnlLineKey, name: line?.name ?? impact.pnlLineKey },
      startsOn: today,
      endsOn: `${endYear}-12-31`,
      ownerBuyerName: actor.name,
      ownerSupplierName: plan ? await this.supplierApprover(scope, plan.id) : '–',
      visibility,
      plan: plan ? { year: plan.year, version: plan.version, status: plan.status } : null,
      baseline: await this.latestBaseline(scope, impact.lever),
    };
    const canCreate = open && Boolean(plan) && this.canCreate(scope);
    return {
      row: row as OpportunityRow,
      open,
      view: potentialInitiativeSchema.parse({
        ...view,
        open,
        canCreate,
        token: canCreate ? proposalToken(view) : null,
      }),
    };
  }

  /** Wer beim Lieferanten den Plan zuletzt freigegeben hat (Hollmann: Kim Kaiser), sonst „–“ */
  private async supplierApprover(scope: JbpScope, planId: string) {
    const [approval] = await scope.tx
      .select({ name: schema.jbpApproval.userName })
      .from(schema.jbpApproval)
      .where(
        and(
          eq(schema.jbpApproval.jbpId, planId),
          eq(schema.jbpApproval.side, 'supplier'),
          eq(schema.jbpApproval.decision, 'approved'),
        ),
      )
      .orderBy(desc(schema.jbpApproval.decidedAt))
      .limit(1);
    return approval?.name ?? '–';
  }

  /**
   * Jüngste eingefrorene Baseline desselben Hebels in der Beziehung, je Initiative die letzte
   * Version; nur wenn sie zur aktuellen Vorlage passt und alle Eingaben hat (bei Rheintal: Preis
   * alt 12,34 € aus „Preis Leiterplatten“). Sonst null.
   */
  private async latestBaseline(
    scope: JbpScope,
    lever: PotentialInitiative['lever'],
  ): Promise<PotentialInitiative['baseline']> {
    const template = leverTemplates[lever];
    const [found] = (
      await scope.tx.execute<{
        initiative_id: string;
        title: string;
        version: number;
        inputs: Record<string, string>;
        frozen_on: string;
        frozen_by_name: string;
      }>(sql`select b.initiative_id, i.title, b.version, b.inputs, b.frozen_by_name,
          to_char(b.frozen_at at time zone 'Europe/Berlin', 'YYYY-MM-DD') as frozen_on
        from initiative_baseline b
        join initiative i on i.id = b.initiative_id
        join lateral (
          select imp.lever from initiative_impact imp
          where imp.initiative_id = b.initiative_id
          order by imp.updated_at desc limit 1
        ) imp on true
        where b.relationship_id = ${scope.relationshipId}
          and imp.lever = ${lever}
          and b.lever_template_version = ${template.version}
          and b.version = (select max(b2.version) from initiative_baseline b2
            where b2.initiative_id = b.initiative_id)
        order by b.frozen_at desc, b.id desc
        limit 1`)
    ).rows;
    if (!found) return null;
    const inputs = Object.fromEntries(
      template.baseline.map((field) => [field.key, found.inputs[field.key]]),
    );
    if (Object.values(inputs).some((value) => typeof value !== 'string')) return null;
    return {
      inputs: inputs as Record<string, string>,
      source: {
        initiativeId: found.initiative_id,
        initiativeTitle: found.title,
        version: Number(found.version),
        frozenOn: found.frozen_on,
        frozenByName: found.frozen_by_name,
      },
    };
  }
}
