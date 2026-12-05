import { Module } from '@nestjs/common';
import { CalendarModule } from '../calendar/calendar.module.js';
import { ChannelsModule } from '../channels/channels.module.js';
import { HintsModule } from '../hints/hints.module.js';
import { StartModule } from '../start/start.module.js';
import { ValueModule } from '../value/value.module.js';
import { ChatChannelController } from './chat-channel.controller.js';
import { DoneService } from './done.service.js';
import { TodayController } from './today.controller.js';
import { TriageService } from './triage.service.js';
import { TriageWorker } from './triage.worker.js';
import { VoiceChannelController } from './voice-channel.controller.js';
import { WhyService } from './why.service.js';

/** Heute (HE-01): Triage, Fokus-Themen und „Als Nächstes“; KA-01 Chat und Sprache (K7-d, K7-e) */
@Module({
  imports: [StartModule, HintsModule, CalendarModule, ChannelsModule, ValueModule],
  controllers: [TodayController, ChatChannelController, VoiceChannelController],
  providers: [TriageService, TriageWorker, DoneService, WhyService],
  exports: [TriageService, TriageWorker],
})
export class TodayModule {}
