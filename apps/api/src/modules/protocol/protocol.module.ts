import { Module } from '@nestjs/common';
import { DecksModule } from '../decks/decks.module.js';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { TranscriptsModule } from '../transcripts/transcripts.module.js';
import { LiveCaptureController, ModerationController } from './live-capture.controller.js';
import { ModerationService } from './moderation.service.js';
import { ProtocolController } from './protocol.controller.js';
import { ProtocolService } from './protocol.service.js';
import { ProtocolCoreModule } from './protocol-core.module.js';

/** PR-01 (K3-e): Festhalten im Termin, Protokoll danach, Teilen und Bestätigen */
@Module({
  imports: [MeetingsModule, DecksModule, ProtocolCoreModule, TranscriptsModule],
  controllers: [LiveCaptureController, ModerationController, ProtocolController],
  providers: [ModerationService, ProtocolService],
  exports: [ProtocolCoreModule, ProtocolService],
})
export class ProtocolModule {}
