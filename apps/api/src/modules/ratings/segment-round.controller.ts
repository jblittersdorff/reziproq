import { Controller, Get, Inject } from '@nestjs/common';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { SegmentRoundService } from './segment-round.js';

/** BZ-01 (K2-e.4, T2-I15, T2-I16): Karte der laufenden Bewertungsrunde, nur Käufer */
@Controller('beziehungen/segmente')
export class SegmentRoundController {
  constructor(@Inject(SegmentRoundService) private readonly rounds: SegmentRoundService) {}

  @Get('runde')
  @Requires('runden.sehen')
  view(@CurrentUser() auth: AuthContext) {
    return this.rounds.view(auth);
  }
}
