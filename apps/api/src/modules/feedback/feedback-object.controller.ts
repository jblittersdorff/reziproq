import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  type FeedbackObject,
  type FeedbackObjectQuery,
  type FeedbackReleaseToken,
  type FeedbackWaveDraftContent,
  feedbackObjectQuerySchema,
  type PrepareFeedbackWave,
  prepareFeedbackWaveSchema,
  type ReleaseFeedbackWave,
  releaseFeedbackWaveSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { FeedbackObjectService } from './feedback-object.service.js';
import { FeedbackPrepareService } from './feedback-prepare.js';
import { FeedbackReleaseService } from './feedback-release.js';

/** AK-01 (K2-f.1, K2-f.2): Feedback als Objekt der Beziehung, nur Käuferseite (Lieferant: K5-b). */
@Controller('beziehungen/:id/feedback')
export class FeedbackObjectController {
  constructor(
    @Inject(FeedbackObjectService) private readonly feedback: FeedbackObjectService,
    @Inject(FeedbackPrepareService) private readonly prepares: FeedbackPrepareService,
    @Inject(FeedbackReleaseService) private readonly releases: FeedbackReleaseService,
  ) {}

  @Get()
  @Requires('feedback.sehen')
  read(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(feedbackObjectQuerySchema)) query: FeedbackObjectQuery,
  ): Promise<FeedbackObject> {
    return this.feedback.read(auth, id, query);
  }

  /** E-K2-41: Inhalt eines offenen oder bereitliegenden Entwurfs für „Im Ablauf anpassen“ */
  @Get('entwurf/:draftId')
  @Requires('feedback.verwalten')
  draft(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('draftId', ParseUUIDPipe) draftId: string,
  ): Promise<FeedbackWaveDraftContent> {
    return this.prepares.draftContent(auth, id, draftId);
  }

  /** E-K2-41: „Welle vorbereiten“ legt sofort einen Entwurf in Kurz prüfen an */
  @Post('vorbereiten')
  @HttpCode(200)
  @Requires('feedback.verwalten')
  prepare(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(prepareFeedbackWaveSchema)) body: PrepareFeedbackWave,
  ): Promise<{ draftId: string }> {
    return this.prepares.prepare(auth, id, body.kind);
  }

  /** E-K2-40: Token für „Freigeben“, im Hintergrund geholt */
  @Post('freigabe-token')
  @HttpCode(200)
  @Requires('feedback.verwalten')
  token(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<FeedbackReleaseToken> {
    return this.releases.token(auth, id);
  }

  /** E-K2-40: Freigeben nur mit Token; danach gehen die Einladungen an beide Seiten */
  @Post('freigeben')
  @HttpCode(200)
  @Requires('feedback.verwalten')
  release(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(releaseFeedbackWaveSchema)) body: ReleaseFeedbackWave,
  ): Promise<{ waveId: string }> {
    return this.releases.release(auth, id, body);
  }
}
