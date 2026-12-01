import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  and,
  asc,
  currentTime,
  desc,
  eq,
  isNull,
  type JbpCapturedPoint,
  schema,
  sql,
} from '@reziproq/db';
import {
  type ConsentView,
  consentViewSchema,
  type DanachView,
  danachViewSchema,
  type EndMeetingResult,
  endMeetingResultSchema,
  meetingPhase,
  type RecordConsent,
} from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { type MeetingScope, MeetingsService } from '../meetings/meetings.service.js';
import { berlinDate, berlinTime } from '../today/berlin.js';
import { TranscriptsService } from '../transcripts/transcripts.service.js';
import { LiveCaptureService } from './live-capture.service.js';
import { addDays, overlap } from './protocol-rules.js';
import { ProtocolShareService } from './protocol-share.service.js';
import { ProtocolWorkerService } from './protocol-worker.service.js';

// PR-01 (K3-e.3, E-K3-29, E-K3-31, E-K3-32): Danach. „Termin beendet“ setzt das tatsächliche Ende,
// danach holt Reziproq das Transkript (nur mit Betriebsvereinbarung und Zustimmung aller) und der
// Protokoll-Worker legt Ergänzungen und den Ziel-Abgleich an. Notizen sind eine zweite Quelle.
// Ergänzungen übernimmt oder verwirft ein Mensch; alles hier sieht nur der Käufer.

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const conflict = (code: string) => new ConflictException({ statusCode: 409, code });

type MeetingRow = typeof schema.meeting.$inferSelect;

@Injectable()
export class ProtocolService {
  constructor(
    @Inject(MeetingsService) private readonly meetings: MeetingsService,
    @Inject(LiveCaptureService) private readonly live: LiveCaptureService,
    @Inject(ProtocolWorkerService) private readonly worker: ProtocolWorkerService,
    @Inject(TranscriptsService) private readonly transcripts: TranscriptsService,
    @Inject(ProtocolShareService) private readonly sharing: ProtocolShareService,
  ) {}

  /** E-K3-36: Nach dem Teilen ist der Termin abgeschlossen */
  private locked(meeting: MeetingRow) {
    if (meeting.status === 'closed') throw conflict('termin_abgeschlossen');
  }

  private canDecide(scope: MeetingScope) {
    return scope.side === 'buyer' && scope.canEdit && can(scope.auth, 'termine.bearbeiten');
  }

  private async meetingRow(scope: MeetingScope, meetingId: string): Promise<MeetingRow> {
    const [row] = await scope.tx
      .select()
      .from(schema.meeting)
      .where(
        and(
          eq(schema.meeting.id, meetingId),
          eq(schema.meeting.relationshipId, scope.relationshipId),
        ),
      );
    if (!row) throw notFound();
    return row;
  }

  // ------------------------------------------------------------------ Danach

  async view(auth: AuthContext, relationshipId: string, meetingId: string): Promise<DanachView> {
    const { meeting, orgId } = await this.meetings.buyer(auth, relationshipId, async (scope) => ({
      meeting: await this.meetingRow(scope, meetingId),
      orgId: scope.orgId,
    }));
    const blocked = await this.transcripts.blockedFor(orgId, meeting);
    const missing = await this.transcripts.consentMissing(orgId, meeting);
    return this.meetings.buyer(auth, relationshipId, (scope) =>
      this.viewIn(scope, meeting, blocked, missing),
    );
  }

