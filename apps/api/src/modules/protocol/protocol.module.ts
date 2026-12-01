import { Module } from '@nestjs/common';
import { DecksModule } from '../decks/decks.module.js';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { LiveCaptureController, ModerationController } from './live-capture.controller.js';
import { LiveCaptureService } from './live-capture.service.js';
import { ModerationService } from './moderation.service.js';

/** PR-01 (K3-e): Festhalten im Termin, Protokoll danach, Teilen und Bestätigen */
@Module({
  imports: [MeetingsModule, DecksModule],
  controllers: [LiveCaptureController, ModerationController],
  providers: [LiveCaptureService, ModerationService],
  exports: [LiveCaptureService],
})
export class ProtocolModule {}
