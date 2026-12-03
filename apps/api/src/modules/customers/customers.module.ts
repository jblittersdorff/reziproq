import { Module } from '@nestjs/common';
import { AccountPlanController } from './account-plan.controller.js';
import { AccountPlanService } from './account-plan.service.js';
import { CustomerPrivateController } from './customer-private.controller.js';
import { CustomerPrivateService } from './customer-private.service.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';

@Module({
  controllers: [CustomersController, AccountPlanController, CustomerPrivateController],
  providers: [CustomersService, AccountPlanService, CustomerPrivateService],
  exports: [CustomersService],
})
export class CustomersModule {}
