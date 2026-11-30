import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { auditedChange, currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type ChangeMandate,
  type ConfirmMandate,
  type DueItem,
  levelsUpTo,
  lowerLevel,
  type MandateCaps,
  type MandateLimit,
  type MandateTask,
  type MandateVersion,
  type MandateView,
  mandateCapsSchema,
  mandateGoalSchema,
  mandateLimitSchema,
  mandateSourceSchema,
  mandateTaskKeys,
  mandateViewSchema,
  type WorkerLevel,
} from '@reziproq/shared';
import { z } from 'zod';
import { type AccountOrganization, TenantDatabase } from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import { workerLevelFor } from '../agents/worker-levels.js';
import { actorOf } from '../audit/actor.js';
import { mandateAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { berlinDate } from '../today/berlin.js';

// MD-01 (K2-g.1, E-K2-51 bis E-K2-54): Mandat je Beziehung, nur für den Käufer. Es gilt die
// bestätigte Version; ein Entwurf von Reziproq liegt daneben. Bestätigen und Ändern binden intern und
// laufen nur mit Token (Werkzeug mandate.confirm, T2-MD1). Wer: Admin, Lead der Beziehung (Lead der
// Haupt-Warengruppe, E-K0-07) oder SRO der Beziehung (Rechte „Mandat bestätigen oder ändern“). Die
// Stufen je Aufgabe senken nur, nie über Mein Agent (T2-14, E-K2-54).

export const mandateConfirmTool = 'mandate.confirm';

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });

type Row = {
  id: string;
  version: number;
  status: MandateVersion['status'];
  goals: unknown;
  limits: unknown;
  autonomy_caps: unknown;
  sources: unknown;
  derived_at: Date | string | null;
  created_by_name: string;
  created_at: Date | string;
  confirmed_by_name: string | null;
  confirmed_at: Date | string | null;
};

const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);

export function versionOf(row: Row): MandateVersion {
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    goals: z.array(mandateGoalSchema).parse(row.goals),
    limits: z.array(mandateLimitSchema).parse(row.limits),
    caps: mandateCapsSchema.parse(row.autonomy_caps),
    sources: z.array(mandateSourceSchema).parse(row.sources),
    derivedAt: iso(row.derived_at),
    createdBy: row.created_by_name,
    createdAt: new Date(row.created_at).toISOString(),
    confirmedBy: row.confirmed_by_name,
    confirmedAt: iso(row.confirmed_at),
  };
}

export interface MandateScope {
  tx: TenantTransaction;
  auth: AuthContext;
  orgId: string;
  organization: AccountOrganization;
  relationshipId: string;
  supplier: string;
  focus: boolean;
  lead: { id: string; name: string } | null;
  canConfirm: boolean;
}

/** Bestätigte Version einer Beziehung, sonst null; für die Stufen der Läufe (E-K2-54) */
export async function confirmedCaps(
  tx: TenantTransaction,
  relationshipId: string,
): Promise<MandateCaps> {
  const [row] = (
    await tx.execute<{ autonomy_caps: unknown }>(sql`
      select autonomy_caps from mandate
      where relationship_id = ${relationshipId} and status = 'confirmed'`)
  ).rows;
  if (!row) return {};
  const parsed = mandateCapsSchema.safeParse(row.autonomy_caps);
  return parsed.success ? parsed.data : {};
}

/**
 * Stufe einer Aufgabe für einen Lauf zu einer Beziehung: die aus Mein Agent, gesenkt durch das
 * bestätigte Mandat (MA-01 „Gültige Stufe“, E-K2-54). null heißt kein Lauf.
 */
export async function workerLevelForRelationship(
  tx: TenantTransaction,
  person: { orgId: string; userId: string },
  key: string,
  relationshipId: string,
): Promise<WorkerLevel | null> {
  const level = await workerLevelFor(tx, person, key);
  if (!level) return null;
  const caps = await confirmedCaps(tx, relationshipId);
  return lowerLevel(level, caps[key as keyof MandateCaps]);
}

/**
 * Was die Prüfung einer Mail braucht (K2-g.3, E-K2-53): Grenzen und Version des geltenden Mandats,
 * ob die Beziehung ein Fokuslieferant ist (dann ist ein Mandat Pflicht) und der Lead.
 */
