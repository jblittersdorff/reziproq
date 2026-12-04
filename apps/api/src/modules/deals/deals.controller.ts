import {
  Body,
  Controller,
  Delete,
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
  type DraftSupplierTemplate,
  draftSupplierTemplateSchema,
  type ProposeDeal,
  proposeDealSchema,
  type SaveSupplierTemplate,
  type ShareCostRange,
  type SupplierApprovalRule,
  type SupplierTemplateDraft,
  type SupplierTemplates,
  saveSupplierTemplateSchema,
  shareCostRangeSchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { DealsService } from './deals.service.js';
import { SupplierTemplatesService } from './supplier-templates.service.js';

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
  constructor(
    @Inject(DealsService) private readonly deals: DealsService,
    @Inject(SupplierTemplatesService) private readonly templates: SupplierTemplatesService,
  ) {}

  /** K5-e.4 (LA-01 Vorlagen, E-K5-5): Vorlagen des Lieferanten, ohne Werte, je Organisation */
  @Get('einstellungen/vorlagen')
  @Requires('kunden.sehen')
  templateList(@CurrentUser() auth: AuthContext): Promise<SupplierTemplates> {
    return this.templates.list(auth);
  }

  @Post('einstellungen/vorlagen/entwurf')
  @HttpCode(200)
  @Requires('kunden.sehen')
  draftTemplate(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(draftSupplierTemplateSchema)) body: DraftSupplierTemplate,
  ): Promise<SupplierTemplateDraft> {
    return this.templates.draft(auth, body);
  }

  @Post('einstellungen/vorlagen')
  @HttpCode(200)
  @Requires('kunden.sehen')
  saveTemplate(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(saveSupplierTemplateSchema)) body: SaveSupplierTemplate,
  ): Promise<SupplierTemplates> {
    return this.templates.save(auth, body);
  }

  @Delete('einstellungen/vorlagen/:templateId')
  @Requires('kunden.sehen')
  removeTemplate(
    @CurrentUser() auth: AuthContext,
    @Param('templateId', ParseUUIDPipe) templateId: string,
  ): Promise<SupplierTemplates> {
    return this.templates.remove(auth, templateId);
  }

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
