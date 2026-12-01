import { Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { DeckView } from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { DeckService } from './deck.service.js';

/** DK-01 (K3-d.3): Deck zum Termin, nur im Käuferpfad */
@Controller('suppliers/:id/termine/:meetingId/deck')
export class DeckController {
  constructor(@Inject(DeckService) private readonly decks: DeckService) {}

  @Get()
  @Requires('termine.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<DeckView> {
    return this.decks.view(auth, id, meetingId);
  }

  /** Von Hand bauen; ein Entwurf wird ersetzt */
  @Post('bauen')
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  build(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<DeckView> {
    return this.decks.build(auth, id, meetingId);
  }
}
