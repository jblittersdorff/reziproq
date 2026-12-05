import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { sql } from '@reziproq/db';
import {
  type VoiceReply,
  type VoiceRequest,
  voiceIntentOf,
  voiceReplySchema,
  voiceRequestSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { ChannelsService } from '../channels/channels.service.js';
import { raisedBonus, TriageService } from './triage.service.js';

/**
 * KA-01 Sprache (K7-e, Vorlage K7-Sprache-Mobil): Halten zum Sprechen. „Was steht heute an?“ aus
 * Heute, andere Fragen wie Frag (die Oberfläche fragt Frag mit demselben Text), Freigaben nie: Reziproq
 * lehnt ab und legt die Mappe nach oben (`voice.raise`). Der Text wird nirgends gespeichert (T7-11);
 * die Aktion trägt nur Werkzeug und Ergebnis. Ist Sprache aus, kommt nichts an (T7-13).
 */
@Controller('kanaele/sprache')
export class VoiceChannelController {
  constructor(
    @Inject(ChannelsService) private readonly channels: ChannelsService,
    @Inject(TriageService) private readonly triage: TriageService,
  ) {}

  @Post()
  @HttpCode(200)
  @Requires('start.sehen')
  async ask(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(voiceRequestSchema)) body: VoiceRequest,
  ): Promise<VoiceReply> {
    const intent = voiceIntentOf(body.text);
    if (intent === 'frag') {
      await this.channels.inSession(auth, (tx) =>
        this.channels.call(tx, auth, { channel: 'sprache', tool: 'voice.ask', result: 'frag' }),
      );
      return voiceReplySchema.parse({ kind: 'frag' });
    }
    if (intent === 'heute') {
      await this.channels.inSession(auth, (tx) =>
        this.channels.call(tx, auth, { channel: 'sprache', tool: 'voice.ask', result: 'heute' }),
      );
      const today = await this.triage.today(auth);
      return voiceReplySchema.parse({
        kind: 'heute',
        topics: [today.next, ...today.more]
          .filter((topic) => topic !== null)
          .map((topic) => ({ title: topic.title, href: topic.href })),
      });
    }
    // Freigaben gehen nicht per Sprache: die Mappe mit der höchsten Freigabe nach oben legen
    const folder = await this.channels.inSession(auth, async (tx) => {
      const [target] = (
        await tx.execute<{ id: string; title: string; href: string | null }>(sql`
          select id, title, href from focus_item
          where user_id = ${auth.userId} and level = 'focus' and state = 'open'
            and kind = 'approval'
          order by score desc, due_at asc nulls last, created_at, id
          limit 1`)
      ).rows;
      await this.channels.call(tx, auth, {
        channel: 'sprache',
        tool: 'voice.raise',
        objectType: 'focus_item',
        objectId: target?.id ?? null,
        result: 'abgelehnt',
      });
      if (!target) return null;
      await tx.execute(sql`
        update focus_item set raised_at = app_now(), score = score + ${raisedBonus}
        where id = ${target.id}
          and (raised_at is null or raised_at < date_trunc('day', app_now()))`);
      return { title: target.title, href: target.href };
    });
    return voiceReplySchema.parse({ kind: 'freigabe', folder });
  }
}
