import { Controller, Get, Inject, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { currentTime, sql } from '@reziproq/db';
import {
  type CalendarChannelDay,
  type CalendarChannelView,
  calendarChannelDaySchema,
  calendarChannelViewSchema,
} from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { ChannelsService } from '../channels/channels.service.js';
import { berlinDate, berlinTime } from '../today/berlin.js';
import { MeetingBriefService } from './meeting-brief.service.js';

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });

type MeetingRow = {
  id: string;
  title: string;
  type: string;
  starts_at: Date | string;
  duration_minutes: number;
  online: boolean;
  relationship_id: string;
  name: string;
  participants: number;
  transcript_opt_in: boolean;
  brief_opt_in: boolean;
};

/**
 * KA-01 Kalender (K7-c, Vorlage K7-Kalender): Abschnitt „Briefing von Reziproq“ im geöffneten
 * Termin. Nur die eigene Organisation (Lieferanten 404, T7-09); der Aufruf geht über den Kanal
 * Kalender (`calendar.attach_briefing`) mit Prüfung und Aktion, der Bezug steht als Verknüpfung am
 * Termin. Die Einladung an den Lieferanten bleibt ohne diesen Abschnitt.
 */
@Controller('kanaele/kalender')
export class CalendarChannelController {
  constructor(
    @Inject(ChannelsService) private readonly channels: ChannelsService,
    @Inject(MeetingBriefService) private readonly briefs: MeetingBriefService,
  ) {}

  /** Vorschau des Kalenders (Regie): der nächste Tag mit Terminen ab jetzt, sonst heute */
  @Get()
  @Requires('termine.sehen')
  day(@CurrentUser() auth: AuthContext): Promise<CalendarChannelDay> {
    return this.channels.inSession(auth, async (tx) => {
      const now = currentTime();
      const [next] = (
        await tx.execute<{ day: string | null }>(sql`
          select to_char(min(starts_at) at time zone 'Europe/Berlin', 'YYYY-MM-DD') as day
          from meeting where owner_org_id = ${auth.organization?.id ?? null}
            and starts_at >= ${now.toISOString()}`)
      ).rows;
      const date = next?.day ?? berlinDate(now);
      const from = berlinTime(date, 0);
      const to = new Date(from.getTime() + 86_400_000);
      const rows = (
        await tx.execute<{
          id: string;
          title: string;
          starts_at: Date | string;
          duration_minutes: number;
          online: boolean;
          brief_opt_in: boolean;
        }>(sql`
          select id, title, starts_at, duration_minutes, online_meeting_url is not null as online,
            brief_opt_in
          from meeting
          where starts_at >= ${from.toISOString()} and starts_at < ${to.toISOString()}
          order by starts_at`)
      ).rows;
      return calendarChannelDaySchema.parse({
        date,
        meetings: rows.map((row) => ({
          id: row.id,
          title: row.title,
          startsAt: new Date(row.starts_at).toISOString(),
          durationMinutes: row.duration_minutes,
          online: row.online,
          briefing: row.brief_opt_in,
        })),
      });
    });
  }

  @Get(':meetingId')
  @Requires('termine.sehen')
  async view(
    @CurrentUser() auth: AuthContext,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<CalendarChannelView> {
    const meeting = await this.channels.inSession(auth, async (tx) => {
      const [row] = (
        await tx.execute<MeetingRow>(sql`
          select m.id, m.title, m.type, m.starts_at, m.duration_minutes,
            m.online_meeting_url is not null as online, m.relationship_id,
            coalesce(side.display_name, o.name) as name,
            (select count(*)::int from meeting_participant p where p.meeting_id = m.id)
              as participants,
            m.transcript_opt_in, m.brief_opt_in
          from meeting m
          join relationship r on r.id = m.relationship_id
          join organization o on o.id = r.supplier_org_id
          left join relationship_side side on side.relationship_id = r.id
            and side.org_id = ${auth.organization?.id ?? null}
          where m.id = ${meetingId}`)
      ).rows;
      if (!row) throw notFound();
      await this.channels.call(tx, auth, {
        channel: 'kalender',
        tool: 'calendar.attach_briefing',
        objectType: 'meeting',
        objectId: row.id,
        result: 'angezeigt',
      });
      await this.channels.link(tx, auth, {
        channel: 'kalender',
        externalId: `reziproq:${row.id}`,
        objectType: 'meeting',
        objectId: row.id,
        relationshipId: row.relationship_id,
      });
      return row;
    });
    const brief = meeting.brief_opt_in
      ? await this.briefs.get(auth, meeting.relationship_id, meeting.id).catch(() => null)
      : null;
    const goalValue = (ref: string | null) => {
      const value = ref ? brief?.values.find((entry) => entry.objectId === ref) : undefined;
      return value
        ? { lowCents: value.lowCents, highCents: value.highCents, impactType: value.impactType }
        : null;
    };
    return calendarChannelViewSchema.parse({
      meeting: {
        id: meeting.id,
        title: meeting.title,
        type: meeting.type,
        startsAt: new Date(meeting.starts_at).toISOString(),
        durationMinutes: meeting.duration_minutes,
        online: meeting.online,
        participants: meeting.participants,
        relationship: { id: meeting.relationship_id, name: meeting.name },
      },
      briefing: brief
        ? {
            preparedAt: brief.freshness.preparedAt,
            // Übernommene Ziele des Termins, sonst die des Briefings (Entwurf oder übernommen)
            goals:
              brief.goals.length > 0
                ? brief.goals.map((goal) => ({
                    position: goal.position,
                    title: goal.title,
                    achievedWhen: goal.achievedWhen,
                    value: goalValue(goal.valueRef),
                  }))
                : (
                    brief.parts.goals.accepted?.data.goals ??
                    brief.parts.goals.draft?.data.goals ??
                    []
                  ).map((goal, index) => ({
                    position: index + 1,
                    title: goal.title,
                    achievedWhen: goal.reachedWhen,
                    value: goalValue(goal.ref?.objectId ?? null),
                  })),
            agendaItems:
              brief.agenda.length ||
              (brief.parts.agenda.accepted ?? brief.parts.agenda.draft)?.data.items.length ||
              0,
            contributions: {
              done: brief.mirror.buyer.done + brief.mirror.supplier.done,
              total: brief.mirror.buyer.total + brief.mirror.supplier.total,
            },
          }
        : null,
      transcript: meeting.transcript_opt_in,
    });
  }
}
