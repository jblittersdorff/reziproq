import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { HintsModule } from '../hints/hints.module.js';
import { JbpModule } from '../jbp/jbp.module.js';
import { PortfolioModule } from '../portfolio/portfolio.module.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { AkteService } from './akte.service.js';
import { CustomerAkteController } from './customer-akte.controller.js';
import { RelationshipsController } from './relationships.controller.js';
import { RelationshipsService } from './relationships.service.js';

/**
 * BZ-01 (K2-b): Seite Lieferanten mit den Linsen Liste und Segmente; AK-01 (K2-c): Akte; LP-01
 * (K5-b.1): dieselbe Akte beim Lieferanten unter /kunden/<id>
 */
@Module({
  imports: [PortfolioModule, HintsModule, JbpModule, SuppliersModule, CustomersModule],
  controllers: [RelationshipsController, CustomerAkteController],
  providers: [RelationshipsService, AkteService],
  exports: [AkteService],
})
export class RelationshipsModule {}
