import {
  type AiMode,
  type DemoRegie,
  type DemoSignalKey,
  type DemoStandKey,
  type DemoTimeRequest,
  demoMarks,
  demoMonthForwardEnd,
  demoRoles,
  demoStations,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { ErrorState } from '@/components/ui/error-state';
import { ListRow, ListRowText } from '@/components/ui/list-card';
import { LoadingState } from '@/components/ui/loading-state';
import { NativeSelect } from '@/components/ui/native-select';
import { PageTitle } from '@/components/ui/page-title';
import { SectionCard } from '@/components/ui/section-card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusLine } from '@/components/ui/status-line';
import { useDocumentTitle } from '@/features/shell/page-header';
import { shortDate } from '@/features/start/next-action';
import {
  ApiError,
  advanceDemoClock,
  demoRegieQueryOptions,
  endDemoMeeting,
  forwardDemoMonth,
  loadDemoStand,
  openDemoLink,
  playDemoSignal,
  playSimulatorStep,
  resetDemo,
  setDemoMode,
} from '@/lib/api';
import { readDemoSession } from '@/lib/demo-session';
import { useLocale, useMessages } from '@/lib/i18n';
import { demoRegieMessages, demoScenarioKeys, demoScenarioPackage } from './demo-regie-messages';

const berlinDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });

/** Demo-Uhr in Berlin, z. B. „Mo 23.11., 07:30“ (Vorlage Demo-Regie) */
function clockText(locale: string, iso: string) {
  const at = new Date(iso);
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(at);
  return `${shortDate(locale, berlinDay.format(at))}, ${time}`;
}

type Status = { message: string; tone: 'success' | 'warning' };

/**
 * Demo-Regie (DM-01, K1-g.4, Vorlage Demo-Regie): Szenario, Signale, Zeit, Rolle, Gegenüber,
 * Antworten der KI und Zurücksetzen. Nur im Demo-Mandanten; ⌥D öffnet sie in einer Demo-Sitzung von
 * jeder Seite. Was erst mit späteren Paketen kommt, steht als Text „folgt mit …“ da, nicht als Knopf.
 *
 * Bewusste Abweichungen von der Vorlage: „Auf Datum springen“ braucht ein Ziel, und Pop-ups gibt es
 * nicht (Designsprache, Regel 6); deshalb steht davor eine Auswahl der Stationen aus DM-01. Unter
 * „Gegenüber“ steht nur „Ein Fenster“ als Marke, bis K5 die Wahl mit Simulator baut (SI-01).
 */
