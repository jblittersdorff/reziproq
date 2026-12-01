import { Module } from '@nestjs/common';
import { MeetingsModule } from '../meetings/meetings.module.js';
import { DeckController, SupplierDeckController } from './deck.controller.js';
import { DeckService } from './deck.service.js';
import { DeckBuildWorker } from './deck-build.worker.js';

/** DK-01 (K3-d.3): Deck je Termin, gebaut nach der Frist der Beiträge */
@Module({
  imports: [MeetingsModule],
  controllers: [DeckController, SupplierDeckController],
  providers: [DeckService, DeckBuildWorker],
  exports: [DeckService],
})
export class DecksModule {}
