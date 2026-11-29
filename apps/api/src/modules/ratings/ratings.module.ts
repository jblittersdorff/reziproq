import { Module } from '@nestjs/common';
import { AiDraftsModule } from '../ai-drafts/ai-drafts.module.js';
import { ConsolidationService } from './consolidation.service.js';
import { DeviationExplanationsService } from './deviation-explanations.service.js';
import { RatingPrefillWorker } from './rating-prefill.worker.js';
import { RatingPrefillService } from './rating-prefill-run.js';
import { RatingsController } from './ratings.controller.js';
import { RatingsService } from './ratings.service.js';
import { SegmentMappeController } from './segment-mappe.controller.js';
import { SegmentMappeService } from './segment-mappe.js';
import { SegmentRoundController } from './segment-round.controller.js';
import { SegmentRoundService } from './segment-round.js';
import { SegmentSuggestService } from './segment-suggest.js';
import { SegmentSuggestWorker } from './segment-suggest.worker.js';

@Module({
  imports: [AiDraftsModule],
  // K2-e.3: Segment-Mappe; K2-e.4: Karte der laufenden Runde
  controllers: [RatingsController, SegmentMappeController, SegmentRoundController],
  providers: [
    RatingsService,
    ConsolidationService,
    DeviationExplanationsService,
    // K2-e.2: Lauf „Bewertung vorausfüllen“, täglich 06:00, im Demo-Mandanten über die Regie
    RatingPrefillService,
    RatingPrefillWorker,
    SegmentMappeService,
    SegmentRoundService,
    // K2-e.4b: Lauf „Segment vorschlagen“, vierteljährlich (E-K2-23)
    SegmentSuggestService,
    SegmentSuggestWorker,
  ],
  exports: [RatingsService, DeviationExplanationsService, RatingPrefillService],
})
export class RatingsModule {}
