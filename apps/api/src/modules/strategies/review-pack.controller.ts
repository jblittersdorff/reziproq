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
  type ReviewRecord,
  type ReviewSend,
  reviewRecordSchema,
  reviewSendSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { ReviewPackService } from './review-pack.service.js';

/** RV-01 (K8-f): Mappe „Review <Warengruppe> <Quartal> vorbereiten“, nur für den Käufer */
@Controller('mappe/review')
export class ReviewPackController {
  constructor(@Inject(ReviewPackService) private readonly reviews: ReviewPackService) {}

  @Get(':id')
  @Requires('warengruppen.sehen')
  view(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.view(auth, id);
  }

  @Post(':id/token')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  token(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.token(auth, id);
  }

  /** `review.send`: nur der Lead mit Token (T8-13) */
  @Post(':id/senden')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  send(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reviewSendSchema)) body: ReviewSend,
  ) {
    return this.reviews.send(auth, id, body.token);
  }

  /** `review.record`: Beschlüsse im Termin, nur der Lead */
  @Post(':id/beschluesse')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  record(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reviewRecordSchema)) body: ReviewRecord,
  ) {
    return this.reviews.record(auth, id, body);
  }
}
