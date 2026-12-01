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
} from '@nestjs/common';
import {
  type EditMeetingPoint,
  editMeetingPointSchema,
  type LiveCapture,
  type ModerationView,
  type NewMeetingPoint,
  newMeetingPointSchema,
  type PresentationSlides,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { LiveCaptureService } from './live-capture.service.js';
import { ModerationService } from './moderation.service.js';

/** PR-01 (K3-e.1): Festhalten im Termin, nur im Käuferpfad */
@Controller('suppliers/:id/termine/:meetingId/punkte')
export class LiveCaptureController {
  constructor(@Inject(LiveCaptureService) private readonly capture: LiveCaptureService) {}

  @Get()
  @Requires('termine.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<LiveCapture> {
    return this.capture.view(auth, id, meetingId);
  }

  @Post()
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  create(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body(new ZodValidationPipe(newMeetingPointSchema)) body: NewMeetingPoint,
  ): Promise<LiveCapture> {
    return this.capture.create(auth, id, meetingId, body);
  }

  @Patch(':pointId')
  @Requires('termine.bearbeiten')
  update(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('pointId', ParseUUIDPipe) pointId: string,
    @Body(new ZodValidationPipe(editMeetingPointSchema)) body: EditMeetingPoint,
  ): Promise<LiveCapture> {
    return this.capture.update(auth, id, meetingId, pointId, body);
  }

  @Delete(':pointId')
  @Requires('termine.bearbeiten')
  remove(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Param('pointId', ParseUUIDPipe) pointId: string,
  ): Promise<LiveCapture> {
    return this.capture.remove(auth, id, meetingId, pointId);
  }
}

/** PR-01 (K3-e.2, E-K3-28): Moderatoransicht und Folienfenster, nur im Käuferpfad */
@Controller('suppliers/:id/termine/:meetingId/moderation')
export class ModerationController {
  constructor(@Inject(ModerationService) private readonly moderation: ModerationService) {}

  @Get()
  @Requires('termine.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<ModerationView> {
    return this.moderation.view(auth, id, meetingId);
  }

  /** Nur die geteilte Fassung des Decks, ohne Ziele, Fragen und Festgehaltenes */
  @Get('folien')
  @Requires('termine.sehen')
  slides(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<PresentationSlides> {
    return this.moderation.slides(auth, id, meetingId);
  }
}
