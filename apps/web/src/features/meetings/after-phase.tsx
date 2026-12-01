import type { DanachView, MeetingPoint, ProtocolSharePreview } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { AiDraft } from '@/components/ui/ai-draft';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CapturedPoint } from '@/components/ui/captured-point';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LinkList } from '@/components/ui/link-list';
import { LoadingState } from '@/components/ui/loading-state';
import { Mirror } from '@/components/ui/mirror';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PrivateNote } from '@/components/ui/private-note';
import { ReleaseDialog } from '@/components/ui/release-dialog';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SectionCard } from '@/components/ui/section-card';
import { SoWhat, type SoWhatTone } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { StepRing, type StepState } from '@/components/ui/step-ring';
import { Textarea } from '@/components/ui/textarea';
import { useMe } from '@/features/auth/use-me';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import {
  danachQueryOptions,
  decidePoint,
  deckQueryOptions,
  evaluateNotes,
  liveCaptureQueryOptions,
  protocolSharePreview,
  shareProtocol,
} from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useLocale, useMessages } from '@/lib/i18n';
import { afterMessages } from './after-messages';

// PR-01 (K3-e.3b, Vorlage Termin-Ergebnisse): Phase Danach. Als Nächstes die Ergänzungen prüfen,
// dann teilen (K3-e.4); zusammengefasst von Reziproq mit Spiegel der Zusagen und Ziel-Abgleich
// (nur für euch); die Ergänzungen aus Transkript oder Notizen mit Zitat und Uhrzeit oder Fundstelle
// als Entwurf von Reziproq; Zusagen sowie Entscheidungen und Fragen, wie sie ins Protokoll gehen;
// rechts So geht es weiter, So sieht <Lieferant> das Protokoll, Bleibt bei euch und die Wege zu Im
// Termin und Deck. Darunter eigene Notizen als Quelle (E-K3-29) und das Transkript.
// K3-e.4b (T3-12, T3-13, E-K3-33 bis E-K3-36): Sind alle Ergänzungen entschieden, führt Als
// Nächstes zu „So teilen“ (Dialog nach E-K0-01, Teilen mit Token); danach nennt die Karte den Stand,
// rechts stehen die Links mit ihrem Stand und So geht es weiter rückt nach.
// Bewusst abweichend von der Vorlage: „Gemeinsamer Plan, Version 3“ fehlt in So geht es weiter,
// bis es den Plan gibt (K4-e). Die Vorlage zeigt nur den Stand vor dem Teilen; Karte, Dialog und
// Links danach sind nach Regeln gebaut (wie „So teilen“ beim Deck, Vorlage J-Deck).

const zone = 'Europe/Berlin';

function useTimes() {
  const { locale } = useLocale();
  const tag = locale === 'de' ? 'de-DE' : 'en-GB';
  const time = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', timeZone: zone });
  const day = new Intl.DateTimeFormat(tag, {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    timeZone: zone,
  });
  const month = new Intl.DateTimeFormat(tag, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const short = new Intl.DateTimeFormat(tag, { day: '2-digit', month: '2-digit', timeZone: zone });
  return {
    time: (iso: string) => time.format(new Date(iso)),
    /** „04.12.“ wie in der Herkunft „Termin 04.12.“ */
    short: (iso: string) => short.format(new Date(iso)),
    dayTime: (iso: string) =>
      `${day.format(new Date(iso)).replace('.,', ',')}, ${time.format(new Date(iso))}`,
    day: (iso: string) => day.format(new Date(iso)).replace('.,', ','),
    month: (iso: string) => month.format(new Date(`${iso}T00:00:00Z`)),
  };
}

export function AfterPhase({
  relationshipId,
  meetingId,
  supplier,
  transcript,
}: {
  relationshipId: string;
  meetingId: string;
  supplier: string;
  /** Transkript mit Text, Upload und Freigabe (IN-05) */
  transcript: ReactNode;
}) {
  const text = useMessages(afterMessages);
  const token = useToken();
  const query = useQuery({
    ...danachQueryOptions(token, relationshipId, meetingId),
    enabled: token !== '',
  });
  if (query.isError) {
    return (
      <ErrorState
        title={text.failed}
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {text.retry}
          </Button>
        }
      />
    );
  }
  if (!query.data) return <LoadingState label={text.loading} />;
  if (!query.data.after) {
    return <EmptyState title={text.notYet} description={text.notYetText} />;
  }
  return (
    <AfterView
      view={query.data}
      relationshipId={relationshipId}
      meetingId={meetingId}
      supplier={supplier || query.data.supplier}
      transcript={transcript}
    />
  );
}

