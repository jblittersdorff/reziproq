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
  type ConsentView,
  type DanachView,
  type EndMeetingResult,
  type ProtocolNotes,
  protocolNotesSchema,
  type RecordConsent,
  recordConsentSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { ProtocolService } from './protocol.service.js';

/** PR-01 (K3-e.3): Danach, Termin beenden, Notizen, Ergänzungen und Zustimmung; nur Käufer */
@Controller('suppliers/:id/termine/:meetingId')
export class ProtocolController {
  constructor(@Inject(ProtocolService) private readonly protocol: ProtocolService) {}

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
  ): Promise<DanachView> {
    return this.protocol.decide(auth, id, meetingId, pointId, true);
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
