import { createHash } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { currentTime, sql } from '@reziproq/db';
import {
  type ChatChannelView,
  type ChatRelease,
  type ChatValueCard,
  chatChannelViewSchema,
  chatReleaseSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { ChannelsService } from '../channels/channels.service.js';
import { valueDueItems } from '../value/value-due.js';
import { ValueFolderService } from '../value/value-folder.service.js';
import { berlinDate, berlinTime } from './berlin.js';
import { TriageService } from './triage.service.js';

/**
 * KA-01 Chat (K7-d, Vorlage K7-Teams): Tageslage um 06:30 mit demselben Satz wie Heute und Karten für
 * „Wirkung freigeben“ aus derselben Mappe (T7-07). Freigeben geht über den Kanal Chat nur mit
 * Anmeldung und Token (`value.release`, intern bindend) und steht in Erledigt mit Kanal (T7-10).
 * Deal, Zusagen im Namen der eigenen Organisation und Mandate öffnen immer die Mappe (T7-08).
 */
@Controller('kanaele/chat')
export class ChatChannelController {
  constructor(
    @Inject(ChannelsService) private readonly channels: ChannelsService,
    @Inject(TriageService) private readonly triage: TriageService,
    @Inject(ValueFolderService) private readonly folders: ValueFolderService,
  ) {}

  @Get()
  @Requires('start.sehen')
  async view(@CurrentUser() auth: AuthContext): Promise<ChatChannelView> {
    const { ids, releaseOn } = await this.channels.inSession(auth, async (tx) => {
      await this.channels.call(tx, auth, {
        channel: 'chat',
        tool: 'chat.card',
        result: 'angezeigt',
      });
      const on = await this.channels.allows(tx, auth, 'chat', 'value.release');
      if (!on) return { ids: [] as string[], releaseOn: false };
      const due = await valueDueItems(tx, {
        orgId: auth.organization?.id ?? '',
        userId: auth.userId,
        admin: auth.orgRole === 'admin',
      });
      // „Morgen“: die Karte kommt am nächsten Tag wieder
      const since = berlinTime(berlinDate(currentTime()), 0).toISOString();
      const later = new Set(
        (
          await tx.execute<{ object_id: string }>(sql`
            select object_id from channel_action
            where user_id = ${auth.userId} and channel = 'chat' and result = 'morgen'
              and created_at >= ${since}`)
        ).rows.map((row) => row.object_id),
      );
      return {
        ids: due
          .filter((item) => item.kind === 'value_release' && !later.has(item.id))
          .map((item) => item.id),
        releaseOn: true,
      };
    });
    const today = await this.triage.today(auth);
    const cards: ChatValueCard[] = [];
    for (const id of ids) {
      const folder = await this.folders.folder(auth, id).catch(() => null);
      if (!folder || folder.state !== 'in_pruefung' || !folder.can.release) continue;
      cards.push({
        bookingId: folder.id,
        title: folder.initiativeTitle,
        supplier: folder.relationshipName,
        valueType: folder.valueType,
        lever: folder.lever,
        currency: folder.currency,
        months: folder.months.map((month) => ({
          month: month.month,
          cents: month.cents,
          planCents: month.planCents,
        })),
        cents: folder.cents,
        baseline: folder.rule.baseline,
        frozenAt: folder.rule.frozenAt,
        evidence: folder.evidence?.text ?? null,
        released: folder.release,
      });
    }
    return chatChannelViewSchema.parse({
      daily: {
        at: berlinTime(berlinDate(currentTime()), 6, 30).toISOString(),
        sentence: today.summary.sentence,
      },
      cards,
      releaseOff: !releaseOn,
    });
  }

  /** Token für „Freigeben“ auf der Karte: dasselbe wie in der Mappe, nur für genau diesen Stand */
  @Post('freigabe/:bookingId/token')
  @HttpCode(200)
  @Requires('start.sehen')
  async token(
    @CurrentUser() auth: AuthContext,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ): Promise<{ confirm: string }> {
    await this.channels.inSession(auth, (tx) =>
      this.channels.guard(tx, auth, 'chat', 'value.release'),
    );
    const folder = await this.folders.folder(auth, bookingId);
    return { confirm: folder.token };
  }

  /** Freigeben aus dem Chat: wie in der Mappe, mit Token; danach Aktion mit Kanal für Erledigt */
  @Post('freigabe/:bookingId')
  @HttpCode(200)
  @Requires('start.sehen')
  async release(
    @CurrentUser() auth: AuthContext,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body(new ZodValidationPipe(chatReleaseSchema)) body: ChatRelease,
  ): Promise<{ byName: string; at: string }> {
    await this.channels.inSession(auth, (tx) =>
      this.channels.guard(tx, auth, 'chat', 'value.release'),
    );
    const folder = await this.folders.release(auth, bookingId, { token: body.token });
    await this.channels.inSession(auth, (tx) =>
      this.channels.call(tx, auth, {
        channel: 'chat',
        tool: 'value.release',
        objectType: 'value_booking',
        objectId: bookingId,
        confirmTokenHash: createHash('sha256').update(body.token).digest('hex'),
        result: 'freigegeben',
      }),
    );
    return {
      byName: folder.release?.byName ?? '',
      at: folder.release?.at ?? currentTime().toISOString(),
    };
  }

  /** „Morgen“: die Karte kommt am nächsten Tag wieder */
  @Post('freigabe/:bookingId/morgen')
  @HttpCode(200)
  @Requires('start.sehen')
  async later(
    @CurrentUser() auth: AuthContext,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
  ): Promise<{ ok: true }> {
    await this.channels.inSession(auth, (tx) =>
      this.channels.call(tx, auth, {
        channel: 'chat',
        tool: 'chat.card',
        objectType: 'value_booking',
        objectId: bookingId,
        result: 'morgen',
      }),
    );
    return { ok: true };
  }
}
