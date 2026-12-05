import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { MandateDeriveService } from './mandate-derive.js';
import { MandateDeriveWorker } from './mandate-derive.worker.js';
import { MandateProposalsController } from './mandate-proposals.controller.js';
import { MandateProposalsService } from './mandate-proposals.service.js';
import { MandatesController } from './mandates.controller.js';
import { MandatesService } from './mandates.service.js';

/** MD-01 (K2-g): Mandat je Beziehung; Ableiten als Entwurf (K2-g.1b) */
@Module({
  imports: [AiGatewayModule],
  controllers: [MandatesController, MandateProposalsController],
  providers: [MandatesService, MandateDeriveService, MandateDeriveWorker, MandateProposalsService],
  exports: [MandatesService, MandateDeriveService, MandateProposalsService],
})
export class MandatesModule {}
