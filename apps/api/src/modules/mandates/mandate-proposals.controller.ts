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
import { type MandateProposalDecision, mandateProposalDecisionSchema } from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { MandateProposalsService } from './mandate-proposals.service.js';

/** MV-01 (K6-d.2): Mappe „Mandat <Lieferant> an die Strategie anpassen“ je Vorschlag */
@Controller('mappe/mandat')
export class MandateProposalsController {
  constructor(
    @Inject(MandateProposalsService) private readonly proposals: MandateProposalsService,
  ) {}

  @Get(':id')
  @Requires('lieferanten.sehen')
  view(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.proposals.view(auth, id);
  }

  @Post(':id/token')
  @HttpCode(200)
  @Requires('mandat.festlegen')
  token(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.proposals.token(auth, id);
  }

  @Post(':id/entscheiden')
  @HttpCode(200)
  @Requires('mandat.festlegen')
  decide(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(mandateProposalDecisionSchema)) body: MandateProposalDecision,
  ) {
    return this.proposals.decide(auth, id, body);
  }
}
