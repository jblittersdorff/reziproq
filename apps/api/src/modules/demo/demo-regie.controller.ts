import { Body, Controller, Get, HttpCode, Inject, Post, Put, Query, Res } from '@nestjs/common';
import {
  businessTimeHeader,
  type DemoLink,
  type DemoLinkRequest,
  type DemoMeetingEnded,
  type DemoModeRequest,
  type DemoMonthForward,
  type DemoRegie,
  type DemoScript,
  type DemoScriptKey,
  type DemoSignalRequest,
  type DemoSignalResult,
  type DemoSimulatorStep,
  type DemoStandLoaded,
  type DemoStandRequest,
  type DemoTimeRequest,
  demoLinkRequestSchema,
  demoModeRequestSchema,
  demoSignalRequestSchema,
  demoStandRequestSchema,
  demoTimeRequestSchema,
} from '@reziproq/shared';
import type { Response } from 'express';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { DemoRegieService } from './demo-regie.service.js';

/** Drehbuch im Zwei-Fenster-Modus aus der Adresse: `k8` ist die Verhandlung mit Saar */
const scriptOf = (drehbuch: string | undefined): DemoScriptKey =>
  drehbuch === 'k8' ? 'k8_verhandlung' : 'deal_rheintal';

/** DM-01 (K1-g.1): Demo-Regie, nur im Demo-Mandanten (sonst 404) */
@Controller('demo/regie')
export class DemoRegieController {
  constructor(@Inject(DemoRegieService) private readonly regie: DemoRegieService) {}

  @Get()
  @Requires('demo.regie')
  state(@CurrentUser() auth: AuthContext): Promise<DemoRegie> {
    return this.regie.state(auth);
  }

  @Post('zeit')
  @HttpCode(200)
  @Requires('demo.regie')
  async advance(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(demoTimeRequestSchema)) body: DemoTimeRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DemoRegie> {
    return withBusinessTime(response, await this.regie.advance(auth, body));
  }

  @Post('signal')
  @HttpCode(200)
  @Requires('demo.regie')
  signal(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(demoSignalRequestSchema)) body: DemoSignalRequest,
  ): Promise<DemoSignalResult> {
    return this.regie.signal(auth, body.key);
  }

  /**
   * SI-01 (K5-g.1): Simulator spielt Kim Kaiser, nächster Zug nach Drehbuch; `?nur=antwort` (K5-g.2,
   * Zwei Fenster): nur antworten, nie selbst vorschlagen
   */
  @Post('simulator')
  @HttpCode(200)
  @Requires('demo.regie')
  simulator(
    @CurrentUser() auth: AuthContext,
    @Query('nur') nur?: string,
    @Query('drehbuch') drehbuch?: string,
  ): Promise<DemoSimulatorStep> {
    return this.regie.simulatorStep(auth, {
      onlyRespond: nur === 'antwort',
      script: scriptOf(drehbuch),
    });
  }

  /**
   * SI-01 (K5-g.2): Stand des Drehbuchs „Deal Rheintal“ für Regie-Leiste und Prüfpunkte;
   * `?drehbuch=k8` die Verhandlung mit Saar im Drehbuch K8 (Schritt 6)
   */
  @Get('drehbuch')
  @Requires('demo.regie')
  script(
    @CurrentUser() auth: AuthContext,
    @Query('drehbuch') drehbuch?: string,
  ): Promise<DemoScript> {
    return this.regie.script(auth, scriptOf(drehbuch));
  }

  /** E-K2-18 (K2-d.7c): Link-Seite einer Person des Gegenübers im zweiten Fenster */
  @Post('link')
  @HttpCode(200)
  @Requires('demo.regie')
  link(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(demoLinkRequestSchema)) body: DemoLinkRequest,
  ): Promise<DemoLink> {
    return this.regie.openLink(auth, body.person);
  }

  @Put('modus')
  @Requires('demo.regie')
  mode(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(demoModeRequestSchema)) body: DemoModeRequest,
  ): Promise<DemoRegie> {
    return this.regie.mode(auth, body.mode);
  }

  /** DM-01 Drehbuch K3 Schritt 8 (K3-e.3): Termin beenden (Transkript) */
  @Post('termin-beenden')
  @HttpCode(200)
  @Requires('demo.regie')
  async endMeeting(
    @CurrentUser() auth: AuthContext,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DemoMeetingEnded> {
    const result = await this.regie.endMeeting(auth);
    response.setHeader(businessTimeHeader, result.demoNow);
    return result;
  }

  /** DM-01 Drehbuch K4 Schritt 4 (K4-f.4, E-K4-35): Monat vorspulen bis Mo 21.12., 07:30 */
  @Post('monat-vorspulen')
  @HttpCode(200)
  @Requires('demo.regie')
  async monthForward(
    @CurrentUser() auth: AuthContext,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DemoMonthForward> {
    const result = await this.regie.monthForward(auth);
    response.setHeader(businessTimeHeader, result.demoNow);
    return result;
  }

  /** DM-01 „Stand laden“ (K4-f.5, E-K4-36): K4 „21.12.“ */
  @Post('stand-laden')
  @HttpCode(200)
  @Requires('demo.regie')
  async loadStand(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(demoStandRequestSchema)) body: DemoStandRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DemoStandLoaded> {
    const result = await this.regie.loadStand(auth, body.stand);
    response.setHeader(businessTimeHeader, result.demoNow);
    return result;
  }

  @Post('zuruecksetzen')
  @HttpCode(200)
  @Requires('demo.regie')
  async reset(
    @CurrentUser() auth: AuthContext,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DemoRegie> {
    return withBusinessTime(response, await this.regie.reset(auth));
  }
}

/** Die Antwort nennt die neue Demo-Uhr, nicht die vom Beginn der Anfrage (K1-b.4, lib/clock.ts) */
function withBusinessTime(response: Response, state: DemoRegie): DemoRegie {
  response.setHeader(businessTimeHeader, state.demoNow);
  return state;
}
