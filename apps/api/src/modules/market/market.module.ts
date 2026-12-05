import { Module } from '@nestjs/common';
import { MarketSignalsController } from './market-signals.controller.js';
import { MarketSignalsService } from './market-signals.service.js';
import { MarketSignalsWorker } from './market-signals.worker.js';

/** MS-01 (K6-e): Marktsignale und ihre Abbildung auf Beziehungen */
@Module({
  controllers: [MarketSignalsController],
  providers: [MarketSignalsService, MarketSignalsWorker],
  exports: [MarketSignalsService],
})
export class MarketModule {}