/** Tag nach dem Termin (JJJJ-MM-TT): früheste Frist einer Zusage */
const addDay = (day: string) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

const scrollTo = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

function AfterView({
  view,
  relationshipId,
  meetingId,
  supplier,
  transcript,
}: {
  view: DanachView;
  relationshipId: string;
  meetingId: string;
  supplier: string;
  transcript: ReactNode;
}) {
  const text = useMessages(afterMessages);
  const token = useToken();
  const client = useQueryClient();
  const format = useFormat();
  const times = useTimes();
  const me = useMe();
  // Eigene Seite ohne Person: die eigene Organisation als Monogramm
  const ownName = me.data?.organization?.name ?? text.sides.buyer;
  const [message, setMessage] = useState<{ text: string; tone?: 'warning' } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // K3-f.3b (E-K3-34): Fristen für ergänzte Zusagen ohne Frist, je Punkt
  const [dues, setDues] = useState<Record<string, string>>({});
  const [dueErrors, setDueErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ProtocolSharePreview | null>(null);
  const [shareFailed, setShareFailed] = useState(false);
  const deck = useQuery({
    ...deckQueryOptions(token, relationshipId, meetingId),
    enabled: token !== '',
  });
  const store = (next: DanachView) => {
    client.setQueryData(danachQueryOptions(token, relationshipId, meetingId).queryKey, next);
    void client.invalidateQueries({
      queryKey: liveCaptureQueryOptions(token, relationshipId, meetingId).queryKey,
    });
  };

  // „So teilen“ holt Inhalt, Empfänger, Buchungen und das Token; Teilen schließt den Termin ab
  const openShare = useMutation({
    mutationFn: () => protocolSharePreview(token, relationshipId, meetingId),
    onMutate: () => setShareFailed(false),
    onSuccess: (result) => setPreview(result),
    onError: () => setMessage({ text: text.shareFailed, tone: 'warning' }),
  });
  const share = useMutation({
    mutationFn: () => shareProtocol(token, relationshipId, meetingId, preview?.token ?? ''),
    onMutate: () => setShareFailed(false),
    onSuccess: (next) => {
      store(next);
      setPreview(null);
      setMessage({ text: text.sharedDone(next.links.map((link) => link.name)) });
      // Kopf und Phasen kennen jetzt den abgeschlossenen Termin
      void client.invalidateQueries({
        predicate: (entry) =>
          entry.queryKey.includes(meetingId) && !entry.queryKey.includes('danach'),
      });
    },
    onError: () => setShareFailed(true),
  });

  // Was ins Protokoll geht: nicht intern, nicht verworfen (offene Ergänzungen mitgezählt)
  const shared = view.points.filter((point) => !point.internal);
  const settled = shared.filter((point) => point.accepted === true);
  const open = view.points.filter((point) => point.accepted === null);
  const fromTranscript = open.some((point) => point.origin === 'transcript');
  const counts = { zusage: 0, entscheidung: 0, frage: 0, aenderung: 0 };
  for (const point of shared) counts[point.kind] += 1;
  const commitments = settled.filter((point) => point.kind === 'zusage');
  const theirs = shared.filter((point) => point.kind === 'zusage' && point.side === 'supplier');
  const ours = shared.filter((point) => point.kind === 'zusage' && point.side === 'buyer');
  const both = shared.filter((point) => point.kind === 'zusage' && point.side === 'both');
  const maxSide = Math.max(1, ours.length + both.length, theirs.length + both.length);
  const confirmers = [
    ...new Set(
      shared
        .filter((point) => point.kind === 'zusage')
        .flatMap((point) => point.people.filter((person) => person.side === 'supplier'))
        .map((person) => person.name)
        .filter((name) =>
          view.participants.some((person) => person.side === 'supplier' && person.name === name),
        ),
    ),
  ];
  const sideText = (side: MeetingPoint['side']) =>
    side === 'supplier'
      ? supplier
      : side === 'buyer'
        ? text.sides.buyer
        : side
          ? text.sides.both
          : null;
  const dueText = (point: MeetingPoint) =>
    point.dueOn
      ? point.dueFrom
        ? text.dueFrom(times.month(point.dueOn))
        : text.due(format.date(point.dueOn))
      : null;
  const protocol = view.protocol;
  const linkNames = view.links.map((link) => link.name);
  const allConfirmed =
    protocol !== null &&
    view.links.length > 0 &&
    view.links.every((link) => link.result === 'confirmed');
  const pointLabel = (point: MeetingPoint) =>
    point.agendaPosition ? text.point(point.agendaPosition) : null;

  const needsDue = (point: MeetingPoint) => point.kind === 'zusage' && !point.dueOn;
  const decide = async (point: MeetingPoint, decision: 'uebernehmen' | 'verwerfen') => {
    const due = dues[point.id];
    if (decision === 'uebernehmen' && needsDue(point) && !due) {
      setDueErrors((current) => ({ ...current, [point.id]: text.dueMissing }));
      return;
    }
    setDueErrors((current) => ({ ...current, [point.id]: '' }));
    setBusy(point.id);
    try {
      store(
        await decidePoint(
          token,
          relationshipId,
          meetingId,
          point.id,
          decision,
          decision === 'uebernehmen' && needsDue(point) ? due : undefined,
        ),
      );
      setMessage({ text: decision === 'uebernehmen' ? text.accepted : text.discarded });
    } catch {
      setMessage({ text: text.decideFailed, tone: 'warning' });
    } finally {
      setBusy(null);
    }
  };

  const blockedText =
    view.transcript.status === 'fetched' || view.transcript.status === 'deleted'
      ? null
      : view.transcript.blocked === 'zustimmung_fehlt'
        ? text.noTranscript.zustimmung_fehlt(view.consent.missing.join(', '))
        : view.transcript.blocked === 'betriebsvereinbarung_fehlt'
          ? text.noTranscript.betriebsvereinbarung_fehlt
          : view.transcript.blocked
            ? text.noTranscript.other
            : null;
  const held =
    view.heldFrom && view.heldUntil
      ? `${times.day(view.heldFrom)}, ${times.time(view.heldFrom)}–${times.time(view.heldUntil)}`
      : times.day(view.startsAt);
  const steps: { key: string; state: StepState; title: string; detail: string }[] = [
    {
      key: 'meeting',
      state: 'done',
      title: text.steps.meeting,
      detail: text.steps.meetingDetail(held, view.counts.captured),
    },
    {
      key: 'draft',
      state: view.draftAt ? 'done' : 'current',
      title: text.steps.draft,
      detail: view.draftAt
        ? text.steps.draftDetail(
            times.time(view.draftAt),
            view.transcript.status === 'fetched' || view.transcript.status === 'deleted',
            view.points.some((point) => point.origin === 'notes'),
          )
        : text.steps.draftLater,
    },
    {
      key: 'review',
      state: protocol ? 'done' : view.draftAt ? 'current' : 'open',
      title: text.steps.review,
      detail: protocol
        ? text.reviewShared(times.dayTime(protocol.sharedAt))
        : text.steps.reviewDetail(open.length),
    },
    {
      key: 'confirm',
      state: allConfirmed ? 'done' : protocol ? 'current' : 'open',
      title: text.steps.confirm(supplier),
      detail:
        protocol && view.links.length > 0
          ? text.confirmState(
              view.links.map((link) => ({
                name: link.name,
                status: text.linkStatus[link.result ?? 'open'],
              })),
            )
          : text.steps.confirmDetail(confirmers),
    },
    {
      key: 'file',
      state: allConfirmed ? 'done' : 'open',
      title: text.steps.file,
      detail: text.steps.fileDetail,
    },
  ];

  const goalTone = (status: string | null): SoWhatTone =>
    status === 'reached' ? 'success' : status === 'partly' ? 'warning' : 'danger';
  const deckData = deck.data?.deck;

  return (
    <div className="flex flex-col gap-5.5" data-slot="after-phase">
      {message && (
        <StatusLine
          message={message.text}
          {...(message.tone ? { tone: message.tone } : {})}
          onHidden={() => setMessage(null)}
        />
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {open.length > 0 ? (
            <NextCard
              kicker={text.nextKicker(supplier)}
              title={text.nextTitle(open.length, fromTranscript)}
              text={text.nextText(view.counts.captured, open.length, supplier, fromTranscript)}
              action={{ label: text.review, onClick: () => scrollTo('ergaenzungen') }}
              secondary={
                fromTranscript ? (
                  <Button variant="dark" onClick={() => scrollTo('transkript')}>
                    {text.showTranscript}
                  </Button>
                ) : undefined
              }
            />
          ) : protocol ? (
            <NextCard
              kicker={text.sharedKicker(times.dayTime(protocol.sharedAt))}
              title={text.sharedTitle(supplier)}
              text={text.sharedText(linkNames, times.short(view.heldFrom ?? view.startsAt))}
              action={{ label: text.toAkte, href: `/beziehungen/${relationshipId}` }}
              renderLink={routerLink}
            />
          ) : view.canDecide ? (
            <NextCard
              kicker={text.nextKicker(supplier)}
              title={text.shareTitle(supplier)}
              text={text.shareText(shared.length, confirmers)}
              action={{
                label: text.shareAction,
                onClick: () => openShare.mutate(),
                loading: openShare.isPending,
              }}
            />
          ) : null}
          <SoWhat
            heading={text.summaryHeading}
            sources={[
              text.sources.captured,
              ...(view.transcript.status === 'fetched' ? [text.sources.transcript] : []),
              ...(view.points.some((point) => point.origin === 'notes')
                ? [text.sources.notes]
                : []),
              ...(view.goals.length > 0 ? [text.sources.briefing] : []),
            ]}
            statement={`${text.statement(shared.length, counts)}${
              counts.zusage > 0
                ? ` ${text.carried(supplier, theirs.length, ours.length, both.length)}`
                : ''
            }`}
            points={view.goals
              .filter((goal) => goal.status)
              .map((goal) => ({
                key: goal.id,
                status: text.goal(goal.position),
                tone: goalTone(goal.status),
                text: text.goalLine(goal.status ? text.goalStatus[goal.status] : '', goal.reason),
              }))}
            source={
              <>
                {blockedText && <span className="block">{blockedText}</span>}
                {view.goals.length > 0 && text.goalsPrivate}
              </>
            }
          >
            {counts.zusage > 0 && (
              <Mirror
                own={{
                  percent: ((ours.length + both.length) / maxSide) * 100,
                  value: String(ours.length + both.length),
                  text: text.mirrorOwn,
                }}
                counterpart={{
                  percent: ((theirs.length + both.length) / maxSide) * 100,
                  value: String(theirs.length + both.length),
                  text: text.mirrorTheirs(supplier),
                }}
                label={text.mirrorLabel(
                  ours.length + both.length,
                  theirs.length + both.length,
                  supplier,
                )}
              />
            )}
          </SoWhat>

          {open.length > 0 && (
            <section id="ergaenzungen" className="scroll-mt-6">
              <AiDraft
                heading={text.supplementsHeading(open.length, fromTranscript)}
                sourcesLabel={text.supplementsSources}
                sources={[
                  ...(open.some((point) => point.origin === 'transcript')
                    ? [
                        {
                          key: 'transkript',
                          label: text.sourceTranscript(times.day(view.startsAt)),
                        },
                      ]
                    : []),
                  ...(open.some((point) => point.origin === 'notes')
                    ? [{ key: 'notizen', label: text.sourceNotes }]
                    : []),
                ]}
              >
                <ul className="flex flex-col gap-2">
                  {open.map((point) => (
                    <li key={point.id}>
                      <CapturedPoint
                        kind={[
                          text.kinds[point.kind],
                          pointLabel(point),
                          point.kind === 'frage' && point.people[0]
                            ? text.addressed(point.people[0].name)
                            : null,
                          point.related ? text.related(point.related.text) : null,
                          point.internal ? text.internal : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        tone={point.kind === 'frage' ? 'question' : 'default'}
                        title={
                          point.kind === 'aenderung' && point.target
                            ? text.wasOpen(format.date(point.target.dueOn))
                            : point.text
                        }
                        detail={
                          <>
                            {point.kind === 'aenderung' && point.target && (
                              <span className="block">
                                {point.change && 'dueOn' in point.change
                                  ? text.changeDue(
                                      point.target.title,
                                      format.date(point.change.dueOn),
                                    )
                                  : text.changeKept(point.target.title)}
                              </span>
                            )}
                            <span className="block">
                              {point.quote
                                ? text.quote(point.quote, point.quoteBy, point.quoteAt)
                                : point.sourceText
                                  ? text.fromNotes(point.sourceText)
                                  : null}
                            </span>
                          </>
                        }
                        action={
                          <div className="flex flex-col gap-2">
                            {/* K3-f.3b (E-K3-34): Frist einer ergänzten Zusage über den Knöpfen */}
                            {needsDue(point) && (
                              <div className="w-44">
                                <FormField
                                  label={text.dueLabel}
                                  error={dueErrors[point.id] || undefined}
                                >
                                  {(field) => (
                                    <Input
                                      {...field}
                                      type="date"
                                      min={addDay(view.startsAt.slice(0, 10))}
                                      value={dues[point.id] ?? ''}
                                      onChange={(event) =>
                                        setDues((current) => ({
                                          ...current,
                                          [point.id]: event.target.value,
                                        }))
                                      }
                                    />
                                  )}
                                </FormField>
                              </div>
                            )}
                            <div className="flex flex-wrap gap-2">
                              <Button
                                variant="secondary"
                                size="sm"
                                aria-label={text.discardLabel(point.text)}
                                disabled={busy !== null}
                                onClick={() => void decide(point, 'verwerfen')}
                              >
                                {text.discard}
                              </Button>
                              <Button
                                size="sm"
                                aria-label={text.acceptLabel(point.text)}
                                loading={busy === point.id}
                                disabled={busy !== null && busy !== point.id}
                                onClick={() => void decide(point, 'uebernehmen')}
                              >
                                {text.accept}
                              </Button>
                            </div>
                          </div>
                        }
                      />
                    </li>
                  ))}
                </ul>
              </AiDraft>
            </section>
          )}

          {commitments.length > 0 && (
            <RowGroup tone="shared" label={text.commitments(commitments.length, supplier)}>
              {commitments.map((point) => {
                const owner = point.people[0];
                return (
                  <Row
                    key={point.id}
                    lead={
                      <Monogram
                        name={point.side === 'supplier' ? supplier : (owner?.name ?? ownName)}
                        tone={
                          point.side === 'supplier'
                            ? 'petrol'
                            : point.side === 'both'
                              ? 'shared'
                              : 'ink'
                        }
                      />
                    }
                    title={point.text}
                    detail={[
                      sideText(point.side),
                      point.people.map((person) => person.name).join(' mit ') || text.ownerOpen,
                      dueText(point),
                      point.origin === 'human'
                        ? text.capturedAt(times.time(point.capturedAt))
                        : text.supplementAt(point.quoteAt),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    wrap
                  />
                );
              })}
            </RowGroup>
          )}

          {settled.some((point) => point.kind !== 'zusage') && (
            <RowGroup tone="shared" label={text.decisions}>
              {settled
                .filter((point) => point.kind !== 'zusage')
                .map((point) => {
                  const at = point.quoteAt ?? times.time(point.capturedAt);
                  const origin = point.origin === 'human' ? text.captured : text.supplemented;
                  return (
                    <Row
                      key={point.id}
                      title={
                        point.kind === 'aenderung' && point.target
                          ? point.change && 'dueOn' in point.change
                            ? text.changeDue(point.target.title, format.date(point.change.dueOn))
                            : text.changeKept(point.target.title)
                          : point.text
                      }
                      detail={
                        point.kind === 'entscheidung'
                          ? text.decisionDetail(
                              point.people[0]?.name ?? null,
                              sideText(point.side),
                              at,
                              origin,
                            )
                          : point.kind === 'frage'
                            ? text.questionDetail(point.people[0]?.name ?? null, at, origin)
                            : text.changeDetail(at, origin)
                      }
                      wrap
                    />
                  );
                })}
            </RowGroup>
          )}

          <NotesCard
            view={view}
            relationshipId={relationshipId}
            meetingId={meetingId}
            onDone={(next, added) => {
              store(next);
              setMessage({ text: text.notesDone(added) });
            }}
          />

          <section id="transkript" aria-label={text.transcriptHeading} className="scroll-mt-6">
            {transcript}
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.nextHeading}>
            {steps.map((step, index) => (
              <Row
                key={step.key}
                lead={
                  <StepRing
                    state={step.state}
                    number={index + 1}
                    doneLabel={text.stepDone}
                    size="sm"
                  />
                }
                title={step.title}
                detail={step.detail}
                wrap
              />
            ))}
          </RowGroup>
          <RowGroup tone="shared" label={text.protocolHeading(supplier)}>
            {protocol ? (
              <Row
                title={text.protocolTitle(protocol.items.length)}
                detail={text.protocolShared(
                  times.dayTime(protocol.sharedAt),
                  protocol.sharedByName,
                )}
                wrap
              />
            ) : (
              <Row
                title={text.protocolTitle(shared.length)}
                detail={text.protocolDetail(counts, open.filter((point) => !point.internal).length)}
                wrap
              />
            )}
          </RowGroup>
          {view.links.length > 0 && (
            <RowGroup tone="shared" label={text.linksHeading}>
              {view.links.map((link) => (
                <Row
                  key={link.name}
                  lead={<Monogram name={link.name} tone="petrol" />}
                  title={link.name}
                  detail={text.linkCount(link.count)}
                  value={
                    <Badge
                      variant={
                        link.result === 'confirmed'
                          ? 'success'
                          : link.result === 'declined'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {text.linkStatus[link.result ?? 'open']}
                    </Badge>
                  }
                  wrap
                />
              ))}
            </RowGroup>
          )}
          <PrivateNote
            title={text.privateHeading}
            chip={text.privateChip}
            label={text.privateHeading}
          >
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {view.counts.privateNotes > 0 && (
                <li>{text.privateNotes(view.counts.privateNotes)}</li>
              )}
              {view.counts.internal > 0 && <li>{text.internalPoints(view.counts.internal)}</li>}
              {view.goals.length > 0 && <li>{text.goalsCheck}</li>}
              {view.points.some((point) => point.quote) && <li>{text.quotes}</li>}
              {view.transcript.deleteAfter && view.transcript.status === 'fetched' && (
                <li>
                  {text.transcriptKept(format.date(view.transcript.deleteAfter.slice(0, 10)))}
                </li>
              )}
              {view.transcript.status === 'deleted' && <li>{text.transcriptDeleted}</li>}
            </ul>
          </PrivateNote>
          <LinkList
            label={text.links}
            items={[
              {
                key: 'im-termin',
                href: `/termine/${meetingId}?phase=im_termin`,
                title: text.linkMeeting,
                status: text.linkMeetingDetail,
              },
              ...(deckData
                ? [
                    {
                      key: 'deck',
                      href: `/termine/${meetingId}/deck`,
                      title: text.linkDeck,
                      status:
                        deckData.status === 'shared' && deckData.sharedAt
                          ? text.deckShared(
                              deckData.version,
                              format.date(deckData.sharedAt.slice(0, 10)),
                            )
                          : text.deckDraft(deckData.version),
                    },
                  ]
                : []),
            ]}
            renderLink={routerLink}
          />
        </aside>
      </div>
      {/* E-K0-01: Dialog „So teilen“; Teilen bindet gegenüber und braucht das Token */}
      <ReleaseDialog
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={text.dialogTitle}
        subtitle={preview ? text.dialogSubtitle(preview.supplier) : undefined}
        closeLabel={text.dialogClose}
        actions={
          <>
            <Button
              variant="mint"
              loading={share.isPending}
              disabled={!preview?.token}
              onClick={() => share.mutate()}
            >
              {text.dialogShare}
            </Button>
            <Button variant="secondary" onClick={() => setPreview(null)}>
              {text.dialogCancel}
            </Button>
          </>
        }
      >
        {preview && <SharePreview preview={preview} />}
        {shareFailed && (
          <p role="alert" className="text-destructive text-sm">
            {text.shareFailed}
          </p>
        )}
      </ReleaseDialog>
    </div>
  );
}

/** Inhalt von „So teilen“: was geteilt wird, wer bestätigt, was gebucht wird */
function SharePreview({ preview }: { preview: ProtocolSharePreview }) {
  const text = useMessages(afterMessages);
  const format = useFormat();
  const counts = { zusage: 0, entscheidung: 0, frage: 0, aenderung: 0 };
  for (const item of preview.items) counts[item.kind] += 1;
  return (
    <>
      {preview.blocked && (
        <StatusLine
          tone="warning"
          message={
            preview.blocked === 'ergaenzungen_offen'
              ? text.dialogBlockedOpen
              : text.dialogBlockedDue(preview.missingDue)
          }
        />
      )}
      <RowGroup label={text.dialogWhat}>
        <Row
          title={text.dialogItems(preview.items.length)}
          detail={`${text.protocolDetail(counts, 0)} · ${text.dialogWithout}`}
          wrap
        />
        {preview.internal > 0 && <Row title={text.dialogInternal(preview.internal)} wrap />}
      </RowGroup>
      {(preview.recipients.length > 0 || preview.withoutAddress.length > 0) && (
        <RowGroup label={text.dialogWho}>
          {preview.recipients.map((recipient) => (
            <Row
              key={recipient.name}
              lead={<Monogram name={recipient.name} tone="petrol" />}
              title={recipient.name}
              detail={text.dialogRecipient(recipient.count)}
              wrap
            />
          ))}
          {preview.withoutAddress.length > 0 && (
            <Row title={text.dialogNoAddress(preview.withoutAddress)} wrap />
          )}
        </RowGroup>
      )}
      {preview.changes.length > 0 && (
        <RowGroup label={text.dialogChanges}>
          {preview.changes.map((change) => (
            <Row
              key={change.title}
              title={
                change.dueOn
                  ? text.changeDue(change.title, format.date(change.dueOn))
                  : text.changeKept(change.title)
              }
              wrap
            />
          ))}
        </RowGroup>
      )}
      <p className="text-detail text-muted-foreground">{text.dialogNote}</p>
    </>
  );
}

/** Eigene Notizen als Quelle (E-K3-29) */
function NotesCard({
  view,
  relationshipId,
  meetingId,
  onDone,
}: {
  view: DanachView;
  relationshipId: string;
  meetingId: string;
  onDone: (next: DanachView, added: number) => void;
}) {
  const text = useMessages(afterMessages);
  const token = useToken();
  const [notes, setNotes] = useState(view.notes ?? '');
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  if (!view.canDecide) return null;
  const submit = async () => {
    if (!notes.trim()) return setError(text.notesEmpty);
    setError(undefined);
    setBusy(true);
    try {
      const next = await evaluateNotes(token, relationshipId, meetingId, notes.trim());
      // Ein neuer Lauf ersetzt offene Ergänzungen aus Notizen: offen ist, was er gefunden hat
      onDone(
        next,
        next.points.filter((point) => point.origin === 'notes' && point.accepted === null).length,
      );
    } catch {
      setError(text.decideFailed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div id="eigene-notizen" className="scroll-mt-6">
      <SectionCard label={text.notesHeading}>
        <div className="flex flex-col gap-3">
          <p className="text-detail text-muted-foreground">{text.notesHint}</p>
          <FormField label={text.notesLabel} error={error}>
            {(field) => (
              <Textarea
                {...field}
                rows={4}
                maxLength={20_000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            )}
          </FormField>
          <Button
            variant="secondary"
            className="self-start"
            loading={busy}
            onClick={() => void submit()}
          >
            {text.notesSubmit}
          </Button>
        </div>
      </SectionCard>
    </div>
  );
}
