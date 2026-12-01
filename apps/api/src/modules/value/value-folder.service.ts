import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { auditedChange, currentTime, schema, sql } from '@reziproq/db';
import {
  type ConfirmValue,
  type DeferValue,
  type ReleaseValue,
  type ValueFolder,
  valueFolderSchema,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { actorOf } from '../audit/actor.js';
import { validationAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { hashLinkSecret } from '../confirm-links/confirm-links.service.js';
import { EmailService } from '../email/email.service.js';
import { type ImpactScope, ImpactService } from '../impact/impact.service.js';
import { ValidationService } from '../impact/validation.service.js';
import { recompute } from '../impact/values.js';
import { confirmLinkAudit } from '../mails/audit.js';
import { loadFolder } from './value-folder.js';

// WK-01 (K4-c.2, Vorlage W-Pruefung): Mappe „Wirkung freigeben“. An das Controlling geben ist eine
// Anfrage nach PNL-06 (nur SRO oder Admin, mit Token für genau diesen Stand); der Empfänger Controlling
// aus den Einstellungen bekommt einen Link (E-K4-12), Personen mit Zusatzrolle Controlling die Mail
// mit dem Weg in die Mappe (E-K4-15). Zurückstellen hält die Monate in Prüfung (E-K4-13). Bestätigen
// mit Konto geht über die Freigabe aus PNL-06; R5 nur auf Angabe (E-K4-14).

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const conflict = (code: string) => new ConflictException({ statusCode: 409, code });
const linkDays = 14;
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
const monthName = (iso: string) => monthsDe[Number(iso.slice(5, 7)) - 1] ?? iso;
const span = (from: string, to: string) =>
  from === to ? monthName(from) : `${monthName(from)} bis ${monthName(to)}`;
const euro = (cents: number, currency: string) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency, maximumFractionDigits: 0 }).format(
    cents / 100,
  );
const day = (date: Date) =>
  new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);

