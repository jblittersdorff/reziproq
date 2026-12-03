import { Controller, Get, Inject, Param, ParseUUIDPipe } from '@nestjs/common';
import type { AkteCounterpart, AkteShared, CustomerAkteHead } from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { AkteService } from './akte.service.js';

/**
 * LP-01 (K5-b.1): Akte eines Kunden auf der Seite des Lieferanten (`/kunden/<id>`), gespiegelt zur
 * Akte des Käufers. Nur für Lieferanten; ein Käufer bekommt 403. Nur für dich liefert der
 * CustomerPrivateController (Kundenwert, Notizen) und die eigene Sicht aus LIF-03.
 */
@Controller('kunden/:id')
export class CustomerAkteController {
  constructor(@Inject(AkteService) private readonly akte: AkteService) {}

  /** Kopf der Akte */
  @Get('kopf')
  @Requires('kunden.sehen')
  head(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomerAkteHead> {
    return this.akte.customerHead(auth, id);
  }

  /** Sicht Gemeinsam: dieselben Zahlen wie beim Kunden, links die eigene Seite */
  @Get('gemeinsam')
  @Requires('kunden.sehen')
  shared(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AkteShared> {
    return this.akte.shared(auth, id, 'supplier');
  }

  /** Sicht Von <Kunde>: was der Kunde aktiv geteilt hat */
  @Get('geteilt')
  @Requires('kunden.sehen')
  counterpart(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AkteCounterpart> {
    return this.akte.counterpart(auth, id, 'supplier');
  }
}
