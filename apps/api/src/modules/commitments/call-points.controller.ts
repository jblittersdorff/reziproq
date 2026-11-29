import { Controller, Get, Inject, Param, ParseUUIDPipe } from '@nestjs/common';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { CallSuggestionService } from './call-suggestion.js';

/** K2-d.7b (E-K2-16, AK-01): Blatt „Gesprächspunkte“ über der Akte. Nur für Käufer */
@Controller('beziehungen')
export class CallPointsController {
  constructor(@Inject(CallSuggestionService) private readonly calls: CallSuggestionService) {}

  @Get(':id/gespraech/:commitmentId')
  @Requires('lieferanten.sehen')
  points(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commitmentId', ParseUUIDPipe) commitmentId: string,
  ) {
    return this.calls.points(auth, id, commitmentId);
  }
}
