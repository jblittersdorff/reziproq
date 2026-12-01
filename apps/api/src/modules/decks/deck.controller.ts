import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  type DeckSharePreview,
  type DeckView,
  type RemoveDeckHits,
  removeDeckHitsSchema,
  type ShareDeck,
  type SupplierDeckView,
  shareDeckSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { DeckService } from './deck.service.js';

/** DK-01 (K3-d.3, K3-d.4): Deck zum Termin, nur im Käuferpfad */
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

  /** K3-d.4: Treffer der Prüfung aus den Folien entfernen */
  @Post('treffer/entfernen')
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  removeHits(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body(new ZodValidationPipe(removeDeckHitsSchema)) body: RemoveDeckHits,
  ): Promise<DeckView> {
    return this.decks.removeHits(auth, id, meetingId, body.keys);
  }

  /** Dialog „So teilen“ (E-K0-01): Token, Fassung und Prüfung */
  @Get('teilen')
  @Requires('termine.bearbeiten')
  sharePreview(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<DeckSharePreview> {
    return this.decks.sharePreview(auth, id, meetingId);
  }

  /** T3-09: ohne Token abgelehnt; offene Treffer verhindern das Teilen */
  @Post('teilen')
  @HttpCode(200)
  @Requires('termine.bearbeiten')
  share(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
    @Body(new ZodValidationPipe(shareDeckSchema)) body: ShareDeck,
  ): Promise<DeckView> {
    return this.decks.share(auth, id, meetingId, body);
  }
}

/** E-K3-25: die geteilte Fassung auf der Terminseite des Lieferanten, nur lesen */
@Controller('kunden/:id/termine/:meetingId/deck')
export class SupplierDeckController {
  constructor(@Inject(DeckService) private readonly decks: DeckService) {}

  @Get()
  @Requires('termine.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('meetingId', ParseUUIDPipe) meetingId: string,
  ): Promise<SupplierDeckView> {
    return this.decks.supplierView(auth, id, meetingId);
  }
}
