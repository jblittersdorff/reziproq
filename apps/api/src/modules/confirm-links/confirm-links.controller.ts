import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import {
  type ConfirmAuthentication,
  type ConfirmCodeCheck,
  type ConfirmCodeSent,
  type ConfirmCredentialResponse,
  type ConfirmDecline,
  type ConfirmLinkView,
  type ConfirmRegistration,
  type ConfirmSession,
  type ConfirmValue,
  confirmCodeCheckSchema,
  confirmCredentialResponseSchema,
  confirmDeclineSchema,
  confirmSessionHeader,
  confirmValueSchema,
  maxDocumentBytes,
  type RoadmapAnswer,
  roadmapAnswerSchema,
  sendContributionSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { Public } from '../auth/public.decorator.js';
import { ConfirmLinksService } from './confirm-links.service.js';

type LinkUpload = { fieldname: string; originalname: string; buffer: Buffer };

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

  /** WK-01 (K4-c.4): Controlling bestätigt die Wirkung oder „Etwas stimmt nicht“ mit Grund */
  @Post(':token/wert')
  @HttpCode(200)
  confirmValue(
    @Param('token') token: string,
    @Headers(confirmSessionHeader) session: string | undefined,
    @Body(new ZodValidationPipe(confirmValueSchema)) body: ConfirmValue,
  ): Promise<ConfirmLinkView> {
    return this.links.confirmValue(token, session ?? null, body);
  }

  /** WZ-01 (K8-b.3, T8-16): Antwort auf die Roadmap-Anfrage */
  @Post(':token/roadmap')
  @HttpCode(200)
  answerRoadmap(
    @Param('token') token: string,
    @Headers(confirmSessionHeader) session: string | undefined,
    @Body(new ZodValidationPipe(roadmapAnswerSchema)) body: RoadmapAnswer,
  ): Promise<ConfirmLinkView> {
    return this.links.answerRoadmap(token, session ?? null, body);
  }

  /**
   * BE-01 (K3-c.3, T3-05): „Beitrag senden“ für die Anfragen dieses Links. K3-d.2: als Formular mit
   * Dateien (je Anfrage höchstens eine, Feld datei_<Anfrage>) und den Werten als JSON im Feld
   * answers; ohne Datei weiter als JSON.
   */
  @Post(':token/beitrag')
  @HttpCode(200)
  @UseInterceptors(
    AnyFilesInterceptor({ limits: { fileSize: maxDocumentBytes, files: 20, fields: 2 } }),
  )
  sendContribution(
    @Param('token') token: string,
    @Headers(confirmSessionHeader) session: string | undefined,
    @Body() body: unknown,
    @UploadedFiles() files: LinkUpload[] | undefined,
  ): Promise<ConfirmLinkView> {
    const raw = (body ?? {}) as { answers?: unknown };
    let answers: unknown = raw.answers;
    if (typeof answers === 'string') {
      try {
        answers = JSON.parse(answers);
      } catch {
        throw new BadRequestException({ statusCode: 400, code: 'ungueltig' });
      }
    }
    const parsed = new ZodValidationPipe(sendContributionSchema).transform({ answers });
    const attached = (files ?? []).map((file) => {
      const id = file.fieldname.match(/^datei_([0-9a-f-]{36})$/)?.[1];
      if (!id) throw new BadRequestException({ statusCode: 400, code: 'ungueltig' });
      return { contributionId: id, file };
    });
    return this.links.sendContribution(token, session ?? null, parsed.answers, attached);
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
