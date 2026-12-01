import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, asc, currentTime, eq, inArray, schema, sql } from '@reziproq/db';
import {
  agendaBreak,
  type EditMeetingPoint,
  type LiveCapture,
  liveCaptureSchema,
  type MeetingPoint,
  meetingPhase,
  type NewMeetingPoint,
  newMeetingPointSchema,
  type PointPerson,
  pointSide,
} from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';
import { type MeetingScope, MeetingsService } from '../meetings/meetings.service.js';
import { berlinDate, berlinTime } from '../today/berlin.js';

// PR-01 (K3-e.1, E-K3-27): Im Termin festhalten. Der Käufer hält Zusagen, Entscheidungen, offene
// Fragen und Änderungen an bestehenden Zusagen fest; jeder Punkt trägt Zeit (Uhr des Mandanten),
// Person, Agendapunkt und Seite, dazu eine private Notiz. Zusagen bleiben Entwurf, bis das Protokoll
// geteilt ist (K3-e.4). Personen kommen aus dem Termin, den Ansprechpartnern des Lieferanten und dem
// eigenen Team der Beziehung; die Seite rechnet der Code, nicht die Eingabe.

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const conflict = (code: string) => new ConflictException({ statusCode: 409, code });
const unprocessable = (code: string) => new UnprocessableEntityException({ statusCode: 422, code });

type PointRow = typeof schema.captureItem.$inferSelect;
type MeetingRow = typeof schema.meeting.$inferSelect;
type Person = PointPerson & { participant: boolean };

const same = (left: string, right: string) =>
  left.trim().toLocaleLowerCase('de') === right.trim().toLocaleLowerCase('de');
const hhmm = (value: string | null) => (value ? value.slice(0, 5) : null);
const addDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

@Injectable()
export class LiveCaptureService {
  constructor(@Inject(MeetingsService) private readonly meetings: MeetingsService) {}

  view(auth: AuthContext, relationshipId: string, meetingId: string): Promise<LiveCapture> {
    return this.meetings.buyer(auth, relationshipId, (scope) => this.viewIn(scope, meetingId));
  }

