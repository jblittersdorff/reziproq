import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { auditedChange, currentTime, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  type RoadmapField,
  type RoadmapList,
  type RoadmapRelease,
  roadmapLeaks,
  roadmapListSchema,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { EmailService } from '../email/email.service.js';
import { confirmLinkAudit } from '../mails/audit.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { berlinDate } from '../today/berlin.js';

// WZ-01 (K8-b.3, E-K8-13): Roadmap-Anfrage an einen Lieferanten der Warengruppe. `roadmap.request`
// (Vorbereiten): Reziproq legt den Text als Entwurf an, nur intern. Ein Mensch gibt ihn mit Token frei;
// erst dann ist die Anfrage geteilt und der Link geht an die Person (BL-01, Zweck „roadmap“). Der
// Text nennt nie Anteile, Hypothesen oder Soll-Kosten (T8-16).

export const roadmapTool = 'roadmap.request';
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const shortDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** Standardfelder: Kapazität und Technologie */
export const roadmapFields: RoadmapField[] = [
  { key: 'kapazitaet', label: 'Kapazität für uns ab 2028', unit: 'Mio. €' },
  { key: 'technologie', label: 'Technologie-Roadmap (HDI, Starrflex, Lagen)', unit: null },
  { key: 'investitionen', label: 'Geplante Investitionen bis 2028', unit: null },
];

/** Der vorbereitete Text: was Reziproq fragt, ohne Interna */
export function roadmapQuestion(groupName: string, buyer: string, supplier: string) {
  return `Für die Planung ${groupName} bis 2028 bitten wir ${supplier} um die Kapazitäts- und Technologie-Roadmap: welche Kapazität ihr für ${buyer} ab 2028 vorseht, welche Technologien ihr aufbaut und welche Investitionen geplant sind.`;
}

type Group = { id: string; name: string; leads: boolean };

@Injectable()
export class RoadmapService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(EmailService) private readonly email: EmailService,
  ) {}

  private scope<T>(
    auth: AuthContext,
    groupId: string,
    work: (tx: TenantTransaction, group: Group, orgId: string) => Promise<T>,
  ) {
    const organization = auth.organization;
    if (!organization?.buyer || !can(auth, 'warengruppen.sehen')) throw notFound();
    return this.tenant.run({ userId: auth.userId, organizationId: organization.id }, async (tx) => {
      const [group] = (
        await tx.execute<Group>(sql`
          select g.id, g.name,
            (coalesce(g.lead_user_id = ${auth.userId}, false)
              or coalesce(g.commodity_manager_user_id = ${auth.userId}, false)
              or exists (select 1 from material_group_member m
                where m.material_group_id = g.id and m.user_id = ${auth.userId})) as leads
          from material_group g where g.id = ${groupId}`)
      ).rows;
      if (!group) throw notFound();
      return work(tx, group, organization.id);
    });
  }

  /** Lieferanten der Warengruppe (aktive Beziehungen, Hauptwarengruppe) mit ihrem Ansprechpartner */
  private async suppliers(tx: TenantTransaction, groupId: string, orgId: string) {
    return (
      await tx.execute<{
        relationship_id: string;
        supplier: string;
        contact_name: string | null;
        contact_email: string | null;
      }>(sql`
        select r.id as relationship_id, coalesce(side.display_name, o.name) as supplier,
          c.name as contact_name, c.email as contact_email
        from relationship_material_group rg
        join relationship r on r.id = rg.relationship_id and r.status = 'active'
        join organization o on o.id = r.supplier_org_id
        left join relationship_side side on side.relationship_id = r.id and side.org_id = ${orgId}
        left join lateral (select x.name, x.email from supplier_contact x
          where x.relationship_id = r.id order by x.name limit 1) c on true
        where rg.material_group_id = ${groupId} and rg.is_primary
        order by supplier`)
    ).rows;
  }

  private async load(
    tx: TenantTransaction,
    group: Group,
    orgId: string,
    canRequest: boolean,
  ): Promise<RoadmapList> {
    const suppliers = await this.suppliers(tx, group.id, orgId);
    const ids = suppliers.map((row) => row.relationship_id);
    const requests = ids.length
      ? (
          await tx.execute<{
            id: string;
            relationship_id: string;
            group_name: string;
            title: string;
            question: string;
            fields: unknown;
            status: 'entwurf' | 'angefragt' | 'beantwortet' | 'abgelaufen';
            due_on: string;
            person_name: string | null;
            person_email: string | null;
            answer: unknown;
            answered_at: Date | string | null;
            requested_at: Date | string | null;
          }>(sql`
            select id, relationship_id, group_name, title, question, fields, status,
              due_on::text as due_on, person_name, person_email, answer, answered_at, requested_at
            from roadmap_request
            where relationship_id in (${sql.join(
              ids.map((id) => sql`${id}`),
              sql`, `,
            )}) and group_name = ${group.name}
            order by created_at desc, id desc`)
        ).rows
      : [];
    const iso = (value: Date | string | null) =>
      value === null ? null : (value instanceof Date ? value : new Date(value)).toISOString();
    const names = new Map(suppliers.map((row) => [row.relationship_id, row.supplier]));
    const busy = new Set(
      requests.filter((row) => row.status !== 'abgelaufen').map((row) => row.relationship_id),
    );
    return roadmapListSchema.parse({
      requests: requests.map((row) => ({
        id: row.id,
        relationshipId: row.relationship_id,
        supplier: names.get(row.relationship_id) ?? '',
        groupName: row.group_name,
        title: row.title,
        question: row.question,
        fields: row.fields,
        status: row.status,
        dueOn: row.due_on,
        personName: row.person_name,
        personEmail: row.person_email,
        answer: row.answer ?? null,
        answeredAt: iso(row.answered_at),
        requestedAt: iso(row.requested_at),
      })),
      candidates: suppliers
        .filter((row) => !busy.has(row.relationship_id))
        .map((row) => ({
          relationshipId: row.relationship_id,
          supplier: row.supplier,
          contact: row.contact_name,
        })),
      canRequest,
    });
  }

  list(auth: AuthContext, groupId: string): Promise<RoadmapList> {
    return this.scope(auth, groupId, (tx, group, orgId) =>
      this.load(tx, group, orgId, this.mayRequest(auth, group)),
    );
  }

  private mayRequest(auth: AuthContext, group: Group) {
    return group.leads && can(auth, 'warengruppenstrategie.bearbeiten');
  }

  /** `roadmap.request` (Vorbereiten): Entwurf mit dem Text von Reziproq, nur intern */
  prepare(auth: AuthContext, groupId: string, relationshipId: string): Promise<RoadmapList> {
    return this.scope(auth, groupId, async (tx, group, orgId) => {
      if (!this.mayRequest(auth, group)) throw forbidden();
      const supplier = (await this.suppliers(tx, group.id, orgId)).find(
        (row) => row.relationship_id === relationshipId,
      );
      if (!supplier) throw notFound();
      const [buyer] = (
        await tx.execute<{ name: string }>(sql`select name from organization where id = ${orgId}`)
      ).rows;
      const [open] = (
        await tx.execute<{ id: string }>(sql`
          select id from roadmap_request where relationship_id = ${relationshipId}
            and group_name = ${group.name} and status in ('entwurf', 'angefragt')`)
      ).rows;
      if (open) throw new ConflictException({ statusCode: 409, code: 'schon_angefragt' });
      const due = new Date(currentTime().getTime() + 14 * 86_400_000);
      await tx.execute(sql`
        insert into roadmap_request (relationship_id, owner_org_id, visibility, group_name, title,
          question, fields, status, due_on, person_name, person_email, created_by)
        values (${relationshipId}, ${orgId}, 'internal', ${group.name},
          ${`Roadmap ${group.name} 2028`},
          ${roadmapQuestion(group.name, buyer?.name ?? '', supplier.supplier)},
          ${JSON.stringify(roadmapFields)}::jsonb, 'entwurf', ${berlinDate(due)},
          ${supplier.contact_name}, ${supplier.contact_email}, ${auth.userId})`);
      return this.load(tx, group, orgId, true);
    });
  }

  token(auth: AuthContext, groupId: string, requestId: string): Promise<{ confirm: string }> {
    return this.scope(auth, groupId, async (tx, group, orgId) => {
      if (!this.mayRequest(auth, group)) throw forbidden();
      const [row] = (
        await tx.execute<{ id: string }>(sql`
          select id from roadmap_request where id = ${requestId} and status = 'entwurf'
            and group_name = ${group.name}`)
      ).rows;
      if (!row) throw notFound();
      return {
        confirm: await issueConfirmToken(tx, {
          orgId,
          userId: auth.userId,
          purpose: roadmapTool,
          objectType: 'roadmap_request',
          objectId: requestId,
        }),
      };
    });
  }

  /** Freigeben: Text wie er hinausgeht, dann geteilt und der Link an die Person */
  release(
    auth: AuthContext,
    groupId: string,
    requestId: string,
    body: RoadmapRelease,
  ): Promise<RoadmapList> {
    return this.scope(auth, groupId, async (tx, group, orgId) => {
      if (!this.mayRequest(auth, group)) throw forbidden();
      const leaks = roadmapLeaks(
        [body.question, ...body.fields.map((field) => field.label)].join(' '),
      );
      if (leaks.length > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'interna_im_text', leaks });
      }
      const [row] = (
        await tx.execute<{
          id: string;
          relationship_id: string;
          title: string;
          person_name: string | null;
          person_email: string | null;
        }>(sql`
          select id, relationship_id, title, person_name, person_email from roadmap_request
          where id = ${requestId} and status = 'entwurf' and group_name = ${group.name}`)
      ).rows;
      if (!row) throw notFound();
      if (!row.person_email) {
        throw new ConflictException({ statusCode: 409, code: 'keine_person' });
      }
      if (
        !uuidPattern.test(body.token) ||
        !(await consumeConfirmToken(tx, body.token, roadmapTool, 'roadmap_request', requestId))
      ) {
        throw new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
      }
      const now = currentTime();
      await tx.execute(sql`
        update roadmap_request set question = ${body.question},
          fields = ${JSON.stringify(body.fields)}::jsonb, due_on = ${body.dueOn},
          status = 'angefragt', visibility = 'shared', requested_by = ${auth.userId},
          requested_at = ${now}
        where id = ${requestId}`);
      const actor = await actorOf(tx, auth, orgId);
      const [own] = (
        await tx.execute<{ name: string }>(sql`select name from organization where id = ${orgId}`)
      ).rows;
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(`${body.dueOn}T22:59:59Z`);
      const email = row.person_email;
      await auditedChange(tx, actor, confirmLinkAudit, async () => {
        const [link] = await tx
          .insert(schema.confirmLink)
          .values({
            orgId,
            relationshipId: row.relationship_id,
            name: row.person_name ?? email,
            email,
            purpose: 'roadmap',
            objectIds: [requestId],
            tokenHash: hashToken(token),
            createdBy: auth.userId,
            createdAt: now,
            expiresAt,
          })
          .returning({ id: schema.confirmLink.id });
        if (!link) throw new Error('Link nicht angelegt');
        return {
          objectId: link.id,
          relationshipId: row.relationship_id,
          action: 'created' as const,
          after: { name: row.person_name ?? email, object_count: 1 },
          email: this.email.prepare({
            template: 'contribution_link',
            locale: 'de',
            recipient: email,
            firstName: (row.person_name ?? '').slice(0, 80) || undefined,
            title: row.title.slice(0, 140),
            sender: `${actor.name} (${own?.name ?? ''})`.slice(0, 120),
            message: body.question.slice(0, 500),
            deadline: shortDate(body.dueOn),
            link: `/b/${token}`,
          }),
          result: undefined,
        };
      });
      return this.load(tx, group, orgId, true);
    });
  }
}
