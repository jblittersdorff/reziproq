import { createHash, randomBytes } from 'node:crypto';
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
  auditedObject,
  currentTime,
  desc,
  eq,
  schema,
  sql,
  type TenantTransaction,
} from '@reziproq/db';
import {
  meetingPhase,
  type ProtocolSharePreview,
  protocolSharePreviewSchema,
  type SharedProtocol,
  type SupplierProtocolView,
  sharedProtocolSchema,
  supplierProtocolViewSchema,
} from '@reziproq/shared';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import { actorOf } from '../audit/actor.js';
import { commitmentAudit } from '../audit/audited-objects.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { retireReplaced } from '../commitments/commitment-rules.js';
import { EmailService } from '../email/email.service.js';
import { draftPlanFromProtocol } from '../jbp/plan-draft.js';
import { confirmLinkAudit } from '../mails/audit.js';
import { type MeetingScope, MeetingsService } from '../meetings/meetings.service.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { berlinDate } from '../today/berlin.js';
import { LiveCaptureService } from './live-capture.service.js';

// PR-01 (K3-e.4a, T3-12, T3-13, E-K3-30, E-K3-34 bis E-K3-36): Protokoll teilen. Erst wenn jede
// Ergänzung übernommen oder verworfen ist und jede Zusage eine Frist hat. Mit dem Token eines
// Menschen (`protocol.share`, bindet gegenüber) entstehen in einer Transaktion: das geteilte
// Protokoll ohne Zitate, Fundstellen, Notizen und interne Punkte; die Zusagen in der Mitte (eine
// Zusage beider Seiten wird zwei), eingetragen von der eigenen Seite; die gebuchten Änderungen
// („erledigt“ mit dem Termin als Beleg, „neues Datum“ als neue Zusage, die die alte ersetzt); je
// Person des Lieferanten im Termin ein Bestätigungslink mit Mail. Danach ist der Termin abgeschlossen.

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const conflict = (code: string) => new ConflictException({ statusCode: 409, code });
const tokenMissing = () => new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });

/** Werkzeug der Aufgabe „Ergebnisse“ (MA-01), das gegenüber bindet: Teilen nur mit Token */
export const protocolShareTool = 'protocol.share';
/** E-K2-6: Ein Bestätigungslink gilt 14 Tage */
const linkDays = 14;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const day = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const protocolAudit = auditedObject({
  type: 'meeting_protocol',
  visibility: 'shared',
  fields: ['version', 'item_count'],
});

type PointRow = typeof schema.captureItem.$inferSelect;
type Side = 'buyer' | 'supplier';

/** Eine Zusage, die mit dem Teilen in der Mitte entsteht */
interface Planned {
  pointId: string;
  side: Side;
  title: string;
  ownerName: string;
  dueOn: string;
  origin: 'human' | 'reziproq';
  /** Wer bei Lieferanten bestätigt (E-K3-30) */
  confirmer: string;
  supersedesId: string | null;
}

@Injectable()
export class ProtocolShareService {
  constructor(
    @Inject(MeetingsService) private readonly meetings: MeetingsService,
    @Inject(LiveCaptureService) private readonly live: LiveCaptureService,
    @Inject(EmailService) private readonly email: EmailService,
  ) {}

  private canShare(scope: MeetingScope) {
    return scope.side === 'buyer' && scope.canEdit && can(scope.auth, 'termine.bearbeiten');
  }

