import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { EmailModule } from '../email/email.module.js';
import { MarketModule } from '../market/market.module.js';
import { ValueModule } from '../value/value.module.js';
import { CategoriesService } from './categories.service.js';
import { HypothesesController } from './hypotheses.controller.js';
import { HypothesesService } from './hypotheses.service.js';
import { HypothesisCheckService } from './hypothesis-check.service.js';
import { HypothesisCheckWorker } from './hypothesis-check.worker.js';
import { NegotiationController, SupplierInquiryController } from './negotiation.controller.js';
import { NegotiationService } from './negotiation.service.js';
import { ReviewPackController } from './review-pack.controller.js';
import { ReviewPackService } from './review-pack.service.js';
import { RoadmapService } from './roadmap.service.js';
import { SharesController } from './shares.controller.js';
import { SharesService } from './shares.service.js';
import { ShouldCostService } from './should-cost.service.js';
import { ShouldCostWorker } from './should-cost.worker.js';
import { SourcingController, SourcingFolderController } from './sourcing.controller.js';
import { SourcingService } from './sourcing.service.js';
import {
  CategoryBoardController,
  StrategiesController,
  StrategyFolderController,
} from './strategies.controller.js';
import { StrategiesService } from './strategies.service.js';

/** ST-01 (K6-a, K6-f): Strategie in vier Teilen, Warengruppen und Warengruppe; WT-01 (K8-a) */
@Module({
  imports: [ValueModule, MarketModule, EmailModule, CustomersModule],
  controllers: [
    StrategiesController,
    CategoryBoardController,
    StrategyFolderController,
    HypothesesController,
    SharesController,
    SourcingController,
    SourcingFolderController,
    NegotiationController,
    SupplierInquiryController,
    ReviewPackController,
  ],
  providers: [
    StrategiesService,
    CategoriesService,
    HypothesesService,
    HypothesisCheckService,
    HypothesisCheckWorker,
    ShouldCostService,
    ShouldCostWorker,
    RoadmapService,
    SharesService,
    SourcingService,
    NegotiationService,
    ReviewPackService,
  ],
  exports: [
    StrategiesService,
    HypothesesService,
    HypothesisCheckService,
    ShouldCostService,
    SharesService,
    SourcingService,
    NegotiationService,
    ReviewPackService,
  ],
})
export class StrategiesModule {}
