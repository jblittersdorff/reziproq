import { Module } from '@nestjs/common';
import { ImpactModule } from '../impact/impact.module.js';
import {
  ValueController,
  ValueMonthController,
  ValueResultsController,
} from './value.controller.js';
import { ValueService } from './value.service.js';

/** WK-01 (K4-a): Wert-Engine, Buchungen und Monatsabschluss */
@Module({
  imports: [ImpactModule],
  controllers: [ValueController, ValueMonthController, ValueResultsController],
  providers: [ValueService],
  exports: [ValueService],
})
export class ValueModule {}
