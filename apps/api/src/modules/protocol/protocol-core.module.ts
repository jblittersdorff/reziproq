import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { LiveCaptureService } from './live-capture.service.js';
import { ProtocolWorkerService } from './protocol-worker.service.js';

/**
 * PR-01 (K3-e.3): Festhalten und Protokoll-Worker ohne Controller. Transkripte (IN-05) rufen den
 * Worker, sobald ein Transkript da ist; das Protokoll-Modul baut darauf die Seiten. So hängen die
 * beiden Module nicht im Kreis.
 */
@Module({
  imports: [MeetingsModule, AiGatewayModule],
  providers: [LiveCaptureService, ProtocolWorkerService],
  exports: [LiveCaptureService, ProtocolWorkerService],
})
export class ProtocolCoreModule {}
