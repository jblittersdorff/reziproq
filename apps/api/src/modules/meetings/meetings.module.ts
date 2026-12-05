import { Module } from '@nestjs/common';
import { ActionsLiveSource } from '../actions/action-sources.js';
import { ActionsModule } from '../actions/actions.module.js';
import { AiDraftsModule } from '../ai-drafts/ai-drafts.module.js';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { ChannelsModule } from '../channels/channels.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { EmailModule } from '../email/email.module.js';
import { JbpModule } from '../jbp/jbp.module.js';
import {
  CommitmentsLiveSource,
  InitiativesLiveSource,
  ScorecardLiveSource,
} from '../jbp/jbp-sources.js';
import { PrintModule } from '../print/print.module.js';
import { AgendaReleaseService } from './agenda-release.js';
import { CalendarChannelController } from './calendar-channel.controller.js';
import { ContributionReminderWorker } from './contribution-reminder.worker.js';
import { ContributionReminderService } from './contribution-reminders.js';
import { ContributionRequestWriter } from './contribution-requests.js';
import { MEETING_LIVE_SOURCES } from './live-sections.js';
import { BriefSettingsController, MeetingBriefController } from './meeting-brief.controller.js';
import { MeetingBriefService } from './meeting-brief.service.js';
import { MeetingCaptureController } from './meeting-capture.controller.js';
import { MeetingCaptureService } from './meeting-capture.service.js';
import {
  BuyerMeetingsController,
  MeetingObjectController,
  SupplierMeetingsController,
} from './meetings.controller.js';
import { MeetingsService } from './meetings.service.js';
import { BuyerPreReadController, SupplierPreReadController } from './pre-read.controller.js';
import { PreReadDraftService } from './pre-read-draft.service.js';

@Module({
  imports: [
    AiDraftsModule,
    AiGatewayModule,
    ActionsModule,
    // KA-01 Kalender (K7-c): Abschnitt „Briefing von Reziproq“ über den Kanal Kalender
    ChannelsModule,
    EmailModule,
    CustomersModule,
    JbpModule,
    PrintModule,
  ],
  controllers: [
    CalendarChannelController,
    MeetingBriefController,
    MeetingCaptureController,
    BriefSettingsController,
    BuyerMeetingsController,
    MeetingObjectController,
    SupplierMeetingsController,
    BuyerPreReadController,
    SupplierPreReadController,
  ],
  // Live-Quellen melden sich hier an, sobald ihr Modul gebaut ist.
  providers: [
    MeetingsService,
    ContributionRequestWriter,
    // K3-c.4: an offene Beiträge zwei Tage vor der Frist erinnern
    ContributionReminderService,
    ContributionReminderWorker,
    AgendaReleaseService,
    PreReadDraftService,
    MeetingBriefService,
    MeetingCaptureService,
    {
      provide: MEETING_LIVE_SOURCES,
      useValue: [
        new ActionsLiveSource(),
        new CommitmentsLiveSource(),
        new InitiativesLiveSource(),
        new ScorecardLiveSource(),
      ],
    },
  ],
  exports: [
    MeetingsService,
    PreReadDraftService,
    MeetingBriefService,
    MeetingCaptureService,
    ContributionRequestWriter,
    ContributionReminderService,
  ],
})
export class MeetingsModule {}
