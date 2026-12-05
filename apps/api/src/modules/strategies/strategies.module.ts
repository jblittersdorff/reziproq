import { Module } from '@nestjs/common';
import { ValueModule } from '../value/value.module.js';
import { CategoriesService } from './categories.service.js';
import {
  CategoryBoardController,
  StrategiesController,
  StrategyFolderController,
} from './strategies.controller.js';
import { StrategiesService } from './strategies.service.js';

/** ST-01 (K6-a, K6-f): Strategie in vier Teilen, Warengruppen und Warengruppe */
@Module({
  imports: [ValueModule],
  controllers: [StrategiesController, CategoryBoardController, StrategyFolderController],
  providers: [StrategiesService, CategoriesService],
  exports: [StrategiesService],
})
export class StrategiesModule {}
