import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { ImpactModule } from '../impact/impact.module.js';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { FrictionService } from './friction.service.js';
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
  imports: [ImpactModule, EmailModule, IntegrationsModule],
  controllers: [
    ValueController,
    ValueMonthController,
    ValueResultsController,
    ValueFolderController,
    ValueSettingsController,
    FrictionRatesController,
  ],
  // K4-d.4c: Abrufe aus dem ERP werden Reibung (Eilabrufe) und rechnen „Prognose gegen Preis“ nach
  providers: [ValueService, ValueFolderService, ValueSettingsService, FrictionService],
  exports: [ValueService],
})
export class ValueModule {}
