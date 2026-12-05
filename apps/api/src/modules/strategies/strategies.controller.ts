import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  type StrategyAnswer,
  type StrategyDecision,
  type StrategyRelease,
  strategyAnswerSchema,
  strategyDecisionSchema,
  strategyReleaseSchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { CategoriesService } from './categories.service.js';
import { StrategiesService } from './strategies.service.js';

const versionSchema = z.coerce.number().int().min(1).optional();

/** ST-01 (K6-a): Strategie einer Warengruppe in vier Teilen */
@Controller('warengruppen')
export class StrategiesController {
  constructor(
    @Inject(StrategiesService) private readonly strategies: StrategiesService,
    @Inject(CategoriesService) private readonly categories: CategoriesService,
  ) {}

  /** K6-f: eine Warengruppe nach Vorlage WG-Start */
  @Get(':id/ueberblick')
  @Requires('warengruppen.sehen')
  overview(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) groupId: string) {
    return this.categories.overview(auth, groupId);
  }

  @Get(':id/strategie/teile')
  @Requires('warengruppen.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Query('version', new ZodValidationPipe(versionSchema)) version: number | undefined,
  ) {
    return this.strategies.view(auth, groupId, version);
  }

  @Post(':id/strategie/aussagen/:itemId/entscheiden')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  decide(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body(new ZodValidationPipe(strategyDecisionSchema)) body: StrategyDecision,
  ) {
    return this.strategies.decide(auth, groupId, itemId, body);
  }

  @Post(':id/strategie/fragen/:questionId/antworten')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  answer(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body(new ZodValidationPipe(strategyAnswerSchema)) body: StrategyAnswer,
  ) {
    return this.strategies.answer(auth, groupId, questionId, body);
  }

  @Get(':id/strategie/bereitschaft')
  @Requires('warengruppen.sehen')
  readiness(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) groupId: string) {
    return this.strategies.readiness(auth, groupId);
  }

  @Post(':id/strategie/entwerfen')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  draft(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) groupId: string) {
    return this.strategies.draft(auth, groupId);
  }

  @Post(':id/strategie/fortschreiben')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  continueDraft(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) groupId: string) {
    return this.strategies.continueDraft(auth, groupId);
  }

  @Post(':id/strategie/teile/:partId/bestaetigen')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  confirm(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('partId', ParseUUIDPipe) partId: string,
  ) {
    return this.strategies.confirm(auth, groupId, partId);
  }
}

/** K6-f: Warengruppen nach Vorlage WG-Uebersicht (eigener Pfad, damit `/warengruppen/:id` frei bleibt) */
@Controller('warengruppen-stand')
export class CategoryBoardController {
  constructor(@Inject(CategoriesService) private readonly categories: CategoriesService) {}

  @Get()
  @Requires('warengruppen.sehen')
  board(@CurrentUser() auth: AuthContext) {
    return this.categories.board(auth);
  }
}

/** K6-c.2: Mappe „Strategie freigeben“ je Version (Vorlage K6-Freigabe) */
@Controller('mappe/strategie')
export class StrategyFolderController {
  constructor(@Inject(StrategiesService) private readonly strategies: StrategiesService) {}

  @Get(':versionId')
  @Requires('warengruppen.sehen')
  folder(@CurrentUser() auth: AuthContext, @Param('versionId', ParseUUIDPipe) versionId: string) {
    return this.strategies.folder(auth, versionId);
  }

  @Post(':versionId/token')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  token(@CurrentUser() auth: AuthContext, @Param('versionId', ParseUUIDPipe) versionId: string) {
    return this.strategies.folderToken(auth, versionId);
  }

  @Post(':versionId/beschluss')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  release(
    @CurrentUser() auth: AuthContext,
    @Param('versionId', ParseUUIDPipe) versionId: string,
    @Body(new ZodValidationPipe(strategyReleaseSchema)) body: StrategyRelease,
  ) {
    return this.strategies.release(auth, versionId, body);
  }
}
