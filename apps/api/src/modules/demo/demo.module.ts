import { Module } from '@nestjs/common';
import { ActionsModule } from '../actions/actions.module.js';
import { AgentsModule } from '../agents/agents.module.js';
import { CommitmentsModule } from '../commitments/commitments.module.js';
import { DealsModule } from '../deals/deals.module.js';
import { DecksModule } from '../decks/decks.module.js';
import { FeedbackModule } from '../feedback/feedback.module.js';
import { HintsModule } from '../hints/hints.module.js';
import { ImpactModule } from '../impact/impact.module.js';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { InvitationsModule } from '../invitations/invitations.module.js';
import { MandatesModule } from '../mandates/mandates.module.js';
import { MarketModule } from '../market/market.module.js';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { OpportunitiesModule } from '../opportunities/opportunities.module.js';
import { ProtocolModule } from '../protocol/protocol.module.js';
import { RatingsModule } from '../ratings/ratings.module.js';
import { StrategiesModule } from '../strategies/strategies.module.js';
import { TodayModule } from '../today/today.module.js';
import { TranscriptsModule } from '../transcripts/transcripts.module.js';
import { ValueModule } from '../value/value.module.js';
import { DemoController } from './demo.controller.js';
import { DemoRegieController } from './demo-regie.controller.js';
import { DemoRegieService } from './demo-regie.service.js';
import { DemoSimulatorService } from './demo-simulator.service.js';

/**
 * DM-01: Demo-Mandant und Demo-Regie (K1-b, K1-g); Demo-Tokens kommen aus dem Auth-Modul. Die Regie
 * führt beim Vorrücken der Uhr die Läufe der anderen Module aus.
 */
@Module({
  imports: [
    // Demo-Folge K8 (E-K8-25): Zusagen aus dem JBP anlegen und als gehalten buchen wie in der Akte
    ActionsModule,
    AgentsModule,
    CommitmentsModule,
    HintsModule,
    // K4-f.4 (E-K4-35): „Monat vorspulen“ bestätigt Q3 über denselben Dienst wie der Link
    ImpactModule,
    IntegrationsModule,
    OpportunitiesModule,
    RatingsModule,
    FeedbackModule,
    InvitationsModule,
    MandatesModule,
    MarketModule,
    StrategiesModule,
    MeetingsModule,
    DecksModule,
    ProtocolModule,
    TranscriptsModule,
    TodayModule,
    // K4-f.1: Wertbericht entwerfen beim Vorrücken der Uhr
    ValueModule,
    // SI-01 (K5-g.1): der Simulator handelt über den Deal-Dienst
    DealsModule,
  ],
  controllers: [DemoController, DemoRegieController],
  providers: [DemoRegieService, DemoSimulatorService],
})
export class DemoModule {}
