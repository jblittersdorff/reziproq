import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { ImpactModule } from '../impact/impact.module.js';
import { ConfirmLinksController } from './confirm-links.controller.js';
import { ConfirmLinksService } from './confirm-links.service.js';

/** BL-01 (K2-d.5): Bestätigen per Link ohne Konto, mit Einmalcode und Passkey */
@Module({
  imports: [EmailModule, ImpactModule],
  controllers: [ConfirmLinksController],
  providers: [ConfirmLinksService],
})
export class ConfirmLinksModule {}
