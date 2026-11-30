import { Module } from '@nestjs/common';
import { AiDraftsModule } from '../ai-drafts/ai-drafts.module.js';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { EmailModule } from '../email/email.module.js';
import { AnswerService } from './answer.service.js';
import { SurveyController } from './feedback.controller.js';
import { FeedbackObjectController } from './feedback-object.controller.js';
import { FeedbackObjectService } from './feedback-object.service.js';
import { FeedbackPrepareService } from './feedback-prepare.js';
import { FeedbackPrepareWorker } from './feedback-prepare.worker.js';
import { FeedbackReleaseService } from './feedback-release.js';
import { FeedbackThemesService } from './feedback-themes.service.js';
import { MyFeedbackController } from './my-feedback.controller.js';
import { MyFeedbackService } from './my-feedback.service.js';
import { SurveyService } from './survey.service.js';
import {
  BuyerWavesController,
  PublicSurveyController,
  SupplierWavesController,
} from './waves.controller.js';
import { WavesService } from './waves.service.js';

/** Feedback (PUL-01 ff.): Fragebogen, Wellen, später Antworten und Auswertung. */
@Module({
  imports: [AiDraftsModule, AiGatewayModule, CustomersModule, EmailModule],
  controllers: [
    SurveyController,
    MyFeedbackController,
    FeedbackObjectController,
    BuyerWavesController,
    SupplierWavesController,
    PublicSurveyController,
  ],
  providers: [
    SurveyService,
    WavesService,
    AnswerService,
    FeedbackThemesService,
    MyFeedbackService,
    FeedbackObjectService,
    FeedbackPrepareService,
    FeedbackReleaseService,
    FeedbackPrepareWorker,
  ],
  exports: [
    SurveyService,
    WavesService,
    MyFeedbackService,
    FeedbackThemesService,
    FeedbackPrepareService,
    FeedbackReleaseService,
  ],
})
export class FeedbackModule {}
