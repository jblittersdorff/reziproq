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
  type AcceptInvitationRequest,
  type AcceptInvitationResponse,
  acceptInvitationRequestSchema,
  type InvitationList,
  type InviteSupplierRequest,
  invitationSendTokenRequestSchema,
  inviteSupplierRequestSchema,
  type PrepareInvitation,
  type PublicInvitation,
  prepareInvitationSchema,
  type SendInvitation,
  sendInvitationSchema,
} from '@reziproq/shared';
import { AccountStore } from '../../common/database.module.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Public } from '../auth/public.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { InvitationDraftsService } from './invitation-drafts.js';
import { InvitationsService } from './invitations.service.js';

/** Einladungen eines Käufers an Personen des Lieferanten (LIF-01a). */
@Controller('suppliers/:id/einladungen')
export class SupplierInvitationsController {
  constructor(
    @Inject(InvitationsService) private readonly invitations: InvitationsService,
    @Inject(InvitationDraftsService) private readonly drafts: InvitationDraftsService,
    @Inject(AccountStore) private readonly accounts: AccountStore,
  ) {}

  @Get()
  @Requires('lieferanten.sehen')
  list(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InvitationList> {
    return this.invitations.list(auth, id);
  }

  /** Admin oder SRO der Beziehung; die Mail geht in der Sprache der einladenden Person raus. */
  @Post()
  @Requires('lieferanten.einladen')
  async invite(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(inviteSupplierRequestSchema)) body: InviteSupplierRequest,
  ): Promise<InvitationList> {
    return this.invitations.invite(auth, id, body, await this.accounts.localeOf(auth.userId));
  }

  /** K2-f.4 (E-K2-47): „Einladen“ an einem Ansprechpartner legt den Entwurf in Kurz prüfen an */
  @Post('vorbereiten')
  @HttpCode(200)
  @Requires('lieferanten.einladen')
  prepare(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(prepareInvitationSchema)) body: PrepareInvitation,
  ): Promise<{ draftId: string }> {
    return this.drafts.prepare(auth, id, body.contactId);
  }

  /** K2-f.4 (E-K2-48): Token für „Senden“, einmal gültig */
  @Post('senden-token')
  @HttpCode(200)
  @Requires('lieferanten.einladen')
  sendToken(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(invitationSendTokenRequestSchema)) body: { draftId: string },
  ): Promise<{ send: string }> {
    return this.invitations.sendToken(auth, id, body.draftId);
  }

  /** K2-f.4 (E-K2-48): bereitliegende Einladung senden, nur mit Token */
  @Post('senden')
  @HttpCode(200)
  @Requires('lieferanten.einladen')
  async send(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(sendInvitationSchema)) body: SendInvitation,
  ): Promise<InvitationList> {
    return this.invitations.send(auth, id, body, await this.accounts.localeOf(auth.userId));
  }

  @Post(':invitationId/zurueckziehen')
  @HttpCode(200)
  @Requires('lieferanten.einladen')
  revoke(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
  ): Promise<InvitationList> {
    return this.invitations.revoke(auth, id, invitationId);
  }
}

/** Ohne Login: Einladung ansehen und annehmen. Der Token ist der einzige Schlüssel. */
@Controller('einladungen')
@Public()
export class PublicInvitationsController {
  constructor(@Inject(InvitationsService) private readonly invitations: InvitationsService) {}

  @Get(':token')
  preview(@Param('token') token: string): Promise<PublicInvitation> {
    return this.invitations.preview(token);
  }

  @Post(':token/annahme')
  @HttpCode(200)
  accept(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(acceptInvitationRequestSchema)) body: AcceptInvitationRequest,
  ): Promise<AcceptInvitationResponse> {
    return this.invitations.accept(token, body);
  }
}
