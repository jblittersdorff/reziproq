import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, schema } from '@reziproq/db';
import {
  type BriefContent,
  briefContentSchemas,
  briefDraftKinds,
  type ModerationQuestion,
  type ModerationView,
  moderationViewSchema,
  type PresentationSlides,
  presentationSlidesSchema,
} from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { DeckService } from '../decks/deck.service.js';
import { type MeetingScope, MeetingsService } from '../meetings/meetings.service.js';
import { LiveCaptureService } from './live-capture.service.js';

// PR-01 (K3-e.2, E-K3-28, Vorlage J-Moderation): Moderatoransicht. Auf dem geteilten Bildschirm steht
// die zuletzt geteilte Fassung des Decks (nie der Entwurf, nie Sprechernotizen). Nur für den eigenen
// Bildschirm: die Ziele mit ihrem Stand aus dem Festgehaltenen und die Fragen aus der Vorbereitung,
// Fragen an den Lieferanten je Ziel und was er fragen wird mit Antwortvorschlag.

const zero = () => ({ zusage: 0, entscheidung: 0, frage: 0, aenderung: 0 });

@Injectable()
export class ModerationService {
  constructor(
    @Inject(MeetingsService) private readonly meetings: MeetingsService,
    @Inject(LiveCaptureService) private readonly live: LiveCaptureService,
    @Inject(DeckService) private readonly decks: DeckService,
  ) {}

  view(auth: AuthContext, relationshipId: string, meetingId: string): Promise<ModerationView> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      const live = await this.live.viewIn(scope, meetingId);
      const [meeting] = await scope.tx
        .select({
          location: schema.meeting.location,
          onlineMeetingUrl: schema.meeting.onlineMeetingUrl,
        })
        .from(schema.meeting)
        .where(eq(schema.meeting.id, meetingId));
      const goals = await scope.tx
        .select({
          id: schema.meetingGoal.id,
          position: schema.meetingGoal.position,
          title: schema.meetingGoal.title,
          achievedWhen: schema.meetingGoal.achievedWhen,
        })
        .from(schema.meetingGoal)
        .where(eq(schema.meetingGoal.meetingId, meetingId))
        .orderBy(asc(schema.meetingGoal.position));
      const agendaIds = live.agenda.map((item) => item.id);
      const links = agendaIds.length
        ? await scope.tx
            .select({
              agendaItemId: schema.meetingAgendaGoal.agendaItemId,
              goalId: schema.meetingAgendaGoal.goalId,
            })
            .from(schema.meetingAgendaGoal)
            .where(inArray(schema.meetingAgendaGoal.agendaItemId, agendaIds))
        : [];
      const participants = await scope.tx
        .select({ id: schema.meetingParticipant.id })
        .from(schema.meetingParticipant)
        .where(eq(schema.meetingParticipant.meetingId, meetingId));
      return moderationViewSchema.parse({
        live,
        deck: await this.decks.sharedDeckIn(scope.tx, meetingId),
        goals: goals.map((goal) => {
          const items = links
            .filter((link) => link.goalId === goal.id)
            .map((link) => link.agendaItemId);
          const captured = zero();
          for (const point of live.points) {
            if (point.agendaItemId && items.includes(point.agendaItemId)) {
              captured[point.kind] += 1;
            }
          }
          return { ...goal, agendaItemIds: items, captured };
        }),
        questions: await this.questions(scope, meetingId),
        location: meeting?.location ?? null,
        online: (meeting?.onlineMeetingUrl ?? null) !== null,
        participants: participants.length,
      });
    });
  }

  /** Nur die geteilte Fassung für das Folienfenster (E-K3-28) */
  slides(
    auth: AuthContext,
    relationshipId: string,
    meetingId: string,
  ): Promise<PresentationSlides> {
    return this.meetings.buyer(auth, relationshipId, async (scope) => {
      const [meeting] = await scope.tx
        .select({ title: schema.meeting.title })
        .from(schema.meeting)
        .where(
          and(
            eq(schema.meeting.id, meetingId),
            eq(schema.meeting.relationshipId, scope.relationshipId),
          ),
        );
      return presentationSlidesSchema.parse({
        title: meeting?.title ?? '',
        deck: meeting ? await this.decks.sharedDeckIn(scope.tx, meetingId) : null,
      });
    });
  }

  /**
   * Fragen aus der Vorbereitung (KI-07): an den Lieferanten mit ihrem Ziel, und was er fragen wird
   * mit Antwortvorschlag; das Ziel steht dort als „Ziel <n>, …“ in der Herkunft.
   */
  private async questions(scope: MeetingScope, meetingId: string): Promise<ModerationQuestion[]> {
    const latest = async <K extends 'goals' | 'supplierQuestions' | 'expectedQuestions'>(
      part: K,
    ): Promise<BriefContent[K] | null> => {
      const [row] = await scope.tx
        .select({ content: schema.aiDraft.content })
        .from(schema.aiDraft)
        .where(
          and(
            eq(schema.aiDraft.orgId, scope.orgId),
            eq(schema.aiDraft.objectId, meetingId),
            eq(schema.aiDraft.kind, briefDraftKinds[part]),
            eq(schema.aiDraft.status, 'accepted'),
          ),
        )
        .orderBy(desc(schema.aiDraft.decidedAt))
        .limit(1);
      if (!row) return null;
      try {
        const parsed = briefContentSchemas[part].safeParse(JSON.parse(row.content));
        return parsed.success ? (parsed.data as BriefContent[K]) : null;
      } catch {
        return null;
      }
    };
    const goals = await latest('goals');
    const positionOf = (key: string | null) => {
      if (!key) return null;
      const index = goals?.goals.findIndex((goal) => goal.key === key) ?? -1;
      if (index >= 0) return index + 1;
      const number = /^g(\d+)$/.exec(key)?.[1];
      return number ? Number(number) : null;
    };
    const ask = (await latest('supplierQuestions'))?.questions ?? [];
    const expected = (await latest('expectedQuestions'))?.questions ?? [];
    return [
      ...ask.map((question) => ({
        key: question.key,
        kind: 'ask' as const,
        goalPosition: positionOf(question.goalKey),
        text: question.text,
        answer: null,
      })),
      ...expected.map((question) => {
        const number = /^Ziel (\d+)/.exec(question.origin)?.[1];
        return {
          key: question.key,
          kind: 'expected' as const,
          goalPosition: number ? Number(number) : null,
          text: question.text,
          answer: question.answer,
        };
      }),
    ];
  }
}