  create(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    input: NewMeetingPoint,
  ): Promise<LiveCapture> {
    const point = newMeetingPointSchema.parse(input);
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      const meeting = await this.writable(scope, meetingId);
      const people = await this.checkedPeople(scope, meeting, point.people);
      const agendaItemId = await this.checkedAgendaItem(scope, meetingId, point.agendaItemId);
      const dueOn = point.dueOn ? this.checkedDue(meeting, point.dueOn) : null;
      let targetCommitmentId: string | null = null;
      if (point.kind === 'aenderung') {
        const target = await this.openCommitment(scope, point.targetCommitmentId ?? '');
        if (!target) throw unprocessable('zusage_unbekannt');
        if (point.change && 'dueOn' in point.change) this.checkedDue(meeting, point.change.dueOn);
        targetCommitmentId = target.id;
      }
      const [me] = await scope.tx
        .select({ name: schema.appUser.name })
        .from(schema.appUser)
        .where(eq(schema.appUser.id, auth.userId));
      await scope.tx.insert(schema.captureItem).values({
        relationshipId: scope.relationshipId,
        meetingId,
        agendaItemId,
        kind: point.kind,
        text: point.text,
        people,
        side: point.kind === 'aenderung' ? null : pointSide(point.kind, people),
        dueOn: point.kind === 'zusage' ? dueOn : null,
        dueFrom: point.kind === 'zusage' && point.dueFrom,
        origin: 'human',
        internal: point.internal,
        accepted: true,
        targetCommitmentId,
        change: point.kind === 'aenderung' ? point.change : null,
        note: point.note || null,
        capturedAt: currentTime(),
        capturedBy: auth.userId,
        capturedByName: me?.name ?? auth.userId,
      });
      return this.viewIn(scope, meetingId);
    });
  }

  update(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    pointId: string,
    input: EditMeetingPoint,
  ): Promise<LiveCapture> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      const meeting = await this.writable(scope, meetingId);
      const row = await this.pointRow(scope, meetingId, pointId);
      const patch: Partial<PointRow> = {};
      if (input.text !== undefined) patch.text = input.text;
      if (input.note !== undefined) patch.note = input.note || null;
      if (input.internal !== undefined) patch.internal = input.internal;
      if (input.agendaItemId !== undefined) {
        patch.agendaItemId = await this.checkedAgendaItem(scope, meetingId, input.agendaItemId);
      }
      if (input.people !== undefined) {
        if (row.kind === 'zusage' && input.people.length === 0) throw unprocessable('wer_fehlt');
        const people = await this.checkedPeople(scope, meeting, input.people);
        patch.people = people;
        if (row.kind !== 'aenderung') patch.side = pointSide(row.kind, people);
      }
      if (input.dueOn !== undefined && row.kind === 'zusage') {
        if (!input.dueOn) throw unprocessable('frist_fehlt');
        patch.dueOn = this.checkedDue(meeting, input.dueOn);
      }
      if (input.dueFrom !== undefined && row.kind === 'zusage') patch.dueFrom = input.dueFrom;
      if (Object.keys(patch).length > 0) {
        await scope.tx
          .update(schema.captureItem)
          .set(patch)
          .where(eq(schema.captureItem.id, row.id));
      }
      return this.viewIn(scope, meetingId);
    });
  }

  /** Festgehaltenes zurücknehmen, solange das Protokoll nicht geteilt ist */
  remove(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
    pointId: string,
  ): Promise<LiveCapture> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      await this.writable(scope, meetingId);
      const row = await this.pointRow(scope, meetingId, pointId);
      if (row.origin !== 'human') throw conflict('nur_festgehaltenes');
      await scope.tx.delete(schema.captureItem).where(eq(schema.captureItem.id, row.id));
      return this.viewIn(scope, meetingId);
    });
  }

  // ------------------------------------------------------------------ Lesen

  async viewIn(scope: MeetingScope, meetingId: string): Promise<LiveCapture> {
    const meeting = await this.meetingRow(scope, meetingId);
    const now = currentTime();
    const agenda = await this.agendaOf(scope, meeting);
    const rows = await scope.tx
      .select()
      .from(schema.captureItem)
      .where(
        and(eq(schema.captureItem.meetingId, meetingId), eq(schema.captureItem.origin, 'human')),
      )
      .orderBy(asc(schema.captureItem.capturedAt), asc(schema.captureItem.id));
    const points = await this.pointViews(scope, rows, agenda);
    const counts = { zusage: 0, entscheidung: 0, frage: 0, aenderung: 0 };
    for (const point of points) counts[point.kind] += 1;
    const started = meetingPhase(meeting, now) !== 'vorbereiten';
    return liveCaptureSchema.parse({
      meetingId,
      title: meeting.title,
      startsAt: meeting.startsAt.toISOString(),
      durationMinutes: meeting.durationMinutes,
      now: now.toISOString(),
      agenda: agenda.map((item) => ({
        id: item.id,
        position: item.position,
        title: item.title,
        start: item.start,
        minutes: item.minutes,
        leads: item.leads,
        points: points.filter((point) => point.agendaItemId === item.id).length,
      })),
      currentAgendaItemId: this.currentItem(meeting, agenda, now),
      people: await this.peopleOf(scope, meeting),
      openCommitments: (
        await scope.tx
          .select({
            id: schema.commitment.id,
            title: schema.commitment.title,
            ownerName: schema.commitment.ownerName,
            side: schema.commitment.side,
            dueOn: schema.commitment.dueOn,
          })
          .from(schema.commitment)
          .where(
            and(
              eq(schema.commitment.relationshipId, scope.relationshipId),
              eq(schema.commitment.status, 'open'),
              eq(schema.commitment.kind, 'commitment'),
            ),
          )
          // K3-f.3b: gleiche Fristen in fester Folge (Eingabe des Protokoll-Workers)
          .orderBy(asc(schema.commitment.dueOn), asc(schema.commitment.id))
      ).slice(0, 50),
      points,
      counts,
      transcript: meeting.transcriptOptIn,
      canCapture: this.canCapture(scope) && started && meeting.status !== 'closed',
      started,
    });
  }

  /** Punkte als Ansicht, mit Punkt der Agenda, Zusage der Änderung und Bezug */
  async pointViews(
    scope: MeetingScope,
    rows: PointRow[],
    agenda: { id: string; position: number; title: string }[],
  ): Promise<MeetingPoint[]> {
    const targetIds = rows.flatMap((row) =>
      row.targetCommitmentId ? [row.targetCommitmentId] : [],
    );
    const targets = targetIds.length
      ? await scope.tx
          .select({
            id: schema.commitment.id,
            title: schema.commitment.title,
            dueOn: schema.commitment.dueOn,
            side: schema.commitment.side,
          })
          .from(schema.commitment)
          .where(inArray(schema.commitment.id, targetIds))
      : [];
    const relatedIds = rows.flatMap((row) => (row.relatedPointId ? [row.relatedPointId] : []));
    const related = relatedIds.length
      ? await scope.tx
          .select({ id: schema.captureItem.id, text: schema.captureItem.text })
          .from(schema.captureItem)
          .where(inArray(schema.captureItem.id, relatedIds))
      : [];
    return rows.map((row) => {
      const item = agenda.find((entry) => entry.id === row.agendaItemId);
      return {
        id: row.id,
        kind: row.kind,
        text: row.text,
        people: row.people,
        side: row.side,
        dueOn: row.dueOn,
        dueFrom: row.dueFrom,
        agendaItemId: item ? item.id : null,
        agendaPosition: item?.position ?? null,
        agendaTitle: item?.title ?? null,
        origin: row.origin,
        quote: row.quote,
        quoteAt: hhmm(row.quoteAt),
        quoteBy: row.quoteBy,
        sourceText: row.sourceText,
        internal: row.internal,
        accepted: row.accepted,
        target: targets.find((target) => target.id === row.targetCommitmentId) ?? null,
        change: row.change,
        related: related.find((entry) => entry.id === row.relatedPointId) ?? null,
        note: row.note,
        capturedAt: row.capturedAt.toISOString(),
        capturedByName: row.capturedByName,
      };
    });
  }

  /** Agenda ohne Pausen, durchgezählt wie in der Vorlage (Punkt 4 = Kupfer) */
  async agendaOf(scope: MeetingScope, meeting: Pick<MeetingRow, 'id'>) {
    const rows = await scope.tx
      .select({
        id: schema.meetingAgendaItem.id,
        title: schema.meetingAgendaItem.title,
        startsAt: schema.meetingAgendaItem.startsAt,
        minutes: schema.meetingAgendaItem.minutes,
        leads: schema.meetingAgendaItem.leads,
      })
      .from(schema.meetingAgendaItem)
      .where(eq(schema.meetingAgendaItem.meetingId, meeting.id))
      .orderBy(asc(schema.meetingAgendaItem.position));
    let position = 0;
    return rows.flatMap((row) => {
      const leads = row.leads ?? [];
      if (agendaBreak({ title: row.title, leads })) return [];
      position += 1;
      return [
        {
          id: row.id,
          position,
          title: row.title,
          start: hhmm(row.startsAt),
          minutes: row.minutes,
          leads,
        },
      ];
    });
  }

  /** Laut Agenda dran: Beginn ≤ jetzt < Ende; in einer Pause der nächste Punkt */
  private currentItem(
    meeting: MeetingRow,
    agenda: { id: string; start: string | null; minutes: number | null }[],
    now: Date,
  ): string | null {
    if (meetingPhase(meeting, now) !== 'im_termin') return null;
    const day = berlinDate(meeting.startsAt);
    const at = (start: string) => {
      const [hour, minute] = start.split(':').map(Number);
      return berlinTime(day, hour ?? 0, minute ?? 0).getTime();
    };
    const timed = agenda.filter((item) => item.start);
    const running = timed.find((item) => {
      const from = at(item.start ?? '');
      return now.getTime() >= from && now.getTime() < from + (item.minutes ?? 0) * 60_000;
    });
    if (running) return running.id;
    const next = timed.find((item) => at(item.start ?? '') > now.getTime());
    return next?.id ?? timed.at(-1)?.id ?? agenda[0]?.id ?? null;
  }

  /** Wer: Teilnehmende, Ansprechpartner des Lieferanten und das eigene Team der Beziehung */
  async peopleOf(scope: MeetingScope, meeting: Pick<MeetingRow, 'id'>): Promise<Person[]> {
    const people: Person[] = [];
    const add = (person: Person) => {
      if (!people.some((entry) => same(entry.name, person.name) && entry.side === person.side)) {
        people.push(person);
      }
    };
    const participants = await scope.tx
      .select({
        name: schema.meetingParticipant.name,
        ownerOrgId: schema.meetingParticipant.ownerOrgId,
      })
      .from(schema.meetingParticipant)
      .where(eq(schema.meetingParticipant.meetingId, meeting.id))
      .orderBy(asc(schema.meetingParticipant.position));
    for (const row of participants) {
      add({
        name: row.name,
        side: row.ownerOrgId === scope.buyerOrgId ? 'buyer' : 'supplier',
        participant: true,
      });
    }
    const contacts = await scope.tx
      .select({ name: schema.supplierContact.name })
      .from(schema.supplierContact)
      .where(eq(schema.supplierContact.relationshipId, scope.relationshipId))
      .orderBy(asc(schema.supplierContact.name));
    for (const row of contacts) add({ name: row.name, side: 'supplier', participant: false });
    const team = await scope.tx
      .select({ name: schema.appUser.name })
      .from(schema.relationshipMember)
      .innerJoin(schema.appUser, eq(schema.appUser.id, schema.relationshipMember.userId))
      .where(
        and(
          eq(schema.relationshipMember.relationshipId, scope.relationshipId),
          eq(schema.relationshipMember.orgId, scope.buyerOrgId),
        ),
      )
      .orderBy(asc(schema.appUser.name));
    for (const row of team) add({ name: row.name, side: 'buyer', participant: false });
    return people;
  }

  // ------------------------------------------------------------------ Prüfen

  private canCapture(scope: MeetingScope) {
    return scope.side === 'buyer' && scope.canEdit && can(scope.auth, 'termine.bearbeiten');
  }

  private async meetingRow(scope: MeetingScope, meetingId: string) {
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

  /** Festhalten ab Beginn des Termins; nach dem Teilen des Protokolls gesperrt (K3-e.4) */
  private async writable(scope: MeetingScope, meetingId: string) {
    if (!this.canCapture(scope)) throw forbidden();
    const meeting = await this.meetingRow(scope, meetingId);
    if (meeting.status === 'cancelled') throw conflict('termin_abgesagt');
    // E-K3-36: Nach dem Teilen des Protokolls ist der Termin abgeschlossen
    if (meeting.status === 'closed') throw conflict('termin_abgeschlossen');
    if (meetingPhase(meeting, currentTime()) === 'vorbereiten') throw conflict('termin_noch_nicht');
    return meeting;
  }

  private async pointRow(scope: MeetingScope, meetingId: string, pointId: string) {
    const [row] = await scope.tx
      .select()
      .from(schema.captureItem)
      .where(and(eq(schema.captureItem.id, pointId), eq(schema.captureItem.meetingId, meetingId)));
    if (!row) throw notFound();
    return row;
  }

  /** Nur Personen aus Termin, Ansprechpartnern und Team; die Seite kommt von dort */
  private async checkedPeople(scope: MeetingScope, meeting: MeetingRow, input: PointPerson[]) {
    const known = await this.peopleOf(scope, meeting);
    return input.map((person) => {
      const found = known.find(
        (entry) => same(entry.name, person.name) && entry.side === person.side,
      );
      if (!found) throw unprocessable('person_unbekannt');
      return { name: found.name, side: found.side };
    });
  }

  private async checkedAgendaItem(scope: MeetingScope, meetingId: string, id: string | null) {
    if (!id) return null;
    const [row] = await scope.tx
      .select({ id: schema.meetingAgendaItem.id })
      .from(schema.meetingAgendaItem)
      .where(
        and(eq(schema.meetingAgendaItem.id, id), eq(schema.meetingAgendaItem.meetingId, meetingId)),
      );
    if (!row) throw unprocessable('punkt_unbekannt');
    return row.id;
  }

  /** Frist nach dem Termin und höchstens 365 Tage danach (KI-17) */
  private checkedDue(meeting: MeetingRow, dueOn: string) {
    const day = berlinDate(meeting.startsAt);
    if (dueOn < day || dueOn > addDays(day, 365)) throw unprocessable('frist_ausserhalb');
    return dueOn;
  }

  private async openCommitment(scope: MeetingScope, id: string) {
    if (!id) return null;
    const [row] = await scope.tx
      .select({ id: schema.commitment.id })
      .from(schema.commitment)
      .where(
        and(
          eq(schema.commitment.id, id),
          eq(schema.commitment.relationshipId, scope.relationshipId),
          eq(schema.commitment.status, 'open'),
          sql`${schema.commitment.kind} = 'commitment'`,
        ),
      );
    return row ?? null;
  }
}
