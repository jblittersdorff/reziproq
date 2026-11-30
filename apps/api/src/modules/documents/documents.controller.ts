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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  type AssignDocument,
  assignDocumentSchema,
  type MeetingDocuments,
  maxDocumentBytes,
} from '@reziproq/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { DocumentsService, type UploadedFile as Upload } from './documents.service.js';

/** Feld neben der Datei: Punkt von Hand, sonst ordnet Reziproq zu */
const uploadFieldsSchema = z.object({ agendaItemId: z.uuid().optional() });

/** KI-18 schlank (K3-d.1): Unterlagen zu einem Termin, nur im Käuferpfad */
@Controller('suppliers/:id/termine/:meetingId/unterlagen')
export class MeetingDocumentsController {
  constructor(@Inject(DocumentsService) private readonly documents: DocumentsService) {}

  @Get()
  @Requires('termine.sehen')
  list(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<MeetingDocuments> {
    return this.documents.list(auth, id, meetingId);
  }

  /** PDF oder PPTX bis 20 MB; Reziproq liest den Text und ordnet die Datei einem Punkt zu */
  @Post()
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxDocumentBytes } }))
  upload(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @UploadedFile() file: Upload | undefined,
    @Body(new ZodValidationPipe(uploadFieldsSchema)) body: { agendaItemId?: string },
  ): Promise<MeetingDocuments> {
    return this.documents.upload(auth, id, meetingId, file, body.agendaItemId ?? null);
  }

  /** Umhängen auf einen anderen Punkt oder keinen */
  @Put(':documentId')
  @Requires('termine.bearbeiten')
  assign(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Body(new ZodValidationPipe(assignDocumentSchema)) body: AssignDocument,
  ): Promise<MeetingDocuments> {
    return this.documents.assign(auth, id, meetingId, documentId, body.agendaItemId);
  }

  @Delete(':documentId')
  @Requires('termine.bearbeiten')
  remove(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ): Promise<MeetingDocuments> {
    return this.documents.remove(auth, id, meetingId, documentId);
  }
}

/**
 * E-K3-26: Unterlagen auf der Terminseite des Lieferanten. Er sieht die geteilten und lädt selbst
 * hoch (geteilt); Reziproq ordnet zu und setzt seinen Beitrag zum Punkt auf „liegt vor“.
 */
@Controller('kunden/:id/termine/:meetingId/unterlagen')
export class SupplierMeetingDocumentsController {
  constructor(@Inject(DocumentsService) private readonly documents: DocumentsService) {}

  @Get()
  @Requires('termine.sehen')
  list(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<MeetingDocuments> {
    return this.documents.listForSupplier(auth, id, meetingId);
  }

  @Post()
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxDocumentBytes } }))
  upload(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @UploadedFile() file: Upload | undefined,
  ): Promise<MeetingDocuments> {
    return this.documents.uploadForSupplier(auth, id, meetingId, file);
  }
}