@Injectable()
export class ValueFolderService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(ImpactService) private readonly impact: ImpactService,
    @Inject(ValidationService) private readonly validations: ValidationService,
    @Inject(EmailService) private readonly email: EmailService,
  ) {}

  /**
   * Buchung und Beziehung, nur für die eigene Organisation (RLS). K4-c.5 (E-K4-15): Die Adresse darf
   * auch die Anfrage nach PNL-06 nennen (Mails, Heute, /wirkung/freigaben/<id>); dann gilt die erste
   * Buchung ihres Zeitraums.
   */
  private async resolve(
    auth: AuthContext,
    requested: string,
  ): Promise<{ id: string; relationshipId: string }> {
    const organization = auth.organization;
    if (!organization?.buyer) throw forbidden();
    if (!can(auth, 'wirkung.sehen') && !can(auth, 'wirkung.freigeben')) throw forbidden();
    const [row] = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      async (tx) =>
        (
          await tx.execute<{ id: string; relationship_id: string }>(sql`
            select id, relationship_id from value_booking where id = ${requested}
            union all
            (select b.id, b.relationship_id from initiative_validation v
              join value_booking b on b.initiative_id = v.initiative_id
                and b.month between v.period_from and v.period_to
              where v.id = ${requested}
              order by b.month limit 1)
            limit 1`)
        ).rows,
      { readOnly: true },
    );
    if (!row) throw notFound();
    return { id: row.id, relationshipId: row.relationship_id };
  }

  private async load(scope: ImpactScope, id: string): Promise<ValueFolder> {
    const lead = this.impact.canLead(scope);
    const controller = can(scope.auth, 'wirkung.freigeben');
    const folder = await loadFolder(scope.tx, scope.orgId, id, (state) => ({
      release: lead && state === 'in_pruefung',
      defer: lead && state === 'in_pruefung',
      confirm: controller && state === 'freigegeben',
    }));
    if (!folder) throw notFound();
    return valueFolderSchema.parse(folder) satisfies ValueFolder;
  }

  async folder(auth: AuthContext, requested: string): Promise<ValueFolder> {
    const { id, relationshipId } = await this.resolve(auth, requested);
    return this.impact.run(auth, relationshipId, (scope) => this.load(scope, id));
  }

  /** A · An das Controlling geben: Anfrage, Link an den Empfänger Controlling, Mail an die Rolle */
  async release(auth: AuthContext, requested: string, input: ReleaseValue): Promise<ValueFolder> {
    const { id, relationshipId } = await this.resolve(auth, requested);
    return this.impact.run(auth, relationshipId, async (scope) => {
      const folder = await this.load(scope, id);
      if (!folder.can.release) throw forbidden();
      if (folder.token !== input.token) throw conflict('stand_geaendert');
      const { tx } = scope;
      const from = folder.months[0]?.month ?? '';
      const to = folder.months.at(-1)?.month ?? '';
      const actor = await actorOf(tx, auth, scope.orgId);
      const [created] = await tx
        .insert(schema.initiativeValidation)
        .values({
          relationshipId,
          initiativeId: folder.initiativeId,
          periodFrom: from,
          periodTo: to,
          requestedBy: auth.userId,
          requestedByName: actor.name,
        })
        .returning({ id: schema.initiativeValidation.id });
      if (!created) throw new Error('Anfrage nicht angelegt');
      // Die Engine setzt die Monate darauf freigegeben
      await recompute(tx, folder.initiativeId);
      const now = currentTime();
      const title = `Wirkung „${folder.initiativeTitle}“ ${span(from, to)}: ${euro(
        folder.cents,
        folder.currency,
      )}`.slice(0, 140);
      const [contact] = (
        await tx.execute<{ value: { name?: string; email?: string } | null }>(sql`select value
          from org_setting where org_id = ${scope.orgId} and key = 'controlling_contact'`)
      ).rows;
      const recipient = contact?.value;
      if (recipient?.name && recipient.email) {
        const secret = randomBytes(32).toString('base64url');
        const expiresAt = new Date(now.getTime() + linkDays * 24 * 60 * 60 * 1000);
        await auditedChange(tx, actor, confirmLinkAudit, async () => {
          const [link] = await tx
            .insert(schema.confirmLink)
            .values({
              orgId: scope.orgId,
              relationshipId,
              name: recipient.name ?? '',
              email: recipient.email ?? '',
              purpose: 'value_confirmation',
              objectIds: [created.id],
              tokenHash: hashLinkSecret(secret),
              createdBy: auth.userId,
              createdAt: now,
              expiresAt,
            })
            .returning({ id: schema.confirmLink.id });
          if (!link) throw new Error('Link nicht angelegt');
          return {
            objectId: link.id,
            relationshipId,
            action: 'created' as const,
            after: { name: recipient.name ?? '', object_count: 1 },
            email: this.email.prepare({
              template: 'value_confirmation',
              locale: 'de',
              recipient: recipient.email,
              firstName: (recipient.name ?? '').slice(0, 80),
              title,
              sender: `${actor.name} (${auth.organization?.name ?? ''})`.slice(0, 120),
              message: folder.months
                .map(
                  (month) => `- ${monthName(month.month)}: ${euro(month.cents, folder.currency)}`,
                )
                .join('\n')
                .slice(0, 500),
              deadline: day(expiresAt),
              link: `/b/${secret}`,
            }),
            result: undefined,
          };
        });
      }
      // E-K4-15: Personen mit Zusatzrolle Controlling finden die Mappe in der App
      const controllers = await tx
        .select({
          id: schema.appUser.id,
          email: schema.appUser.email,
          name: schema.appUser.name,
          locale: schema.appUser.locale,
        })
        .from(schema.appUser)
        .where(
          sql`${schema.appUser.organizationId} = ${scope.orgId}
            and ${schema.appUser.isControlling}`,
        );
      for (const person of controllers) {
        if (!person.email || person.email === recipient?.email) continue;
        const email = person.email;
        await auditedChange(tx, actor, validationAudit, async () => ({
          objectId: `${created.id}:${person.id}`,
          relationshipId,
          action: 'created' as const,
          after: { status: 'requested', period: `${from} – ${to}` },
          result: undefined,
          email: this.email.prepare({
            recipient: email,
            template: 'approval',
            locale: person.locale ?? 'de',
            firstName: person.name.split(' ')[0] ?? person.name,
            title,
            link: `/mappe/wert/${id}`,
          }),
        }));
      }
      return this.load(scope, id);
    });
  }

  /** B · Zurückstellen mit Grund: die Monate bleiben in Prüfung (E-K4-13) */
  async defer(auth: AuthContext, requested: string, input: DeferValue): Promise<ValueFolder> {
    const { id, relationshipId } = await this.resolve(auth, requested);
    return this.impact.run(auth, relationshipId, async (scope) => {
      const folder = await this.load(scope, id);
      if (!folder.can.defer) throw forbidden();
      const actor = await actorOf(scope.tx, auth, scope.orgId);
      await scope.tx.insert(schema.valueDeferral).values({
        relationshipId,
        initiativeId: folder.initiativeId,
        periodFrom: folder.months[0]?.month ?? '',
        periodTo: folder.months.at(-1)?.month ?? '',
        reason: input.reason,
        deferredBy: auth.userId,
        deferredByName: actor.name,
      });
      return this.load(scope, id);
    });
  }

  /** Bestätigen mit Konto (E-K4-15): Freigabe nach PNL-06, R5 nur auf Angabe (E-K4-14) */
  async confirm(auth: AuthContext, requested: string, input: ConfirmValue): Promise<ValueFolder> {
    if (!can(auth, 'wirkung.freigeben')) throw forbidden();
    const { id, relationshipId } = await this.resolve(auth, requested);
    const validationId = await this.impact.run(auth, relationshipId, async (scope) => {
      const folder = await this.load(scope, id);
      if (!folder.can.confirm) throw conflict('nicht_freigegeben');
      const from = folder.months[0]?.month ?? '';
      const to = folder.months.at(-1)?.month ?? '';
      return (
        await scope.tx.execute<{ id: string }>(sql`select id from initiative_validation
          where initiative_id = ${folder.initiativeId} and status = 'requested'
            and period_from <= ${to}::date and period_to >= ${from}::date
          order by requested_at desc limit 1`)
      ).rows[0]?.id;
    });
    if (!validationId) throw conflict('nicht_freigegeben');
    await this.validations.decide(
      auth,
      validationId,
      input.result === 'confirmed'
        ? { decision: 'approved', comment: null, realized: input.realized }
        : { decision: 'rejected', comment: input.reason },
    );
    return this.folder(auth, id);
  }
}
