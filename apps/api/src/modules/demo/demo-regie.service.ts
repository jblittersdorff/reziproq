import { randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  copperNovember,
  copperSourceName,
  currentTime,
  hollmann,
  hollmannMonthClose,
  hollmannPcbPriceInitiative,
  hollmannPeople,
  hollmannSuppliers,
  jbpCapturedPoints,
  jbpTranscript,
  schema,
  sql,
  supplierPeople,
} from '@reziproq/db';
import {
  type AiMode,
  type DemoLink,
  type DemoMonthForward,
  type DemoOpenLink,
  type DemoRegie,
  type DemoRun,
  type DemoRunKey,
  type DemoScript,
  type DemoScriptKey,
  type DemoSignalKey,
  type DemoSignalResult,
  type DemoSimulatorStep,
  type DemoStandKey,
  type DemoStandLoaded,
  type DemoTimeRequest,
  demoLinkSchema,
  demoMarks,
  demoMonthForwardEnd,
  demoMonthForwardSchema,
  demoRegieSchema,
  demoScriptSchema,
  demoSignalResultSchema,
  demoStandLoadedSchema,
} from '@reziproq/shared';
import { AccountStore, TenantDatabase } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { ActionsService } from '../actions/actions.service.js';
import { MeetingBriefWorker } from '../agents/meeting-brief.worker.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { CommitmentFollowupService } from '../commitments/commitment-followup.service.js';
import { hashLinkSecret } from '../confirm-links/confirm-links.service.js';
import { DeckService } from '../decks/deck.service.js';
import { FeedbackPrepareService } from '../feedback/feedback-prepare.js';
import { HintsWorker } from '../hints/hints.worker.js';
import { ValidationService } from '../impact/validation.service.js';
import type { ProviderItem } from '../integrations/fake-provider.js';
import { ItemHandlers } from '../integrations/item-handlers.js';
import { InvitationDraftsService } from '../invitations/invitation-drafts.js';
import { MandateDeriveService } from '../mandates/mandate-derive.js';
import { MandatesService } from '../mandates/mandates.service.js';
import { MarketSignalsService } from '../market/market-signals.service.js';
import { ContributionReminderService } from '../meetings/contribution-reminders.js';
import { OpportunitiesWorker } from '../opportunities/opportunities.worker.js';
import { PotentialInitiativeService } from '../opportunities/potential-initiative.service.js';
import { ProtocolService } from '../protocol/protocol.service.js';
import { RatingPrefillService } from '../ratings/rating-prefill-run.js';
import { HypothesisCheckService } from '../strategies/hypothesis-check.service.js';
import { NegotiationService } from '../strategies/negotiation.service.js';
import { acceptCascadeDraft } from '../strategies/share-cascade.js';
import { SharesService } from '../strategies/shares.service.js';
import { ShouldCostService } from '../strategies/should-cost.service.js';
import { SourcingService } from '../strategies/sourcing.service.js';
import { StrategiesService } from '../strategies/strategies.service.js';
import { berlinTime } from '../today/berlin.js';
import { TriageWorker } from '../today/triage.worker.js';
import { TranscriptsService } from '../transcripts/transcripts.service.js';
import { ValueFolderService } from '../value/value-folder.service.js';
import { ValueReportService } from '../value/value-report.service.js';
import { seedAutonomyQuota } from './demo-autonomy.js';
import { dueRuns, nextMorningRun } from './demo-clock.js';
import {
  type CallOffSignal,
  callOffItem,
  demoSignals,
  forwardedItem,
  type SupplierConfirmSignal,
  saarConfirmSignal,
} from './demo-signals.js';
import { DemoSimulatorService } from './demo-simulator.service.js';

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });

interface Session {
  userId: string;
  organizationId: string;
}

/**
 * DM-01 (K1-g.1): Demo-Regie. Die Uhr rückt nur vorwärts und führt unterwegs die fälligen Läufe für
 * alle Organisationen der Demo aus, jeden zu seiner Zeit und in zeitlicher Reihenfolge (T1-DM5).
 * Zurücksetzen lädt den Stand „start“ aus dem Seed (T1-DM3). Jede Aktion steht im Protokoll
 * demo_event. Außerhalb des Demo-Mandanten gibt es die Regie nicht (404, T1-DM2).
 */
/**
 * Organisation der Person am Link: beim Lieferanten für Zusagen und Beiträge, die eigene für
 * „Wirkung bestätigen“ (K4-c.5, E-K4-12)
 */
const personOrg = sql`(case when l.purpose = 'value_confirmation' then l.org_id
  else r.supplier_org_id end)`;

