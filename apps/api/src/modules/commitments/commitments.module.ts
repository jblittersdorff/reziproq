import { Module } from '@nestjs/common';
import { EmailService } from '../email/email.service.js';
import { CallPointsController } from './call-points.controller.js';
import { CallSuggestionService } from './call-suggestion.js';
import { CommitmentFollowupService } from './commitment-followup.service.js';
import { CommitmentFollowupWorker } from './commitment-followup.worker.js';

/** ZQ-01 (K2-b.6): Aufgabe „Zusagen nachhalten“ mit täglichem Job; die Demo-Regie startet sie selbst */
@Module({
  // K2-d.7b: Blatt „Gesprächspunkte“
  controllers: [CallPointsController],
  providers: [
    CommitmentFollowupService,
    CommitmentFollowupWorker,
    EmailService,
    // E-K2-16 (K2-d.7): „Ruf <Person> an“ als Fokus-Thema
    CallSuggestionService,
  ],
  exports: [CommitmentFollowupService, CallSuggestionService],
})
export class CommitmentsModule {}
