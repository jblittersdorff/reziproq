import type { MeetingObject, ModerationView } from '@reziproq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, ArrowRightIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { CapturedPoint } from '@/components/ui/captured-point';
import { Checkbox } from '@/components/ui/checkbox';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PresenterChip, PresenterFrame, PresenterPrivate } from '@/components/ui/presenter';
import { Row, RowGroup } from '@/components/ui/row-group';
import { StatusLine } from '@/components/ui/status-line';
import { StepRing } from '@/components/ui/step-ring';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { endMeeting, meetingObjectQueryOptions, moderationQueryOptions } from '@/lib/api';
import { appNow } from '@/lib/clock';
import { useMessages, useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { SlidePreview } from './deck-page';
import { CaptureForm, usePointText } from './live-phase';
import { moderationMessages } from './moderation-messages';
import { openSlidesWindow, usePresentationChannel } from './presentation-channel';

// PR-01 (K3-e.2, E-K3-28, Vorlage J-Moderation): Präsentationsmodus, Moderatoransicht im Vollbild ohne
// Seitenleiste. Links die Agenda mit dem Punkt der Folie und der Zeit, in der Mitte die Folie auf dem
// geteilten Bildschirm (nur die geteilte Fassung), darunter nur für den eigenen Bildschirm das Ziel
// des Punkts mit Stand und die Fragen aus der Vorbereitung; rechts Festhalten und „Bisher im Termin“.
// Geblättert wird hier; das Folienfenster „Reziproq · Folien“ folgt im selben Browser.
// Abweichend von der Vorlage: Festhalten hat vier Knöpfe (PR-01 nennt Änderung), der Stand des Ziels
// zählt das Festgehaltene, statt ihn in Worte zu fassen.

const zone = 'Europe/Berlin';
const kinds = ['zusage', 'entscheidung', 'frage', 'aenderung'] as const;

export function ModerationPage({ meetingId }: { meetingId: string }) {
  const text = useMessages(moderationMessages);
  const token = useToken();
  const meeting = useQuery({
    ...meetingObjectQueryOptions(token, meetingId),
    enabled: token !== '',
  });
  const relationshipId = meeting.data?.relationshipId ?? '';
  const view = useQuery({
    ...moderationQueryOptions(token, relationshipId, meetingId),
    enabled: token !== '' && relationshipId !== '',
    refetchInterval: 15_000,
  });
  useEffect(() => {
    document.title = meeting.data ? `${meeting.data.title} · ${text.sub('')}` : text.loading;
  }, [meeting.data, text]);
  if (meeting.isError || view.isError) {
    return (
      <PresenterFrame title={text.failed}>
        <ErrorState
          title={text.failed}
          action={
            <Button variant="secondary" onClick={() => void view.refetch()}>
              {text.retry}
            </Button>
          }
        />
      </PresenterFrame>
    );
  }
  if (!meeting.data || !view.data) {
    return (
      <PresenterFrame title={text.loading}>
        <LoadingState label={text.loading} />
      </PresenterFrame>
    );
  }
  return <ModerationContent meeting={meeting.data} view={view.data} />;
}

/** Fachzeit der Oberfläche (Uhr des Mandanten, im Demo die Demo-Uhr), alle 15 Sekunden neu */
function useOrgNow() {
  const [now, setNow] = useState(() => appNow());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(appNow()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function ModerationContent({ meeting, view }: { meeting: MeetingObject; view: ModerationView }) {
  const text = useMessages(moderationMessages);
  const t = useT();
  const navigate = useNavigate();
  const describe = usePointText(meeting.supplier);
  const token = useToken();
  const client = useQueryClient();
  const live = view.live;
  const slides = view.deck?.slides ?? [];
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      slides.findIndex((slide) => slide.agendaItemId === live.currentAgendaItemId),
    ),
  );
  const [connected, setConnected] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [asked, setAsked] = useState<Record<string, boolean>>({});
  const slide = slides[index];
  const send = usePresentationChannel(meeting.id, (incoming) => {
    if (incoming.type === 'hallo') {
      setConnected(true);
      if (slide) send({ type: 'folie', position: slide.position });
    }
  });
  useEffect(() => {
    if (slide) send({ type: 'folie', position: slide.position });
  }, [slide, send]);
  // Pfeiltasten blättern, außer beim Schreiben
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable]')) return;
      if (event.key === 'ArrowRight') setIndex((at) => Math.min(at + 1, slides.length - 1));
      if (event.key === 'ArrowLeft') setIndex((at) => Math.max(at - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slides.length]);

  const now = useOrgNow();
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(live.startsAt));
  const time = new Intl.DateTimeFormat('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zone,
  });
  const at = (start: string) => {
    const [hour, minute] = start.split(':').map(Number);
    const local = new Date(`${day}T${start}:00Z`);
    // Versatz Berlin gegen UTC am Tag des Termins
    const shown = time.format(local).split(':').map(Number);
    const shift = ((shown[0] ?? 0) - (hour ?? 0)) * 60 + ((shown[1] ?? 0) - (minute ?? 0));
    return local.getTime() - shift * 60_000;
  };
  const currentId = slide?.agendaItemId ?? live.currentAgendaItemId;
  const currentIndex = live.agenda.findIndex((item) => item.id === currentId);
  const current = live.agenda[currentIndex];
  const started = now.getTime() >= new Date(live.startsAt).getTime();
  const runningFor = Math.max(
    0,
    Math.floor((now.getTime() - new Date(live.startsAt).getTime()) / 60_000),
  );
  const plan = (() => {
    if (!current?.start || !current.minutes || !started) return null;
    const from = at(current.start);
    const until = from + current.minutes * 60_000;
    if (now.getTime() - until >= 60_000) {
      return { left: 0, text: text.behind(Math.round((now.getTime() - until) / 60_000)) };
    }
    if (from - now.getTime() >= 60_000) {
      return {
        left: current.minutes,
        text: text.ahead(Math.round((from - now.getTime()) / 60_000)),
      };
    }
    return {
      left: Math.max(0, Math.round((until - now.getTime()) / 60_000)),
      text: text.onPlan,
    };
  })();
  const goal = view.goals.find((entry) => currentId && entry.agendaItemIds.includes(currentId));
  const questions = goal
    ? view.questions.filter((question) => question.goalPosition === goal.position)
    : [];
  const openWindow = () => {
    const opened = openSlidesWindow(meeting.id);
    setBlocked(!opened);
  };
  // E-K3-32: „Beenden“ fragt auf der Seite, ob der Termin oder nur die Präsentation endet
  const [ending, setEnding] = useState(false);
  const [closing, setClosing] = useState(false);
  const leave = () => {
    send({ type: 'ende' });
    void navigate({ to: '/termine/$meetingId', params: { meetingId: meeting.id } });
  };
  const endMeetingNow = async () => {
    setClosing(true);
    try {
      await endMeeting(token, meeting.relationshipId, meeting.id);
      await client.invalidateQueries({ queryKey: ['termine'] });
      leave();
    } catch {
      setMessage(text.endFailed);
      setClosing(false);
      setEnding(false);
    }
  };

  const aside = (
    <>
      <p className="flex items-baseline gap-3">
        <span className="font-display font-semibold text-2xl tabular-nums">{time.format(now)}</span>
        <span className="text-detail text-stage-muted">
          {started
            ? [text.running(runningFor), plan?.text].filter(Boolean).join(' · ')
            : text.notStarted}
        </span>
      </p>
      <PresenterChip tone={live.transcript ? 'accent' : 'default'}>
        {live.transcript ? text.transcriptOn : text.transcriptOff}
      </PresenterChip>
      <PresenterChip>{text.shareHint}</PresenterChip>
      {connected ? (
        <PresenterChip tone="accent">{text.windowOpen}</PresenterChip>
      ) : (
        <Button variant="dark" onClick={openWindow}>
          {text.openWindow}
        </Button>
      )}
      {ending ? (
        <fieldset className="flex flex-wrap items-center gap-2">
          <legend className="sr-only">{text.endQuestion}</legend>
          <span aria-hidden className="text-detail text-stage-muted">
            {text.endQuestion}
          </span>
          <Button variant="mint" loading={closing} onClick={() => void endMeetingNow()}>
            {text.endMeeting}
          </Button>
          <Button variant="dark" disabled={closing} onClick={leave}>
            {text.endPresentation}
          </Button>
          <Button variant="outline" disabled={closing} onClick={() => setEnding(false)}>
            {text.endCancel}
          </Button>
        </fieldset>
      ) : (
        <Button variant="outline" onClick={() => setEnding(true)}>
          {text.end}
        </Button>
      )}
    </>
  );

  return (
    <PresenterFrame
      title={meeting.title}
      sub={text.sub(t.meetings.types[meeting.type])}
      aside={aside}
    >
      <div className="flex flex-col gap-5">
        {blocked && <StatusLine message={text.windowBlocked} tone="warning" />}
        {message && <StatusLine message={message} onHidden={() => setMessage(null)} />}
        <div className="grid gap-6 wide:grid-cols-[16rem_minmax(0,1fr)_23rem]">
          {/* Agenda: auf schmalen Bildschirmen ganz unten */}
          <section
            aria-labelledby="moderation-agenda"
            className="order-3 flex flex-col gap-3 wide:order-none"
          >
            <h2
              id="moderation-agenda"
              className="font-semibold text-sm text-stage-muted uppercase tracking-label"
            >
              {text.agenda}
            </h2>
            <ol className="flex flex-col gap-2">
              {live.agenda.map((item, position) => {
                const state =
                  currentIndex === -1
                    ? 'open'
                    : position < currentIndex
                      ? 'done'
                      : position === currentIndex
                        ? 'current'
                        : 'open';
                return (
                  <li
                    key={item.id}
                    aria-current={state === 'current' ? 'step' : undefined}
                    className={cn(
                      'flex items-start gap-3 rounded-lg p-3',
                      state === 'current' && 'border-2 border-stage-accent bg-stage-raised',
                    )}
                  >
                    <StepRing
                      state={state}
                      number={item.position}
                      doneLabel={text.done}
                      size="sm"
                      surface="stage"
                    />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <b className="text-pretty font-semibold text-row">{item.title}</b>
                      <span className="text-detail text-stage-muted">
                        {state === 'current' && plan && item.minutes
                          ? text.left(plan.left, item.minutes)
                          : text.agendaDetail(item.start, item.minutes, item.points)}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* Mitte: geteilter Bildschirm, Blättern, nur für dich */}
          <div className="order-1 flex min-w-0 flex-col gap-4 wide:order-none">
            <div className="flex flex-wrap items-center justify-between gap-2 text-detail">
              <p className="flex items-center gap-2 font-semibold text-stage-accent">
                <span aria-hidden className="size-2 rounded-full bg-stage-accent" />
                {text.onScreen}
              </p>
              <p className="text-stage-muted">
                {text.where(view.online, view.location, view.participants)}
              </p>
            </div>
            {slide ? (
              <SlidePreview entry={slide} />
            ) : (
              <div className="flex flex-col items-start gap-3 rounded-lg border-2 border-stage-border border-dashed p-6">
                <p className="font-display font-semibold text-lg">{text.noDeck}</p>
                <p className="text-stage-muted">{text.noDeckText(meeting.supplier)}</p>
                {routerLink({
                  href: `/termine/${meeting.id}/deck`,
                  className: buttonVariants({ variant: 'mint' }),
                  children: text.toDeck,
                })}
              </div>
            )}
            {slides.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="dark"
                  disabled={index === 0}
                  aria-label={text.previousLabel(Math.max(1, index))}
                  onClick={() => setIndex((at) => Math.max(at - 1, 0))}
                >
                  <ArrowLeftIcon aria-hidden />
                  {text.previous(Math.max(1, index))}
                </Button>
                <Button
                  variant="mint"
                  disabled={index >= slides.length - 1}
                  aria-label={text.nextLabel(Math.min(slides.length, index + 2))}
                  onClick={() => setIndex((at) => Math.min(at + 1, slides.length - 1))}
                >
                  {text.next(Math.min(slides.length, index + 2))}
                  <ArrowRightIcon aria-hidden />
                </Button>
                <span className="text-detail text-stage-muted">
                  {text.slideOf(index + 1, slides.length)}
                </span>
                <span className="ml-auto flex min-w-0 items-center gap-3 text-detail text-stage-muted">
                  {text.upNext}
                  <span className="max-w-56 truncate rounded-md bg-card px-3 py-2 font-semibold text-ink">
                    {slides[index + 1]?.title ?? text.last}
                  </span>
                </span>
              </div>
            )}
            <PresenterPrivate title={text.privateTitle} label={text.privateTitle}>
              {goal ? (
                <div className="flex flex-col gap-2">
                  <p className="text-detail text-stage-muted">{text.goal(goal.position)}</p>
                  <p className="font-display font-semibold text-lg">{goal.title}</p>
                  {goal.achievedWhen && (
                    <p className="text-stage-muted">{text.reachedWhen(goal.achievedWhen)}</p>
                  )}
                  <div>
                    <PresenterChip>{text.status(goal.captured)}</PresenterChip>
                  </div>
                </div>
              ) : (
                <p className="text-stage-muted">{text.noGoal}</p>
              )}
              {questions.length > 0 && (
                <ul className="flex flex-col gap-3">
                  {questions.map((question) => {
                    const id = `frage-${question.key}`;
                    return (
                      <li key={question.key} className="flex items-start gap-3">
                        <Checkbox
                          id={id}
                          checked={asked[question.key] === true}
                          onCheckedChange={(value) =>
                            setAsked((was) => ({ ...was, [question.key]: value === true }))
                          }
                          className="mt-0.5"
                        />
                        <label htmlFor={id} className="text-pretty">
                          {question.text}
                          {question.answer && (
                            <span className="text-stage-accent">
                              {' '}
                              {text.answer(question.answer)}
                            </span>
                          )}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </PresenterPrivate>
          </div>

          {/* Rechts: Festhalten, zuletzt Festgehaltenes, Bisher im Termin */}
          <div className="order-2 flex min-w-0 flex-col gap-4 wide:order-none">
            {live.canCapture && (
              <CaptureForm
                live={live}
                relationshipId={meeting.relationshipId}
                meetingId={meeting.id}
                supplier={meeting.supplier}
                onSaved={setMessage}
                focusPoint={currentId ?? null}
              />
            )}
            {live.points.length > 0 && (
              <section aria-labelledby="moderation-recent" className="flex flex-col gap-2">
                <h2
                  id="moderation-recent"
                  className="font-semibold text-sm text-stage-muted uppercase tracking-label"
                >
                  {text.recent}
                </h2>
                {[...live.points]
                  .reverse()
                  .slice(0, 3)
                  .map((point) => (
                    <CapturedPoint
                      key={point.id}
                      surface="stage"
                      kind={describe.kind(point)}
                      tone={point.kind === 'frage' ? 'question' : 'default'}
                      title={point.text}
                      detail={describe.detail(point)}
                    />
                  ))}
              </section>
            )}
            <section aria-labelledby="moderation-sofar" className="flex flex-col gap-2">
              <h2
                id="moderation-sofar"
                className="font-semibold text-sm text-stage-muted uppercase tracking-label"
              >
                {text.sofar}
              </h2>
              {/* Zeilen tragen ihre Farbe nicht selbst (tailwind-merge, siehe CapturedPoint) */}
              <div className="text-ink">
                <RowGroup>
                  {kinds.map((kind) => (
                    <Row
                      key={kind}
                      title={text.counts[kind]}
                      value={<span className="tabular-nums">{live.counts[kind]}</span>}
                    />
                  ))}
                </RowGroup>
              </div>
            </section>
          </div>
        </div>
      </div>
    </PresenterFrame>
  );
}
