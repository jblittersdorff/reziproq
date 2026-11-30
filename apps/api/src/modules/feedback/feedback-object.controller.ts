import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  type FeedbackObject,
  type FeedbackObjectQuery,
  feedbackObjectQuerySchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { FeedbackObjectService } from './feedback-object.service.js';

/** AK-01 (K2-f.1): Feedback als Objekt der Beziehung, nur Käuferseite (Lieferant: K5-b). */
@Controller('beziehungen/:id/feedback')
export class FeedbackObjectController {
  constructor(@Inject(FeedbackObjectService) private readonly feedback: FeedbackObjectService) {}

  @Get()
  @Requires('feedback.sehen')
  read(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(feedbackObjectQuerySchema)) query: FeedbackObjectQuery,
  ): Promise<FeedbackObject> {
    return this.feedback.read(auth, id, query);
  }
}
