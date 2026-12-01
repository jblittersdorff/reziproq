import { Module } from '@nestjs/common';
import { DecksModule } from '../decks/decks.module.js';
import { EmailModule } from '../email/email.module.js';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { TranscriptsModule } from '../transcripts/transcripts.module.js';
import { LiveCaptureController, ModerationController } from './live-capture.controller.js';
import { ModerationService } from './moderation.service.js';
import { ProtocolController, SupplierProtocolController } from './protocol.controller.js';
import { ProtocolService } from './protocol.service.js';
import { ProtocolCoreModule } from './protocol-core.module.js';
import { ProtocolShareService } from './protocol-share.service.js';

/** PR-01 (K3-e): Festhalten im Termin, Protokoll danach, Teilen und Bestätigen */
@Module({
  imports: [MeetingsModule, DecksModule, EmailModule, ProtocolCoreModule, TranscriptsModule],
  controllers: [
    LiveCaptureController,
    ModerationController,
    ProtocolController,
    SupplierProtocolController,
  ],
  providers: [ModerationService, ProtocolService, ProtocolShareService],
  exports: [ProtocolCoreModule, ProtocolService],
})
export class ProtocolModule {}
