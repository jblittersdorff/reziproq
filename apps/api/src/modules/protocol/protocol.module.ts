import { Module } from '@nestjs/common';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { LiveCaptureController } from './live-capture.controller.js';
import { LiveCaptureService } from './live-capture.service.js';

/** PR-01 (K3-e): Festhalten im Termin, Protokoll danach, Teilen und Bestätigen */
@Module({
  imports: [MeetingsModule],
  controllers: [LiveCaptureController],
  providers: [LiveCaptureService],
  exports: [LiveCaptureService],
})
export class ProtocolModule {}
