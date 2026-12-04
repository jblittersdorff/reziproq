import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { FeedbackModule } from '../feedback/feedback.module.js';
import { InvitationsModule } from '../invitations/invitations.module.js';
import { RelationshipsModule } from '../relationships/relationships.module.js';
import { SupplierContributionsService } from './supplier-contributions.service.js';
import { SupplierInvitationsService } from './supplier-invitations.service.js';
import { SupplierTodayController } from './supplier-today.controller.js';
import { SupplierTodayService } from './supplier-today.service.js';

/** LP-01 (K5-b.3b): Heute beim Lieferanten aus den Akten seiner Kunden */
@Module({
  imports: [CustomersModule, RelationshipsModule, FeedbackModule, InvitationsModule],
  controllers: [SupplierTodayController],
  providers: [SupplierTodayService, SupplierContributionsService, SupplierInvitationsService],
})
export class SupplierTodayModule {}
