import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { CalendarModule } from '../calendar/calendar.module.js';
import { ChannelsModule } from '../channels/channels.module.js';
import { EmailModule } from '../email/email.module.js';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { MailChannelController } from './mail-channel.controller.js';
import { MailComposeService } from './mail-compose.service.js';
import { MailDraftsService } from './mail-drafts.service.js';
import {
  FiledMailsController,
  MailAddinController,
  MailComposeController,
  MailDraftsController,
} from './mails.controller.js';
import { MailsService } from './mails.service.js';

/** IN-04 Mails ablegen: Outlook-Add-in, Weiterleitung, Anhänge in der Dateiablage */
@Module({
  imports: [AiGatewayModule, CalendarModule, ChannelsModule, EmailModule, IntegrationsModule],
  controllers: [
    MailAddinController,
    FiledMailsController,
    MailDraftsController,
    MailComposeController,
    // KA-01 Mail (K7-b.2): Seitenbereich im Mailprogramm
    MailChannelController,
  ],
  providers: [MailsService, MailDraftsService, MailComposeService],
  exports: [MailsService, MailDraftsService],
})
export class MailsModule {}
