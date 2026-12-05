import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { ImpactModule } from '../impact/impact.module.js';
import { OpportunitiesModule } from '../opportunities/opportunities.module.js';
import { DealFollowups } from './deal-followups.js';
import { DealsController } from './deals.controller.js';
import { DealsService } from './deals.service.js';
import { SupplierTemplatesService } from './supplier-templates.service.js';

/** DL-01 (K5-c): Deal zwischen beiden Seiten einer Akte */
@Module({
  // K5-d.6: Initiative aus dem Potenzial und Reife als Folge eines geltenden Deals
  // K5-g.4 (E-K5-31): Personen je Zusage über das Modell-Gateway
  imports: [AiGatewayModule, CustomersModule, ImpactModule, OpportunitiesModule],
  controllers: [DealsController],
  providers: [DealsService, DealFollowups, SupplierTemplatesService],
  exports: [DealsService],
})
export class DealsModule {}
