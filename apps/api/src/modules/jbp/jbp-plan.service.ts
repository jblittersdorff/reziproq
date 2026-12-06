import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { and, currentTime, desc, eq, schema, sql } from '@reziproq/db';
import { type PlanPage, planPageSchema } from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { JbpService } from './jbp.service.js';
import { JbpApprovalService } from './jbp-approval.service.js';
import { JbpInitiativesService } from './jbp-initiatives.service.js';
import { JbpScorecardService } from './jbp-scorecard.service.js';

// GP-01 (K4-e.2b, Vorlage P-Freigabe): Seite des Gemeinsamen Plans beim Käufer. Liest den Plan, die
// Freigabe nach GP-01 (E-K4-27), Initiativen, Themen ohne Initiative, Scorecard und die geltende
// Version mit ihren Freigaben. Werte der Initiativen stehen im Wertkonto, nicht hier.

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const iso = (value: Date | string) =>
  (value instanceof Date ? value : new Date(value)).toISOString();

type ValidContent = { initiatives?: { title?: string }[] };

@Injectable()
export class JbpPlanService {
  constructor(
    @Inject(JbpService) private readonly jbp: JbpService,
    @Inject(JbpApprovalService) private readonly approval: JbpApprovalService,
    @Inject(JbpInitiativesService) private readonly initiatives: JbpInitiativesService,
    @Inject(JbpScorecardService) private readonly scorecard: JbpScorecardService,
  ) {}

  page(auth: AuthContext, relationshipId: string): Promise<PlanPage> {
    if (!auth.organization?.buyer) throw forbidden();
    return this.jbp.buyer(auth, relationshipId, async (scope) => {
      const { tx, orgId } = scope;
      const approval = await this.approval.view(scope);
      const [names] = (
        await tx.execute<{ supplier: string; today: string }>(sql`
          select coalesce(side.display_name, org.name) as supplier,
            to_char(app_now() at time zone 'Europe/Berlin', 'YYYY-MM-DD') as today
          from relationship r join organization org on org.id = r.supplier_org_id
          left join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
          where r.id = ${relationshipId}`)
      ).rows;
      const supplier = names?.supplier ?? '';
      const today = names?.today ?? currentTime().toISOString().slice(0, 10);
      const [plan] = await tx
        .select()
        .from(schema.jbp)
        .where(eq(schema.jbp.relationshipId, relationshipId))
        .orderBy(desc(schema.jbp.version))
        .limit(1);
      if (!plan) {
        return planPageSchema.parse({
          relationshipId,
          supplier,
          hasPlan: false,
          year: null,
          version: 1,
          approval,
          draft: null,
          changes: [],
          initiatives: [],
          topics: [],
          scorecard: null,
          valid: null,
          supplierContact: null,
          canEdit: this.initiatives.canEdit(scope),
          today,
        });
      }
      const [valid] = await tx
        .select()
        .from(schema.jbpVersion)
        .where(eq(schema.jbpVersion.jbpId, plan.id))
        .orderBy(desc(schema.jbpVersion.version))
        .limit(1);
      const approvalsOf = (version: number) =>
        tx
          .select()
          .from(schema.jbpApproval)
          .where(
            and(
              eq(schema.jbpApproval.jbpId, plan.id),
              eq(schema.jbpApproval.version, version),
              eq(schema.jbpApproval.decision, 'approved'),
            ),
          )
          .orderBy(desc(schema.jbpApproval.decidedAt), desc(schema.jbpApproval.id));
      const validApprovals = valid ? await approvalsOf(valid.version) : [];
      const buyerApproval = validApprovals.find((row) => row.side === 'buyer');
      const supplierApproval = validApprovals.find((row) => row.side === 'supplier');
      const [contact] = await tx
        .select({ name: schema.jbpApproval.userName })
        .from(schema.jbpApproval)
        .where(and(eq(schema.jbpApproval.jbpId, plan.id), eq(schema.jbpApproval.side, 'supplier')))
        .orderBy(desc(schema.jbpApproval.decidedAt), desc(schema.jbpApproval.id))
        .limit(1);
      const [meeting] = plan.meetingId
        ? await tx
            .select({
              id: schema.meeting.id,
              title: schema.meeting.title,
              startsAt: schema.meeting.startsAt,
            })
            .from(schema.meeting)
            .where(eq(schema.meeting.id, plan.meetingId))
        : [];
      const [drafter] =
        plan.draftedBy && plan.draftedBy !== 'reziproq'
          ? await tx
              .select({ name: schema.appUser.name })
              .from(schema.appUser)
              .where(eq(schema.appUser.id, plan.draftedBy))
          : [];
      const list = await this.initiatives.list(scope);
      // Neu ist, was die geltende Version nicht hat (nur solange die laufende nicht gilt)
      const validTitles = new Set(
        ((valid?.content as ValidContent | undefined)?.initiatives ?? []).map(
          (entry) => entry.title ?? '',
        ),
      );
      const fresh = plan.status !== 'approved' && valid !== undefined;
      const topics = (
        await tx.execute<{
          id: string;
          title: string;
          side: 'buyer' | 'supplier';
          status: 'proposed' | 'parked';
          park_reason: string | null;
          parked_in_version: number | null;
          created_by_name: string;
        }>(sql`select id, title, side, status, park_reason, parked_in_version, created_by_name
          from jbp_topic
          where jbp_id = ${plan.id} and status in ('proposed', 'parked')
          order by (status = 'parked'), side, priority`)
      ).rows;
      const card = await this.scorecard.view(scope);
      return planPageSchema.parse({
        relationshipId,
        supplier,
        hasPlan: true,
        year: plan.year,
        version: plan.version,
        approval,
        draft:
          plan.draftedBy || plan.meetingId
            ? {
                byReziproq: plan.draftedBy === 'reziproq',
                byName: drafter?.name ?? null,
                at: plan.draftedAt ? iso(plan.draftedAt) : null,
                meeting: meeting
                  ? { id: meeting.id, title: meeting.title, startsAt: iso(meeting.startsAt) }
                  : null,
              }
            : null,
        changes: plan.changes,
        initiatives: list.initiatives.map((entry) => {
          const next = entry.milestones
            .filter((milestone) => milestone.doneOn === null)
            .sort((a, b) => a.dueOn.localeCompare(b.dueOn))[0];
          return {
            id: entry.id,
            title: entry.title,
            buyerName: entry.ownerBuyerName,
            supplierName: entry.ownerSupplierName,
            status: entry.status,
            isNew: fresh && !validTitles.has(entry.title),
            startsOn: entry.startsOn,
            endsOn: entry.endsOn,
            next: next ? { title: next.title, dueOn: next.dueOn } : null,
          };
        }),
        topics: topics.map((row) => ({
          id: row.id,
          title: row.title,
          side: row.side,
          byName: row.created_by_name,
          status: row.status,
          parkReason: row.park_reason,
          parkedInVersion: row.parked_in_version,
        })),
        scorecard: card.kpis.length > 0 ? { kpis: card.kpis } : null,
        valid: valid
          ? {
              version: valid.version,
              year: valid.year,
              approvedAt: iso(valid.approvedAt),
              buyerName: buyerApproval?.userName ?? null,
              buyerAt: buyerApproval ? iso(buyerApproval.decidedAt) : null,
              supplierName: supplierApproval?.userName ?? null,
            }
          : null,
        supplierContact: contact?.name ?? null,
        canEdit: this.initiatives.canEdit(scope),
        today,
      }) satisfies PlanPage;
    });
  }
}
