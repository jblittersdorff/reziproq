import { Module } from '@nestjs/common';
import { AutonomyController } from './autonomy.controller.js';
import { AutonomyService } from './autonomy.service.js';

/**
 * AU-01 (K5-f.1): verdiente Autonomie als eigenes kleines Modul, damit Heute (StartModule) die
 * Angebote als Fokus-Thema sammeln kann, ohne das ganze Agenten-Modul zu laden.
 */
@Module({
  controllers: [AutonomyController],
  providers: [AutonomyService],
  exports: [AutonomyService],
})
export class AutonomyModule {}
