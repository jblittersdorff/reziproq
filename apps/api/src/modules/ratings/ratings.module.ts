import { Module } from '@nestjs/common';
import { AiDraftsModule } from '../ai-drafts/ai-drafts.module.js';
import { ConsolidationService } from './consolidation.service.js';
import { DeviationExplanationsService } from './deviation-explanations.service.js';
import { RatingPrefillService } from './rating-prefill-run.js';
import { RatingPrefillWorker } from './rating-prefill.worker.js';
import { RatingsController } from './ratings.controller.js';
import { RatingsService } from './ratings.service.js';

@Module({
  imports: [AiDraftsModule],
  controllers: [RatingsController],
  providers: [
    RatingsService,
    ConsolidationService,
    DeviationExplanationsService,
    // K2-e.2: Lauf „Bewertung vorausfüllen“, täglich 06:00, im Demo-Mandanten über die Regie
    RatingPrefillService,
    RatingPrefillWorker,
  ],
  exports: [RatingsService, DeviationExplanationsService, RatingPrefillService],
})
export class RatingsModule {}
