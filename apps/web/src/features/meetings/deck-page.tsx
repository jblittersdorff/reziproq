import {
  type DeckView,
  type MeetingObject,
  meetingHref,
  meetingPhases,
  type SlideView,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChartColumns } from '@/components/ui/chart-card';
import { DateCircle } from '@/components/ui/date-circle';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { PhaseSwitch } from '@/components/ui/phase-switch';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Slide } from '@/components/ui/slide';
import { StatusLine } from '@/components/ui/status-line';
import { useAsk } from '@/features/prompt/ask-context';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import {
  buildDeck,
  deckQueryOptions,
  meetingDocumentsQueryOptions,
  meetingObjectQueryOptions,
} from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { deckMessages } from './deck-messages';

// DK-01 (K3-d.3, E-K3-3, E-K3-24): Deck zum Termin nach Vorlage J-Deck. Kopf wie der Termin
// (‹ Termin, Datumskreis, Titel, graue Zeile, Frag zum Termin, Phasen), Als Nächstes, links die
// Folien, in der Mitte die gewählte Folie 16:10 mit der privaten Sprechernotiz, rechts was die
// Folie trägt und die Uploads. Bewusst abweichend von der Vorlage: „Präsentation starten“ kommt mit
// der Moderation (K3-e); die Prüfung vor dem Teilen, „So teilen“ und „Geprüft vor dem Teilen“
// kommen mit K3-d.4. Bis dahin nennt Als Nächstes die Lücken.

const zone = 'Europe/Berlin';
const typeLabels: Record<string, string> = { jbp: 'JBP', qbr: 'QBR', quarterly_review: 'QBR' };

