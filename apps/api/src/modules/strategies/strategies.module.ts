import { Module } from '@nestjs/common';
import { MarketModule } from '../market/market.module.js';
import { ValueModule } from '../value/value.module.js';
import { CategoriesService } from './categories.service.js';
import { HypothesesController } from './hypotheses.controller.js';
import { HypothesesService } from './hypotheses.service.js';
import { HypothesisCheckService } from './hypothesis-check.service.js';
import { HypothesisCheckWorker } from './hypothesis-check.worker.js';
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
  imports: [ValueModule, MarketModule],
  controllers: [
    StrategiesController,
    CategoryBoardController,
    StrategyFolderController,
    HypothesesController,
  ],
  providers: [
    StrategiesService,
    CategoriesService,
    HypothesesService,
    HypothesisCheckService,
    HypothesisCheckWorker,
    ShouldCostService,
    ShouldCostWorker,
  ],
  exports: [StrategiesService, HypothesesService, HypothesisCheckService, ShouldCostService],
})
export class StrategiesModule {}
