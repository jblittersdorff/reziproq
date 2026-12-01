import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { ImpactModule } from '../impact/impact.module.js';
import {
  FrictionRatesController,
  ValueController,
  ValueFolderController,
  ValueMonthController,
  ValueResultsController,
  ValueSettingsController,
} from './value.controller.js';
import { ValueService } from './value.service.js';
import { ValueFolderService } from './value-folder.service.js';
import { ValueSettingsService } from './value-settings.service.js';

/**
 * WK-01 (K4-a, K4-b, K4-c): Wert-Engine, Buchungen, Monatsabschluss, Ergebnisse, Wertkonto, Mappe und
 * Einstellungen (Empfänger Controlling)
 */
@Module({
  imports: [ImpactModule, EmailModule],
  controllers: [
    ValueController,
    ValueMonthController,
    ValueResultsController,
    ValueFolderController,
    ValueSettingsController,
    FrictionRatesController,
  ],
  providers: [ValueService, ValueFolderService, ValueSettingsService],
  exports: [ValueService],
})
export class ValueModule {}
