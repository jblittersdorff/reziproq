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
  type SourcingAward,
  type SourcingNoticeSend,
  type SourcingSend,
  sourcingAwardSchema,
  sourcingNoticeSendSchema,
  sourcingSendSchema,
} from '@reziproq/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { SourcingService } from './sourcing.service.js';

/** VG-01 (K8-d): Vergabe an der Warengruppe, nur für den Käufer */
@Controller('warengruppen/:id/vergaben')
export class SourcingController {
  constructor(@Inject(SourcingService) private readonly sourcing: SourcingService) {}

  @Get()
  @Requires('warengruppen.sehen')
  list(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) groupId: string) {
    return this.sourcing.list(auth, groupId);
  }

  @Get(':vid')
  @Requires('warengruppen.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
  ) {
    return this.sourcing.view(auth, groupId, eventId);
  }

  @Post(':vid/anfragen/token')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  inviteToken(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
  ) {
    return this.sourcing.ownerToken(auth, groupId, eventId, 'anfragen');
  }

  /** `sourcing.send_invites` mit Token (T8-07, T8-09) */
  @Post(':vid/anfragen')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  send(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
    @Body(new ZodValidationPipe(sourcingSendSchema)) body: SourcingSend,
  ) {
    return this.sourcing.sendInvites(auth, groupId, eventId, body);
  }

  @Post(':vid/mitteilungen/token')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  noticeToken(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
  ) {
    return this.sourcing.ownerToken(auth, groupId, eventId, 'mitteilungen');
  }

  /** E-K8-20: Zuschläge und Absagen je Akte, nur mit Token (T8-09) */
  @Post(':vid/mitteilungen')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  notices(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('vid', ParseUUIDPipe) eventId: string,
    @Body(new ZodValidationPipe(sourcingNoticeSendSchema)) body: SourcingNoticeSend,
  ) {
    return this.sourcing.sendNotices(auth, groupId, eventId, body.token);
  }
}

/** VG-01 (K8-d.3): Mappe „<Familie> vergeben“ für den Lead */
@Controller('mappe/vergabe')
export class SourcingFolderController {
  constructor(@Inject(SourcingService) private readonly sourcing: SourcingService) {}

  @Get(':id')
  @Requires('warengruppen.sehen')
  folder(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) eventId: string) {
    return this.sourcing.folder(auth, eventId);
  }

  @Post(':id/token')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  token(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) eventId: string) {
    return this.sourcing.leadToken(auth, eventId);
  }

  /** `sourcing.award` mit Token (E-K8-3, T8-12) */
  @Post(':id/vergeben')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  award(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) eventId: string,
    @Body(new ZodValidationPipe(sourcingAwardSchema)) body: SourcingAward,
  ) {
    return this.sourcing.award(auth, eventId, body);
  }
}
