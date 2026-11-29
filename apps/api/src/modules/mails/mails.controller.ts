import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import {
  type ComposeDraftRequest,
  type ComposeSend,
  composeDraftRequestSchema,
  composeSendSchema,
  type FileMailRequest,
  fileMailRequestSchema,
  type MailApprove,
  type MailCommitmentsUpdate,
  type MailDetectRequest,
  type MailReplyVariant,
  mailApproveSchema,
  mailCommitmentsUpdateSchema,
  mailDetectRequestSchema,
  mailDiscardSchema,
  mailReplyVariantSchema,
} from '@reziproq/shared';
import type { Response } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { MailComposeService } from './mail-compose.service.js';
import { MailDraftsService } from './mail-drafts.service.js';
import { MailsService } from './mails.service.js';

/** Inhalte, die der Browser anzeigen darf; alles andere nur als Download (z. B. HTML aus Mails) */
const safeTypes =
  /^(application\/pdf|image\/(png|jpeg|gif|webp)|text\/plain|text\/csv|application\/(vnd\.openxmlformats-officedocument\.[\w.]+|vnd\.ms-excel|msword|zip))$/;

/** IN-04: Outlook-Add-in in einer gelesenen Mail */
@Controller('mails/addin')
export class MailAddinController {
  constructor(@Inject(MailsService) private readonly mails: MailsService) {}

  @Post('erkennen')
  @HttpCode(200)
  @Requires('aktivitaeten.sehen')
  detect(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(mailDetectRequestSchema)) body: MailDetectRequest,
  ) {
    return this.mails.detect(auth, body);
  }

  @Post('ablegen')
  @HttpCode(200)
  @Requires('notizen.schreiben')
  file(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(fileMailRequestSchema)) body: FileMailRequest,
  ) {
    return this.mails.fileFromAddin(auth, body);
  }
}

/** IN-04: abgelegte Mails eines Lieferanten: Text aufklappen, Anhang laden, löschen */
@Controller('suppliers/:id/mails')
export class FiledMailsController {
  constructor(@Inject(MailsService) private readonly mails: MailsService) {}

  @Get(':mailId')
  @Requires('aktivitaeten.sehen')
  body(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mailId', ParseUUIDPipe) mailId: string,
  ) {
    return this.mails.body(auth, id, mailId);
  }

