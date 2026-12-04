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
  type SupplierToday,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { SupplierTodayService } from './supplier-today.service.js';

/** LP-01 (K5-b.3b): Heute beim Lieferanten und Bestätigen von Zusagen in der App (T5-01) */
@Controller()
export class SupplierTodayController {
  constructor(@Inject(SupplierTodayService) private readonly service: SupplierTodayService) {}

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
