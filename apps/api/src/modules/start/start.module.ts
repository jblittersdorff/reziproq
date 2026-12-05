import { Module } from '@nestjs/common';
import { ActionsModule } from '../actions/actions.module.js';
import { AutonomyModule } from '../agents/autonomy.module.js';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { CommentsModule } from '../comments/comments.module.js';
import { CommitmentsModule } from '../commitments/commitments.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { DealsModule } from '../deals/deals.module.js';
import { FeedbackModule } from '../feedback/feedback.module.js';
import { ImpactModule } from '../impact/impact.module.js';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { InvitationsModule } from '../invitations/invitations.module.js';
import { JbpModule } from '../jbp/jbp.module.js';
import { MailsModule } from '../mails/mails.module.js';
import { MandatesModule } from '../mandates/mandates.module.js';
import { MaterialGroupsModule } from '../material-groups/material-groups.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { OverviewModule } from '../overview/overview.module.js';
import { PlaybookModule } from '../playbook/playbook.module.js';
import { PortfolioModule } from '../portfolio/portfolio.module.js';
import { RatingsModule } from '../ratings/ratings.module.js';
import { StrategiesModule } from '../strategies/strategies.module.js';
import { SupplierPlansModule } from '../supplier-plans/supplier-plans.module.js';
import { ValueModule } from '../value/value.module.js';
import { StartController } from './start.controller.js';
import { StartService } from './start.service.js';

@Module({
  imports: [
    RatingsModule,
    OverviewModule,
    PlaybookModule,
    SupplierPlansModule,
    CustomersModule,
    ActionsModule,
    AiGatewayModule,
    PortfolioModule,
    JbpModule,
    ImpactModule,
    CommentsModule,
    CommitmentsModule,
    FeedbackModule,
    // K2-f.4 (E-K2-48): „Einladung an <Person> senden“
    InvitationsModule,
    // K2-g.2 (E-K2-51): „Mandat für <Lieferant> bestätigen“
    MandatesModule,
    MaterialGroupsModule,
    IntegrationsModule,
    OrganizationsModule,
    // BL-01 Regel 6 (K2-d.5c): abgelehnte Bestätigungen beim Absender
    MailsModule,
    // WK-01 (K4-c.5): „Wirkung freigeben“ und Gründe an die verantwortliche Person
    ValueModule,
    // DL-01 (K5-d.3): „Deal <Lieferant> entscheiden“
    DealsModule,
    // AU-01 (K5-f.1): „Mehr Spielraum für …?“
    AutonomyModule,
    // WT-01 (K8-a.2): „Hypothese <Code> gefährdet“
    StrategiesModule,
  ],
  controllers: [StartController],
  providers: [StartService],
  exports: [StartService],
})
export class StartModule {}
