import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { auditedChange, currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  applyMandatePoints,
  type DueItem,
  type MandateProposalDecision,
  type MandateProposalView,
  mandateCapsSchema,
  mandateGoalSchema,
  mandateLimitSchema,
  mandateProposalPointSchema,
  mandateProposalViewSchema,
  mandateSourceSchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { TenantDatabase } from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import { actorOf } from '../audit/actor.js';
import { mandateAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { berlinDate } from '../today/berlin.js';
import { mandateConfirmTool } from './mandates.service.js';

// MV-01 (K6-d.2, E-K6-15, Vorlage K6-Mandat): Mappe „Mandat <Lieferant> an die Strategie
// anpassen“. Die zuständige Person übernimmt alle Punkte, prüft einzeln oder lehnt mit Grund ab;
// bindend mit Token. Übernommenes wird eine neue Mandatsversion mit Herkunft Strategie; die Stufen
// ändert ein Vorschlag nie. Laufende Deals bleiben beim Mandat, unter dem sie geprüft wurden.

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);
/** E-K6-3: Erinnerung nach 5 Arbeitstagen; als Frist in Heute eine Woche */
const dueDays = 7;
/** E-K6-3: Hinweis an den Lead nach 10 Tagen */
const leadAfterDays = 10;

type Session = { tx: TenantTransaction; orgId: string };

@Injectable()
export class MandateProposalsService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  private run<T>(auth: AuthContext, work: (session: Session) => Promise<T>) {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'lieferanten.sehen')) throw notFound();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, (tx) =>
      work({ tx, orgId: organization.id }),
    );
  }

  view(auth: AuthContext, id: string): Promise<MandateProposalView> {
    return this.run(auth, (session) => this.read(auth, session, id));
  }

  token(auth: AuthContext, id: string): Promise<{ confirm: string }> {
    return this.run(auth, async (session) => {
      const view = await this.read(auth, session, id);
      if (!view.canDecide) throw forbidden();
      return {
        confirm: await issueConfirmToken(session.tx, {
          orgId: session.orgId,
          userId: auth.userId,
          purpose: mandateConfirmTool,
          objectType: 'mandate_proposal',
          objectId: id,
        }),
      };
    });
  }

  decide(
    auth: AuthContext,
    id: string,
    body: MandateProposalDecision,
  ): Promise<MandateProposalView> {
    return this.run(auth, async (session) => {
      const { tx } = session;
      const view = await this.read(auth, session, id);
      if (!view.canDecide) throw forbidden();
      if (
        !(await consumeConfirmToken(tx, body.token, mandateConfirmTool, 'mandate_proposal', id))
      ) {
        throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
      }
      const changed = view.points.filter((point) => point.status !== 'bleibt');
      const accepted = new Set(
        body.decision === 'uebernehmen'
          ? changed.map((point) => point.key)
          : body.decision === 'teilweise'
            ? (body.accepted ?? []).filter((key) => changed.some((point) => point.key === key))
            : [],
      );
      const points = view.points.map((point) =>
        point.status === 'bleibt'
          ? point
          : {
              ...point,
              decision: accepted.has(point.key) ? ('uebernommen' as const) : ('abgelehnt' as const),
            },
      );
      const now = currentTime();
      if (accepted.size === 0) {
        await tx.execute(sql`
          update mandate_proposal set state = 'abgelehnt', points = ${JSON.stringify(points)}::jsonb,
            decline_reason = ${body.reason ?? null}, decided_by = ${auth.userId}, decided_at = ${now}
          where id = ${id}`);
        return this.read(auth, session, id);
      }
      const newMandateId = await this.newVersion(auth, session, view, points);
      await tx.execute(sql`
        update mandate_proposal set
          state = ${accepted.size === changed.length ? 'uebernommen' : 'teilweise'},
          points = ${JSON.stringify(points)}::jsonb, decided_by = ${auth.userId},
          decided_at = ${now}, new_mandate_id = ${newMandateId},
          decline_reason = ${body.reason ?? null}
        where id = ${id}`);
      return this.read(auth, session, id);
    });
  }

  /** Neue Mandatsversion aus dem geltenden Mandat und den übernommenen Punkten (MV-01 Ablauf 5) */
  private async newVersion(
    auth: AuthContext,
    session: Session,
    view: MandateProposalView,
    points: MandateProposalView['points'],
  ): Promise<string> {
    const { tx, orgId } = session;
    const [current] = (
      await tx.execute<{
        id: string;
        goals: unknown;
        limits: unknown;
        autonomy_caps: unknown;
        sources: unknown;
      }>(sql`
        select id, goals, limits, autonomy_caps, sources from mandate
        where relationship_id = ${view.relationshipId} and status = 'confirmed'`)
    ).rows;
    const base = {
      goals: z.array(mandateGoalSchema).safeParse(current?.goals).data ?? [],
      limits: z.array(mandateLimitSchema).safeParse(current?.limits).data ?? [],
    };
    const caps = mandateCapsSchema.safeParse(current?.autonomy_caps).data ?? {};
    const sources = z.array(mandateSourceSchema).safeParse(current?.sources).data ?? [];
    const next = applyMandatePoints(base, points);
    const strategySource = {
      key: 'strategy',
      type: 'strategy' as const,
      id: view.strategy.versionId,
      title: `Strategie ${view.strategy.group} ${view.strategy.year}, Version ${view.strategy.version}`,
      detail: view.strategy.releasedAt
        ? `freigegeben ${berlinDate(new Date(view.strategy.releasedAt))}`
        : null,
    };
    const actor = await actorOf(tx, auth, orgId);
    const [last] = (
      await tx.execute<{ version: number }>(sql`
        select coalesce(max(version), 0)::int as version from mandate
        where relationship_id = ${view.relationshipId}`)
    ).rows;
    const version = (last?.version ?? 0) + 1;
    const now = currentTime();
    return auditedChange(tx, actor, mandateAudit, async () => {
      if (current) {
        await tx.execute(sql`update mandate set status = 'superseded' where id = ${current.id}`);
      }
      await tx.execute(sql`
        update mandate set status = 'discarded'
        where relationship_id = ${view.relationshipId} and status = 'draft'`);
      const [row] = (
        await tx.execute<{ id: string }>(sql`
          insert into mandate (relationship_id, version, status, goals, limits, autonomy_caps,
            sources, created_by, created_by_name, created_at, confirmed_by, confirmed_by_name,
            confirmed_at)
          values (${view.relationshipId}, ${version}, 'confirmed', ${JSON.stringify(next.goals)}::jsonb,
            ${JSON.stringify(next.limits)}::jsonb, ${JSON.stringify(caps)}::jsonb,
            ${JSON.stringify([...sources.filter((source) => source.key !== 'strategy'), strategySource])}::jsonb,
            ${auth.userId}, ${actor.name}, ${now}, ${auth.userId}, ${actor.name}, ${now})
          returning id`)
      ).rows;
      if (!row) throw new Error('Mandat nicht angelegt');
      return {
        objectId: row.id,
        relationshipId: view.relationshipId,
        action: 'created',
        after: { version, status: 'confirmed' },
        result: row.id,
      };
    });
  }

  private async read(
    auth: AuthContext,
    session: Session,
    id: string,
  ): Promise<MandateProposalView> {
    const { tx, orgId } = session;
    const [row] = (
      await tx.execute<{
        id: string;
        relationship_id: string;
        supplier: string;
        state: MandateProposalView['state'];
        points: unknown;
        owner_id: string;
        owner_name: string;
        decided_by: string | null;
        decided_at: Date | string | null;
        decline_reason: string | null;
        version_id: string;
        group_id: string;
        group_name: string;
        year: number;
        version: number;
        released_at: Date | string | null;
        released_by: string | null;
        lead: string | null;
        mandate_version: number | null;
        mandate_confirmed_at: Date | string | null;
      }>(sql`
        select p.id, p.relationship_id, coalesce(side.display_name, o.name) as supplier, p.state,
          p.points, u.id as owner_id, u.name as owner_name, d.name as decided_by, p.decided_at,
          p.decline_reason, v.id as version_id, g.id as group_id, g.name as group_name, v.year,
          v.version, v.released_at, rb.name as released_by, l.name as lead,
          m.version as mandate_version, m.confirmed_at as mandate_confirmed_at
        from mandate_proposal p
        join relationship r on r.id = p.relationship_id and r.buyer_org_id = ${orgId}
        join organization o on o.id = r.supplier_org_id
        join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
        join app_user u on u.id = p.owner_user_id
        left join app_user d on d.id = p.decided_by
        join strategy_version v on v.id = p.strategy_version_id
        join material_group g on g.id = v.material_group_id
        left join app_user rb on rb.id = v.released_by
        left join app_user l on l.id = g.lead_user_id
        left join mandate m on m.id = p.mandate_id
        where p.id = ${id}`)
    ).rows;
    if (!row) throw notFound();
    const others = (
      await tx.execute<{ id: string; supplier: string; owner: string; state: string }>(sql`
        select p.id, coalesce(side.display_name, o.name) as supplier, u.name as owner, p.state
        from mandate_proposal p
        join relationship r on r.id = p.relationship_id
        join organization o on o.id = r.supplier_org_id
        join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
        join app_user u on u.id = p.owner_user_id
        where p.strategy_version_id = ${row.version_id} and p.id <> ${id}
        order by supplier`)
    ).rows;
    return mandateProposalViewSchema.parse({
      id: row.id,
      relationshipId: row.relationship_id,
      supplier: row.supplier,
      state: row.state,
      points: z.array(mandateProposalPointSchema).parse(row.points),
      owner: { id: row.owner_id, name: row.owner_name },
      decidedBy: row.decided_by,
      decidedAt: iso(row.decided_at),
      declineReason: row.decline_reason,
      strategy: {
        versionId: row.version_id,
        groupId: row.group_id,
        group: row.group_name,
        year: row.year,
        version: row.version,
        releasedAt: iso(row.released_at),
        releasedBy: row.released_by,
      },
      mandate:
        row.mandate_version !== null
          ? { version: row.mandate_version, confirmedAt: iso(row.mandate_confirmed_at) }
          : null,
      lead: row.lead,
      others,
      canDecide:
        row.state === 'offen' && row.owner_id === auth.userId && can(auth, 'mandat.festlegen'),
    });
  }

  /** Heute: „Mandat <Lieferant> an die Strategie anpassen“ bei der zuständigen Person (MV-01 Ablauf 3) */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'mandat.festlegen')) return [];
    const rows = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) =>
        (
          await tx.execute<{
            id: string;
            relationship_id: string;
            supplier: string;
            created_at: Date | string;
          }>(sql`
            select p.id, p.relationship_id, coalesce(side.display_name, o.name) as supplier,
              p.created_at
            from mandate_proposal p
            join relationship r on r.id = p.relationship_id and r.status = 'active'
            join organization o on o.id = r.supplier_org_id
            join relationship_side side on side.relationship_id = r.id
              and side.org_id = ${organization.id}
            join strategy_version v on v.id = p.strategy_version_id
            join material_group g on g.id = v.material_group_id
            where p.state = 'offen'
              and (p.owner_user_id = ${auth.userId}
                -- E-K6-3: nach 10 Tagen ohne Entscheidung auch beim Lead der Warengruppe
                or (g.lead_user_id = ${auth.userId}
                  and p.created_at <= ${new Date(currentTime().getTime() - leadAfterDays * 86_400_000)}))
            order by p.created_at, p.id`)
        ).rows,
      { readOnly: true },
    );
    return rows.map((row) => ({
      id: row.id,
      kind: 'mandate_proposal' as const,
      supplier: row.supplier,
      detail: row.supplier,
      dueDate: berlinDate(new Date(new Date(row.created_at).getTime() + dueDays * 86_400_000)),
      href: `/mappe/mandat/${row.id}`,
      relationshipId: row.relationship_id,
    }));
  }
}
