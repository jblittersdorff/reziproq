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
import { type ShareDecide, shareDecideSchema } from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { SharesService } from './shares.service.js';

/** SZ-01 (K8-c.2): Mappe „Anteile anpassen“, nur für den Käufer; entscheiden nur der Lead */
@Controller('mappe/anteile')
export class SharesController {
  constructor(@Inject(SharesService) private readonly shares: SharesService) {}

  @Get(':id')
  @Requires('warengruppen.sehen')
  folder(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) runId: string) {
    return this.shares.folder(auth, runId);
  }

  @Post(':id/token')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  token(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) runId: string) {
    return this.shares.token(auth, runId);
  }

  /** `share.decide` mit Token (T8-05) */
  @Post(':id/entscheiden')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  decide(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) runId: string,
    @Body(new ZodValidationPipe(shareDecideSchema)) body: ShareDecide,
  ) {
    return this.shares.decide(auth, runId, body);
  }
}
