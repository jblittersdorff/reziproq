import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post } from '@nestjs/common';
import {
  type ConfirmAuthentication,
  type ConfirmCodeCheck,
  type ConfirmCodeSent,
  type ConfirmCredentialResponse,
  type ConfirmDecline,
  type ConfirmLinkView,
  type ConfirmRegistration,
  type ConfirmSession,
  confirmCodeCheckSchema,
  confirmCredentialResponseSchema,
  confirmDeclineSchema,
  confirmSessionHeader,
  type SendContribution,
  sendContributionSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { Public } from '../auth/public.decorator.js';
import { ConfirmLinksService } from './confirm-links.service.js';

/**
 * BL-01 (K2-d.5): Ohne Login, der Token im Pfad ist der einzige Schlüssel. Code, Passkey und Sitzung
 * binden den Link an die Person (E-K0-06, T2-BL1).
 */
@Controller('bestaetigen')
@Public()
export class ConfirmLinksController {
  constructor(@Inject(ConfirmLinksService) private readonly links: ConfirmLinksService) {}

  @Get(':token')
  view(
    @Param('token') token: string,
    @Headers(confirmSessionHeader) session: string | undefined,
  ): Promise<ConfirmLinkView> {
    return this.links.view(token, session ?? null);
  }

  @Post(':token/code')
  @HttpCode(200)
  requestCode(@Param('token') token: string): Promise<ConfirmCodeSent> {
    return this.links.requestCode(token);
  }

  @Post(':token/code/pruefen')
  @HttpCode(200)
  checkCode(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(confirmCodeCheckSchema)) body: ConfirmCodeCheck,
  ): Promise<ConfirmRegistration> {
    return this.links.checkCode(token, body.code);
  }

  @Post(':token/passkey')
  @HttpCode(200)
  registerPasskey(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(confirmCredentialResponseSchema)) body: ConfirmCredentialResponse,
  ): Promise<ConfirmSession> {
    return this.links.registerPasskey(token, body.response);
  }

  @Post(':token/anmeldung')
  @HttpCode(200)
  loginOptions(@Param('token') token: string): Promise<ConfirmAuthentication> {
    return this.links.loginOptions(token);
  }

  @Post(':token/anmelden')
  @HttpCode(200)
  login(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(confirmCredentialResponseSchema)) body: ConfirmCredentialResponse,
  ): Promise<ConfirmSession> {
    return this.links.login(token, body.response);
  }

  @Post(':token/bestaetigen')
  @HttpCode(200)
  confirm(
    @Param('token') token: string,
    @Headers(confirmSessionHeader) session: string | undefined,
  ): Promise<ConfirmLinkView> {
    return this.links.finish(token, session ?? null, 'confirmed', null);
  }

  /** BE-01 (K3-c.3, T3-05): „Beitrag senden“ für die Anfragen dieses Links */
  @Post(':token/beitrag')
  @HttpCode(200)
  sendContribution(
    @Param('token') token: string,
    @Headers(confirmSessionHeader) session: string | undefined,
    @Body(new ZodValidationPipe(sendContributionSchema)) body: SendContribution,
  ): Promise<ConfirmLinkView> {
    return this.links.sendContribution(token, session ?? null, body.answers);
  }

  @Post(':token/ablehnen')
  @HttpCode(200)
  decline(
    @Param('token') token: string,
    @Headers(confirmSessionHeader) session: string | undefined,
    @Body(new ZodValidationPipe(confirmDeclineSchema)) body: ConfirmDecline,
  ): Promise<ConfirmLinkView> {
    return this.links.finish(token, session ?? null, 'declined', body.reason);
  }
}
