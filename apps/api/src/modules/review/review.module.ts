import { Module } from '@nestjs/common';
import { CalendarModule } from '../calendar/calendar.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { FeedbackModule } from '../feedback/feedback.module.js';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { PlaybookModule } from '../playbook/playbook.module.js';
import { RatingsModule } from '../ratings/ratings.module.js';
import { RoundsModule } from '../rounds/rounds.module.js';
import { SupplierPlansModule } from '../supplier-plans/supplier-plans.module.js';
import { TodayModule } from '../today/today.module.js';
import { ReviewController } from './review.controller.js';
import { ReviewService } from './review.service.js';

/** Kurz prüfen (HE-01, K1-e.2): Entscheidung über Entwürfe über die Dienste ihrer Module */
@Module({
  imports: [
    TodayModule,
    MeetingsModule,
    SupplierPlansModule,
    FeedbackModule,
    RatingsModule,
    // K2-e.4c: Runde aus dem Vorschlag anlegen
    RoundsModule,
    CalendarModule,
    // K2-f.3: „Änderungen teilen“ übernehmen gibt die Spielregeln intern frei
    PlaybookModule,
    // K5-e.5 (LA-01 KN-50): Selbstauskunft im Kontext genau eines Kunden lesen und senden
    CustomersModule,
  ],
  controllers: [ReviewController],
  providers: [ReviewService],
})
export class ReviewModule {}
