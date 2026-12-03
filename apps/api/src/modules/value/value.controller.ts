import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type CloseValueMonth,
  type ConfirmValue,
  type ControllingSetting,
  closeValueMonthSchema,
  confirmValueSchema,
  type DeferValue,
  deferValueSchema,
  type FrictionRates,
  type ReleaseValue,
  releaseValueSchema,
  type SendValueReport,
  type SetControlling,
  type SetFrictionRate,
  type SetValueReportRecipient,
  sendValueReportSchema,
  setControllingSchema,
  setFrictionRateSchema,
  setValueReportRecipientSchema,
  type ValueAccount,
  type ValueFolder,
  type ValueMonthClosed,
  type ValuePeriod,
  type ValueReportPage,
  type ValueReportSetting,
  type ValueResults,
  valuePeriods,
} from '@reziproq/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { ValueService } from './value.service.js';
import { ValueFolderService } from './value-folder.service.js';
import { ValueReportService } from './value-report.service.js';
import { ValueSettingsService } from './value-settings.service.js';

/** WK-01 (K4-a.1): Konto der Wert-Engine je Beziehung, nur Käufer */
@Controller('suppliers/:id/wert')
export class ValueController {
  constructor(@Inject(ValueService) private readonly value: ValueService) {}

  @Get()
  @Requires('wirkung.sehen')
  account(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ValueAccount> {
    return this.value.account(auth, id);
  }
}

/** WK-01 (K4-b.2): Seite Ergebnisse, Zeitraum Quartal, Jahr oder seit Start (Standard Jahr) */
@Controller('wert')
export class ValueResultsController {
  constructor(@Inject(ValueService) private readonly value: ValueService) {}

  @Get()
  @Requires('wirkung.sehen')
  results(
    @CurrentUser() auth: AuthContext,
    @Query('zeitraum', new ZodValidationPipe(z.enum(valuePeriods).optional().default('jahr')))
    period: ValuePeriod,
  ): Promise<ValueResults> {
    return this.value.results(auth, period);
  }
}

/**
 * WB-01 (K4-f.1, E-K4-31, E-K4-32): Wertbericht eines Monats (`2026-10`), Entwurf mit dem Stand von
 * heute oder gesendete Fassung; Senden (Admin, Lead) bindend für den gezeigten Stand
 */
@Controller('wert/bericht')
export class ValueReportController {
  constructor(@Inject(ValueReportService) private readonly reports: ValueReportService) {}

  @Get(':monat')
  @Requires('wirkung.sehen')
  page(@CurrentUser() auth: AuthContext, @Param('monat') slug: string): Promise<ValueReportPage> {
    return this.reports.page(auth, slug);
  }

  @Post(':monat/senden')
  @HttpCode(200)
  @Requires('wirkung.sehen')
  send(
    @CurrentUser() auth: AuthContext,
    @Param('monat') slug: string,
    @Body(new ZodValidationPipe(sendValueReportSchema)) body: SendValueReport,
  ): Promise<ValueReportPage> {
    return this.reports.send(auth, slug, body.token);
  }
}

/** E-K4-7: Monatsabschluss von Hand (Controlling); der Import des Abschlusses folgt mit K4-f */
@Controller('wert/monatsabschluss')
export class ValueMonthController {
  constructor(@Inject(ValueService) private readonly value: ValueService) {}

  @Post()
  @HttpCode(200)
  @Requires('wirkung.freigeben')
  close(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(closeValueMonthSchema)) body: CloseValueMonth,
  ): Promise<ValueMonthClosed> {
    return this.value.closeMonth(auth, body);
  }
}

/** WK-01 (K4-c.2): Mappe „Wirkung freigeben“ je Buchung des ersten Monats */
@Controller('mappe/wert/:id')
export class ValueFolderController {
  constructor(@Inject(ValueFolderService) private readonly folders: ValueFolderService) {}

  @Get()
  @Requires('wirkung.sehen')
  folder(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ValueFolder> {
    return this.folders.folder(auth, id);
  }

  @Post('freigeben')
  @HttpCode(200)
  @Requires('wirkung.bearbeiten')
  release(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(releaseValueSchema)) body: ReleaseValue,
  ): Promise<ValueFolder> {
    return this.folders.release(auth, id, body);
  }

  @Post('zurueckstellen')
  @HttpCode(200)
  @Requires('wirkung.bearbeiten')
  defer(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(deferValueSchema)) body: DeferValue,
  ): Promise<ValueFolder> {
    return this.folders.defer(auth, id, body);
  }

  @Post('bestaetigen')
  @HttpCode(200)
  @Requires('wirkung.freigeben')
  confirm(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(confirmValueSchema)) body: ConfirmValue,
  ): Promise<ValueFolder> {
    return this.folders.confirm(auth, id, body);
  }
}

/** WK-01 (K4-c.6, E-K4-12, E-K4-19): Empfänger Controlling in den Einstellungen „Wert“ */
@Controller('einstellungen/wert/controlling')
export class ValueSettingsController {
  constructor(@Inject(ValueSettingsService) private readonly settings: ValueSettingsService) {}

  @Get()
  @Requires('wirkung.sehen')
  get(@CurrentUser() auth: AuthContext): Promise<ControllingSetting> {
    return this.settings.controlling(auth);
  }

  @Put()
  @Requires('einstellungen.verwalten')
  set(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(setControllingSchema)) body: SetControlling,
  ): Promise<ControllingSetting> {
    return this.settings.setControlling(auth, body.contact);
  }
}

/** WB-01 (K4-f.2, E-K4-32): Empfänger des Wertberichts in den Einstellungen „Wert“ */
@Controller('einstellungen/wert/bericht')
export class ValueReportSettingsController {
  constructor(@Inject(ValueSettingsService) private readonly settings: ValueSettingsService) {}

  @Get()
  @Requires('wirkung.sehen')
  get(@CurrentUser() auth: AuthContext): Promise<ValueReportSetting> {
    return this.settings.reportRecipient(auth);
  }

  @Put()
  @Requires('einstellungen.verwalten')
  set(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(setValueReportRecipientSchema)) body: SetValueReportRecipient,
  ): Promise<ValueReportSetting> {
    return this.settings.setReportRecipient(auth, body.userId);
  }
}

/** WK-01 (K4-d.3a, E-K4-3): Kostensätze der Reibung in den Einstellungen „Wert“ */
@Controller('einstellungen/wert/reibung')
export class FrictionRatesController {
  constructor(@Inject(ValueSettingsService) private readonly settings: ValueSettingsService) {}

  @Get()
  @Requires('wirkung.sehen')
  get(@CurrentUser() auth: AuthContext): Promise<FrictionRates> {
    return this.settings.frictionRates(auth);
  }

  /** Neue Version eines Satzes; ändern dürfen Lead und Admin (Prüfung im Dienst) */
  @Post()
  @HttpCode(200)
  @Requires('wirkung.sehen')
  set(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(setFrictionRateSchema)) body: SetFrictionRate,
  ): Promise<FrictionRates> {
    return this.settings.setFrictionRate(auth, body);
  }
}
