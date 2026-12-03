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
  ValueReportController,
  ValueReportSettingsController,
  ValueResultsController,
  ValueSettingsController,
} from './value.controller.js';
import { ValueService } from './value.service.js';
import { ValueFolderService } from './value-folder.service.js';
import { ValueMonthCloseService } from './value-month-close.js';
import { ValueReportService } from './value-report.service.js';
import { ValueReportWorker } from './value-report.worker.js';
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
    ValueReportController,
    ValueReportSettingsController,
  ],
  // K4-d.4c: Abrufe aus dem ERP werden Reibung (Eilabrufe) und rechnen „Prognose gegen Preis“ nach
  // K4-f.1 (WB-01): Wertbericht, Entwurf um 06:30 und Senden
  providers: [
    ValueService,
    ValueFolderService,
    ValueSettingsService,
    FrictionService,
    // K4-f.4 (E-K4-35): Monatsabschluss aus dem ERP (Elementart erp_month_close)
    ValueMonthCloseService,
    ValueReportService,
    ValueReportWorker,
  ],
  // K4-f.5 (E-K4-36): „Stand laden“ gibt die Mappe Q3 über denselben Dienst frei
  exports: [ValueService, ValueReportService, ValueFolderService],
})
export class ValueModule {}