function useDates() {
  const { locale } = useLocale();
  const tag = locale === 'de' ? 'de-DE' : 'en-GB';
  const weekday = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: zone });
  const dayMonth = new Intl.DateTimeFormat(tag, {
    day: '2-digit',
    month: '2-digit',
    timeZone: zone,
  });
  const time = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', timeZone: zone });
  const short = (value: Date) =>
    `${weekday.format(value).replace('.', '')} ${dayMonth.format(value)}`;
  return {
    /** „Fr 27.11.“ */
    day: (iso: string) => short(new Date(iso)),
    /** „Fr 27.11., 12:05“ */
    dayTime: (iso: string) => `${short(new Date(iso))}, ${time.format(new Date(iso))}`,
    iso: (iso: string) =>
      new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: zone,
      }).format(new Date(iso)),
    date: (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`,
  };
}

export function DeckPage({ meetingId, slide }: { meetingId: string; slide?: number | undefined }) {
  const text = useMessages(deckMessages);
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const meeting = useQuery({
    ...meetingObjectQueryOptions(accessToken, meetingId),
    enabled: accessToken !== '',
  });
  const relationshipId = meeting.data?.relationshipId ?? '';
  const deck = useQuery({
    ...deckQueryOptions(accessToken, relationshipId, meetingId),
    enabled: accessToken !== '' && relationshipId !== '',
  });
  const type = meeting.data ? (typeLabels[meeting.data.type] ?? null) : null;
  useDocumentTitle(meeting.data ? text.title(type) : text.loading);
  if (meeting.isError || deck.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle
          title={text.failed}
          back={
            <BackLink
              label={text.backToMeeting}
              href={meetingHref(meetingId, 'vorbereiten')}
              renderLink={routerLink}
            />
          }
        />
        <ErrorState
          title={text.failed}
          action={
            <Button variant="secondary" onClick={() => void deck.refetch()}>
              {text.retry}
            </Button>
          }
        />
      </div>
    );
  }
  if (!meeting.data || !deck.data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  return (
    <DeckContent
      meeting={meeting.data}
      view={deck.data}
      type={type}
      selected={slide ?? 1}
      accessToken={accessToken}
    />
  );
}

function DeckContent({
  meeting,
  view,
  type,
  selected,
  accessToken,
}: {
  meeting: MeetingObject;
  view: DeckView;
  type: string | null;
  selected: number;
  accessToken: string;
}) {
  const text = useMessages(deckMessages);
  const { locale } = useLocale();
  const dates = useDates();
  const ask = useAsk();
  const client = useQueryClient();
  const [failed, setFailed] = useState(false);
  const build = useMutation({
    mutationFn: () => buildDeck(accessToken, view.meeting.relationshipId, view.meeting.id),
    onMutate: () => setFailed(false),
    onSuccess: (result) =>
      client.setQueryData(
        deckQueryOptions(accessToken, view.meeting.relationshipId, view.meeting.id).queryKey,
        result,
      ),
    onError: () => setFailed(true),
  });
  const documents = useQuery({
    ...meetingDocumentsQueryOptions(accessToken, view.meeting.relationshipId, view.meeting.id),
    enabled: accessToken !== '',
  });
  const deck = view.deck;
  const base = `/termine/${view.meeting.id}/deck`;
  const current = deck?.slides.find((entry) => entry.position === selected) ?? deck?.slides[0];
  const gaps = deck?.slides.filter((entry) => entry.gap).map((entry) => entry.position) ?? [];
  const meetingDay = dates.day(view.meeting.startsAt);

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        back={
          <BackLink
            label={view.meeting.title}
            href={meetingHref(view.meeting.id, 'vorbereiten')}
            renderLink={routerLink}
          />
        }
        lead={<DateCircle date={dates.iso(view.meeting.startsAt)} locale={locale} next />}
        title={text.title(type)}
        where={
          deck
            ? text.sub(
                type,
                deck.slideCount,
                deck.uploadPages,
                deck.version,
                dates.dayTime(deck.builtAt),
                deck.contributions,
              )
            : text.subEmpty
        }
        aside={
          <Button
            variant="secondary"
            onClick={() => ask({ supplier: view.meeting.relationshipId })}
          >
            {text.ask}
          </Button>
        }
      />
      <PhaseSwitch
        label={text.phasesLabel}
        items={meetingPhases.map((key) => ({
          key,
          label: text.phases[key],
          href: meetingHref(meeting.id, key),
        }))}
        shown="vorbereiten"
        current={meeting.phase}
        currentLabel={text.now}
        renderLink={routerLink}
      />
      {failed && <StatusLine message={text.buildFailed} tone="warning" />}
      {deck ? (
        <NextCard
          kicker={text.nextKicker(meetingDay)}
          title={gaps.length > 0 ? text.nextGaps(gaps) : text.nextReview}
          text={gaps.length > 0 ? text.nextGapsText : text.nextReviewText}
          action={{
            label: text.viewSlide(gaps[0] ?? 1),
            href: `${base}?folie=${gaps[0] ?? 1}`,
          }}
          {...(view.canBuild
            ? {
                secondary: (
                  <Button variant="dark" loading={build.isPending} onClick={() => build.mutate()}>
                    {text.rebuild}
                  </Button>
                ),
              }
            : {})}
          renderLink={routerLink}
        />
      ) : (
        <NextCard
          kicker={
            view.meeting.contributionsDue
              ? text.beforeKicker(dates.dayTime(view.meeting.contributionsDue))
              : text.nextKicker(meetingDay)
          }
          title={text.beforeTitle}
          text={view.canBuild ? text.beforeText : text.beforeTextShared}
          action={
            view.canBuild
              ? { label: text.buildNow, onClick: () => build.mutate(), loading: build.isPending }
              : { label: text.backToMeeting, href: meetingHref(view.meeting.id, 'vorbereiten') }
          }
          renderLink={routerLink}
        />
      )}
      {deck && current && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5.5 wide:grid-cols-[--spacing(65)_minmax(0,1fr)_--spacing(75)] wide:items-start">
          <RowGroup label={text.slides}>
            {deck.slides.map((entry) => (
              <Row
                key={entry.id}
                href={`${base}?folie=${entry.position}`}
                current={entry.id === current.id}
                lead={
                  <span className="w-6 font-display font-semibold text-muted-foreground text-sm tabular-nums">
                    {entry.position}
                  </span>
                }
                title={entry.title}
                value={chipOf(entry, text.chips)}
                renderLink={routerLink}
              />
            ))}
          </RowGroup>
          <div className="flex min-w-0 flex-col gap-4">
            <SlidePreview entry={current} view={view} />
            <PrivateNote title={text.speakerNote} chip={text.privateChip} label={text.speakerNote}>
              <p className="whitespace-pre-line text-base">{current.speakerNote ?? text.noNote}</p>
            </PrivateNote>
          </div>
          <aside className="flex min-w-0 flex-col gap-5.5">
            <RowGroup label={text.aboutTitle}>
              {current.agendaPosition && (
                <Row
                  title={text.agendaPoint}
                  detail={[current.agendaPosition, current.agendaTitle].filter(Boolean).join(' · ')}
                  wrap
                />
              )}
              <Row
                title={text.visible}
                detail={text.visibleDraft}
                value={<Badge>{text.visibleChip}</Badge>}
                wrap
              />
              {current.chart && <Row title={text.chart} detail={text.chartKind} wrap />}
              <Row
                title={text.sources}
                detail={
                  current.sources.length > 0
                    ? current.sources
                        .map((source) =>
                          source.date
                            ? `${source.title} · ${dates.date(source.date)}`
                            : source.title,
                        )
                        .join(', ')
                    : text.noSources
                }
                wrap
              />
            </RowGroup>
            {documents.data && documents.data.documents.length > 0 && (
              <div className="flex flex-col gap-2">
                <RowGroup label={text.uploads}>
                  {documents.data.documents.map((document) => (
                    <Row
                      key={document.id}
                      title={document.title}
                      detail={text.uploadRow(
                        document.uploadedByName,
                        document.kind,
                        document.shownPages,
                        document.pages,
                        document.agendaPosition,
                      )}
                      {...(document.fontPages.length > 0
                        ? { value: <Badge variant="warning">{text.fontsChip}</Badge> }
                        : {})}
                      wrap
                    />
                  ))}
                </RowGroup>
                <p className="px-1 text-detail text-muted-foreground">{text.uploadsNote}</p>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

/** Status als Text (Designsprache): Upload, Lücke, Schrift prüfen */
function chipOf(entry: SlideView, chips: { upload: string; gap: string; fonts: string }) {
  if (entry.gap) return <Badge variant="warning">{chips.gap}</Badge>;
  if (entry.upload?.pages.some((page) => page.fontsReplaced.length > 0)) {
    return <Badge variant="warning">{chips.fonts}</Badge>;
  }
  if (entry.kind === 'upload') return <Badge>{chips.upload}</Badge>;
  return undefined;
}

/** Die gewählte Folie: je Art Inhalt, unten die Quelle */
function SlidePreview({ entry, view }: { entry: SlideView; view: DeckView }) {
  const text = useMessages(deckMessages);
  const dates = useDates();
  const label = text.slideLabel(entry.position);
  const source = entry.sources
    .map((item) => (item.date ? `${item.title} · ${dates.date(item.date)}` : item.title))
    .join(' · ');
  const kicker = text.kicker(entry.agendaPosition, entry.agendaTitle);
  if (entry.kind === 'title') {
    return (
      <Slide label={label} dark kicker={entry.claim} title={entry.title}>
        {entry.lines.map((line) => (
          <p key={line} className="text-on-dark-muted">
            {line}
          </p>
        ))}
      </Slide>
    );
  }
  if (entry.gap) {
    return (
      <Slide label={label} gap kicker={kicker} title={text.gapTitle(entry.gapPerson)}>
        {entry.lines.map((line) => (
          <p key={line} className="text-muted-strong">
            {line}
          </p>
        ))}
      </Slide>
    );
  }
  if (entry.chart) {
    const chart = entry.chart;
    const values = chart.points.map((point) => point.value);
    const top = Math.max(...values, chart.target ?? 0);
    const span = Math.max(1, top - chart.axisFrom);
    const unit = chart.unit === '%' ? ' %' : ` ${chart.unit}`;
    const share = (value: number) => (value - chart.axisFrom) / span;
    return (
      <Slide
        label={label}
        kicker={kicker}
        title={entry.claim ?? entry.title}
        source={[text.axis(entry.title, entry.chart.unit, entry.chart.axisFrom), source]
          .filter(Boolean)
          .join(' · ')}
      >
        <ChartColumns
          label={text.chartLabel(entry.title)}
          items={entry.chart.points.map((point) => ({
            key: point.label,
            label: point.label,
            value: `${point.value}${unit}`,
            share: share(point.value),
          }))}
          {...(entry.chart.target !== null
            ? {
                target: {
                  share: share(entry.chart.target),
                  label: text.target(`${entry.chart.target}${unit}`),
                },
              }
            : {})}
        />
      </Slide>
    );
  }
  if (entry.upload) {
    const upload = entry.upload;
    return (
      <Slide
        label={label}
        kicker={kicker}
        title={entry.title}
        source={[
          text.uploadOf(upload.by, upload.kind, upload.pages.length, upload.totalPages),
          source,
        ]
          .filter(Boolean)
          .join(' · ')}
      >
        <ol className="flex flex-col gap-2.5">
          {upload.pages.map((page) => (
            <li key={page.page} className="flex flex-col gap-0.5 rounded-md bg-paper px-3 py-2">
              <b className="font-semibold text-ink text-sm">
                {text.page(upload.kind, page.page)}
                {page.title ? ` · ${page.title}` : ''}
              </b>
              <span className="line-clamp-2 text-detail text-muted-strong">
                {page.text.replace(page.title ?? '', '').trim()}
              </span>
              {page.fontsReplaced.length > 0 && (
                <span className="text-detail text-warning-soft-foreground">
                  {text.fontsReplaced(page.fontsReplaced)}
                </span>
              )}
            </li>
          ))}
        </ol>
      </Slide>
    );
  }
  return (
    <Slide
      label={label}
      kicker={kicker}
      title={entry.claim ?? entry.title}
      {...(source ? { source } : {})}
    >
      <ul className="flex flex-col gap-1.5">
        {entry.lines.map((line) => (
          <li key={line} className="text-base text-text">
            {line}
          </li>
        ))}
      </ul>
    </Slide>
  );
}

/**
 * Zeile „Deck“ in Vorbereiten (K3-d.3): wie viele Folien und Lücken, sonst wann Reziproq baut; führt
 * zur Seite Deck.
 */
export function DeckRow({
  relationshipId,
  meetingId,
}: {
  relationshipId: string;
  meetingId: string;
}) {
  const text = useMessages(deckMessages);
  const dates = useDates();
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const query = useQuery({
    ...deckQueryOptions(accessToken, relationshipId, meetingId),
    enabled: accessToken !== '',
  });
  const view = query.data;
  if (!view) return null;
  const deck = view.deck;
  return (
    <RowGroup label={text.rowLabel}>
      <Row
        href={`/termine/${meetingId}/deck`}
        title={text.rowTitle}
        detail={
          deck
            ? text.rowBuilt(deck.slideCount, deck.gaps, dates.dayTime(deck.builtAt))
            : view.meeting.contributionsDue
              ? text.rowLater(dates.dayTime(view.meeting.contributionsDue))
              : text.subEmpty
        }
        wrap
        renderLink={routerLink}
      />
    </RowGroup>
  );
}