  @Get(':mailId/anhaenge/:attachmentId')
  @Requires('aktivitaeten.sehen')
  async attachment(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mailId', ParseUUIDPipe) mailId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res() response: Response,
  ) {
    const file = await this.mails.attachment(auth, id, mailId, attachmentId);
    response
      .type(safeTypes.test(file.mime) ? file.mime : 'application/octet-stream')
      .setHeader('Cache-Control', 'no-store')
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader(
        'Content-Disposition',
        `attachment; filename="${file.fileName.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      )
      .send(file.bytes);
  }

  @Delete(':mailId')
  @HttpCode(204)
  @Requires('notizen.schreiben')
  async remove(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mailId', ParseUUIDPipe) mailId: string,
  ) {
    await this.mails.remove(auth, id, mailId);
  }
}

/** PO-01 (K2-d.3b): Entwurf „Zusagen aus Mail“ ansehen, anpassen, verwerfen, Ton der Antwort */
@Controller('postfach/entwuerfe')
export class MailDraftsController {
  constructor(@Inject(MailDraftsService) private readonly drafts: MailDraftsService) {}

  @Get(':draftId')
  @Requires('aktivitaeten.sehen')
  view(@CurrentUser() auth: AuthContext, @Param('draftId', ParseUUIDPipe) draftId: string) {
    return this.drafts.view(auth, draftId);
  }

  @Patch(':draftId')
  @Requires('aktivitaeten.sehen')
  update(
    @CurrentUser() auth: AuthContext,
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Body(new ZodValidationPipe(mailCommitmentsUpdateSchema)) body: MailCommitmentsUpdate,
  ) {
    return this.drafts.update(auth, draftId, body);
  }

  @Post(':draftId/antwort')
  @HttpCode(200)
  @Requires('aktivitaeten.sehen')
  variant(
    @CurrentUser() auth: AuthContext,
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Body(new ZodValidationPipe(mailReplyVariantSchema)) body: { variant: MailReplyVariant },
  ) {
    return this.drafts.variant(auth, draftId, body.variant);
  }

  @Post(':draftId/verwerfen')
  @HttpCode(200)
  @Requires('aktivitaeten.sehen')
  discard(
    @CurrentUser() auth: AuthContext,
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Body(new ZodValidationPipe(mailDiscardSchema)) body: { reason: string },
  ) {
    return this.drafts.discard(auth, draftId, body.reason);
  }

  /** T2-07 (K2-d.4): Tokens eines Menschen für die bindenden Werkzeuge der Freigabe */
  @Post(':draftId/freigabe-token')
  @HttpCode(200)
  @Requires('aktivitaeten.sehen')
  tokens(@CurrentUser() auth: AuthContext, @Param('draftId', ParseUUIDPipe) draftId: string) {
    return this.drafts.tokens(auth, draftId);
  }

  /** BL-01 Regel 6 (K2-d.5c): „Etwas stimmt nicht“ als geklärt markieren */
  @Post(':draftId/links/:linkId/geklaert')
  @HttpCode(200)
  @Requires('aktivitaeten.sehen')
  settleDeclined(
    @CurrentUser() auth: AuthContext,
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
  ) {
    return this.drafts.settleDeclined(auth, draftId, linkId);
  }

  /** PO-01 Schritt 4 (K2-d.4): Freigeben und senden, nur mit den Tokens */
  @Post(':draftId/freigeben')
  @HttpCode(200)
  @Requires('aktivitaeten.sehen')
  approve(
    @CurrentUser() auth: AuthContext,
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Body(new ZodValidationPipe(mailApproveSchema)) body: MailApprove,
  ) {
    return this.drafts.approve(auth, draftId, body);
  }
}

/**
 * K2-d.6 (AK-01, KN-41): „Schreiben“ in der Akte. Empfänger und Anlässe, Entwurf von Reziproq,
 * Token und Senden im Namen der Person (wie die Antwort in PO-01, E-K2-15).
 */
@Controller('postfach/schreiben')
export class MailComposeController {
  constructor(@Inject(MailComposeService) private readonly compose: MailComposeService) {}

  @Get(':relationshipId')
  @Requires('aktivitaeten.sehen')
  options(
    @CurrentUser() auth: AuthContext,
    @Param('relationshipId', ParseUUIDPipe) relationshipId: string,
  ) {
    return this.compose.options(auth, relationshipId);
  }

  @Post(':relationshipId/entwurf')
  @HttpCode(200)
  @Requires('aktivitaeten.sehen')
  draft(
    @CurrentUser() auth: AuthContext,
    @Param('relationshipId', ParseUUIDPipe) relationshipId: string,
    @Body(new ZodValidationPipe(composeDraftRequestSchema)) body: ComposeDraftRequest,
  ) {
    return this.compose.draft(auth, relationshipId, body);
  }

  @Post(':relationshipId/freigabe-token')
  @HttpCode(200)
  @Requires('aktivitaeten.sehen')
  token(
    @CurrentUser() auth: AuthContext,
    @Param('relationshipId', ParseUUIDPipe) relationshipId: string,
  ) {
    return this.compose.token(auth, relationshipId);
  }

  @Post(':relationshipId/senden')
  @HttpCode(200)
  @Requires('aktivitaeten.sehen')
  send(
    @CurrentUser() auth: AuthContext,
    @Param('relationshipId', ParseUUIDPipe) relationshipId: string,
    @Body(new ZodValidationPipe(composeSendSchema)) body: ComposeSend,
  ) {
    return this.compose.send(auth, relationshipId, body);
  }
}