export async function mandateForCheck(
  tx: TenantTransaction,
  relationshipId: string,
  orgId: string,
): Promise<{
  id: string | null;
  version: number | null;
  limits: MandateLimit[];
  focus: boolean;
  lead: string | null;
}> {
  const [row] = (
    await tx.execute<{
      id: string | null;
      version: number | null;
      limits: unknown;
      focus: boolean | null;
      lead: string | null;
    }>(sql`
      select m.id, m.version, m.limits,
        (select s.is_focus from relationship_side s
          where s.relationship_id = ${relationshipId} and s.org_id = ${orgId}) as focus,
        (select u.name from relationship_material_group rg
          join material_group g on g.id = rg.material_group_id
          join app_user u on u.id = g.lead_user_id
          where rg.relationship_id = ${relationshipId}
          order by rg.is_primary desc, g.name limit 1) as lead
      from (select 1) one
      left join mandate m on m.relationship_id = ${relationshipId} and m.status = 'confirmed'`)
  ).rows;
  const limits = z.array(mandateLimitSchema).safeParse(row?.limits ?? []);
  return {
    id: row?.id ?? null,
    version: row?.version ?? null,
    limits: limits.success ? limits.data : [],
    focus: row?.focus === true,
    lead: row?.lead ?? null,
  };
}