  private async viewIn(
    scope: MeetingScope,
    meeting: MeetingRow,
    blocked: string | null,
    missing: string[],
  ): Promise<DanachView> {
    const { tx } = scope;
    const [supplier] = await tx
      .select({ name: schema.organization.name })
      .from(schema.relationship)
      .innerJoin(schema.organization, eq(schema.organization.id, schema.relationship.supplierOrgId))
      .where(eq(schema.relationship.id, scope.relationshipId));
    const agenda = await this.live.agendaOf(scope, meeting);
    const rows = await tx
      .select()
      .from(schema.captureItem)
      .where(
        and(
          eq(schema.captureItem.meetingId, meeting.id),
          sql`${schema.captureItem.accepted} is not false`,
        ),
      )
      .orderBy(asc(schema.captureItem.capturedAt), asc(schema.captureItem.id));
    const points = await this.live.pointViews(scope, rows, agenda);
    const goals = await tx
      .select()
      .from(schema.meetingGoal)
      .where(eq(schema.meetingGoal.meetingId, meeting.id))
      .orderBy(asc(schema.meetingGoal.position));
    const [transcript] = await tx
      .select()
      .from(schema.meetingTranscript)
      .where(eq(schema.meetingTranscript.meetingId, meeting.id))
      .orderBy(desc(schema.meetingTranscript.createdAt))
      .limit(1);
    const [notes] = await tx
      .select({ text: schema.meetingCapture.text })
      .from(schema.meetingCapture)
      .where(
        and(
          eq(schema.meetingCapture.meetingId, meeting.id),
          eq(schema.meetingCapture.orgId, scope.orgId),
          eq(schema.meetingCapture.source, 'typed'),
        ),
      )
      .orderBy(desc(schema.meetingCapture.createdAt))
      .limit(1);
    const participants = await tx
      .select({
        name: schema.meetingParticipant.name,
        ownerOrgId: schema.meetingParticipant.ownerOrgId,
      })
      .from(schema.meetingParticipant)
      .where(eq(schema.meetingParticipant.meetingId, meeting.id))
      .orderBy(asc(schema.meetingParticipant.position));
    const drafted = [
      ...rows.filter((row) => row.origin !== 'human').map((row) => row.capturedAt.getTime()),
      ...goals.flatMap((goal) => (goal.checkedAt ? [goal.checkedAt.getTime()] : [])),
    ];
    return danachViewSchema.parse({
      meetingId: meeting.id,
      title: meeting.title,
      supplier: supplier?.name ?? '',
      startsAt: meeting.startsAt.toISOString(),
      durationMinutes: meeting.durationMinutes,
      heldFrom: meeting.heldFrom?.toISOString() ?? null,
      heldUntil: meeting.heldUntil?.toISOString() ?? null,
      after: meetingPhase(meeting, currentTime()) === 'danach',
      points,
      counts: {
        captured: rows.filter((row) => row.origin === 'human').length,
        supplements: rows.filter((row) => row.origin !== 'human').length,
        open: rows.filter((row) => row.accepted === null).length,
        internal: rows.filter((row) => row.internal).length,
        privateNotes: rows.filter((row) => row.note).length,
      },
      goals: goals.map((goal) => ({
        id: goal.id,
        position: goal.position,
        title: goal.title,
        status: goal.checkStatus,
        reason: goal.checkReason,
      })),
      transcript: {
        status: transcript?.status ?? 'none',
        blocked:
          transcript?.status === 'fetched' || transcript?.status === 'deleted' ? null : blocked,
        fetchedAt: transcript?.fetchedAt?.toISOString() ?? null,
        deleteAfter: transcript?.deleteAfter?.toISOString() ?? null,
        durationS: transcript?.durationS ?? null,
      },
      consent: { total: participants.length, missing },
      participants: participants.map((person) => ({
        name: person.name,
        side: person.ownerOrgId === scope.buyerOrgId ? ('buyer' as const) : ('supplier' as const),
      })),
      draftAt: drafted.length > 0 ? new Date(Math.max(...drafted)).toISOString() : null,
      notes: notes?.text ?? null,
      canDecide: this.canDecide(scope) && meeting.status !== 'closed',
      protocol: await this.sharing.sharedIn(tx, meeting.id),
      links: await this.sharing.linksIn(tx, meeting.id),
    });
  }

  // ------------------------------------------------------------------ Termin beenden