export function DemoRegiePage() {
  const text = useMessages(demoRegieMessages);
  useDocumentTitle(text.title);
  const { locale } = useLocale();
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const client = useQueryClient();
  const query = useQuery({ ...demoRegieQueryOptions(accessToken), enabled: accessToken !== '' });
  const [status, setStatus] = useState<Status | null>(null);
  const [station, setStation] = useState<string>(demoStations[0]);
  const header = <PageTitle title={text.title} where={text.where} />;

  // Nach jeder Aktion hat sich der Stand der Demo bewegt: alles neu laden (Heute, Seitenleiste). Nicht
  // darauf warten, sonst bliebe die Regie gesperrt, bis die letzte Abfrage samt Wiederholungen fertig ist.
  const refresh = (next?: DemoRegie) => {
    if (next) client.setQueryData(demoRegieQueryOptions(accessToken).queryKey, next);
    void client.invalidateQueries();
  };
  const time = useMutation({
    mutationFn: (request: DemoTimeRequest) => advanceDemoClock(accessToken, request),
    onSuccess: (next) => {
      setStatus({
        message: text.time.moved(clockText(locale, next.demoNow), next.runs.length),
        tone: 'success',
      });
      refresh(next);
    },
    onError: () => setStatus({ message: text.time.failed, tone: 'warning' }),
  });
  // K3-e.3 (DM-01, Drehbuch K3 Schritt 8): Termin beenden und Transkript wie aus Teams
  const endMeeting = useMutation({
    mutationFn: () => endDemoMeeting(accessToken),
    onSuccess: (next) => {
      setStatus({
        message: text.time.ended(clockText(locale, next.demoNow), next.transcriptBlocked),
        tone: next.transcriptBlocked ? 'warning' : 'success',
      });
      refresh(next);
    },
    onError: (error) =>
      setStatus({
        message:
          error instanceof ApiError && error.status === 409
            ? text.time.endTooEarly
            : text.time.failed,
        tone: 'warning',
      }),
  });
  // K4-f.4 (E-K4-35, Drehbuch K4 Schritt 4): Monat vorspulen bis Mo 21.12., 07:30
  const monthForward = useMutation({
    mutationFn: () => forwardDemoMonth(accessToken),
    onMutate: () => setStatus({ message: text.time.monthForwardRunning, tone: 'success' }),
    onSuccess: (next) => {
      setStatus({
        message: text.time.monthForwarded(
          clockText(locale, next.demoNow),
          next.monthForward.closedMonths.length,
          next.monthForward.rushOrders,
          next.monthForward.controlling,
        ),
        tone: next.monthForward.controlling === 'nicht_freigegeben' ? 'warning' : 'success',
      });
      refresh(next);
    },
    onError: (error) =>
      setStatus({
        message:
          error instanceof ApiError && error.status === 409
            ? text.time.monthForwardDone
            : text.time.failed,
        tone: 'warning',
      }),
  });
  const simulator = useMutation({
    mutationFn: () => playSimulatorStep(accessToken),
    onSuccess: (step) => {
      setStatus({ message: text.counterpart.played(step.action), tone: 'success' });
      refresh();
    },
    onError: () => setStatus({ message: text.signals.failed, tone: 'warning' }),
  });
  const signal = useMutation({
    mutationFn: (key: DemoSignalKey) => playDemoSignal(accessToken, key),
    onSuccess: (result, key) => {
      const where =
        result.objectType === 'filed_mail'
          ? 'filed'
          : result.objectType === 'inbound_item'
            ? 'review'
            : 'other';
      setStatus({
        message:
          key === 'mail_preis_rheintal'
            ? text.signals.playedPrice(where)
            : key === 'eilabruf_rheintal'
              ? text.signals.playedRush
              : key === 'rheintal_schlaegt_deal_vor'
                ? text.signals.playedDeal(result.status === 'applied')
                : key === 'kupferpreis_plus_8'
                  ? text.signals.playedCopper(result.status === 'applied')
                  : key === 'mail_kupferangebot'
                    ? text.signals.playedOffer
                    : key === 'erstmuster_moldau'
                      ? text.signals.playedSample(result.status === 'applied')
                      : key === 'angebote_mehrlagen'
                        ? text.signals.playedOffers(result.status === 'applied')
                        : key === 'saar_bestaetigt'
                          ? text.signals.playedSaarConfirm(result.status === 'applied')
                          : key === 'kupferklausel_bestaetigt'
                            ? text.signals.playedClause(result.status === 'applied')
                            : key === 'kapazitaetsplan_rheintal'
                              ? text.signals.playedCapacity(result.status === 'applied')
                              : key === 'annahmequote_setzen'
                                ? text.signals.playedQuota
                                : key === 'mail_8d_bericht'
                                  ? text.signals.playedReceipt(where)
                                  : text.signals.played(where),
        tone: 'success',
      });
      refresh();
    },
    onError: () => setStatus({ message: text.signals.failed, tone: 'warning' }),
  });
  const mode = useMutation({
    mutationFn: (next: AiMode) => setDemoMode(accessToken, next),
    onSuccess: (next) => refresh(next),
    onError: () => setStatus({ message: text.ai.failed, tone: 'warning' }),
  });
  // K4-f.5 (E-K4-36): Stand laden, K4 „21.12.“; SI-01 (K5-g.4): K5 „vor Schritt 5“
  const stand = useMutation({
    mutationFn: (key: DemoStandKey) => loadDemoStand(accessToken, key),
    onMutate: (key) =>
      setStatus({
        message:
          key === 'k5_vor5'
            ? text.reset.standK5Running
            : key === 'k6_freigabe'
              ? text.reset.standK6Running
              : key === 'k8_runde2'
                ? text.reset.standK8Running
                : text.reset.standRunning,
        tone: 'success',
      }),
    onSuccess: (next, key) => {
      const clock = clockText(locale, next.demoNow);
      setStatus({
        message:
          key === 'k5_vor5'
            ? text.reset.standK5Done(clock, next.stand.built)
            : key === 'k6_freigabe'
              ? text.reset.standK6Done(clock, next.stand.built)
              : key === 'k8_runde2'
                ? text.reset.standK8Done(clock, next.stand.built)
                : text.reset.standDone(clock, next.stand.built),
        tone: 'success',
      });
      refresh(next);
    },
    onError: () => setStatus({ message: text.reset.standFailed, tone: 'warning' }),
  });
  const reset = useMutation({
    mutationFn: () => resetDemo(accessToken),
    onSuccess: (next) => {
      setStatus({ message: text.reset.done(clockText(locale, next.demoNow)), tone: 'success' });
      refresh(next);
    },
    onError: (error) =>
      setStatus({
        message:
          error instanceof ApiError && error.status === 409
            ? text.reset.missing
            : text.reset.failed,
        tone: 'warning',
      }),
  });
  // E-K2-18 (K2-d.7c), E-K3-37 (K3-f.2): Link-Seite einer Person von Rheintal im zweiten Fenster.
  // Ein eigenes Fenster des Browsers, keine Überlagerung (Designsprache, Regel 6). Es öffnet sich im
  // Klick, sonst hielte der Browser es auf; die Adresse mit dem neuen Token folgt, sobald die API sie
  // nennt.
  const [manualLink, setManualLink] = useState<string | null>(null);
  const link = useMutation({
    mutationFn: (person: string) => openDemoLink(accessToken, person),
  });
  const openLink = (person: string, name: string) => {
    const target = window.open('', '_blank');
    setManualLink(null);
    link.mutate(person, {
      onSuccess: (result) => {
        setStatus({
          message: text.role.linkOpened(result.name, result.count, result.purpose),
          tone: 'success',
        });
        if (target) {
          target.opener = null;
          target.location.href = result.href;
        } else {
          setManualLink(result.href);
        }
      },
      onError: (error) => {
        target?.close();
        setStatus({
          message:
            error instanceof ApiError && error.status === 404
              ? text.role.noLink(name)
              : text.role.linkFailed,
          tone: 'warning',
        });
      },
    });
  };

  if (query.isError) {
    // Außerhalb des Demo-Mandanten gibt es die Regie nicht (T1-DM2, die API antwortet mit 404)
    const notDemo = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="flex flex-col gap-5.5">
        {header}
        <ErrorState
          title={notDemo ? text.notDemo : text.failed}
          action={
            notDemo ? undefined : (
              <Button variant="secondary" onClick={() => query.refetch()}>
                {text.retry}
              </Button>
            )
          }
        />
      </div>
    );
  }
  if (!query.data) {
    return (
      <div className="flex flex-col gap-5.5">
        {header}
        <LoadingState label={text.loading} />
      </div>
    );
  }

  const data = query.data;
  const busy =
    time.isPending ||
    signal.isPending ||
    reset.isPending ||
    mode.isPending ||
    endMeeting.isPending ||
    monthForward.isPending ||
    stand.isPending;
  const me = readDemoSession()?.person.id ?? auth.user?.profile.sub;
  return (
    <div className="flex flex-col gap-5.5">
      {header}
      {status && (
        <StatusLine message={status.message} tone={status.tone} onHidden={() => setStatus(null)} />
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          <SectionCard label={text.scenario.label}>
            <ul className="overflow-hidden rounded-md shadow-inset-line">
              {demoScenarioKeys.map((key) => {
                const later = demoScenarioPackage[key];
                const item = text.scenario.items[key];
                return (
                  <li key={key}>
                    <ListRow>
                      <ListRowText title={item.title} detail={item.detail} />
                      <Badge variant={later ? 'neutral' : 'success'}>
                        {later ? text.scenario.follows(later) : text.scenario.ready}
                      </Badge>
                    </ListRow>
                  </li>
                );
              })}
            </ul>
          </SectionCard>

          <SectionCard label={text.signals.label}>
            <div className="flex flex-wrap gap-2.5">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('mail_kim_kaiser')}
              >
                {text.signals.mailKimKaiser}
              </Button>
              {/* K2-g.3 (E-K2-53): Zusatzfall „Mandat“ im Drehbuch K2 */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('mail_preis_rheintal')}
              >
                {text.signals.mailPrice}
              </Button>
              {/* K4-d.4c (E-K4-25): Abruf aus dem ERP, Drehbuch K1 Schritt 7 */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('eilabruf_rheintal')}
              >
                {text.signals.rush}
              </Button>
              {/* SI-01 (K5-g.1): Drehbuch „Deal Rheintal“, Schritt 2 */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('rheintal_schlaegt_deal_vor')}
              >
                {text.signals.deal}
              </Button>
              {/* MS-01 (K6-e.3): Drehbuch K6, Schritt 2 */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('kupferpreis_plus_8')}
              >
                {text.signals.copper}
              </Button>
              {/* PO-01 Ablauf 7 (K7-b.1): Drehbuch K7, Schritt 4 */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('mail_kupferangebot')}
              >
                {text.signals.offer}
              </Button>
              {/* WT-01 (K8-a.2): Drehbuch K8, Schritt 1 */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('erstmuster_moldau')}
              >
                {text.signals.sample}
              </Button>
              {/* VG-01 (K8-d.2): Drehbuch K8, Schritt 5 */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('angebote_mehrlagen')}
              >
                {text.signals.offers}
              </Button>
              {/* Demo-Folge K8 (E-K8-25): Drehbuch K8, Schritt 1, Di 22.12. */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('kupferklausel_bestaetigt')}
              >
                {text.signals.clause}
              </Button>
              {/* SI-01 (K8-g): Drehbuch K8, Schritt 6; Simulator spielt Lena Schuster */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('saar_bestaetigt')}
              >
                {text.signals.saarConfirm}
              </Button>
              {/* Demo-Folge K8 (E-K8-25): Drehbuch K8, Schritt 8, vor der Frist am 28.02. */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('kapazitaetsplan_rheintal')}
              >
                {text.signals.capacity}
              </Button>
              {/* K5-f.4 (AU-01): Drehbuch „Autonomie wird verdient“ */}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('annahmequote_setzen')}
              >
                {text.signals.quota}
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => signal.mutate('mail_8d_bericht')}
              >
                {text.signals.mailReceipt}
              </Button>
            </div>
            <p className="text-detail text-muted-foreground">{text.signals.more}</p>
            <p className="text-detail text-muted-foreground">{text.signals.note}</p>
            {/* KA-01 (K7-b.2): ohne Mailprogramm der Kanal Mail als Vorschau, im eigenen Tab */}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" asChild>
                <a href="/demo/mail" target="_blank" rel="noopener">
                  {text.signals.mailPreview}
                </a>
              </Button>
              {/* KA-01 (K7-c): Kanal Kalender als Vorschau */}
              <Button variant="secondary" asChild>
                <a href="/demo/kalender" target="_blank" rel="noopener">
                  {text.signals.calendarPreview}
                </a>
              </Button>
              {/* KA-01 (K7-d): Kanal Chat als Vorschau */}
              <Button variant="secondary" asChild>
                <a href="/demo/chat" target="_blank" rel="noopener">
                  {text.signals.chatPreview}
                </a>
              </Button>
              {/* KA-01 (K7-e): Sprache, auf dem Telefon */}
              <Button variant="secondary" asChild>
                <a href="/sprache" target="_blank" rel="noopener">
                  {text.signals.voice}
                </a>
              </Button>
            </div>
          </SectionCard>

          <SectionCard label={text.time.label}>
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-display font-semibold text-section tabular-nums tracking-section">
                <span className="sr-only">{`${text.time.clock}: `}</span>
                <time dateTime={data.demoNow}>{clockText(locale, data.demoNow)}</time>
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => time.mutate({ aktion: 'neuer_tag' })}
                >
                  {text.time.newDay}
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => time.mutate({ aktion: 'stunde' })}
                >
                  {text.time.hour}
                </Button>
                <Button variant="secondary" disabled={busy} onClick={() => endMeeting.mutate()}>
                  {text.time.endMeeting}
                </Button>
                {/* Nach Mo 21.12., 07:30 gibt es den Knopf nicht mehr (DM-01) */}
                {new Date(data.demoNow) < new Date(demoMonthForwardEnd) && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    loading={monthForward.isPending}
                    onClick={() => monthForward.mutate()}
                  >
                    {text.time.monthForward}
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* Die Hülle gibt die Breite vor (wie die Sortierung der Lieferanten), das Feld ist eine Pille */}
              <div className="w-48">
                <NativeSelect
                  aria-label={text.time.station}
                  className="rounded-full pl-4"
                  value={station}
                  onChange={(event) => setStation(event.target.value)}
                >
                  {demoStations.map((date) => (
                    <option key={date} value={date}>
                      {`${shortDate(locale, date)}${date.startsWith('2027') ? ` ${date.slice(0, 4)}` : ''}`}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => time.mutate({ aktion: 'datum', datum: station })}
              >
                {text.time.jump}
              </Button>
            </div>
            {/* K3-f.1 (DM-01, Drehbuch K3): Sprungmarken der JBP-Woche, Vergangenes ausgegraut.
                Bewusst abweichend von der Vorlage Demo-Regie, die keine Sprungmarken zeigt (nach Regeln) */}
            <fieldset className="flex flex-col gap-2">
              <legend className="pb-2 font-semibold text-muted-foreground text-sm uppercase tracking-label">
                {text.time.marks}
              </legend>
              <div className="flex flex-wrap gap-2">
                {demoMarks.map((mark) => (
                  <Button
                    key={mark.key}
                    variant="secondary"
                    disabled={busy || new Date(mark.at) <= new Date(data.demoNow)}
                    onClick={() => time.mutate({ aktion: 'marke', marke: mark.key })}
                  >
                    {text.time.mark(clockText(locale, mark.at), text.time.markNames[mark.key])}
                  </Button>
                ))}
              </div>
              <p className="text-detail text-muted-foreground">{text.time.marksNote}</p>
            </fieldset>
          </SectionCard>
        </div>

        <aside className="flex min-w-0 flex-col gap-5.5">
          <SectionCard label={text.role.label}>
            <div className="flex flex-wrap gap-2.5">
              {demoRoles.map((role) => (
                <Button key={role.id} asChild variant={role.id === me ? 'default' : 'secondary'}>
                  <a
                    href={`/demo/als/${role.id}`}
                    aria-current={role.id === me ? 'true' : undefined}
                  >
                    {text.role[role.key]}
                  </a>
                </Button>
              ))}
            </div>
            <p className="text-detail text-muted-foreground">{text.role.note}</p>
            {/* K3-f.2 (E-K3-37): je Person von Rheintal mit offenem Link eine Pille */}
            <div className="flex flex-col gap-2">
              <h3 className="font-semibold text-muted-foreground text-sm uppercase tracking-label">
                {text.role.links}
              </h3>
              {data.links.length === 0 ? (
                <p className="text-detail text-muted-foreground">{text.role.noLinks}</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  {data.links.map((entry) => (
                    <Button
                      key={entry.person}
                      variant="secondary"
                      loading={link.isPending && link.variables === entry.person}
                      disabled={link.isPending && link.variables !== entry.person}
                      onClick={() => openLink(entry.person, entry.name)}
                    >
                      {text.role.openLink(entry.name)}
                    </Button>
                  ))}
                </div>
              )}
            </div>
            {manualLink && (
              <a
                href={manualLink}
                target="_blank"
                rel="noopener noreferrer"
                className={`${buttonVariants({ variant: 'secondary' })} self-start`}
              >
                {text.role.linkManual}
              </a>
            )}
            <p className="text-detail text-muted-foreground">{text.role.linkNote}</p>
          </SectionCard>

          <SectionCard label={text.counterpart.label}>
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge variant="ink">{text.counterpart.one}</Badge>
              {/* SI-01 (K5-g.1): Simulator spielt Kim Kaiser nach Drehbuch */}
              <Button
                variant="secondary"
                disabled={busy}
                loading={simulator.isPending}
                onClick={() => simulator.mutate()}
              >
                {text.counterpart.step}
              </Button>
            </div>
            <p className="text-detail text-muted-foreground">{text.counterpart.note}</p>
            {/* SI-01 (K5-g.2): neuer Tab, damit die Regie im ersten bleibt; DM-01 Drehbuch K8
                Schritt 6: dieselbe Ansicht für die Verhandlung mit Saar */}
            <div className="flex flex-wrap gap-2.5">
              <Button variant="secondary" asChild>
                <a href="/demo/zwei-fenster" target="_blank" rel="noopener">
                  {text.counterpart.twoWindows}
                </a>
              </Button>
              <Button variant="secondary" asChild>
                <a href="/demo/zwei-fenster?drehbuch=k8" target="_blank" rel="noopener">
                  {text.counterpart.twoWindowsK8}
                </a>
              </Button>
            </div>
          </SectionCard>

          <SectionCard label={text.ai.label}>
            <SegmentedControl<AiMode>
              label={text.ai.label}
              value={mode.isPending && mode.variables ? mode.variables : data.mode}
              disabled={busy}
              onChange={(next) => mode.mutate(next)}
              options={(['record', 'replay', 'live'] as const).map((value) => ({
                value,
                label: text.ai.modes[value],
              }))}
            />
            <p className="text-detail text-muted-foreground">{text.ai.note}</p>
          </SectionCard>

          <SectionCard label={text.reset.label}>
            <p className="text-detail text-muted-foreground">{text.reset.text}</p>
            <div>
              <ConfirmButton
                question={text.reset.question}
                confirmLabel={text.reset.confirm}
                cancelLabel={text.reset.cancel}
                onConfirm={() => reset.mutate()}
              >
                {text.reset.action}
              </ConfirmButton>
            </div>
            <p className="text-detail text-muted-foreground">{text.reset.standText}</p>
            <div>
              <ConfirmButton
                question={text.reset.standQuestion}
                confirmLabel={text.reset.standConfirm}
                cancelLabel={text.reset.cancel}
                onConfirm={() => stand.mutate('k4_2112')}
              >
                {text.reset.standAction}
              </ConfirmButton>
            </div>
            <p className="text-detail text-muted-foreground">{text.reset.standK5Text}</p>
            <div>
              <ConfirmButton
                question={text.reset.standK5Question}
                confirmLabel={text.reset.standConfirm}
                cancelLabel={text.reset.cancel}
                onConfirm={() => stand.mutate('k5_vor5')}
              >
                {text.reset.standK5Action}
              </ConfirmButton>
            </div>
            <p className="text-detail text-muted-foreground">{text.reset.standK6Text}</p>
            <div>
              <ConfirmButton
                question={text.reset.standK6Question}
                confirmLabel={text.reset.standConfirm}
                cancelLabel={text.reset.cancel}
                onConfirm={() => stand.mutate('k6_freigabe')}
              >
                {text.reset.standK6Action}
              </ConfirmButton>
            </div>
            <p className="text-detail text-muted-foreground">{text.reset.standK8Text}</p>
            <div>
              <ConfirmButton
                question={text.reset.standK8Question}
                confirmLabel={text.reset.standConfirm}
                cancelLabel={text.reset.cancel}
                onConfirm={() => stand.mutate('k8_runde2')}
              >
                {text.reset.standK8Action}
              </ConfirmButton>
            </div>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
