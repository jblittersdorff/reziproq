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
  type AutonomyAccept,
  type AutonomyOffer,
  type AutonomyResult,
  autonomyAcceptSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { AutonomyService } from './autonomy.service.js';

/** AU-01 (K5-f.1): Mappe „Mehr Spielraum für …?“; nur die Person selbst sieht ihr Angebot */
@Controller('mappe/autonomie')
export class AutonomyController {
  constructor(@Inject(AutonomyService) private readonly autonomy: AutonomyService) {}

  @Get(':id')
  @Requires('start.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AutonomyOffer> {
    return this.autonomy.view(auth, id);
  }

  @Post(':id/token')
  @HttpCode(200)
  @Requires('mein_agent.einstellen')
  token(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ confirm: string }> {
    return this.autonomy.token(auth, id);
  }

  @Post(':id/annehmen')
  @HttpCode(200)
  @Requires('mein_agent.einstellen')
  accept(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(autonomyAcceptSchema)) input: AutonomyAccept,
  ): Promise<AutonomyResult> {
    return this.autonomy.accept(auth, id, input.token);
  }

  @Post(':id/nicht-jetzt')
  @HttpCode(200)
  @Requires('start.sehen')
  later(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AutonomyResult> {
    return this.autonomy.later(auth, id);
  }
}
