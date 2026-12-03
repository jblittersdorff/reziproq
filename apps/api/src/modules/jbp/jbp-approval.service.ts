import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  auditedChange,
  currentTime,
  desc,
  eq,
  schema,
  sql,
  type TenantTransaction,
} from '@reziproq/db';
import {
  type DecideJbp,
  type DueItem,
  type JbpApprovalView,
  type JbpContent,
  type JbpVersions,
  jbpApprovalViewSchema,
  jbpContentSchema,
  jbpVersionsSchema,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { ActionsService } from '../actions/actions.service.js';
import { actorOf } from '../audit/actor.js';
import { jbpAudit, jbpReviewRequestAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { EmailService } from '../email/email.service.js';
import type { JbpScope } from './jbp.service.js';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const conflict = (code: string) => new ConflictException({ statusCode: 409, code });

/** Frist für die Prüfung durch den Lieferanten. */
const reviewDays = 14;
/** GP-01 (E-K4-27): Frist für die interne Freigabe durch den Sponsor */
const sponsorDays = 3;

type Plan = {
  id: string;
  status: 'draft' | 'in_review' | 'approved';
  version: number;
  // GP-01 (K4-e.1): Jahr, Änderungen mit Quelle und Termin werden mit eingefroren
  year: number | null;
  changes: schema.PlanChange[];
  meetingId: string | null;
  reviewRequestedAt: Date | null;
};

/**
 * GP-01 (E-K4-27): Der Käufer hat intern freigegeben, wenn seine jüngste Entscheidung zur Version
 * eine Freigabe ist und nach der letzten Rückgabe des Lieferanten kam (neueste zuerst).
 */
function released(decisions: { side: string; decision: string }[]) {
  const buyer = decisions.findIndex((entry) => entry.side === 'buyer');
  const returned = decisions.findIndex(
    (entry) => entry.side === 'supplier' && entry.decision === 'returned',
  );
  return (
    buyer !== -1 &&
    decisions[buyer]?.decision === 'approved' &&
    (returned === -1 || buyer < returned)
  );
}

/**
 * JBP-06: Freigabe des Gemeinsamen Plans. Der SRO gibt den Plan zur Prüfung (damit stimmt der
 * Käufer dieser Version zu), der Lieferant gibt frei oder mit Begründung zurück. Erst mit beiden
 * Freigaben gilt der Plan; der Inhalt wird als Version eingefroren. Den Status ändert für beide
 * Seiten die Funktion app_jbp_transition (Migration 0048), die die Übergänge selbst prüft.
 */
@Injectable()
export class JbpApprovalService {
  constructor(
    @Inject(EmailService) private readonly email: EmailService,
    @Inject(ActionsService) private readonly actions: ActionsService,
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
  ) {}

  private async plan(tx: TenantTransaction, relationshipId: string): Promise<Plan | null> {
    const [row] = await tx
      .select({
        id: schema.jbp.id,
        status: schema.jbp.status,
        version: schema.jbp.version,
        year: schema.jbp.year,
        changes: schema.jbp.changes,
        meetingId: schema.jbp.meetingId,
        reviewRequestedAt: schema.jbp.reviewRequestedAt,
      })
      .from(schema.jbp)
      .where(eq(schema.jbp.relationshipId, relationshipId))
      .orderBy(desc(schema.jbp.version))
      .limit(1);
    return row ?? null;
  }

  /** GP-01 (E-K4-27): Sponsor der Beziehung beim Käufer; ohne Sponsor null */
  private async sponsorOf(tx: TenantTransaction, relationshipId: string) {
    const [row] = (
      await tx.execute<{ user_id: string; name: string }>(sql`select m.user_id, u.name
        from relationship_member m join app_user u on u.id = m.user_id
        where m.relationship_id = ${relationshipId} and m.team_role = 'sponsor'
        order by u.name limit 1`)
    ).rows;
    return row ? { userId: row.user_id, name: row.name } : null;
  }

  /** Entscheidungen zur laufenden Version, neueste zuerst (bei gleicher Zeit nach ID, uuidv7) */
  private decisionsOf(tx: TenantTransaction, plan: Plan) {
    return tx
      .select()
      .from(schema.jbpApproval)
      .where(
        and(eq(schema.jbpApproval.jbpId, plan.id), eq(schema.jbpApproval.version, plan.version)),
      )
      .orderBy(desc(schema.jbpApproval.decidedAt), desc(schema.jbpApproval.id));
  }

  /** Stand der Version: Freigaben gelten nur für den Stand, den die Person gesehen hat */
  private async token(tx: TenantTransaction, plan: Plan) {
    const content = await this.content(tx, plan.id);
    return createHash('sha256')
      .update(
        JSON.stringify({ id: plan.id, version: plan.version, changes: plan.changes, content }),
      )
      .digest('base64url')
      .slice(0, 24);
  }

  /** SRO oder Admin beim Käufer, wie beim Anlegen des Plans (JBP-01). */
  private buyerLead(scope: JbpScope) {
    return (
      scope.side === 'buyer' &&
      can(scope.auth, 'jbp.anlegen', { teamRole: scope.teamRole }) &&
      (scope.auth.orgRole === 'admin' || scope.teamRole === 'sro')
    );
  }

  private supplierEditor(scope: JbpScope) {
    return scope.side === 'supplier' && can(scope.auth, 'jbp.bearbeiten');
  }

  async view(scope: JbpScope): Promise<JbpApprovalView> {
    const { tx } = scope;
    const plan = await this.plan(tx, scope.relationshipId);
    const decisions = plan ? await this.decisionsOf(tx, plan) : [];
    const internal = released(decisions);
    const step: JbpApprovalView['step'] = !plan
      ? 'draft'
      : plan.status === 'approved'
        ? 'approved'
        : plan.status === 'in_review'
          ? internal
            ? 'supplier'
            : 'sponsor'
          : 'draft';
    const sponsor =
      plan && scope.side === 'buyer' ? await this.sponsorOf(tx, scope.relationshipId) : null;
    const mayRelease = plan ? await this.mayRelease(scope) : false;
    const [frozen] =
      plan?.status === 'approved'
        ? await tx
            .select({ approvedAt: schema.jbpVersion.approvedAt })
            .from(schema.jbpVersion)
            .where(
              and(
                eq(schema.jbpVersion.jbpId, plan.id),
                eq(schema.jbpVersion.version, plan.version),
              ),
            )
        : [];
    return jbpApprovalViewSchema.parse({
      hasPlan: Boolean(plan),
      ownSide: scope.side,
      status: plan?.status ?? 'draft',
      version: plan?.version ?? 1,
      decisions: decisions.map((row) => ({
        id: row.id,
        version: row.version,
        side: row.side,
        userName: row.userName,
        decision: row.decision,
        comment: row.comment,
        decidedAt: row.decidedAt.toISOString(),
      })),
      approvedAt: frozen?.approvedAt.toISOString() ?? null,
      canSubmit: plan?.status === 'draft' && this.buyerLead(scope),
      canDecide: step === 'supplier' && this.supplierEditor(scope),
      step,
      sponsorName: sponsor?.name ?? null,
      requestedAt: plan?.reviewRequestedAt?.toISOString() ?? null,
      token: plan ? await this.token(tx, plan) : '',
      canRelease: step === 'sponsor' && mayRelease,
      canReturn: step === 'sponsor' && mayRelease,
      canNewVersion:
        plan?.status === 'approved' && (this.buyerLead(scope) || this.supplierEditor(scope)),
    });
  }

  private async transition(tx: TenantTransaction, planId: string, to: string) {
    try {
      await tx.execute(sql`select app_jbp_transition(${planId}, ${to})`);
    } catch (error) {
      const message = String((error as { cause?: { message?: string } }).cause?.message ?? error);
      if (message.includes('not_allowed')) throw conflict('uebergang_nicht_erlaubt');
      throw error;
    }
  }

  private async decision(
    scope: JbpScope,
    plan: Plan,
    decision: 'approved' | 'returned',
    comment: string | null,
  ) {
    const actor = await actorOf(scope.tx, scope.auth, scope.orgId);
    await scope.tx.insert(schema.jbpApproval).values({
      relationshipId: scope.relationshipId,
      ownerOrgId: scope.orgId,
      visibility: 'shared',
      jbpId: plan.id,
      version: plan.version,
      side: scope.side,
      userId: scope.auth.userId,
      userName: actor.name,
      decision,
      comment,
    });
    return actor;
  }

  /**
   * Zur Freigabe geben (GP-01, E-K4-27): Mit Sponsor geht die Version zur internen Freigabe an ihn;
   * ohne Sponsor (oder gibt der Sponsor selbst) stimmt der Käufer mit der Anfrage zu, und der
   * Lieferant bekommt Mail und Aufgabe (wie JBP-06).
   */
  async submit(scope: JbpScope): Promise<JbpApprovalView> {
    if (!this.buyerLead(scope)) throw forbidden();
    const { tx } = scope;
    const plan = await this.plan(tx, scope.relationshipId);
    if (!plan) throw notFound();
    if (plan.status !== 'draft') throw conflict('plan_nicht_im_entwurf');
    const sponsor = await this.sponsorOf(tx, scope.relationshipId);
    const viaSponsor = sponsor !== null && sponsor.userId !== scope.auth.userId;
    const actor = viaSponsor
      ? await actorOf(tx, scope.auth, scope.orgId)
      : await this.decision(scope, plan, 'approved', null);
    await auditedChange(tx, actor, jbpAudit, async () => {
      await this.transition(tx, plan.id, 'in_review');
      return {
        objectId: plan.id,
        relationshipId: scope.relationshipId,
        action: 'updated' as const,
        before: { version: plan.version, status: plan.status },
        after: { version: plan.version, status: 'in_review' },
        result: undefined,
      };
    });
    if (!viaSponsor) await this.notifySupplier(scope, plan, actor);
    return this.view(scope);
  }

  /** GP-01 (E-K4-27): Wer intern freigibt: der Sponsor, sonst ein Admin */
  private async mayRelease(scope: JbpScope) {
    if (scope.side !== 'buyer' || scope.auth.supportOrganization) return false;
    if (scope.auth.orgRole === 'admin') return true;
    const sponsor = await this.sponsorOf(scope.tx, scope.relationshipId);
    return sponsor?.userId === scope.auth.userId;
  }

  /**
   * GP-01 (K4-e.2a, E-K4-27): interne Freigabe durch den Sponsor, bindend für den Stand, den er
   * gesehen hat (Token). Danach bekommt der Lieferant Mail und Aufgabe.
   */
  async release(scope: JbpScope, token: string): Promise<JbpApprovalView> {
    if (!(await this.mayRelease(scope))) throw forbidden();
    const { tx } = scope;
    const plan = await this.plan(tx, scope.relationshipId);
    if (!plan) throw notFound();
    if (plan.status !== 'in_review') throw conflict('plan_nicht_in_pruefung');
    if (released(await this.decisionsOf(tx, plan))) throw conflict('schon_freigegeben');
    if (token !== (await this.token(tx, plan))) throw conflict('stand_geaendert');
    const actor = await this.decision(scope, plan, 'approved', null);
    await auditedChange(tx, actor, jbpAudit, async () => ({
      objectId: plan.id,
      relationshipId: scope.relationshipId,
      action: 'updated' as const,
      before: { version: plan.version, status: plan.status },
      after: { version: plan.version, status: plan.status, released_buyer: true },
      result: undefined,
    }));
    await this.notifySupplier(scope, plan, actor);
    return this.view(scope);
  }

  /** GP-01 (E-K4-27): Der Sponsor gibt die Version mit Grund in den Entwurf zurück */
  async returnInternal(scope: JbpScope, comment: string): Promise<JbpApprovalView> {
    if (!(await this.mayRelease(scope))) throw forbidden();
    const { tx } = scope;
    const plan = await this.plan(tx, scope.relationshipId);
    if (!plan) throw notFound();
    if (plan.status !== 'in_review') throw conflict('plan_nicht_in_pruefung');
    if (released(await this.decisionsOf(tx, plan))) throw conflict('schon_freigegeben');
    const actor = await this.decision(scope, plan, 'returned', comment);
    await auditedChange(tx, actor, jbpAudit, async () => {
      await this.transition(tx, plan.id, 'draft');
      return {
        objectId: plan.id,
        relationshipId: scope.relationshipId,
        action: 'updated' as const,
        before: { version: plan.version, status: plan.status },
        after: { version: plan.version, status: 'draft' },
        result: undefined,
      };
    });
    return this.view(scope);
  }

  /** Mail an die Personen des Lieferanten, die der Käufer eingeladen hat und die angenommen haben. */
  private async notifySupplier(
    scope: JbpScope,
    plan: Plan,
    actor: Awaited<ReturnType<typeof actorOf>>,
  ) {
    const { tx } = scope;
    const [buyer] = await tx
      .select({ name: schema.organization.name })
      .from(schema.organization)
      .where(eq(schema.organization.id, scope.orgId));
    const recipients = await tx
      .select({ email: schema.invitation.email, userId: schema.invitation.acceptedUserId })
      .from(schema.invitation)
      .where(
        and(
          eq(schema.invitation.relationshipId, scope.relationshipId),
          sql`${schema.invitation.acceptedUserId} is not null`,
          sql`${schema.invitation.revokedAt} is null`,
        ),
      )
      .orderBy(asc(schema.invitation.email));
    const deadline = new Date(currentTime().getTime() + reviewDays * 86_400_000)
      .toISOString()
      .slice(0, 10);
    for (const recipient of recipients) {
      await auditedChange(tx, actor, jbpReviewRequestAudit, async () => ({
        objectId: `${plan.id}:${recipient.userId}`,
        relationshipId: scope.relationshipId,
        action: 'created' as const,
        after: { recipient: recipient.email, version: plan.version },
        result: undefined,
        email: this.email.prepare({
          recipient: recipient.email,
          template: 'approval',
          locale: 'de',
          title: `Gemeinsamer Plan ${buyer?.name ?? ''}`.trim(),
          deadline,
          link: `/kunden/${scope.relationshipId}/plan/freigabe`,
        }),
      }));
    }
  }

  /** Der Lieferant gibt frei oder mit Begründung zurück. */
  async decide(scope: JbpScope, input: DecideJbp): Promise<JbpApprovalView> {
    if (!this.supplierEditor(scope)) throw forbidden();
    const { tx } = scope;
    const plan = await this.plan(tx, scope.relationshipId);
    if (!plan) throw notFound();
    if (plan.status !== 'in_review') throw conflict('plan_nicht_in_pruefung');
    // GP-01 (E-K4-27): erst nach der internen Freigabe des Käufers
    if (!released(await this.decisionsOf(tx, plan))) throw conflict('intern_nicht_freigegeben');
    const actor = await this.decision(scope, plan, input.decision, input.comment);
    const to = input.decision === 'approved' ? 'approved' : 'draft';
    await auditedChange(tx, actor, jbpAudit, async () => {
      if (to === 'approved') {
        await tx.insert(schema.jbpVersion).values({
          relationshipId: scope.relationshipId,
          ownerOrgId: scope.orgId,
          visibility: 'shared',
          jbpId: plan.id,
          version: plan.version,
          content: await this.content(tx, plan.id),
          year: plan.year,
          changes: plan.changes,
          meetingId: plan.meetingId,
          // ZA-01: Eine Version entsteht erst mit der Freigabe der zweiten Seite.
          confirmState: 'both_confirmed',
        });
      }
      await this.transition(tx, plan.id, to);
      return {
        objectId: plan.id,
        relationshipId: scope.relationshipId,
        action: to === 'approved' ? ('approved' as const) : ('updated' as const),
        before: { version: plan.version, status: plan.status },
        after: { version: plan.version, status: to },
        result: undefined,
      };
    });
    return this.view(scope);
  }

  /** Neue Version: Der Inhalt wird wieder änderbar und braucht erneut beide Freigaben. */
  async newVersion(scope: JbpScope): Promise<JbpApprovalView> {
    if (!this.buyerLead(scope) && !this.supplierEditor(scope)) throw forbidden();
    const { tx } = scope;
    const plan = await this.plan(tx, scope.relationshipId);
    if (!plan) throw notFound();
    if (plan.status !== 'approved') throw conflict('plan_nicht_freigegeben');
    const actor = await actorOf(tx, scope.auth, scope.orgId);
    await auditedChange(tx, actor, jbpAudit, async () => {
      await this.transition(tx, plan.id, 'new_version');
      return {
        objectId: plan.id,
        relationshipId: scope.relationshipId,
        action: 'updated' as const,
        before: { version: plan.version, status: plan.status },
        after: { version: plan.version + 1, status: 'draft' },
        result: undefined,
      };
    });
    return this.view(scope);
  }

  async versions(scope: JbpScope): Promise<JbpVersions> {
    const plan = await this.plan(scope.tx, scope.relationshipId);
    const rows = plan
      ? await scope.tx
          .select()
          .from(schema.jbpVersion)
          .where(eq(schema.jbpVersion.jbpId, plan.id))
          .orderBy(desc(schema.jbpVersion.version))
      : [];
    return jbpVersionsSchema.parse({
      versions: rows.map((row) => ({
        version: row.version,
        approvedAt: row.approvedAt.toISOString(),
        content: row.content,
      })),
    });
  }

  /** Inhalt zum Einfrieren: Themen, Initiativen und Zusagen, wie beide Seiten sie sehen. */
  private async content(tx: TenantTransaction, planId: string): Promise<JbpContent> {
    const topics = await tx
      .select({
        title: schema.jbpTopic.title,
        side: schema.jbpTopic.side,
        status: schema.jbpTopic.status,
      })
      .from(schema.jbpTopic)
      .where(eq(schema.jbpTopic.jbpId, planId))
      .orderBy(asc(schema.jbpTopic.side), asc(schema.jbpTopic.priority));
    const initiatives = await tx
      .select({
        title: schema.initiative.title,
        goal: schema.initiative.goal,
        benefitBuyer: schema.initiative.benefitBuyer,
        benefitSupplier: schema.initiative.benefitSupplier,
        ownerBuyerName: schema.initiative.ownerBuyerName,
        ownerSupplierName: schema.initiative.ownerSupplierName,
        startsOn: schema.initiative.startsOn,
        endsOn: schema.initiative.endsOn,
      })
      .from(schema.initiative)
      .where(and(eq(schema.initiative.jbpId, planId), eq(schema.initiative.visibility, 'shared')))
      .orderBy(asc(schema.initiative.startsOn), asc(schema.initiative.title));
    const commitments = await tx
      .select({
        title: schema.commitment.title,
        side: schema.commitment.side,
        ownerName: schema.commitment.ownerName,
        dueOn: schema.commitment.dueOn,
      })
      .from(schema.commitment)
      .where(eq(schema.commitment.jbpId, planId))
      .orderBy(asc(schema.commitment.side), asc(schema.commitment.dueOn));
    return jbpContentSchema.parse({ topics, initiatives, commitments });
  }

  /**
   * Start (JBP-06): Plan in Prüfung erscheint beim Lieferanten als Aufgabe, erst nach der internen
   * Freigabe (GP-01). Beim Käufer bekommt der Sponsor „Gemeinsamen Plan freigeben“ (E-K4-27).
   */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    if (auth.organization?.buyer) return this.sponsorItems(auth);
    if (!can(auth, 'jbp.bearbeiten')) return [];
    const items: DueItem[] = [];
    await this.actions.eachRelationship(
      auth,
      async (tx, entry) => {
        const plan = await this.plan(tx, entry.relationshipId);
        if (plan?.status !== 'in_review') return;
        if (!released(await this.decisionsOf(tx, plan))) return;
        const [submitted] = await tx
          .select({ at: schema.jbpApproval.decidedAt })
          .from(schema.jbpApproval)
          .where(
            and(
              eq(schema.jbpApproval.jbpId, plan.id),
              eq(schema.jbpApproval.version, plan.version),
              eq(schema.jbpApproval.side, 'buyer'),
            ),
          )
          .orderBy(desc(schema.jbpApproval.decidedAt))
          .limit(1);
        const due = new Date((submitted?.at ?? currentTime()).getTime() + reviewDays * 86_400_000);
        items.push({
          id: plan.id,
          kind: 'review',
          supplier: entry.counterpart,
          detail: null,
          dueDate: due.toISOString().slice(0, 10),
          href: `${entry.base}/plan/freigabe`,
        });
      },
      'jbp.sehen',
    );
    return items;
  }

  /**
   * GP-01 (E-K4-27): Fristen des Sponsors, drei Tage nach der Anfrage des SRO. Eine Abfrage für alle
   * Beziehungen, in denen die Person Sponsor ist (Heute fragt bei jedem Aufruf).
   */
  private async sponsorItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization || !can(auth, 'jbp.sehen')) return [];
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) => {
        const rows = (
          await tx.execute<{
            id: string;
            relationship_id: string;
            version: number;
            year: number | null;
            requested_at: Date | string | null;
            supplier: string;
          }>(sql`select p.id, p.relationship_id, p.version, p.year,
              p.review_requested_at as requested_at, coalesce(side.display_name, org.name) as supplier
            from jbp p
            join relationship r on r.id = p.relationship_id
            join organization org on org.id = r.supplier_org_id
            left join relationship_side side on side.relationship_id = r.id
              and side.org_id = ${organization.id}
            join relationship_member m on m.relationship_id = p.relationship_id
              and m.team_role = 'sponsor' and m.user_id = ${auth.userId}
            where p.status = 'in_review' and r.buyer_org_id = ${organization.id}
              and p.version = (select max(x.version) from jbp x
                where x.relationship_id = p.relationship_id)
            order by p.id`)
        ).rows;
        const items: DueItem[] = [];
        for (const row of rows) {
          const decisions = await tx
            .select({ side: schema.jbpApproval.side, decision: schema.jbpApproval.decision })
            .from(schema.jbpApproval)
            .where(
              and(
                eq(schema.jbpApproval.jbpId, row.id),
                eq(schema.jbpApproval.version, row.version),
              ),
            )
            .orderBy(desc(schema.jbpApproval.decidedAt), desc(schema.jbpApproval.id));
          if (released(decisions)) continue;
          const requested = row.requested_at ? new Date(row.requested_at) : currentTime();
          items.push({
            id: row.id,
            kind: 'plan_release',
            supplier: row.supplier,
            detail:
              row.year !== null
                ? `Gemeinsamer Plan ${row.year}, Version ${row.version}`
                : `Gemeinsamer Plan, Version ${row.version}`,
            dueDate: new Date(requested.getTime() + sponsorDays * 86_400_000)
              .toISOString()
              .slice(0, 10),
            href: `/beziehungen/${row.relationship_id}/plan`,
            relationshipId: row.relationship_id,
          });
        }
        return items;
      },
      { readOnly: true },
    );
  }
}
