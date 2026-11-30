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
  type SegmentDecide,
  type SegmentProposalDecision,
  type SegmentSettle,
  segmentDecideSchema,
  segmentProposalDecisionSchema,
  segmentSettleSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { SegmentMappeService } from './segment-mappe.js';

/** BZ-01 (K2-e.3): Segment-Mappe einer Beziehung, nur Käufer; entscheiden nur mit Token (T2-11) */
@Controller('mappe/segment')
export class SegmentMappeController {
  constructor(@Inject(SegmentMappeService) private readonly mappe: SegmentMappeService) {}

  @Get(':id')
  @Requires('lieferanten.sehen')
  view(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.mappe.view(auth, id);
  }

  @Post(':id/freigabe-token')
  @HttpCode(200)
  @Requires('lieferanten.sehen')
  token(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.mappe.token(auth, id);
  }

  @Post(':id/entscheiden')
  @HttpCode(200)
  @Requires('lieferanten.sehen')
  decide(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(segmentDecideSchema)) body: SegmentDecide,
  ) {
    return this.mappe.decide(auth, id, body);
  }

  /** K2-e.4b (E-K2-24): Vorschlag „Segment vorschlagen“ übernehmen (mit Token) oder verwerfen */
  @Post(':id/vorschlag')
  @HttpCode(200)
  @Requires('lieferanten.sehen')
  decideProposal(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(segmentProposalDecisionSchema)) body: SegmentProposalDecision,
  ) {
    return this.mappe.decideProposal(auth, id, body);
  }

  /** K2-e.5b (E-K2-32): Segment ohne Streit aus den Mitteln festlegen, mit Token */
  @Post(':id/festlegen')
  @HttpCode(200)
  @Requires('lieferanten.sehen')
  settle(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(segmentSettleSchema)) body: SegmentSettle,
  ) {
    return this.mappe.settle(auth, id, body);
  }
}
