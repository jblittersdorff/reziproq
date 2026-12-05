import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  type CertaintyDecision,
  certaintyDecisionSchema,
  type HypothesisUpdate,
  hypothesisUpdateSchema,
  type RoadmapRelease,
  roadmapPrepareSchema,
  roadmapReleaseSchema,
} from '@reziproq/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { HypothesesService } from './hypotheses.service.js';
import { RoadmapService } from './roadmap.service.js';
import { ShouldCostService } from './should-cost.service.js';

const codeSchema = z.string().regex(/^H\d{1,3}$/);
const familySchema = z.string().regex(/^[a-z0-9_-]{1,40}$/);

/** WT-01 (K8-a): Warengruppe nach der Freigabe und Hypothesen, nur für den Käufer (T8-14) */
@Controller('warengruppen')
export class HypothesesController {
  constructor(
    @Inject(HypothesesService) private readonly hypotheses: HypothesesService,
    @Inject(ShouldCostService) private readonly costs: ShouldCostService,
    @Inject(RoadmapService) private readonly roadmaps: RoadmapService,
  ) {}

  /** WZ-01 (K8-b.3): Roadmaps der Lieferanten der Warengruppe (Teil 2 der Strategie) */
  @Get(':id/roadmaps')
  @Requires('warengruppen.sehen')
  roadmapList(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) groupId: string) {
    return this.roadmaps.list(auth, groupId);
  }

  /** `roadmap.request` (Vorbereiten): Entwurf von Reziproq, nur intern */
  @Post(':id/roadmaps')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  roadmapPrepare(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Body(new ZodValidationPipe(roadmapPrepareSchema)) body: { relationshipId: string },
  ) {
    return this.roadmaps.prepare(auth, groupId, body.relationshipId);
  }

  @Post(':id/roadmaps/:requestId/token')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  roadmapToken(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.roadmaps.token(auth, groupId, requestId);
  }

  /** Freigeben mit Token: geteilt, Link an die Person (T8-16) */
  @Post(':id/roadmaps/:requestId/freigabe')
  @HttpCode(200)
  @Requires('warengruppenstrategie.bearbeiten')
  roadmapRelease(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body(new ZodValidationPipe(roadmapReleaseSchema)) body: RoadmapRelease,
  ) {
    return this.roadmaps.release(auth, groupId, requestId, body);
  }

  /** WZ-01 (K8-b.2): Abstand zu den Soll-Kosten je Familie, nur für den Käufer (T8-06) */
  @Get(':id/kosten')
  @Requires('warengruppen.sehen')
  cost(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) groupId: string) {
    return this.costs.category(auth, groupId);
  }

  /** WZ-01 (K8-b.2): Blatt „Soll-Kosten“ einer Familie */
  @Get(':id/soll-kosten/:familie')
  @Requires('warengruppen.sehen')
  shouldCost(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('familie', new ZodValidationPipe(familySchema)) family: string,
  ) {
    return this.costs.view(auth, groupId, family);
  }

  @Get(':id/steuerung')
  @Requires('warengruppen.sehen')
  steering(@CurrentUser() auth: AuthContext, @Param('id', ParseUUIDPipe) groupId: string) {
    return this.hypotheses.steering(auth, groupId);
  }

  @Get(':id/hypothesen/:code')
  @Requires('warengruppen.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('code', new ZodValidationPipe(codeSchema)) code: string,
  ) {
    return this.hypotheses.view(auth, groupId, code);
  }

  /** Anheben bestätigen oder verwerfen, nur die verantwortliche Person (T8-WT1) */
  @Post(':id/hypothesen/:code/sicherheit')
  @HttpCode(200)
  @Requires('warengruppen.sehen')
  decideRaise(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('code', new ZodValidationPipe(codeSchema)) code: string,
    @Body(new ZodValidationPipe(certaintyDecisionSchema)) body: CertaintyDecision,
  ) {
    return this.hypotheses.decideRaise(auth, groupId, code, body);
  }

  /** `hypothesis.update` (Mensch): ohne Annahme kein Speichern (T8-01) */
  @Put(':id/hypothesen/:code')
  @Requires('warengruppenstrategie.bearbeiten')
  update(
    @CurrentUser() auth: AuthContext,
    @Param('id', ParseUUIDPipe) groupId: string,
    @Param('code', new ZodValidationPipe(codeSchema)) code: string,
    @Body(new ZodValidationPipe(hypothesisUpdateSchema)) body: HypothesisUpdate,
  ) {
    return this.hypotheses.update(auth, groupId, code, body);
  }
}
