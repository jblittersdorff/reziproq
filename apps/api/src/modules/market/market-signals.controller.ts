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
import { type MarketSignalDecision, marketSignalDecisionSchema } from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { MarketSignalsService } from './market-signals.service.js';

/** MS-01 (K6-e): Blatt „Marktsignal“; nur der Käufer (T6-20) */
@Controller('marktsignale')
export class MarketSignalsController {
  constructor(@Inject(MarketSignalsService) private readonly signals: MarketSignalsService) {}

  @Get(':id')
  @Requires('warengruppen.sehen')
  view(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.signals.view(auth, id);
  }

  /** „Vorschläge übernehmen“ oder „Verwerfen“ mit Grund (market.accept_proposals, nur Mensch) */
  @Post(':id/entscheiden')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  decide(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(marketSignalDecisionSchema)) body: MarketSignalDecision,
  ) {
    return this.signals.decide(auth, id, body);
  }
}
