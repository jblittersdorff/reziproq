import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { DealsController } from './deals.controller.js';
import { DealsService } from './deals.service.js';

/** DL-01 (K5-c): Deal zwischen beiden Seiten einer Akte */
@Module({
  imports: [CustomersModule],
  controllers: [DealsController],
  providers: [DealsService],
  exports: [DealsService],
})
export class DealsModule {}
