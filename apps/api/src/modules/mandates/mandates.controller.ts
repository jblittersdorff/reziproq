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
} from '@nestjs/common';
import {
  type ChangeMandate,
  type ConfirmMandate,
  changeMandateSchema,
  confirmMandateSchema,
  type MandateView,
  mandateTokenRequestSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { MandatesService } from './mandates.service.js';

/** MD-01 (K2-g): Mandat einer Beziehung, nur für den Käufer. Bestätigen und Ändern mit Token. */
@Controller('beziehungen/:id/mandat')
export class MandatesController {
  constructor(@Inject(MandatesService) private readonly mandates: MandatesService) {}

  @Get()
  @Requires('lieferanten.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MandateView> {
    return this.mandates.view(auth, id);
  }

  @Post('token')
  @HttpCode(200)
  @Requires('mandat.festlegen')
  token(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(mandateTokenRequestSchema)) body: { versionId: string },
  ): Promise<{ confirm: string }> {
    return this.mandates.token(auth, id, body.versionId);
  }

  @Post('bestaetigen')
  @HttpCode(200)
  @Requires('mandat.festlegen')
  confirm(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(confirmMandateSchema)) body: ConfirmMandate,
  ): Promise<MandateView> {
    return this.mandates.confirm(auth, id, body);
  }

  @Put()
  @Requires('mandat.festlegen')
  change(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(changeMandateSchema)) body: ChangeMandate,
  ): Promise<MandateView> {
    return this.mandates.change(auth, id, body);
  }
}
