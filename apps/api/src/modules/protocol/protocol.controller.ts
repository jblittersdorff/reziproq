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
  type AcceptPoint,
  acceptPointSchema,
  type ConsentView,
  type DanachView,
  type EndMeetingResult,
  type ProtocolNotes,
  type ProtocolSharePreview,
  protocolNotesSchema,
  type RecordConsent,
  recordConsentSchema,
  type ShareProtocol,
  type SupplierProtocolView,
  shareProtocolSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { ProtocolService } from './protocol.service.js';
import { ProtocolShareService } from './protocol-share.service.js';

/** PR-01 (K3-e.3): Danach, Termin beenden, Notizen, Ergänzungen und Zustimmung; nur Käufer */
@Controller('suppliers/:id/termine/:meetingId')
export class ProtocolController {
  constructor(
    @Inject(ProtocolService) private readonly protocol: ProtocolService,
    @Inject(ProtocolShareService) private readonly sharing: ProtocolShareService,
  ) {}

  /** K3-e.4 (T3-12, T3-13): „So teilen“ mit Inhalt, Empfängern und Token */
  @Get('danach/teilen')
  @Requires('termine.bearbeiten')
  sharePreview(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<ProtocolSharePreview> {
    return this.sharing.preview(auth, id, meetingId);
  }

  @Post('danach/teilen')
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  async share(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body(new ZodValidationPipe(shareProtocolSchema)) body: ShareProtocol,
  ): Promise<DanachView> {
    await this.sharing.share(auth, id, meetingId, body.token);
    return this.protocol.view(auth, id, meetingId);
  }

  @Get('danach')
  @Requires('termine.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<DanachView> {
    return this.protocol.view(auth, id, meetingId);
  }

  /** E-K3-32: „Termin beendet“ */
  @Post('beenden')
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  end(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<EndMeetingResult> {
    return this.protocol.end(auth, id, meetingId);
  }

  /** E-K3-29: Notizen als Quelle für Ergänzungen */
  @Post('danach/notizen')
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  notes(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body(new ZodValidationPipe(protocolNotesSchema)) body: ProtocolNotes,
  ): Promise<DanachView> {
    return this.protocol.notes(auth, id, meetingId, body.text);
  }

  @Post('punkte/:pointId/uebernehmen')
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  accept(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('pointId', ParseUUIDPipe) pointId: string,
    // Ohne Rumpf wie bisher: nur eine Zusage ohne Frist braucht ihn (K3-f.3b)
    @Body(new ZodValidationPipe(acceptPointSchema.optional())) body: AcceptPoint | undefined,
  ): Promise<DanachView> {
    return this.protocol.decide(auth, id, meetingId, pointId, true, body?.dueOn);
  }

  @Post('punkte/:pointId/verwerfen')
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  discard(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('pointId', ParseUUIDPipe) pointId: string,
  ): Promise<DanachView> {
    return this.protocol.decide(auth, id, meetingId, pointId, false);
  }

  /** E-K3-31: Zustimmung je Person zum Transkript */
  @Get('zustimmung')
  @Requires('termine.sehen')
  consent(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<ConsentView> {
    return this.protocol.consent(auth, id, meetingId);
  }

  @Put('zustimmung')
  @Requires('termine.bearbeiten')
  recordConsent(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body(new ZodValidationPipe(recordConsentSchema)) body: RecordConsent,
  ): Promise<ConsentView> {
    return this.protocol.recordConsent(auth, id, meetingId, body);
  }
}

/** K3-e.4 (E-K3-25 wie beim Deck): das geteilte Protokoll beim Lieferanten, nur lesen */
@Controller('kunden/:id/termine/:meetingId/protokoll')
export class SupplierProtocolController {
  constructor(@Inject(ProtocolShareService) private readonly sharing: ProtocolShareService) {}

  @Get()
  @Requires('termine.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<SupplierProtocolView> {
    return this.sharing.supplierView(auth, id, meetingId);
  }
}