@Injectable()
export class MandatesService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  /** Beziehung des eigenen Käufers mit Lieferant, Fokus, Lead und wer bestätigen darf */
  scope<T>(
    auth: AuthContext,
    relationshipId: string,
    work: (scope: MandateScope) => Promise<T>,
    options: { readOnly?: boolean } = {},
  ): Promise<T> {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'lieferanten.sehen')) throw forbidden();
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) => {
        const [row] = (
          await tx.execute<{
            supplier: string;
            is_focus: boolean;
            lead_id: string | null;
            lead_name: string | null;
            sro: boolean;
          }>(sql`
            select coalesce(s.display_name, o.name) as supplier,
              coalesce(s.is_focus, false) as is_focus,
              lead.id as lead_id, lead.name as lead_name,
              exists (
                select 1 from relationship_member m
                where m.relationship_id = r.id and m.org_id = ${organization.id}
                  and m.user_id = ${auth.userId} and m.team_role = 'sro') as sro
            from relationship r
            join organization o on o.id = r.supplier_org_id
            left join relationship_side s on s.relationship_id = r.id
              and s.org_id = ${organization.id}
            left join lateral (
              select u.id, u.name from relationship_material_group rg
              join material_group g on g.id = rg.material_group_id
              join app_user u on u.id = g.lead_user_id
              where rg.relationship_id = r.id
              order by rg.is_primary desc, g.name limit 1
            ) lead on true
            where r.id = ${relationshipId} and r.buyer_org_id = ${organization.id}`)
        ).rows;
        if (!row) throw notFound();
        const lead = row.lead_id && row.lead_name ? { id: row.lead_id, name: row.lead_name } : null;
        const canConfirm =
          can(auth, 'mandat.festlegen') &&
          (auth.orgRole === 'admin' || row.sro || lead?.id === auth.userId);
        return work({
          tx,
          auth,
          orgId: organization.id,
          organization,
          relationshipId,
          supplier: row.supplier,
          focus: row.is_focus,
          lead,
          canConfirm,
        });
      },
      options.readOnly ? { readOnly: true } : {},
    );
  }

  view(auth: AuthContext, relationshipId: string): Promise<MandateView> {
    return this.scope(auth, relationshipId, (scope) => this.read(scope), { readOnly: true });
  }

  private async versions(scope: MandateScope) {
    const rows = (
      await scope.tx.execute<Row & Record<string, unknown>>(sql`
        select id, version, status, goals, limits, autonomy_caps, sources, derived_at,
          created_by_name, created_at, confirmed_by_name, confirmed_at
        from mandate
        where relationship_id = ${scope.relationshipId} and status in ('draft', 'confirmed')
        order by version`)
    ).rows;
    const current = rows.find((row) => row.status === 'confirmed');
    const draft = rows.find((row) => row.status === 'draft');
    return {
      current: current ? versionOf(current) : null,
      draft: draft ? versionOf(draft) : null,
    };
  }

  /** Stufen der Person aus Mein Agent je Aufgabe; Obergrenze aus dem Entwurf, sonst der geltenden */
  private async tasks(scope: MandateScope, caps: MandateCaps): Promise<MandateTask[]> {
    const tasks: MandateTask[] = [];
    for (const key of mandateTaskKeys) {
      const own = await workerLevelFor(
        scope.tx,
        { orgId: scope.orgId, userId: scope.auth.userId },
        key,
      );
      const cap = caps[key] ?? null;
      tasks.push({
        key,
        own,
        cap,
        effective: own ? lowerLevel(own, cap) : null,
        choices: own ? levelsUpTo(own) : [],
      });
    }
    return tasks;
  }

  private async read(scope: MandateScope): Promise<MandateView> {
    const { current, draft } = await this.versions(scope);
    return mandateViewSchema.parse({
      relationshipId: scope.relationshipId,
      supplier: scope.supplier,
      required: scope.focus,
      lead: scope.lead?.name ?? null,
      current,
      draft,
      canConfirm: scope.canConfirm,
      tasks: await this.tasks(scope, (draft ?? current)?.caps ?? {}),
    });
  }

  /** Token für Bestätigen oder Ändern einer Version (Entwurf oder geltende) */
  token(auth: AuthContext, relationshipId: string, versionId: string) {
    return this.scope(auth, relationshipId, async (scope) => {
      if (!scope.canConfirm) throw forbidden();
      const { current, draft } = await this.versions(scope);
      if (current?.id !== versionId && draft?.id !== versionId) throw notFound();
      return {
        confirm: await issueConfirmToken(scope.tx, {
          orgId: scope.orgId,
          userId: auth.userId,
          purpose: mandateConfirmTool,
          objectType: 'mandate',
          objectId: versionId,
        }),
      };
    });
  }

  private async consume(scope: MandateScope, token: string, versionId: string) {
    if (!(await consumeConfirmToken(scope.tx, token, mandateConfirmTool, 'mandate', versionId))) {
      throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
    }
  }

  /** MD-01 Ablauf 2: Ein Mensch bestätigt den Entwurf; erst dann gilt er. */
  confirm(auth: AuthContext, relationshipId: string, input: ConfirmMandate) {
    return this.scope(auth, relationshipId, async (scope) => {
      if (!scope.canConfirm) throw forbidden();
      await this.consume(scope, input.token, input.versionId);
      const { current, draft } = await this.versions(scope);
      if (!draft || draft.id !== input.versionId) {
        throw new ConflictException({ statusCode: 409, code: 'kein_entwurf' });
      }
      this.assertCaps(await this.tasks(scope, {}), draft.caps);
      const actor = await actorOf(scope.tx, auth, scope.orgId);
      await auditedChange(scope.tx, actor, mandateAudit, async () => {
        if (current) await this.supersede(scope, current.id);
        await scope.tx.execute(sql`
          update mandate set status = 'confirmed', confirmed_by = ${auth.userId},
            confirmed_by_name = ${actor.name}, confirmed_at = ${currentTime()}
          where id = ${draft.id}`);
        return {
          objectId: draft.id,
          relationshipId,
          action: 'updated',
          before: { version: draft.version, status: 'draft' },
          after: { version: draft.version, status: 'confirmed' },
          result: undefined,
        };
      });
      return this.read(scope);
    });
  }

  /**
   * Ändern (T2-MD1): eine neue Version, gleich bestätigt, auf Basis der geltenden oder des Entwurfs.
   * Ein Entwurf ist damit erledigt. Keine Stufe über Mein Agent (T2-14).
   */
  change(auth: AuthContext, relationshipId: string, input: ChangeMandate) {
    return this.scope(auth, relationshipId, async (scope) => {
      if (!scope.canConfirm) throw forbidden();
      await this.consume(scope, input.token, input.basedOn);
      const { current, draft } = await this.versions(scope);
      const basis = [current, draft].find((entry) => entry?.id === input.basedOn);
      if (!basis) throw notFound();
      this.assertCaps(await this.tasks(scope, {}), input.caps);
      const actor = await actorOf(scope.tx, auth, scope.orgId);
      const [last] = (
        await scope.tx.execute<{ version: number }>(sql`
          select coalesce(max(version), 0)::int as version from mandate
          where relationship_id = ${relationshipId}`)
      ).rows;
      const version = (last?.version ?? 0) + 1;
      const now = currentTime();
      await auditedChange(scope.tx, actor, mandateAudit, async () => {
        if (current) await this.supersede(scope, current.id);
        if (draft) {
          await scope.tx.execute(
            sql`update mandate set status = 'discarded' where id = ${draft.id}`,
          );
        }
        const [row] = (
          await scope.tx.execute<{ id: string }>(sql`
            insert into mandate (relationship_id, version, status, goals, limits, autonomy_caps,
              sources, source_plan_id, source_plan_version, source_rule_set_version, derived_at,
              created_by, created_by_name, created_at, confirmed_by, confirmed_by_name,
              confirmed_at)
            select ${relationshipId}, ${version}, 'confirmed', ${JSON.stringify(input.goals)}::jsonb,
              ${JSON.stringify(input.limits)}::jsonb, ${JSON.stringify(input.caps)}::jsonb,
              m.sources, m.source_plan_id, m.source_plan_version, m.source_rule_set_version,
              m.derived_at, ${auth.userId}, ${actor.name}, ${now}, ${auth.userId}, ${actor.name},
              ${now}
            from mandate m where m.id = ${basis.id}
            returning id`)
        ).rows;
        if (!row) throw new Error('Mandat nicht angelegt');
        return {
          objectId: row.id,
          relationshipId,
          action: 'created',
          after: { version, status: 'confirmed' },
          result: undefined,
        };
      });
      return this.read(scope);
    });
  }

  private async supersede(scope: MandateScope, id: string) {
    await scope.tx.execute(sql`update mandate set status = 'superseded' where id = ${id}`);
  }

  /**
   * Heute (MD-01 Pflicht, E-K2-4, E-K2-51): Für Fokuslieferanten mit einem Entwurf steht beim SRO und
   * beim Lead der Beziehung „Mandat für <Lieferant> bestätigen“. Frist zwei Wochen nach der
   * Ableitung.
   */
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
            derived_at: Date | string | null;
            created_at: Date | string;
          }>(sql`
            select d.id, d.relationship_id, coalesce(s.display_name, o.name) as supplier,
              d.derived_at, d.created_at
            from mandate d
            join relationship r on r.id = d.relationship_id
              and r.buyer_org_id = ${organization.id} and r.status = 'active'
            join organization o on o.id = r.supplier_org_id
            join relationship_side s on s.relationship_id = r.id and s.org_id = ${organization.id}
            where d.status = 'draft' and s.is_focus
              and (exists (
                  select 1 from relationship_member m
                  where m.relationship_id = r.id and m.org_id = ${organization.id}
                    and m.user_id = ${auth.userId} and m.team_role = 'sro')
                or ${auth.userId} = (
                  select g.lead_user_id from relationship_material_group rg
                  join material_group g on g.id = rg.material_group_id
                  where rg.relationship_id = r.id
                  order by rg.is_primary desc, g.name limit 1))
            order by d.created_at, d.id`)
        ).rows,
      { readOnly: true },
    );
    return rows.map((row) => {
      const from = new Date(row.derived_at ?? row.created_at);
      return {
        id: row.id,
        kind: 'mandate_confirm' as const,
        supplier: row.supplier,
        detail: `Mandat für ${row.supplier} bestätigen`,
        dueDate: berlinDate(new Date(from.getTime() + 14 * 24 * 60 * 60 * 1000)),
        href: `/beziehungen/${row.relationship_id}/mandat`,
        relationshipId: row.relationship_id,
      };
    });
  }

  /** T2-14: Eine Obergrenze darf nicht über der Stufe aus Mein Agent liegen. */
  private assertCaps(tasks: MandateTask[], caps: MandateCaps) {
    for (const [key, level] of Object.entries(caps)) {
      const task = tasks.find((entry) => entry.key === key);
      if (!task || !level || !task.choices.includes(level)) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'stufe_ueber_mein_agent',
          message: `Die Stufe für ${key} liegt über Mein Agent.`,
        });
      }
    }
  }
}
