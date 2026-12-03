import { Module } from '@nestjs/common';
import { ActionsModule } from '../actions/actions.module.js';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { ImpactModule } from '../impact/impact.module.js';
import { JbpModule } from '../jbp/jbp.module.js';
import {
  OpportunitiesController,
  OpportunityOverviewController,
  ValuePotentialController,
} from './opportunities.controller.js';
import { OpportunitiesService } from './opportunities.service.js';
import { OpportunitiesWorker } from './opportunities.worker.js';
import { OpportunityOverviewService } from './overview.service.js';
import { PotentialInitiativeService } from './potential-initiative.service.js';

@Module({
  imports: [AiGatewayModule, JbpModule, ActionsModule, ImpactModule],
  controllers: [OpportunitiesController, OpportunityOverviewController, ValuePotentialController],
  providers: [
    OpportunitiesService,
    OpportunityOverviewService,
    OpportunitiesWorker,
    PotentialInitiativeService,
  ],
  // DM-01 (K1-g): Die Demo-Regie führt den Monatslauf beim Vorrücken der Uhr aus
  // K4-f.5 (E-K4-36): „Stand laden“ legt das Potenzial über denselben Dienst als Initiative an
  exports: [OpportunitiesWorker, PotentialInitiativeService],
})
export class OpportunitiesModule {}