  /**
   * „Termin beendet“ (E-K3-32): tatsächliches Ende jetzt, Beginn wie geplant, wenn keiner gesetzt
   * ist. Danach beginnt sofort. Ohne Transkript (oder solange es keins gibt) entsteht der
   * Ziel-Abgleich aus dem Festgehaltenen.
   */
  async end(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    at?: { from?: Date; until?: Date },
  ): Promise<EndMeetingResult> {
    const { meeting, orgId } = await this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!this.canDecide(scope)) throw forbidden();
      const row = await this.meetingRow(scope, meetingId);
      this.locked(row);
      if (row.status === 'cancelled') throw conflict('termin_abgesagt');
      const now = at?.until ?? currentTime();
      if (now.getTime() < row.startsAt.getTime()) throw conflict('termin_noch_nicht');
      const [updated] = await scope.tx
        .update(schema.meeting)
        .set({ heldFrom: row.heldFrom ?? at?.from ?? row.startsAt, heldUntil: now })
        .where(eq(schema.meeting.id, row.id))
        .returning();
      return { meeting: updated ?? row, orgId: scope.orgId };
    });
    const blocked = await this.transcripts.blockedFor(orgId, meeting);
    await this.meetings.buyer(auth, relationshipId, (scope) =>
      this.worker.run(scope, meetingId, null),
    );
    return endMeetingResultSchema.parse({
      heldUntil: (meeting.heldUntil ?? currentTime()).toISOString(),
      transcriptBlocked: blocked,
    });
  }

  /**
   * Demo (DM-01, Regie „Termin beenden“): was im Termin festgehalten wurde, zu seinen Uhrzeiten.
   * Nur, was noch fehlt (gleiche Art und zwei gleiche Wortstämme gelten als schon festgehalten).
   */
  importCaptured(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    day: string,
    points: JbpCapturedPoint[],
  ): Promise<number> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!this.canDecide(scope)) throw forbidden();
      const meeting = await this.meetingRow(scope, meetingId);
      const agenda = await this.live.agendaOf(scope, meeting);
      const existing = await scope.tx
        .select({ kind: schema.captureItem.kind, text: schema.captureItem.text })
        .from(schema.captureItem)
        .where(eq(schema.captureItem.meetingId, meetingId));
      const [me] = await scope.tx
        .select({ name: schema.appUser.name })
        .from(schema.appUser)
        .where(eq(schema.appUser.id, auth.userId));
      const missing = points.filter(
        (point) =>
          !existing.some((row) => row.kind === point.kind && overlap(row.text, point.text) >= 2),
      );
      if (missing.length === 0) return 0;
      await scope.tx.insert(schema.captureItem).values(
        missing.map((point) => {
          const [hour, minute] = point.at.split(':').map(Number);
          return {
            relationshipId: scope.relationshipId,
            meetingId,
            agendaItemId: agenda.find((item) => item.position === point.agenda)?.id ?? null,
            kind: point.kind,
            text: point.text,
            people: point.people,
            side: point.side,
            dueOn: point.dueOn,
            dueFrom: point.dueFrom,
            origin: 'human' as const,
            accepted: true,
            note: point.note,
            capturedAt: berlinTime(day, hour ?? 0, minute ?? 0),
            capturedBy: auth.userId,
            capturedByName: me?.name ?? auth.userId,
          };
        }),
      );
      return missing.length;
    });
  }

  // ------------------------------------------------------------------ Notizen und Ergänzungen

  /** Notizen als zweite Quelle (E-K3-29): Ergänzungen mit dem Satz als Fundstelle */
  async notes(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    text: string,
  ): Promise<DanachView> {
    await this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!this.canDecide(scope)) throw forbidden();
      const meeting = await this.meetingRow(scope, meetingId);
      this.locked(meeting);
      if (meetingPhase(meeting, currentTime()) === 'vorbereiten')
        throw conflict('termin_noch_nicht');
      const [me] = await scope.tx
        .select({ name: schema.appUser.name })
        .from(schema.appUser)
        .where(eq(schema.appUser.id, auth.userId));
      await scope.tx.insert(schema.meetingCapture).values({
        orgId: scope.orgId,
        relationshipId: scope.relationshipId,
        meetingId,
        source: 'typed',
        text,
        createdBy: auth.userId,
        createdByName: me?.name ?? auth.userId,
      });
      await this.worker.run(scope, meetingId, { kind: 'notes', text });
    });
    return this.view(auth, relationshipId, meetingId);
  }

  /** Ergänzung übernehmen oder verwerfen; danach rechnet der Ziel-Abgleich neu */
  async decide(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    pointId: string,
    accepted: boolean,
    dueOn?: string,
  ): Promise<DanachView> {
    await this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!this.canDecide(scope)) throw forbidden();
      const meeting = await this.meetingRow(scope, meetingId);
      this.locked(meeting);
      // K3-f.3b (E-K3-34): Eine Zusage ohne Frist bekommt sie beim Übernehmen, im Fenster vom Tag
      // nach dem Termin bis 365 Tage danach; ohne Frist ginge sie nie in die Mitte
      const [point] = await scope.tx
        .select({ kind: schema.captureItem.kind, dueOn: schema.captureItem.dueOn })
        .from(schema.captureItem)
        .where(
          and(eq(schema.captureItem.id, pointId), eq(schema.captureItem.meetingId, meetingId)),
        );
      const needsDue = accepted && point?.kind === 'zusage' && !point.dueOn;
      const day = berlinDate(meeting.startsAt);
      if (needsDue && (!dueOn || dueOn <= day || dueOn > addDays(day, 365))) {
        throw new UnprocessableEntityException({ statusCode: 422, code: 'frist_fehlt' });
      }
      const [row] = await scope.tx
        .update(schema.captureItem)
        .set({
          accepted,
          decidedBy: auth.userId,
          decidedAt: currentTime(),
          ...(needsDue && dueOn ? { dueOn, dueFrom: false } : {}),
        })
        .where(
          and(
            eq(schema.captureItem.id, pointId),
            eq(schema.captureItem.meetingId, meetingId),
            sql`${schema.captureItem.origin} <> 'human'`,
            isNull(schema.captureItem.accepted),
          ),
        )
        .returning({ id: schema.captureItem.id });
      if (!row) throw conflict('schon_entschieden');
      await this.worker.run(scope, meetingId, null);
    });
    return this.view(auth, relationshipId, meetingId);
  }

  // ------------------------------------------------------------------ Zustimmung

  consent(auth: AuthContext, relationshipId: string, meetingId: string): Promise<ConsentView> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      const meeting = await this.meetingRow(scope, meetingId);
      return this.consentIn(scope, meeting);
    });
  }

  private async consentIn(scope: MeetingScope, meeting: MeetingRow): Promise<ConsentView> {
    const participants = await scope.tx
      .select({
        name: schema.meetingParticipant.name,
        ownerOrgId: schema.meetingParticipant.ownerOrgId,
      })
      .from(schema.meetingParticipant)
      .where(eq(schema.meetingParticipant.meetingId, meeting.id))
      .orderBy(asc(schema.meetingParticipant.ownerOrgId), asc(schema.meetingParticipant.position));
    const given = await scope.tx
      .select()
      .from(schema.transcriptConsent)
      .where(eq(schema.transcriptConsent.meetingId, meeting.id));
    const people = participants.map((person) => {
      const side =
        person.ownerOrgId === scope.buyerOrgId ? ('buyer' as const) : ('supplier' as const);
      const found = given.find(
        (entry) => entry.side === side && entry.name.toLowerCase() === person.name.toLowerCase(),
      );
      return {
        name: person.name,
        side,
        consent: found
          ? {
              source: found.source,
              givenAt: found.givenAt.toISOString(),
              recordedByName: found.recordedByName,
            }
          : null,
      };
    });
    return consentViewSchema.parse({
      people,
      missing: people.filter((person) => person.consent === null).length,
      canRecord: this.canDecide(scope),
    });
  }

  /** Im Termin nachtragen (E-K3-31): nur Teilnehmende, je Person einmal */
  recordConsent(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    input: RecordConsent,
  ): Promise<ConsentView> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      if (!this.canDecide(scope)) throw forbidden();
      const meeting = await this.meetingRow(scope, meetingId);
      const view = await this.consentIn(scope, meeting);
      const [me] = await scope.tx
        .select({ name: schema.appUser.name })
        .from(schema.appUser)
        .where(eq(schema.appUser.id, auth.userId));
      const now = currentTime();
      const rows = input.people.flatMap((person) => {
        const known = view.people.find(
          (entry) =>
            entry.side === person.side && entry.name.toLowerCase() === person.name.toLowerCase(),
        );
        if (!known) throw conflict('nicht_im_termin');
        return known.consent
          ? []
          : [
              {
                relationshipId: scope.relationshipId,
                meetingId,
                name: known.name,
                side: known.side,
                source: 'termin' as const,
                givenAt: now,
                recordedBy: auth.userId,
                recordedByName: me?.name ?? auth.userId,
              },
            ];
      });
      if (rows.length > 0) {
        await scope.tx.insert(schema.transcriptConsent).values(rows).onConflictDoNothing();
      }
      return this.consentIn(scope, meeting);
    });
  }
}
