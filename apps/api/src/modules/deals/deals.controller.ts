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
  type AnswerDeal,
  answerDealSchema,
  type Deal,
  type DealList,
  type ProposeDeal,
  proposeDealSchema,
  type ShareCostRange,
  type SupplierApprovalRule,
  shareCostRangeSchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { DealsService } from './deals.service.js';

const tokenSchema = z.object({ token: z.string().min(1) }).strict();
const ruleSchema = z
  .object({
    secondPersonFrom: z
      .object({ amountCents: z.number().int().min(0), currency: z.string().regex(/^[A-Z]{3}$/) })
      .nullable(),
  })
  .strict();

/** DL-01 (K5-c.1): Deals in der Akte, beim Käufer unter /beziehungen, beim Lieferanten unter /kunden */
@Controller()
export class DealsController {
  constructor(@Inject(DealsService) private readonly deals: DealsService) {}

  /** K5-d.3: Mappe „<Lieferant> Deal entscheiden“ (/mappe/deal/<id>) kennt nur den Deal */
  @Get('mappe/deal/:dealId')
  @Requires('lieferanten.sehen')
  folder(
    @CurrentUser() auth: AuthContext,
    @Param('dealId', ParseUUIDPipe) dealId: string,
  ): Promise<Deal> {
    return this.deals.byId(auth, dealId);
  }

  @Get('beziehungen/:id/deals')
  @Requires('lieferanten.sehen')
  buyerList(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DealList> {
    return this.deals.list(auth, id, 'buyer');
  }

  @Post('beziehungen/:id/deals')
  @Requires('lieferanten.sehen')
  buyerPropose(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(proposeDealSchema)) body: ProposeDeal,
  ): Promise<Deal> {
    return this.deals.propose(auth, id, body, 'buyer');
  }

  @Get('beziehungen/:id/deals/:dealId')
  @Requires('lieferanten.sehen')
  buyerGet(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dealId', ParseUUIDPipe) dealId: string,
  ): Promise<Deal> {
    return this.deals.get(auth, id, dealId, 'buyer');
  }

  @Post('beziehungen/:id/deals/:dealId/antwort')
  @HttpCode(200)
  @Requires('lieferanten.sehen')
  buyerAnswer(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dealId', ParseUUIDPipe) dealId: string,
    @Body(new ZodValidationPipe(answerDealSchema)) body: AnswerDeal,
  ): Promise<Deal> {
    return this.deals.answer(auth, id, dealId, body, 'buyer');
  }

  @Get('kunden/:id/deals')
  @Requires('kunden.sehen')
  supplierList(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DealList> {
    return this.deals.list(auth, id, 'supplier');
  }

  @Post('kunden/:id/deals')
  @Requires('kunden.sehen')
  supplierPropose(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(proposeDealSchema)) body: ProposeDeal,
  ): Promise<Deal> {
    return this.deals.propose(auth, id, body, 'supplier');
  }

  @Get('kunden/:id/deals/:dealId')
  @Requires('kunden.sehen')
  supplierGet(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dealId', ParseUUIDPipe) dealId: string,
  ): Promise<Deal> {
    return this.deals.get(auth, id, dealId, 'supplier');
  }

  @Post('kunden/:id/deals/:dealId/antwort')
  @HttpCode(200)
  @Requires('kunden.sehen')
  supplierAnswer(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dealId', ParseUUIDPipe) dealId: string,
    @Body(new ZodValidationPipe(answerDealSchema)) body: AnswerDeal,
  ): Promise<Deal> {
    return this.deals.answer(auth, id, dealId, body, 'supplier');
  }

  /** Freigaberegel (E-K5-3, T5-LP2): eine zweite Person bestätigt die wartende Fassung */
  @Post('kunden/:id/deals/:dealId/zweite-freigabe')
  @HttpCode(200)
  @Requires('kunden.sehen')
  supplierSecond(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dealId', ParseUUIDPipe) dealId: string,
    @Body(new ZodValidationPipe(tokenSchema)) body: { token: string },
  ): Promise<Deal> {
    return this.deals.second(auth, id, dealId, body.token);
  }

  /** K5-e.1 (LA-01 KN-49): Kostenspanne teilen, nur Lieferant, Token des Stands */
  @Post('kunden/:id/deals/:dealId/kostenspanne')
  @HttpCode(200)
  @Requires('kunden.sehen')
  shareRange(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dealId', ParseUUIDPipe) dealId: string,
    @Body(new ZodValidationPipe(shareCostRangeSchema)) body: ShareCostRange,
  ): Promise<Deal> {
    return this.deals.shareRange(auth, id, dealId, body);
  }

  @Post('kunden/:id/deals/:dealId/kostenspanne/zurueckziehen')
  @HttpCode(200)
  @Requires('kunden.sehen')
  withdrawRange(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dealId', ParseUUIDPipe) dealId: string,
    @Body(new ZodValidationPipe(tokenSchema)) body: { token: string },
  ): Promise<Deal> {
    return this.deals.withdrawRange(auth, id, dealId, body.token);
  }

  @Get('einstellungen/freigaberegel')
  @Requires('kunden.sehen')
  rule(@CurrentUser() auth: AuthContext): Promise<SupplierApprovalRule> {
    return this.deals.approvalRule(auth);
  }

  @Put('einstellungen/freigaberegel')
  @Requires('kunden.sehen')
  setRule(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(ruleSchema)) body: {
      secondPersonFrom: { amountCents: number; currency: string } | null;
    },
  ): Promise<SupplierApprovalRule> {
    return this.deals.setApprovalRule(auth, body.secondPersonFrom);
  }
}
