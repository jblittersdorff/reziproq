import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { MarketModule } from '../market/market.module.js';
import { ValueModule } from '../value/value.module.js';
import { CategoriesService } from './categories.service.js';
import { HypothesesController } from './hypotheses.controller.js';
import { HypothesesService } from './hypotheses.service.js';
import { HypothesisCheckService } from './hypothesis-check.service.js';
import { HypothesisCheckWorker } from './hypothesis-check.worker.js';
import { RoadmapService } from './roadmap.service.js';
import { SharesController } from './shares.controller.js';
import { SharesService } from './shares.service.js';
import { ShouldCostService } from './should-cost.service.js';
import { ShouldCostWorker } from './should-cost.worker.js';
import {
  CategoryBoardController,
  StrategiesController,
  StrategyFolderController,
} from './strategies.controller.js';
import { StrategiesService } from './strategies.service.js';

/** ST-01 (K6-a, K6-f): Strategie in vier Teilen, Warengruppen und Warengruppe; WT-01 (K8-a) */
@Module({
  imports: [ValueModule, MarketModule, EmailModule],
  controllers: [
    StrategiesController,
    CategoryBoardController,
    StrategyFolderController,
    HypothesesController,
    SharesController,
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
  ],
  exports: [
    StrategiesService,
    HypothesesService,
    HypothesisCheckService,
    ShouldCostService,
    SharesService,
  ],
})
export class StrategiesModule {}
