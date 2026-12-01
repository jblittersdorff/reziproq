import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { ImpactModule } from '../impact/impact.module.js';
import {
  ValueController,
  ValueFolderController,
  ValueMonthController,
  ValueResultsController,
} from './value.controller.js';
import { ValueService } from './value.service.js';
import { ValueFolderService } from './value-folder.service.js';

/** WK-01 (K4-a, K4-b, K4-c): Wert-Engine, Buchungen, Monatsabschluss, Ergebnisse, Wertkonto und Mappe */
@Module({
  imports: [ImpactModule, EmailModule],
  controllers: [
    ValueController,
    ValueMonthController,
    ValueResultsController,
    ValueFolderController,
  ],
  providers: [ValueService, ValueFolderService],
  exports: [ValueService],
})
export class ValueModule {}