@Injectable()
export class DemoRegieService {
  private readonly logger = new Logger(DemoRegieService.name);

  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(AccountStore) private readonly accounts: AccountStore,
    @Inject(TriageWorker) private readonly triage: TriageWorker,
    @Inject(CommitmentFollowupService) private readonly followup: CommitmentFollowupService,
    @Inject(HintsWorker) private readonly hints: HintsWorker,
    @Inject(MeetingBriefWorker) private readonly brief: MeetingBriefWorker,
    @Inject(OpportunitiesWorker) private readonly opportunities: OpportunitiesWorker,
    @Inject(ItemHandlers) private readonly handlers: ItemHandlers,
    @Inject(RatingPrefillService) private readonly prefill: RatingPrefillService,
    @Inject(FeedbackPrepareService) private readonly feedbackPrepare: FeedbackPrepareService,
    @Inject(InvitationDraftsService) private readonly invitationDrafts: InvitationDraftsService,
    @Inject(MandateDeriveService) private readonly mandateDerive: MandateDeriveService,
    @Inject(ContributionReminderService)
    private readonly contributionReminders: ContributionReminderService,
    @Inject(DeckService) private readonly decks: DeckService,
    @Inject(ProtocolService) private readonly protocol: ProtocolService,
    @Inject(TranscriptsService) private readonly transcripts: TranscriptsService,
    @Inject(ValueReportService) private readonly valueReports: ValueReportService,
    @Inject(ValidationService) private readonly validations: ValidationService,
    @Inject(ValueFolderService) private readonly valueFolders: ValueFolderService,
    @Inject(PotentialInitiativeService)
    private readonly potentialInitiatives: PotentialInitiativeService,
    @Inject(DemoSimulatorService) private readonly simulator: DemoSimulatorService,
    @Inject(MandatesService) private readonly mandates: MandatesService,
    @Inject(MarketSignalsService) private readonly market: MarketSignalsService,
    @Inject(StrategiesService) private readonly strategies: StrategiesService,
    @Inject(HypothesisCheckService) private readonly hypothesisCheck: HypothesisCheckService,
    @Inject(SourcingService) private readonly sourcing: SourcingService,
    @Inject(NegotiationService) private readonly negotiation: NegotiationService,
    @Inject(SharesService) private readonly shares: SharesService,
    @Inject(ShouldCostService) private readonly shouldCost: ShouldCostService,
    @Inject(ActionsService) private readonly actions: ActionsService,
  ) {}

  /**
   * SI-01 (K5-g.2): Stand des Drehbuchs „Deal Rheintal“ aus dem, was in der Mitte steht. Schritt 1
   * beginnt am Do 10.12., 07:30 (Demo-Uhr); 2 und 3 mit dem Vorschlag (die Mandat-Prüfung läuft beim
   * Eintreffen), 4 mit der Antwort von Hollmann, 5 wenn der Deal gilt, 6 mit den Zusagen daraus.
   */
  async script(auth: AuthContext, key: DemoScriptKey = 'deal_rheintal'): Promise<DemoScript> {
    const session = await this.session(auth);
    const demoNow = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    if (key === 'k8_verhandlung') return this.negotiationScript(session, demoNow);
    const state = await this.simulator.dealState();
    const started = demoNow.getTime() >= Date.parse('2026-12-10T06:30:00.000Z');
    const proposed = state.dealId !== null;
    const done = [
      started || proposed,
      proposed,
      proposed,
      proposed && state.status !== 'vorgeschlagen',
      state.status === 'gilt',
      state.followups > 0,
    ];
    const current = done.findIndex((entry) => !entry) + 1 || 6;
    return demoScriptSchema.parse({
      script: 'deal_rheintal',
      steps: done.map((entry, index) => ({ step: index + 1, done: entry })),
      current,
      dealId: state.dealId,
      status: state.status,
      demoNow: demoNow.toISOString(),
      panes: {
        buyer: { person: hollmannPeople.janLuka.id, path: '/heute' },
        supplier: { person: supplierPeople.kimKaiser.id, path: '/heute' },
      },
    });
  }

  /**
   * DM-01 Drehbuch K8 Schritt 6 (Zwei Fenster, SI-01 ab Kapitel 8): Verhandlung mit Saar. Links Jonas
   * Feld in der Vergabe, rechts Lena Schuster in der Anfrage von Saar. Schritte: Angebot von Saar da,
   * Rahmen frei (nur bei Hollmann sichtbar), Runden der Agenten, Saar hat bestätigt.
   */
  private async negotiationScript(session: Session, demoNow: Date): Promise<DemoScript> {
    const saar = hollmannSuppliers.find((entry) => entry.key === 'saar')?.relationshipId;
    if (!saar) throw new ConflictException({ statusCode: 409, code: 'nur_hollmann' });
    const group = hollmann.leiterplatten.id;
    const jonasFeld = await this.personAuth(hollmannPeople.jonasFeld.id);
    const lena = await this.personAuth(supplierPeople.lenaSchuster.id);
    const event = (await this.sourcing.list(jonasFeld, group)).events[0];
    const [frame] = await this.tenant.run(
      session,
      async (tx) =>
        (
          await tx.execute<{ status: string }>(sql`
            select status from negotiation_frame where relationship_id = ${saar}
            order by created_at desc limit 1`)
        ).rows,
      { readOnly: true },
    );
    const listed = (await this.negotiation.inquiries(lena, saar)).inquiries.find(
      (entry) => entry.title === saarConfirmSignal.title,
    );
    const inquiry = listed ? await this.negotiation.inquiry(lena, saar, listed.inviteId) : null;
    const done = [
      (inquiry?.offers.length ?? 0) > 0,
      frame?.status === 'freigegeben',
      (inquiry?.rounds.length ?? 0) > 0,
      inquiry?.offers.some((offer) => offer.confirmed) ?? false,
    ];
    const current = done.findIndex((entry) => !entry) + 1 || done.length;
    return demoScriptSchema.parse({
      script: 'k8_verhandlung',
      steps: done.map((entry, index) => ({ step: index + 1, done: entry })),
      current,
      dealId: null,
      status: null,
      demoNow: demoNow.toISOString(),
      panes: {
        buyer: {
          person: hollmannPeople.jonasFeld.id,
          path: event ? `/warengruppen/${group}/vergaben/${event.id}` : `/warengruppen/${group}`,
        },
        supplier: { person: supplierPeople.lenaSchuster.id, path: listed?.href ?? '/heute' },
      },
    });
  }

  /**
   * SI-01 (K5-g.1): „Simulator spielt Kim Kaiser“, nächster Zug nach Drehbuch. Nur im
   * Demo-Mandanten; protokolliert mit Drehbuch, Schritt und Handelndem (Simulator).
   */
  async simulatorStep(
    auth: AuthContext,
    options: { onlyRespond?: boolean; script?: DemoScriptKey } = {},
  ): Promise<DemoSimulatorStep> {
    const session = await this.session(auth);
    const demoNow = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    // DM-01 Drehbuch K8 Schritt 6: der Simulator spielt Lena Schuster und bestätigt, sobald es
    // etwas zu bestätigen gibt; protokolliert wird nur ein Zug
    if (options.script === 'k8_verhandlung') {
      const confirmed = await this.supplierConfirms(saarConfirmSignal);
      if (confirmed) {
        await this.log(
          session,
          'simulator.bestaetigung',
          { script: 'k8_verhandlung', step: 4, actor: 'simulator' },
          demoNow,
        );
      }
      return { action: confirmed ? 'bestaetigung' : null, dealId: null, status: null };
    }
    const step = await this.simulator.next(options);
    if (step.action) {
      await this.log(
        session,
        `simulator.${step.action}`,
        {
          script: 'deal_rheintal',
          step: step.action === 'vorschlag' ? 2 : 5,
          actor: 'simulator',
          ...step,
        },
        demoNow,
      );
    }
    return step;
  }

  async state(auth: AuthContext, runs: DemoRun[] = []): Promise<DemoRegie> {
    const session = await this.session(auth);
    const [row] = await this.tenant.run(
      session,
      async (tx) =>
        (
          await tx.execute<{ demo_now: string | Date | null; ai_mode: AiMode }>(
            sql`select demo_now, ai_mode from organization where id = ${session.organizationId}`,
          )
        ).rows,
      { readOnly: true },
    );
    const demoNow = row?.demo_now ? new Date(row.demo_now) : currentTime();
    return demoRegieSchema.parse({
      demoNow: demoNow.toISOString(),
      mode: row?.ai_mode ?? 'live',
      runs,
      links: await this.openLinks(session, demoNow),
    });
  }

  /**
   * K3-f.2 (E-K3-37): offene Links von Personen des Gegenübers, je Person der neueste. Nur Personen,
   * die es als Demo-Person gibt; die Regie öffnet sie mit `openLink`. K4-c.5 (E-K4-12): Den Link
   * „Wirkung bestätigen“ hat das Controlling der eigenen Seite; die Person gehört dann zur eigenen
   * Organisation.
   */
  private async openLinks(session: Session, now: Date): Promise<DemoOpenLink[]> {
    const rows = await this.tenant.run(
      session,
      async (tx) =>
        (
          await tx.execute<{
            name: string;
            person_org_id: string;
            count: number;
            purpose: DemoOpenLink['purpose'];
          }>(sql`
            select distinct on (lower(l.name), person_org_id)
              l.name, ${personOrg} as person_org_id, cardinality(l.object_ids)::int as count,
              l.purpose
            from confirm_link l
            join relationship r on r.id = l.relationship_id
            where l.org_id = ${session.organizationId}
              and l.used_at is null and l.expires_at > ${now.toISOString()}::timestamptz
            order by lower(l.name), person_org_id, l.created_at desc`)
        ).rows,
      { readOnly: true },
    );
    if (rows.length === 0) return [];
    const persons = await this.accounts.demoPersons();
    return rows.flatMap((row) => {
      const person = persons.find(
        (entry) =>
          entry.orgId === row.person_org_id && entry.name.toLowerCase() === row.name.toLowerCase(),
      );
      return person
        ? [{ person: person.id, name: row.name, count: row.count, purpose: row.purpose }]
        : [];
    });
  }

  /**
   * Neuer Tag (06:00-Lauf), eine Stunde weiter, auf ein Datum springen (07:30 in Berlin) oder auf eine
   * Sprungmarke des Drehbuchs (K3-f.1)
   */
  async advance(auth: AuthContext, request: DemoTimeRequest): Promise<DemoRegie> {
    const session = await this.session(auth);
    const from = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    const mark =
      request.aktion === 'marke' ? demoMarks.find((entry) => entry.key === request.marke) : null;
    const to =
      request.aktion === 'stunde'
        ? new Date(from.getTime() + 3_600_000)
        : request.aktion === 'neuer_tag'
          ? nextMorningRun(from)
          : request.aktion === 'datum'
            ? berlinTime(request.datum, 7, 30)
            : mark
              ? new Date(mark.at)
              : from;
    if (to <= from) throw new BadRequestException({ statusCode: 400, code: 'nur_vorwaerts' });
    const done = await this.advanceTo(session, from, to);
    await this.log(
      session,
      `zeit.${request.aktion}`,
      { von: from.toISOString(), bis: to.toISOString(), laeufe: done },
      to,
    );
    return this.state(auth, done);
  }

  /** Uhr vorrücken und die fälligen Läufe aller Organisationen der Demo in Folge ausführen */
  private async advanceTo(session: Session, from: Date, to: Date): Promise<DemoRun[]> {
    const orgs = await this.tenant.run(
      session,
      async (tx) =>
        (await tx.execute<{ id: string }>(sql`select app_demo_orgs() as id`)).rows.map(
          (row) => row.id,
        ),
      { readOnly: true },
    );
    const runs = dueRuns(from, to);
    for (const run of runs) {
      await this.setClock(session, run.at);
      await this.execute(run.key, orgs, run.at);
    }
    await this.setClock(session, to);
    return runs.map((run) => ({ key: run.key, at: run.at.toISOString() }));
  }

  /**
   * DM-01 Drehbuch K3 Schritt 8 (K3-e.3, E-K3-32): „Termin beenden (Transkript)“ für den JBP mit
   * Rheintal. Spielt ein, was im Termin noch festgehalten wurde, beendet den Termin um 11:51 auf
   * demselben Weg wie die Moderatoransicht, rückt die Uhr auf 12:05 und gibt das Transkript wie aus
   * Teams hinein. Abgerufen wird nur mit Betriebsvereinbarung und Zustimmung aller (T3-PR1).
   */
  async endMeeting(auth: AuthContext): Promise<DemoRegie & { transcriptBlocked: string | null }> {
    const session = await this.session(auth);
    const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
    if (session.organizationId !== hollmann.org.id || !rheintal) {
      throw new ConflictException({ statusCode: 409, code: 'nur_hollmann' });
    }
    const day = '2026-12-04';
    const start = berlinTime(day, 10, 2);
    const end = berlinTime(day, 11, 51);
    const after = berlinTime(day, 12, 5);
    const from = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    if (from < start) throw new ConflictException({ statusCode: 409, code: 'termin_noch_nicht' });
    const meetingId = hollmann.jbpMeeting.id;
    const relationshipId = rheintal.relationshipId;
    await this.protocol.importCaptured(auth, relationshipId, meetingId, day, jbpCapturedPoints);
    await this.protocol.end(auth, relationshipId, meetingId, { from: start, until: end });
    const runs = from < after ? await this.advanceTo(session, from, after) : [];
    // Das Transkript kommt nach dem Ende: auf der vorgerückten Uhr, nicht auf der vom Beginn der Anfrage
    const blocked = await inOrgClock(this.accounts, session.organizationId, () =>
      this.transcripts.receive(auth, relationshipId, meetingId, jbpTranscript()),
    );
    const demoNow = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    await this.log(session, 'termin_beenden', { termin: meetingId, transkript: blocked }, demoNow);
    return { ...(await this.state(auth, runs)), transcriptBlocked: blocked };
  }

  /**
   * DM-01 Drehbuch K4 Schritt 4 (K4-f.4, E-K4-35): „Monat vorspulen“ bis Mo 21.12., 07:30. Die Uhr
   * rückt in Abschnitten vor und führt unterwegs alle Läufe aus (Wertbericht November am Mo 07.12.).
   * Unterwegs, je zu seiner Zeit und über dieselben Wege wie im Betrieb (T1-DM4): Monatsabschluss
   * Oktober und November aus dem ERP (Di 01.12.), das Controlling bestätigt Q3 von „Preis
   * Leiterplatten“, wenn die Mappe freigegeben ist (Mi 02.12.), zwei Eilabrufe Rheintal (Do 03.12.,
   * Di 15.12.). Nach dem 21.12. gibt es den Knopf nicht mehr.
   */
  async monthForward(auth: AuthContext): Promise<DemoMonthForward> {
    const session = await this.session(auth);
    const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
    if (session.organizationId !== hollmann.org.id || !rheintal) {
      throw new ConflictException({ statusCode: 409, code: 'nur_hollmann' });
    }
    const end = new Date(demoMonthForwardEnd);
    const start = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    if (start >= end) throw new ConflictException({ statusCode: 409, code: 'schon_vorgespult' });
    const summary: DemoMonthForward['monthForward'] = {
      closedMonths: [],
      rushOrders: 0,
      controlling: 'nicht_freigegeben',
    };
    const callOff = async (reference: string, leadDays: number) => {
      const signal: CallOffSignal = {
        kind: 'erp_call_off',
        supplier: 'rheintal',
        reference,
        leadDays,
      };
      const now = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
      const item = callOffItem(
        signal,
        rheintal.relationshipId,
        now,
        `demo-eilabruf-${randomUUID()}`,
      );
      if ((await this.erp(session, item)).status === 'applied') summary.rushOrders += 1;
    };
    const steps: { at: Date; run: () => Promise<void> }[] = [
      {
        at: berlinTime('2026-12-01', 5, 30),
        run: async () => {
          for (const close of hollmannMonthClose) {
            const outcome = await this.erp(session, {
              externalId: `demo-abschluss-${close.month}-${randomUUID()}`,
              kind: 'erp_month_close',
              relationshipId: null,
              text: `Monatsabschluss ${close.month}`,
              data: close,
            });
            if (outcome.status === 'applied') summary.closedMonths.push(close.month);
          }
        },
      },
      {
        at: berlinTime('2026-12-02', 10, 0),
        run: async () => {
          summary.controlling = await this.confirmPcbQ3(session);
        },
      },
      { at: berlinTime('2026-12-03', 9, 0), run: () => callOff('Baureihe X', 5) },
      { at: berlinTime('2026-12-15', 9, 0), run: () => callOff('Baureihe Y', 3) },
    ];
    const runs: DemoRun[] = [];
    let now = start;
    for (const step of steps) {
      // Liegt ein Schritt schon hinter der Uhr, geschieht er sofort
      if (step.at > now) {
        runs.push(...(await this.advanceTo(session, now, step.at)));
        now = step.at;
      }
      await step.run();
    }
    runs.push(...(await this.advanceTo(session, now, end)));
    await this.log(
      session,
      'zeit.monat_vorspulen',
      { von: start.toISOString(), bis: end.toISOString(), ...summary },
      end,
    );
    return demoMonthForwardSchema.parse({
      ...(await this.state(auth, runs)),
      monthForward: summary,
    });
  }

  /** Ein Element aus dem ERP über die Anbindung, wie ein Import (T1-DM4) */
  private async erp(session: Session, item: ProviderItem) {
    const handler = this.handlers.get(item.kind);
    if (!handler) return { status: 'failed' as const };
    const outcome = await handler(
      {
        orgId: session.organizationId,
        connectionId: 'demo-regie',
        connectorKey: 'demo',
        scope: 'org',
        userId: null,
        settings: {},
        actor: null,
      },
      item,
    );
    if (outcome.status !== 'applied') {
      this.logger.warn(`Demo ERP ${item.kind}: ${outcome.status} ${outcome.reason ?? ''}`);
    }
    return outcome;
  }

  /**
   * Das Controlling (Link „Wirkung bestätigen“ an Nina Graf) bestätigt Q3 von „Preis Leiterplatten“
   * über denselben Dienst wie der Link (K4-c.4), nicht als realisiert; danach ist der Link genutzt.
   * Ohne Freigabe in Schritt 2 gibt es keine Anfrage: Dann bleibt die Mappe offen.
   */
  private async confirmPcbQ3(
    session: Session,
  ): Promise<DemoMonthForward['monthForward']['controlling']> {
    const [row] = await this.tenant.run(
      session,
      async (tx) =>
        (
          await tx.execute<{
            validation_id: string;
            status: string;
            link_id: string | null;
            name: string | null;
          }>(sql`
            select v.id as validation_id, v.status, l.id as link_id, l.name
            from initiative_validation v
            left join confirm_link l on l.purpose = 'value_confirmation'
              and l.object_ids[1] = v.id and l.used_at is null
            where v.initiative_id = ${hollmannPcbPriceInitiative}
              -- Q3: die Freigabe nennt die Monate Juli bis September (Monatserste)
              and v.period_from = '2026-07-01'
            order by v.requested_at desc
            limit 1`)
        ).rows,
      { readOnly: true },
    );
    if (!row || row.status === 'rejected') return 'nicht_freigegeben';
    if (row.status === 'approved') return 'schon_bestaetigt';
    await this.validations.decideByLink(
      session.organizationId,
      {
        userId: row.link_id ? `link:${row.link_id}` : 'system:controlling',
        name: row.name ?? 'Controlling',
      },
      row.validation_id,
      { decision: 'approved', comment: null, realized: false },
    );
    if (row.link_id) {
      await this.tenant.run(session, (tx) =>
        tx.execute(sql`update confirm_link set used_at = app_now(), result = 'confirmed'
          where id = ${row.link_id}`),
      );
    }
    return 'bestaetigt';
  }

  /**
   * DM-01 „Stand laden“ (K4-f.5, E-K4-36): K4 „21.12.“. Ist der Schnappschuss gültig (aus dem heutigen
   * Stand „start“), wird er eingespielt. Sonst entsteht er aus genau den Schritten des Drehbuchs:
   * zurücksetzen, Jan-Luka gibt die Mappe Q3 frei (Schritt 2) und legt „Prognose gegen Preis“ als
   * Initiative an (Schritt 3), beides über dieselben Dienste wie die Oberfläche, dann „Monat
   * vorspulen“ (Schritt 4); danach wird er gespeichert.
   */
  async loadStand(auth: AuthContext, key: DemoStandKey): Promise<DemoStandLoaded> {
    const session = await this.session(auth);
    if (session.organizationId !== hollmann.org.id) {
      throw new ConflictException({ statusCode: 409, code: 'nur_hollmann' });
    }
    const [valid] = await this.tenant.run(
      session,
      async (tx) =>
        (await tx.execute<{ ok: boolean }>(sql`select app_demo_stand_gueltig(${key}) as ok`)).rows,
      { readOnly: true },
    );
    const built = !valid?.ok;
    if (built) {
      await this.reset(auth);
      if (key === 'k5_vor5') {
        await this.k5Steps(session);
      } else if (key === 'k6_freigabe') {
        await this.k6Steps(auth, session);
      } else if (key === 'k8_runde2') {
        // K8-g: auf dem Stand „nach Freigabe“ das Drehbuch K8 bis nach Runde 2
        await this.k6Steps(auth, session);
        await this.k8Steps(auth, session);
      } else {
        await this.k4Steps(session);
        await this.monthForward(auth);
      }
      await this.tenant.run(session, (tx) =>
        tx.execute(sql`select app_demo_stand_speichern(${key})`),
      );
    } else {
      await this.restore(session, key);
    }
    const demoNow = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    await this.log(session, 'stand_laden', { stand: key, erzeugt: built }, demoNow);
    return demoStandLoadedSchema.parse({ ...(await this.state(auth)), stand: { key, built } });
  }

  /**
   * SI-01 (K5-g.4, T5-SI3): Drehbuch „Deal Rheintal“ bis vor Schritt 5, über dieselben Dienste wie
   * die Oberfläche: Jan-Luka bestätigt das Mandat Rheintal (wie nach Drehbuch K2), die Uhr rückt mit
   * allen Läufen auf Do 10.12., 08:40, dann schlägt Rheintal vor (Simulator als Kim Kaiser, Spanne
   * geteilt). Danach antwortet Hollmann im Drehbuch selbst.
   */
  private async k5Steps(session: Session) {
    const janLuka = await this.personAuth(hollmannPeople.janLuka.id);
    const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId;
    if (!rheintal) throw new ConflictException({ statusCode: 409, code: 'nur_hollmann' });
    const mandate = await this.mandates.view(janLuka, rheintal);
    if (!mandate.current && mandate.draft) {
      const { confirm } = await this.mandates.token(janLuka, rheintal, mandate.draft.id);
      await this.mandates.confirm(janLuka, rheintal, {
        versionId: mandate.draft.id,
        token: confirm,
      });
    }
    const from = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    const to = berlinTime('2026-12-10', 8, 40);
    if (to > from) await this.advanceTo(session, from, to);
    await this.simulator.next();
  }

  /**
   * DM-01 Drehbuch K6 bis nach Schritt 4 (K6-e.3): Das Mandat Rheintal gilt (wie nach Drehbuch K2).
   * Regie „Kupferpreis +8 %“, Jan-Luka übernimmt die Vorschläge des Signals und die zwei Hebel in
   * Teil 3; Jonas Feld bestätigt die Teile 3 und 4; die Uhr rückt mit allen Läufen auf Mi 09.12.,
   * 11:40, unterwegs nach dem JBP die Zusagen von Rheintal (E-K8-25); Sara Ost hält die Freigabe
   * fest, mit Token. Danach liegen die Mandat-Vorschläge bereit.
   */
  private async k6Steps(auth: AuthContext, session: Session) {
    const janLuka = await this.personAuth(hollmannPeople.janLuka.id);
    const jonasFeld = await this.personAuth(hollmannPeople.jonasFeld.id);
    const saraOst = await this.personAuth(hollmannPeople.saraOst.id);
    const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId;
    const group = hollmann.leiterplatten.id;
    if (!rheintal) throw new ConflictException({ statusCode: 409, code: 'nur_hollmann' });
    const mandate = await this.mandates.view(janLuka, rheintal);
    if (!mandate.current && mandate.draft) {
      const { confirm } = await this.mandates.token(janLuka, rheintal, mandate.draft.id);
      await this.mandates.confirm(janLuka, rheintal, {
        versionId: mandate.draft.id,
        token: confirm,
      });
    }
    await this.signal(auth, 'kupferpreis_plus_8');
    const [signal] = await this.tenant.run(
      session,
      async (tx) =>
        (
          await tx.execute<{ id: string }>(sql`
            select id from market_signal
            where material_group_id = ${group} and kind = 'rohstoff' and state = 'neu'
            order by detected_at desc limit 1`)
        ).rows,
      { readOnly: true },
    );
    if (signal) await this.market.decide(janLuka, signal.id, { decision: 'uebernehmen' });
    const view = await this.strategies.view(janLuka, group);
    for (const item of view.parts[2]?.items.filter((entry) => entry.state === 'vorschlag') ?? []) {
      await this.strategies.decide(janLuka, group, item.id, { decision: 'uebernehmen' });
    }
    for (const part of [3, 4]) {
      const current = await this.strategies.view(jonasFeld, group);
      const id = current.parts.find((entry) => entry.part === part)?.id;
      if (id) await this.strategies.confirm(jonasFeld, group, id);
    }
    // Demo-Folge K8 (E-K8-25): nach dem JBP am Fr 04.12. die Zusagen von Rheintal, an denen H5 und
    // H3 hängen; danach weiter bis zur Freigabe
    const jbp = berlinTime('2026-12-04', 12, 5);
    let from = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    if (jbp > from) await this.advanceTo(session, from, jbp);
    await inOrgClock(this.accounts, session.organizationId, () =>
      this.jbpCommitments(janLuka, rheintal),
    );
    from = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    const to = berlinTime('2026-12-09', 11, 40);
    if (to > from) await this.advanceTo(session, from, to);
    const version = (await this.strategies.view(saraOst, group)).version;
    if (!version) throw new ConflictException({ statusCode: 409, code: 'stand_fehlt' });
    const { confirm } = await inOrgClock(this.accounts, session.organizationId, () =>
      this.strategies.folderToken(saraOst, version.id),
    );
    await inOrgClock(this.accounts, session.organizationId, () =>
      this.strategies.release(saraOst, version.id, {
        decision: 'freigegeben',
        board: 'Leitungsgremium Einkauf',
        decidedAt: to.toISOString(),
        note: 'Freigegeben im Leitungsgremium Einkauf',
        token: confirm,
      }),
    );
  }

  /**
   * Demo-Folge K8 (E-K8-25): Zusagen von Rheintal aus dem JBP (Fr 04.12.), eingetragen wie in der
   * Akte mit dem Termin als Herkunft: das Angebot zur Kupferklausel wie im Protokoll des Drehbuchs K3
   * (H5), der Kapazitätsplan 2028 nach Vorlage K8-Warengruppe („Zusage aus dem JBP“, H3)
   */
  private async jbpCommitments(janLuka: AuthContext, rheintal: string) {
    const commitments = [
      {
        title: 'Angebot Preisgleitklausel Kupfer, Basis 10/2026',
        ownerName: supplierPeople.leaBrandt.name,
        dueDate: '2026-12-19',
      },
      {
        title: 'Kapazitätsplan 2028 vorlegen',
        ownerName: supplierPeople.miaKuhn.name,
        dueDate: '2027-02-28',
      },
    ];
    await this.actions.buyer(janLuka, rheintal, async (scope) => {
      for (const entry of commitments) {
        await this.actions.create(scope, {
          action: {
            title: entry.title,
            description: null,
            visibility: 'shared',
            ownerSide: 'supplier',
            ownerUserId: null,
            ownerName: entry.ownerName,
            dueDate: entry.dueDate,
          },
          sourceType: 'meeting',
          sourceId: hollmann.jbpMeeting.id,
        });
      }
    });
  }

  /**
   * DM-01 Drehbuch K8 Schritte 1 bis 6 (K8-g), über dieselben Dienste wie die Oberfläche: Di 22.12.
   * „Rheintal bestätigt die Kupferklausel“ (E-K8-25); Mo 18.01.
   * „Erstmuster Moldau verschoben“, Sara Ost entscheidet Anteile B, Jan-Luka übernimmt seine
   * Entwürfe aus der Entscheidung; Mi 03.02. „Angebote Mehrlagen eingegangen“, Jonas Feld gibt den
   * Rahmen für Saar frei, die Agenten verhandeln zwei Runden, der Simulator bestätigt als Lena
   * Schuster das Angebot.
   */
  private async k8Steps(auth: AuthContext, session: Session) {
    const saraOst = await this.personAuth(hollmannPeople.saraOst.id);
    const jonasFeld = await this.personAuth(hollmannPeople.jonasFeld.id);
    const group = hollmann.leiterplatten.id;
    const saar = hollmannSuppliers.find((entry) => entry.key === 'saar')?.relationshipId;
    if (!saar) throw new ConflictException({ statusCode: 409, code: 'nur_hollmann' });
    const clock = () => this.accounts.demoNowOf(session.organizationId);
    let from = (await clock()) ?? currentTime();
    let to = berlinTime('2026-12-22', 7, 30);
    if (to > from) await this.advanceTo(session, from, to);
    await this.signal(auth, 'kupferklausel_bestaetigt');
    from = (await clock()) ?? currentTime();
    to = berlinTime('2027-01-18', 7, 30);
    if (to > from) await this.advanceTo(session, from, to);
    await this.signal(auth, 'erstmuster_moldau');
    const [run] = await this.tenant.run(
      session,
      async (tx) =>
        (
          await tx.execute<{ id: string }>(sql`
            select r.id from scenario_run r
            where r.material_group_id = ${group}
              and not exists (select 1 from share_decision d where d.scenario_run_id = r.id)
            order by r.run_at desc limit 1`)
        ).rows,
      { readOnly: true },
    );
    if (!run) throw new ConflictException({ statusCode: 409, code: 'stand_fehlt' });
    const { confirm: shareToken } = await inOrgClock(this.accounts, session.organizationId, () =>
      this.shares.token(saraOst, run.id),
    );
    await inOrgClock(this.accounts, session.organizationId, () =>
      this.shares.decide(saraOst, run.id, { option: 'B', token: shareToken }),
    );
    // Schritt 4: Jan-Luka übernimmt seine Entwürfe aus der Entscheidung (Kurz prüfen)
    await inOrgClock(this.accounts, session.organizationId, () =>
      this.tenant.run(
        { userId: hollmannPeople.janLuka.id, organizationId: session.organizationId },
        async (tx) => {
          const drafts = (
            await tx.execute<{ id: string }>(sql`
              select id from ai_draft
              where kind = 'cascade_draft' and status = 'draft'
                and created_by = ${hollmannPeople.janLuka.id}
              order by review_order, created_at`)
          ).rows;
          for (const draft of drafts) {
            await acceptCascadeDraft(tx, {
              orgId: session.organizationId,
              userId: hollmannPeople.janLuka.id,
              draftId: draft.id,
            });
          }
        },
      ),
    );
    from = (await clock()) ?? currentTime();
    to = berlinTime('2027-02-03', 7, 30);
    if (to > from) await this.advanceTo(session, from, to);
    await this.signal(auth, 'angebote_mehrlagen');
    // Schritt 6: Rahmen für Saar frei, zwei Runden der Agenten, Saar bestätigt
    const event = (await this.sourcing.list(jonasFeld, group)).events[0];
    if (!event) throw new ConflictException({ statusCode: 409, code: 'stand_fehlt' });
    const { confirm: frameToken } = await inOrgClock(this.accounts, session.organizationId, () =>
      this.negotiation.frameToken(jonasFeld, group, event.id, saar),
    );
    await inOrgClock(this.accounts, session.organizationId, () =>
      this.negotiation.release(jonasFeld, group, event.id, saar, frameToken),
    );
    await this.signal(auth, 'saar_bestaetigt');
  }

  /** Drehbuch K4 Schritte 2 und 3 als Jan-Luka, über dieselben Dienste wie die Oberfläche */
  private async k4Steps(session: Session) {
    const janLuka = await this.personAuth(hollmannPeople.janLuka.id);
    const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId;
    if (!rheintal) throw new ConflictException({ statusCode: 409, code: 'nur_hollmann' });
    const [ids] = await this.tenant.run(
      session,
      async (tx) =>
        (
          await tx.execute<{ booking: string | null; potential: string | null }>(sql`
            select
              (select b.id from value_booking b where b.initiative_id = ${hollmannPcbPriceInitiative}
                and b.month = '2026-07-01') as booking,
              (select o.id from value_opportunity o where o.relationship_id = ${rheintal}
                and o.template_key = 'forecast_sharing' and o.status = 'new') as potential`)
        ).rows,
      { readOnly: true },
    );
    if (!ids?.booking || !ids.potential) {
      throw new ConflictException({ statusCode: 409, code: 'stand_fehlt' });
    }
    const folder = await this.valueFolders.folder(janLuka, ids.booking);
    await this.valueFolders.release(janLuka, ids.booking, { token: folder.token ?? '' });
    const proposal = await this.potentialInitiatives.proposal(janLuka, rheintal, ids.potential);
    await this.potentialInitiatives.create(janLuka, rheintal, ids.potential, proposal.token ?? '');
  }

  /**
   * SI-01 (K8-g): Die Key-Account-Managerin des Bieters bestätigt das Angebot der Verhandlung mit
   * Token, wie ein Mensch, sobald es etwas zu bestätigen gibt; sonst geschieht nichts
   */
  private async supplierConfirms(signal: SupplierConfirmSignal): Promise<boolean> {
    const supplier = hollmannSuppliers.find((entry) => entry.key === signal.supplier);
    if (!supplier) throw new ConflictException({ statusCode: 409, code: 'signal_nicht_im_demo' });
    const person = await this.personAuth(signal.by);
    const inquiry = (
      await this.negotiation.inquiries(person, supplier.relationshipId)
    ).inquiries.find((entry) => entry.title === signal.title);
    const view = inquiry
      ? await this.negotiation.inquiry(person, supplier.relationshipId, inquiry.inviteId)
      : null;
    if (!inquiry || !view?.canConfirm) return false;
    const { confirm } = await this.negotiation.confirmToken(
      person,
      supplier.relationshipId,
      inquiry.inviteId,
    );
    await this.negotiation.confirm(person, supplier.relationshipId, inquiry.inviteId, confirm);
    return true;
  }

  /** Eine Person der Demo, wie mit ihrer Demo-Sitzung angemeldet (E-K0-05) */
  private async personAuth(userId: string): Promise<AuthContext> {
    const membership = await this.accounts.membershipOf(userId);
    if (!membership) throw notFound();
    return {
      userId,
      organization: membership.organization,
      orgRole: membership.orgRole,
      isControlling: membership.isControlling,
      isOperator: false,
      accessToken: '',
      tokenRoles: [],
      demoSession: true,
    };
  }

  /** Zurücksetzen: Stand „start“ für alle Organisationen der Demo (Mo 23.11., 07:30) */
  /**
   * Stand wiederherstellen (Zurücksetzen oder Stand laden). Ein Lauf im Hintergrund kann zugleich
   * eine Zeile neu schreiben, die das Laden gerade gelöscht hat (voller Lauf K5-g: focus_item); dann
   * scheitert das Einfügen an der doppelten ID. Das Laden ist eine Transaktion und lässt sich
   * wiederholen: höchstens dreimal, kurz versetzt.
   */
  private async restore(session: Session, key: string) {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.tenant.run(session, (tx) =>
          tx.execute(sql`select app_demo_stand_laden(${key})`),
        );
        return;
      } catch (error) {
        const code = (error as { cause?: { code?: string } }).cause?.code;
        if (code !== '23505' || attempt >= 3) throw error;
        await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
      }
    }
  }

  async reset(auth: AuthContext): Promise<DemoRegie> {
    const session = await this.session(auth);
    try {
      await this.restore(session, 'start');
    } catch (error) {
      // Ohne Seed gibt es den Stand nicht: erst pnpm demo:hollmann
      if ((error as { cause?: { code?: string } }).cause?.code === 'P0002') {
        throw new ConflictException({ statusCode: 409, code: 'stand_fehlt' });
      }
      throw error;
    }
    const demoNow = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    await this.log(session, 'zuruecksetzen', {}, demoNow);
    return this.state(auth);
  }

  /**
   * Signal einspielen (K1-g.4): durch denselben Dienst wie das echte Ereignis (T1-DM4). Jede
   * Auslösung ist eine eigene Mail; ohne die Person der Geschichte gibt es das Signal hier nicht.
   */
  async signal(auth: AuthContext, key: DemoSignalKey): Promise<DemoSignalResult> {
    const session = await this.session(auth);
    const signal = demoSignals[key];
    const handler = this.handlers.get(signal.kind);
    const demoNow = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    const externalId = `demo-${key}-${randomUUID()}`;
    // SI-01 (K5-g.1): Rheintal schlägt vor; der Simulator sendet als Kim Kaiser, wenn sie am Zug ist
    if (signal.kind === 'simulator') {
      const step = await this.simulator.next();
      const result = demoSignalResultSchema.parse({
        key,
        status: step.action === 'vorschlag' ? 'applied' : 'ignored',
        objectType: 'deal',
      });
      await this.log(session, `signal.${key}`, { ...result, step }, demoNow);
      return result;
    }
    // MS-01 (K6-e.3, Drehbuch K6 Schritt 2): Novemberwert der Kupferkurve wie aus der Quelle, dann
    // der 06:00-Lauf wie im Betrieb; das Signal trägt die Zeit dieses Laufs (T1-DM4)
    if (signal.kind === 'market_point') {
      const source = await this.tenant.run(session, async (tx) => {
        const [row] = (
          await tx.execute<{ id: string; org_id: string }>(sql`
            select id, org_id from market_source where name = ${copperSourceName}`)
        ).rows;
        if (!row) return null;
        await tx.execute(sql`
          insert into market_series_point (org_id, source_id, period, value)
          values (${row.org_id}, ${row.id}, ${copperNovember.period}, ${copperNovember.value})
          on conflict (source_id, period) do nothing`);
        return row;
      });
      if (!source) throw new ConflictException({ statusCode: 409, code: 'signal_nicht_im_demo' });
      const created = await this.market.runDaily([session.organizationId]);
      const result = demoSignalResultSchema.parse({
        key,
        status: created > 0 ? 'applied' : 'ignored',
        objectType: 'market_signal',
      });
      await this.log(session, `signal.${key}`, result, demoNow);
      return result;
    }
    // WT-01 (K8-a.2, Drehbuch K8 Schritt 1): Mail in der Akte, Termin verschoben, dann der
    // 06:00-Lauf der Hypothesen wie im Betrieb; das Fokus-Thema rechnet Heute (T1-DM4)
    if (signal.kind === 'meeting_moved') {
      const supplier = hollmannSuppliers.find((entry) => entry.key === signal.supplier);
      if (!supplier) throw new ConflictException({ statusCode: 409, code: 'signal_nicht_im_demo' });
      const moved = await this.tenant.run(session, async (tx) => {
        const [meeting] = (
          await tx.execute<{ id: string }>(sql`
            select id from meeting
            where relationship_id = ${supplier.relationshipId} and status = 'planned'
              and title ilike ${`%${signal.keyword}%`}
            order by starts_at limit 1`)
        ).rows;
        if (!meeting) return false;
        await tx.execute(sql`
          update meeting set starts_at = ${new Date(signal.startsAt)}, source = 'calendar_sync',
            sequence = sequence + 1
          where id = ${meeting.id}`);
        return true;
      });
      if (!moved) throw new ConflictException({ statusCode: 409, code: 'signal_nicht_im_demo' });
      // Die Mail legt die Person ab, die sie bekam (wie über das Add-in; RLS: nur selbst)
      await this.tenant.run(
        { userId: signal.filedBy, organizationId: session.organizationId },
        (tx) =>
          tx.execute(sql`
            insert into filed_mail (org_id, relationship_id, filed_by, visibility, message_id,
              from_email, from_name, to_emails, sent_at, subject, body_text, source, assigned_by)
            values (${session.organizationId}, ${supplier.relationshipId}, ${signal.filedBy},
              'team', ${externalId}, ${signal.mail.from.email}, ${signal.mail.from.name},
              '[]'::jsonb, ${new Date(signal.mail.sentAt)}, ${signal.mail.subject},
              ${signal.mail.body}, 'addin', 'human')`),
      );
      const checked = await this.hypothesisCheck.runDaily([session.organizationId]);
      const result = demoSignalResultSchema.parse({
        key,
        status: checked > 0 ? 'applied' : 'ignored',
        objectType: 'hypothesis',
      });
      await this.log(session, `signal.${key}`, result, demoNow);
      return result;
    }
    // Demo-Folge K8 (E-K8-25): Rheintal bucht die Zusage aus dem JBP als gehalten, mit Beleg, wie in
    // der Akte; die Annahmen prüft der nächste 06:00-Lauf (T1-DM4)
    if (signal.kind === 'commitment_kept') {
      const supplier = hollmannSuppliers.find((entry) => entry.key === signal.supplier);
      if (!supplier) throw new ConflictException({ statusCode: 409, code: 'signal_nicht_im_demo' });
      const person = await this.personAuth(signal.by);
      const kept = await inOrgClock(this.accounts, session.organizationId, () =>
        this.actions.supplier(person, supplier.relationshipId, async (scope) => {
          const open = (await this.actions.list(scope)).actions.find(
            (entry) =>
              entry.kind === 'commitment' &&
              entry.status === 'open' &&
              entry.title.startsWith(signal.title),
          );
          if (!open) return false;
          await this.actions.setStatus(scope, open.id, 'kept', signal.evidence);
          return true;
        }),
      );
      const result = demoSignalResultSchema.parse({
        key,
        status: kept ? 'applied' : 'ignored',
        objectType: 'commitment',
      });
      await this.log(session, `signal.${key}`, result, demoNow);
      return result;
    }
    // SI-01 (K8-g, Drehbuch K8 Schritt 6): der Simulator bestätigt als Lena Schuster das Angebot
    if (signal.kind === 'supplier_confirm') {
      const status = (await this.supplierConfirms(signal)) ? 'applied' : 'ignored';
      const result = demoSignalResultSchema.parse({
        key,
        status,
        objectType: 'sourcing_offer',
      });
      await this.log(session, `signal.${key}`, result, demoNow);
      return result;
    }
    // VG-01 (K8-d.2, Drehbuch K8 Schritt 5): Anfragen vom 20.01., Angebote bis 02.02., dann der
    // 06:00-Lauf der Hypothesen wie im Betrieb (H4 A1: mindestens drei Angebote)
    if (signal.kind === 'sourcing_offers') {
      // Wie der 06:00-Lauf: Soll-Kosten auf dem Stand des Tages, gegen den die Angebote stehen
      await this.shouldCost.runDaily([session.organizationId]);
      const received = await this.sourcing.receiveDemoOffers(
        session.organizationId,
        signal,
        demoNow,
      );
      if (received === null) {
        throw new ConflictException({ statusCode: 409, code: 'signal_nicht_im_demo' });
      }
      await this.hypothesisCheck.runDaily([session.organizationId]);
      const result = demoSignalResultSchema.parse({
        key,
        status: received > 0 ? 'applied' : 'ignored',
        objectType: 'sourcing_offer',
      });
      await this.log(session, `signal.${key}`, result, demoNow);
      return result;
    }
    // K5-f.4 (AU-01): Quote für das Angebot; das Angebot rechnet Heute wie im Betrieb
    if (signal.kind === 'autonomy_quota') {
      const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
      if (!rheintal) throw new ConflictException({ statusCode: 409, code: 'signal_nicht_im_demo' });
      await this.tenant.run(session, (tx) =>
        seedAutonomyQuota(tx, {
          orgId: session.organizationId,
          userId: signal.person,
          relationshipId: rheintal.relationshipId,
          now: demoNow,
        }),
      );
      const result = demoSignalResultSchema.parse({
        key,
        status: 'applied',
        objectType: 'ai_draft',
      });
      await this.log(session, `signal.${key}`, result, demoNow);
      return result;
    }
    let item: ProviderItem | null = null;
    let domains: string[] = [];
    if (signal.kind === 'erp_call_off') {
      // K4-d.4c (E-K4-25): Abruf aus dem ERP für die Beziehung des Demo-Mandanten, zur Demo-Uhr
      const relationshipId = hollmannSuppliers.find(
        (entry) => entry.key === signal.supplier,
      )?.relationshipId;
      if (relationshipId) item = callOffItem(signal, relationshipId, demoNow, externalId);
    } else {
      // K7-b.1 (E-K7-8): der Monatswert, der zur Mail feststeht, steht vor der Mail in der Reihe
      if (signal.series) {
        const { source, period, value } = signal.series;
        await this.tenant.run(session, (tx) =>
          tx.execute(sql`
            insert into market_series_point (org_id, source_id, period, value)
            select org_id, id, ${period}::date, ${value} from market_source where name = ${source}
            on conflict (source_id, period) do update set value = excluded.value`),
        );
      }
      const [forwarder] = await this.tenant.run(
        session,
        async (tx) =>
          (
            await tx.execute<{ email: string }>(sql`
              select email from app_user
              where id = ${signal.forwardedBy} and organization_id = ${session.organizationId}`)
          ).rows,
        { readOnly: true },
      );
      if (forwarder) {
        item = forwardedItem(signal, forwarder.email, externalId);
        domains = [forwarder.email.split('@')[1] ?? ''];
      }
    }
    if (!handler || !item) {
      throw new ConflictException({ statusCode: 409, code: 'signal_nicht_im_demo' });
    }
    const outcome = await handler(
      {
        orgId: session.organizationId,
        connectionId: 'demo-regie',
        connectorKey: 'demo',
        scope: 'org',
        userId: null,
        settings: { allowedDomains: domains },
        actor: null,
      },
      item,
    );
    const result = demoSignalResultSchema.parse({
      key,
      status: outcome.status,
      objectType: outcome.objectType ?? null,
    });
    await this.log(session, `signal.${key}`, result, demoNow);
    return result;
  }

  /** Antworten der KI für alle Organisationen der Demo (Aufzeichnen, Abspielen, Live) */
  async mode(auth: AuthContext, mode: AiMode): Promise<DemoRegie> {
    const session = await this.session(auth);
    await this.tenant.run(session, (tx) => tx.execute(sql`select app_demo_modus_alle(${mode})`));
    const demoNow = (await this.accounts.demoNowOf(session.organizationId)) ?? currentTime();
    await this.log(session, 'modus', { mode }, demoNow);
    return this.state(auth);
  }

  /** Nur im Demo-Mandanten; sonst gibt es die Regie nicht (T1-DM2) */
  /**
   * E-K2-18 (K2-d.7c): neues Token für den offenen Bestätigungslink einer Person des Gegenübers,
   * damit die Regie ihre Link-Seite im zweiten Fenster öffnet. Gespeichert ist nur der Hash; das
   * alte Token aus der Mail gilt danach nicht mehr. Code und Passkey bleiben wie im Betrieb. Nur
   * Links der eigenen Organisation, nur im Demo-Mandanten.
   */
  async openLink(auth: AuthContext, personId: string): Promise<DemoLink> {
    const session = await this.session(auth);
    const person = (await this.accounts.demoPersons()).find((entry) => entry.id === personId);
    if (!person) throw notFound();
    const token = randomBytes(32).toString('base64url');
    const now = currentTime();
    const link = await this.tenant.run(session, async (tx) => {
      const [row] = (
        await tx.execute<{
          id: string;
          name: string;
          count: number;
          purpose: DemoOpenLink['purpose'];
        }>(sql`
          select l.id, l.name, cardinality(l.object_ids)::int as count, l.purpose
          from confirm_link l
          join relationship r on r.id = l.relationship_id
          where l.org_id = ${session.organizationId} and ${personOrg} = ${person.orgId}
            and lower(l.name) = lower(${person.name})
            and l.used_at is null and l.expires_at > ${now.toISOString()}::timestamptz
          order by l.created_at desc
          limit 1
          for update`)
      ).rows;
      if (!row) return null;
      await tx.execute(
        sql`update confirm_link set token_hash = ${hashLinkSecret(token)} where id = ${row.id}`,
      );
      return row;
    });
    if (!link) throw new NotFoundException({ statusCode: 404, code: 'kein_link' });
    await this.log(session, 'link.neues_token', { linkId: link.id, person: person.id }, now);
    return demoLinkSchema.parse({
      href: `/b/${token}`,
      name: link.name,
      count: link.count,
      purpose: link.purpose,
    });
  }

  private async session(auth: AuthContext): Promise<Session> {
    const orgId = auth.organization?.id;
    if (!orgId || !(await this.accounts.isDemoOrganization(orgId))) throw notFound();
    return { userId: auth.userId, organizationId: orgId };
  }

  private async setClock(session: Session, at: Date) {
    await this.tenant.run(session, (tx) =>
      tx.execute(sql`select app_demo_uhr_setzen(${at.toISOString()}::timestamptz)`),
    );
  }

  /** Ein Lauf für alle Organisationen der Demo; ein Fehler hält die Uhr nicht an (wie im Betrieb) */
  private async execute(key: DemoRunKey, orgs: string[], at: Date) {
    try {
      if (key === 'wertfinder') await this.opportunities.runMonthly(orgs);
      if (key === 'briefing') {
        await this.brief.runDue(orgs, at);
        await this.brief.captureDue(orgs, at);
        // K3-d.3 (DK-01): Deck bauen läuft im Betrieb alle 15 Minuten wie das Briefing, hier an jedem
        // Haltepunkt der Uhr; nach der Frist der Beiträge entsteht das Deck
        await this.decks.runDue(orgs, at);
      }
      if (key === 'nachhalten') await this.followup.runDaily(orgs);
      if (key === 'triage') await this.triage.runDue(orgs);
      if (key === 'bewertung') await this.prefill.runDaily(orgs);
      // K2-f.2 (E-K2-39): Feedback vorbereiten um 06:00
      if (key === 'feedback') await this.feedbackPrepare.runDaily(orgs);
      // K2-f.4 (E-K2-47, E-K2-50): an morgen ablaufende Einladungen erinnern, Entwürfe anlegen
      if (key === 'einladung') await this.invitationDrafts.runDaily(orgs);
      // K2-g.1b (E-K2-52): Mandat für Fokuslieferanten mit neuem Plan ableiten
      if (key === 'mandat') await this.mandateDerive.runDaily(orgs);
      // K3-c.4 (BE-01): an offene Beiträge zwei Tage vor der Frist erinnern
      if (key === 'beitraege') await this.contributionReminders.runDaily(orgs);
      // K3-e.4 (T3-PR2): Rohtext nach der Aufbewahrung löschen, je Organisation auf ihrer Uhr
      if (key === 'transkripte') {
        for (const org of orgs) {
          await inOrgClock(this.accounts, org, () => this.transcripts.expire(org));
        }
      }
      // K4-f.1 (WB-01, E-K4-31): Wertbericht entwerfen oder fortschreiben
      if (key === 'wertbericht') await this.valueReports.runDaily(orgs);
      // K6-e (MS-01, E-K6-16): Marktsignale prüfen; danach Strategien fortschreiben (E-K6-18)
      if (key === 'marktsignale') await this.market.runDaily(orgs);
      if (key === 'strategie') await this.strategies.runDaily(orgs);
      // K8-b.1 (WZ-01): Soll-Kosten rechnen; danach Annahmen und Ziele prüfen (K8-a.2)
      if (key === 'sollkosten') await this.shouldCost.runDaily(orgs);
      if (key === 'hypothesen') await this.hypothesisCheck.runDaily(orgs);
      if (key === 'hinweise') await this.hints.runDaily(orgs);
    } catch (error) {
      this.logger.warn(
        `Demo-Lauf ${key} ${at.toISOString()}: ${error instanceof Error ? error.message : 'Fehler'}`,
      );
    }
  }

  private async log(session: Session, kind: string, payload: object, demoNow: Date) {
    await this.tenant.run(session, (tx) =>
      tx.insert(schema.demoEvent).values({
        orgId: session.organizationId,
        kind,
        payload,
        actorUserId: session.userId,
        demoNow,
      }),
    );
  }
}