  /** „So teilen“: Inhalt, Empfänger, Buchungen und Token */
  preview(auth: AuthContext, relationshipId: string, meetingId: string) {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!this.canShare(scope)) throw forbidden();
      const plan = await this.plan(scope, meetingId);
      const token =
        plan.blocked === null
          ? await issueConfirmToken(scope.tx, {
              orgId: scope.orgId,
              userId: auth.userId,
              purpose: protocolShareTool,
              objectType: 'meeting',
              objectId: meetingId,
            })
          : null;
      return protocolSharePreviewSchema.parse({
        token,
        supplier: plan.supplier,
        items: plan.items,
        recipients: plan.recipients.map((entry) => ({
          name: entry.name,
          count: entry.planned.length,
        })),
        withoutAddress: plan.withoutAddress,
        blocked: plan.blocked,
        missingDue: plan.missingDue,
        changes: plan.changes.map((entry) => ({
          title: entry.title,
          dueOn: 'status' in entry.change ? null : entry.change.dueOn,
        })),
        internal: plan.internal,
      }) satisfies ProtocolSharePreview;
    });
  }

  /** Teilen mit Token (E-K3-36: schließt den Termin ab) */
  share(auth: AuthContext, relationshipId: string, meetingId: string, token: string) {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!this.canShare(scope)) throw forbidden();
      const plan = await this.plan(scope, meetingId);
      if (plan.blocked) throw conflict(plan.blocked);
      if (!(await consumeConfirmToken(scope.tx, token, protocolShareTool, 'meeting', meetingId))) {
        throw tokenMissing();
      }
      const { tx } = scope;
      const now = currentTime();
      const actor = await actorOf(tx, auth, scope.orgId);
      const [me] = await tx
        .select({ name: schema.appUser.name })
        .from(schema.appUser)
        .where(eq(schema.appUser.id, auth.userId));
      const meeting = plan.meeting;

      // Das geteilte Protokoll, fest
      await auditedChange(tx, actor, protocolAudit, async () => {
        const [row] = await tx
          .insert(schema.meetingProtocol)
          .values({
            relationshipId: scope.relationshipId,
            ownerOrgId: scope.orgId,
            visibility: 'shared',
            meetingId,
            version: 1,
            items: plan.items,
            participants: plan.participants,
            heldFrom: meeting.heldFrom,
            heldUntil: meeting.heldUntil,
            sharedAt: now,
            sharedBy: auth.userId,
            sharedByName: me?.name ?? actor.name,
          })
          .returning({ id: schema.meetingProtocol.id });
        if (!row) throw new Error('Protokoll nicht angelegt');
        return {
          objectId: row.id,
          relationshipId: scope.relationshipId,
          action: 'created' as const,
          after: { version: 1, item_count: plan.items.length },
          result: undefined,
        };
      });

      // Änderungen buchen (E-K3-35): erledigt mit dem Termin als Beleg
      for (const entry of plan.changes) {
        if ('status' in entry.change) {
          await tx.execute(
            sql`select app_zusage_status(${entry.targetId}, 'kept', ${JSON.stringify({
              kind: 'meeting',
              meetingId,
              date: plan.meetingDay,
            })}::jsonb)`,
          );
        }
      }

      // Zusagen in der Mitte, von der eigenen Seite eingetragen; ein neues Datum ersetzt die alte
      const created = new Map<string, string[]>();
      const linked: { planned: Planned; id: string }[] = [];
      for (const planned of plan.planned) {
        const id = await this.createCommitment(tx, scope, actor, meetingId, planned);
        created.set(planned.pointId, [...(created.get(planned.pointId) ?? []), id]);
        linked.push({ planned, id });
      }
      for (const [pointId, ids] of created) {
        await tx
          .update(schema.captureItem)
          .set({ commitmentIds: ids })
          .where(eq(schema.captureItem.id, pointId));
      }

      // Je Person des Lieferanten im Termin ein Link (E-K3-30)
      const expiresAt = new Date(now.getTime() + linkDays * 24 * 60 * 60 * 1000);
      const signer = `${me?.name ?? actor.name} (${plan.buyer})`.slice(0, 120);
      for (const recipient of plan.recipients) {
        const ids = linked
          .filter((entry) => entry.planned.confirmer === recipient.name)
          .map((entry) => entry.id);
        if (ids.length === 0) continue;
        const secret = randomBytes(32).toString('base64url');
        await auditedChange(tx, actor, confirmLinkAudit, async () => {
          const [link] = await tx
            .insert(schema.confirmLink)
            .values({
              orgId: scope.orgId,
              relationshipId: scope.relationshipId,
              contactId: recipient.contactId,
              name: recipient.name,
              email: recipient.email,
              objectIds: ids,
              sourceMeetingId: meetingId,
              tokenHash: hashToken(secret),
              createdBy: auth.userId,
              createdAt: now,
              expiresAt,
            })
            .returning({ id: schema.confirmLink.id });
          if (!link) throw new Error('Link nicht angelegt');
          return {
            objectId: link.id,
            relationshipId: scope.relationshipId,
            action: 'created' as const,
            after: { name: recipient.name, object_count: ids.length },
            email: this.email.prepare({
              template: 'confirm_link',
              locale: 'de',
              recipient: recipient.email,
              firstName: recipient.name.slice(0, 80),
              title: (ids.length === 1
                ? `Eine Zusage aus dem ${plan.meetingLabel} am ${day(plan.meetingDay)}`
                : `${ids.length} Zusagen aus dem ${plan.meetingLabel} am ${day(plan.meetingDay)}`
              ).slice(0, 140),
              sender: signer,
              message: recipient.planned
                .map(
                  (entry) =>
                    `- ${entry.title} bis ${day(entry.dueOn)} (${
                      entry.side === 'buyer'
                        ? `${plan.buyer} · ${entry.ownerName}`
                        : entry.ownerName
                    })`,
                )
                .join('\n')
                .slice(0, 500),
              deadline: day(berlinDate(expiresAt)),
              link: `/b/${secret}`,
            }),
            result: undefined,
          };
        });
      }

      // E-K3-36: Der Termin ist abgeschlossen
      await tx
        .update(schema.meeting)
        .set({ status: 'closed' })
        .where(eq(schema.meeting.id, meetingId));
      // GP-01 (K4-e.5, E-K4-29): Nach dem geteilten Protokoll eines JBP entwirft Reziproq die
      // nächste Version des Gemeinsamen Plans aus den Entscheidungen
      await draftPlanFromProtocol(tx, {
        orgId: scope.orgId,
        relationshipId: scope.relationshipId,
        meetingId,
      });
      return null;
    });
  }

  /** Das geteilte Protokoll eines Termins (beide Seiten) */
  async sharedIn(tx: TenantTransaction, meetingId: string): Promise<SharedProtocol | null> {
    const [row] = await tx
      .select()
      .from(schema.meetingProtocol)
      .where(
        and(
          eq(schema.meetingProtocol.meetingId, meetingId),
          eq(schema.meetingProtocol.visibility, 'shared'),
        ),
      )
      .orderBy(desc(schema.meetingProtocol.version))
      .limit(1);
    if (!row) return null;
    return sharedProtocolSchema.parse({
      version: row.version,
      sharedAt: row.sharedAt.toISOString(),
      sharedByName: row.sharedByName,
      heldFrom: row.heldFrom?.toISOString() ?? null,
      heldUntil: row.heldUntil?.toISOString() ?? null,
      items: row.items,
      participants: row.participants,
    });
  }

  /** Beim Lieferanten auf seiner Terminseite, nur lesen */
  supplierView(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
  ): Promise<SupplierProtocolView> {
    return this.meetings.supplier(auth, relationshipId, async (scope) => {
      const [meeting] = await scope.tx
        .select({ id: schema.meeting.id })
        .from(schema.meeting)
        .where(
          and(
            eq(schema.meeting.id, meetingId),
            eq(schema.meeting.relationshipId, scope.relationshipId),
          ),
        );
      if (!meeting) throw notFound();
      return supplierProtocolViewSchema.parse({
        protocol: await this.sharedIn(scope.tx, meetingId),
      });
    });
  }

  /** Links eines geteilten Protokolls mit ihrem Stand (für Danach) */
  async linksIn(tx: TenantTransaction, meetingId: string) {
    const rows = await tx
      .select({
        name: schema.confirmLink.name,
        objectIds: schema.confirmLink.objectIds,
        result: schema.confirmLink.result,
      })
      .from(schema.confirmLink)
      .where(eq(schema.confirmLink.sourceMeetingId, meetingId))
      // Links aus einem Teilen haben dieselbe Zeit (Uhr der Transaktion): uuidv7 hält die Reihenfolge
      .orderBy(asc(schema.confirmLink.createdAt), asc(schema.confirmLink.id));
    return rows.map((row) => ({
      name: row.name,
      count: row.objectIds.length,
      result: row.result,
    }));
  }

  // ------------------------------------------------------------------ Plan

  private async plan(scope: MeetingScope, meetingId: string) {
    const { tx } = scope;
    const [meeting] = await tx
      .select()
      .from(schema.meeting)
      .where(
        and(
          eq(schema.meeting.id, meetingId),
          eq(schema.meeting.relationshipId, scope.relationshipId),
        ),
      );
    if (!meeting) throw notFound();
    if (await this.sharedIn(tx, meetingId)) throw conflict('protokoll_geteilt');
    if (meetingPhase(meeting, currentTime()) !== 'danach') throw conflict('termin_noch_nicht');
    const [names] = (
      await tx.execute<{ buyer: string; supplier: string }>(sql`
        select b.name as buyer, coalesce(rs.display_name, s.name) as supplier
        from relationship r
        join organization b on b.id = r.buyer_org_id
        join organization s on s.id = r.supplier_org_id
        left join relationship_side rs on rs.relationship_id = r.id and rs.org_id = ${scope.orgId}
        where r.id = ${scope.relationshipId}`)
    ).rows;
    const buyer = names?.buyer ?? '';
    const supplier = names?.supplier ?? '';
    const agenda = await this.live.agendaOf(scope, meeting);
    const participants = (
      await tx
        .select({
          name: schema.meetingParticipant.name,
          ownerOrgId: schema.meetingParticipant.ownerOrgId,
          position: schema.meetingParticipant.position,
        })
        .from(schema.meetingParticipant)
        .where(eq(schema.meetingParticipant.meetingId, meetingId))
        .orderBy(asc(schema.meetingParticipant.position))
    ).map((row) => ({
      name: row.name,
      side: (row.ownerOrgId === scope.buyerOrgId ? 'buyer' : 'supplier') as Side,
    }));
    const theirs = participants.filter((person) => person.side === 'supplier');
    const rows = await tx
      .select()
      .from(schema.captureItem)
      .where(
        and(
          eq(schema.captureItem.meetingId, meetingId),
          sql`${schema.captureItem.accepted} is not false`,
        ),
      )
      .orderBy(asc(schema.captureItem.capturedAt), asc(schema.captureItem.id));
    const open = rows.filter((row) => row.accepted === null);
    const shared = rows.filter((row) => row.accepted === true && !row.internal);
    const missingDue = shared
      .filter((row) => row.kind === 'zusage' && !row.dueOn)
      .map((row) => row.text);
    const targets = new Map(
      (
        await tx
          .select({
            id: schema.commitment.id,
            title: schema.commitment.title,
            side: schema.commitment.side,
            ownerName: schema.commitment.ownerName,
            status: schema.commitment.status,
          })
          .from(schema.commitment)
          .where(eq(schema.commitment.relationshipId, scope.relationshipId))
      ).map((row) => [row.id, row]),
    );
    const related = new Map(rows.map((row) => [row.id, row.text]));
    const agendaOf = (row: PointRow) => agenda.find((item) => item.id === row.agendaItemId);

    const items: schema.ProtocolItem[] = shared.map((row) => {
      const item = agendaOf(row);
      const target = row.targetCommitmentId ? targets.get(row.targetCommitmentId) : undefined;
      return {
        kind: row.kind,
        text: row.text,
        people: row.people,
        side: row.side,
        dueOn: row.dueOn,
        dueFrom: row.dueFrom,
        agendaPosition: item?.position ?? null,
        agendaTitle: item?.title ?? null,
        change:
          row.kind === 'aenderung' && target && row.change
            ? 'status' in row.change
              ? { title: target.title, status: 'kept' as const }
              : { title: target.title, dueOn: row.change.dueOn }
            : null,
        related: row.relatedPointId ? (related.get(row.relatedPointId) ?? null) : null,
        origin: row.origin === 'human' ? 'festgehalten' : 'ergaenzt',
      };
    });

    // E-K3-30: wer bestätigt
    const confirmerFor = (row: PointRow, owner: string | null) => {
      if (owner && theirs.some((person) => person.name === owner)) return owner;
      const lead = agendaOf(row)?.leads.find(
        (person) =>
          person.side === 'supplier' && theirs.some((entry) => entry.name === person.name),
      );
      return lead?.name ?? theirs[0]?.name ?? null;
    };
    const planned: Planned[] = [];
    const changes: {
      title: string;
      targetId: string;
      change: { status: 'kept' } | { dueOn: string };
    }[] = [];
    for (const row of shared) {
      if (row.kind === 'aenderung' && row.targetCommitmentId && row.change) {
        const target = targets.get(row.targetCommitmentId);
        if (target?.status !== 'open') continue;
        changes.push({ title: target.title, targetId: target.id, change: row.change });
        if ('dueOn' in row.change) {
          const confirmer = confirmerFor(row, target.side === 'supplier' ? target.ownerName : null);
          if (confirmer) {
            planned.push({
              pointId: row.id,
              side: target.side,
              title: target.title,
              ownerName: target.ownerName,
              dueOn: row.change.dueOn,
              origin: row.origin === 'human' ? 'human' : 'reziproq',
              confirmer,
              supersedesId: target.id,
            });
          }
        }
        continue;
      }
      if (row.kind !== 'zusage' || !row.dueOn) continue;
      const sides: Side[] =
        row.side === 'both' ? ['buyer', 'supplier'] : [row.side === 'buyer' ? 'buyer' : 'supplier'];
      for (const side of sides) {
        const person = row.people.find((entry) => entry.side === side)?.name ?? null;
        const confirmer = confirmerFor(row, side === 'supplier' ? person : null);
        if (!confirmer) continue;
        planned.push({
          pointId: row.id,
          side,
          title: row.text,
          ownerName: person ?? (side === 'buyer' ? buyer : supplier),
          dueOn: row.dueOn,
          origin: row.origin === 'human' ? 'human' : 'reziproq',
          confirmer,
          supersedesId: null,
        });
      }
    }

    const contacts = await tx
      .select({
        id: schema.supplierContact.id,
        name: schema.supplierContact.name,
        email: schema.supplierContact.email,
      })
      .from(schema.supplierContact)
      .where(eq(schema.supplierContact.relationshipId, scope.relationshipId));
    const withoutAddress: string[] = [];
    const recipients: {
      name: string;
      email: string;
      contactId: string | null;
      planned: Planned[];
    }[] = [];
    for (const person of theirs) {
      const mine = planned.filter((entry) => entry.confirmer === person.name);
      if (mine.length === 0) continue;
      const contact = contacts.find(
        (entry) => entry.name.toLowerCase() === person.name.toLowerCase() && entry.email,
      );
      if (!contact) {
        withoutAddress.push(person.name);
        continue;
      }
      recipients.push({
        name: person.name,
        email: contact.email,
        contactId: contact.id,
        planned: mine,
      });
    }
    const typeLabels: Record<string, string> = {
      jbp: 'JBP',
      quarterly_review: 'Quartalsreview',
      strategy_dialogue: 'Strategiegespräch',
      negotiation: 'Verhandlungstermin',
      site_visit: 'Werksbesuch',
      escalation: 'Eskalationstermin',
    };
    return {
      meeting,
      meetingDay: berlinDate(meeting.startsAt),
      meetingLabel: typeLabels[meeting.type] ?? 'Termin',
      buyer,
      supplier,
      participants,
      items,
      planned,
      changes,
      recipients,
      withoutAddress,
      missingDue,
      internal: rows.filter((row) => row.internal && row.accepted !== false).length,
      blocked:
        open.length > 0
          ? ('ergaenzungen_offen' as const)
          : missingDue.length > 0
            ? ('frist_fehlt' as const)
            : null,
    };
  }

  /** Eine Zusage in der Mitte: eingetragen von der eigenen Seite, Herkunft Termin */
  private async createCommitment(
    tx: TenantTransaction,
    scope: MeetingScope,
    actor: { userId: string; name: string },
    meetingId: string,
    planned: Planned,
  ): Promise<string> {
    const [old] = planned.supersedesId
      ? await tx
          .select()
          .from(schema.commitment)
          .where(
            and(
              eq(schema.commitment.id, planned.supersedesId),
              eq(schema.commitment.status, 'open'),
            ),
          )
      : [];
    const ownerUserId =
      planned.side === 'buyer' ? await this.teamMember(tx, scope.orgId, planned.ownerName) : null;
    return auditedChange(
      tx,
      { ...actor, organizationId: scope.orgId },
      commitmentAudit,
      async () => {
        const [row] = await tx
          .insert(schema.commitment)
          .values({
            relationshipId: scope.relationshipId,
            ownerOrgId: scope.orgId,
            visibility: 'shared',
            side: planned.side,
            title: planned.title.slice(0, 200),
            ownerUserId,
            ownerName: planned.ownerName.slice(0, 200),
            dueOn: planned.dueOn,
            sourceType: 'meeting',
            sourceRef: meetingId,
            supersedesId: old?.id ?? null,
            origin: planned.origin,
            originUserId: actor.userId,
            createdBy: actor.userId,
            createdByName: actor.name,
          })
          .returning({ id: schema.commitment.id });
        if (!row) throw new Error('Zusage nicht angelegt');
        if (old) await retireReplaced(tx, old);
        return {
          objectId: row.id,
          relationshipId: scope.relationshipId,
          action: 'created' as const,
          after: {
            title: planned.title,
            owner_name: planned.ownerName,
            due_on: planned.dueOn,
            status: 'open',
          },
          result: row.id,
        };
      },
    );
  }

  private async teamMember(tx: TenantTransaction, organizationId: string, name: string) {
    const rows = await tx
      .select({ id: schema.appUser.id })
      .from(schema.appUser)
      .where(
        and(
          eq(schema.appUser.organizationId, organizationId),
          sql`lower(trim(${schema.appUser.name})) = lower(trim(${name}))`,
        ),
      );
    return rows.length === 1 ? (rows[0]?.id ?? null) : null;
  }
}
