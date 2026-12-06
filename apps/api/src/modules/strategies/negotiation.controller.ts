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
  type NegotiationFrame,
  type NegotiationToken,
  negotiationFrameSchema,
  negotiationTokenSchema,
  type SupplierNegotiation,
  supplierNegotiationSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { NegotiationService } from './negotiation.service.js';

/** VG-01 (K8-e.2): Verhandlung der Agenten mit einem Bieter, nur für den Käufer */
@Controller('warengruppen/:id/vergaben/:vid/verhandlung/:rel')
export class NegotiationController {
  constructor(@Inject(NegotiationService) private readonly negotiation: NegotiationService) {}

  @Get()
  @Requires('warengruppen.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
    @Param('rel', ParseUUIDPipe) relationshipId: string,
  ) {
    return this.negotiation.view(auth, groupId, eventId, relationshipId);
  }

  @Put('rahmen')
  @Requires('warengruppen.sehen')
  saveFrame(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
    @Param('rel', ParseUUIDPipe) relationshipId: string,
    @Body(new ZodValidationPipe(negotiationFrameSchema)) body: NegotiationFrame,
  ) {
    return this.negotiation.saveFrame(auth, groupId, eventId, relationshipId, body);
  }

  @Post('token')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  token(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
    @Param('rel', ParseUUIDPipe) relationshipId: string,
  ) {
    return this.negotiation.frameToken(auth, groupId, eventId, relationshipId);
  }

  /** `negotiation.frame.release` mit Token (T8-08) */
  @Post('freigeben')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  release(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
    @Param('rel', ParseUUIDPipe) relationshipId: string,
    @Body(new ZodValidationPipe(negotiationTokenSchema)) body: NegotiationToken,
  ) {
    return this.negotiation.release(auth, groupId, eventId, relationshipId, body.token);
  }

  @Post('weiter')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  continueRound(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
    @Param('rel', ParseUUIDPipe) relationshipId: string,
  ) {
    return this.negotiation.continueRound(auth, groupId, eventId, relationshipId);
  }

  /** `negotiation.stop`: sofort (T8-08) */
  @Post('stoppen')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  stop(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
    @Param('rel', ParseUUIDPipe) relationshipId: string,
  ) {
    return this.negotiation.stop(auth, groupId, eventId, relationshipId);
  }
}

/** VG-01 (K8-e.3): Anfrage beim Lieferanten, im Kontext genau dieses Kunden (Vorlage L8-Angebot) */
@Controller('kunden/:id/anfragen')
export class SupplierInquiryController {
  constructor(@Inject(NegotiationService) private readonly negotiation: NegotiationService) {}

  @Get()
  @Requires('kunden.sehen')
  list(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) relationshipId: string) {
    return this.negotiation.inquiries(auth, relationshipId);
  }

  @Get(':vid')
  @Requires('kunden.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) relationshipId: string,
    @Param('vid', ParseUUIDPipe) inviteId: string,
  ) {
    return this.negotiation.inquiry(auth, relationshipId, inviteId);
  }

  /** Zulassung, Untergrenze und Kalkulation (E-K8-22) */
  @Put(':vid/einstellung')
  @Requires('kunden.sehen')
  setting(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) relationshipId: string,
    @Param('vid', ParseUUIDPipe) inviteId: string,
    @Body(new ZodValidationPipe(supplierNegotiationSchema)) body: SupplierNegotiation,
  ) {
    return this.negotiation.saveSetting(auth, relationshipId, inviteId, body);
  }

  /** T8-VG1: vorbereitete Antwort senden, nur ein Mensch */
  @Post(':vid/runden/:rid/senden')
  @HttpCode(200)
  @Requires('kunden.sehen')
  sendDraft(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) relationshipId: string,
    @Param('vid', ParseUUIDPipe) inviteId: string,
    @Param('rid', ParseUUIDPipe) roundId: string,
  ) {
    return this.negotiation.sendDraft(auth, relationshipId, inviteId, roundId);
  }

  @Post(':vid/token')
  @HttpCode(200)
  @Requires('kunden.sehen')
  token(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) relationshipId: string,
    @Param('vid', ParseUUIDPipe) inviteId: string,
  ) {
    return this.negotiation.confirmToken(auth, relationshipId, inviteId);
  }

  /** `offer.confirm` mit Token (T8-09) */
  @Post(':vid/bestaetigen')
  @HttpCode(200)
  @Requires('kunden.sehen')
  confirm(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) relationshipId: string,
    @Param('vid', ParseUUIDPipe) inviteId: string,
    @Body(new ZodValidationPipe(negotiationTokenSchema)) body: NegotiationToken,
  ) {
    return this.negotiation.confirm(auth, relationshipId, inviteId, body.token);
  }
}
