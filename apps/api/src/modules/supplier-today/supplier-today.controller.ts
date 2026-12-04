import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  type ConfirmCommitments,
  confirmCommitmentsSchema,
  type SendSupplierContribution,
  type SupplierContributions,
  type SupplierToday,
  sendSupplierContributionSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { SupplierContributionsService } from './supplier-contributions.service.js';
import { SupplierTodayService } from './supplier-today.service.js';

/** LP-01 (K5-b.3b): Heute beim Lieferanten und Bestätigen von Zusagen in der App (T5-01) */
@Controller()
export class SupplierTodayController {
  constructor(
    @Inject(SupplierTodayService) private readonly service: SupplierTodayService,
    @Inject(SupplierContributionsService)
    private readonly contributions: SupplierContributionsService,
  ) {}

  /** K5-b.4 (T5-12): Beiträge, die der Kunde zu diesem Termin bei euch angefragt hat */
  @Get('kunden/:id/termine/:meetingId/beitraege')
  @Requires('kunden.sehen')
  listContributions(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<SupplierContributions> {
    return this.contributions.list(auth, id, meetingId);
  }

  @Post('kunden/:id/beitraege/:contributionId')
  @HttpCode(200)
  @Requires('kunden.sehen')
  sendContribution(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contributionId', ParseUUIDPipe) contributionId: string,
    @Body(new ZodValidationPipe(sendSupplierContributionSchema)) body: SendSupplierContribution,
  ): Promise<SupplierContributions> {
    return this.contributions.send(auth, id, contributionId, body);
  }

  @Get('heute/lieferant')
  @Requires('kunden.sehen')
  today(@CurrentUser() auth: AuthContext): Promise<SupplierToday> {
    return this.service.today(auth);
  }

  @Post('kunden/:id/zusagen/bestaetigen')
  @HttpCode(200)
  @Requires('kunden.sehen')
  confirm(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(confirmCommitmentsSchema)) body: ConfirmCommitments,
  ): Promise<{ confirmed: number }> {
    return this.service.confirm(auth, id, body);
  }
}
