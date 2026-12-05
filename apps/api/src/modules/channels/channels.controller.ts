import { Body, Controller, Get, Inject, Param, Put } from '@nestjs/common';
import {
  type ChannelKey,
  type ChannelMineUpdate,
  type ChannelPolicyUpdate,
  channelKeys,
  channelMineUpdateSchema,
  channelPolicyUpdateSchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { ChannelsService } from './channels.service.js';

const channelParam = new ZodValidationPipe(z.enum(channelKeys));

/** KA-01 (K7-a): Kanäle der Organisation und der Person; die Seite „Kanäle“ folgt mit K7-f */
@Controller('kanaele')
export class ChannelsController {
  constructor(@Inject(ChannelsService) private readonly channels: ChannelsService) {}

  @Get()
  @Requires('organisation.sehen')
  settings(@CurrentUser() auth: AuthContext) {
    return this.channels.settings(auth);
  }

  @Put(':kanal')
  @Requires('einstellungen.verwalten')
  updatePolicy(
    @CurrentUser() auth: AuthContext,
    @Param('kanal', channelParam) channel: ChannelKey,
    @Body(new ZodValidationPipe(channelPolicyUpdateSchema)) body: ChannelPolicyUpdate,
  ) {
    return this.channels.updatePolicy(auth, channel, body);
  }

  @Put(':kanal/ich')
  @Requires('organisation.sehen')
  updateMine(
    @CurrentUser() auth: AuthContext,
    @Param('kanal', channelParam) channel: ChannelKey,
    @Body(new ZodValidationPipe(channelMineUpdateSchema)) body: ChannelMineUpdate,
  ) {
    return this.channels.updateMine(auth, channel, body);
  }
}
