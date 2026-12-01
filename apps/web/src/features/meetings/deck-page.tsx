import {
  type DeckSharePreview,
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
import { Checkbox } from '@/components/ui/checkbox';
import { DateCircle } from '@/components/ui/date-circle';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { PhaseSwitch } from '@/components/ui/phase-switch';
import { PrivateNote } from '@/components/ui/private-note';
import { ReleaseDialog } from '@/components/ui/release-dialog';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Slide } from '@/components/ui/slide';
import { StatusLine } from '@/components/ui/status-line';
import { useAsk } from '@/features/prompt/ask-context';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import {
  buildDeck,
  deckQueryOptions,
  deckSharePreview,
  meetingDocumentsQueryOptions,
  meetingObjectQueryOptions,
  removeDeckHits,
  shareDeck,
  supplierDeckQueryOptions,
} from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { deckMessages } from './deck-messages';
import { useStartPresentation } from './presentation-channel';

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
  const startPresentation = useStartPresentation();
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
  // K3-d.4: Prüfung vor dem Teilen und Teilen (DK-01 Schritt 3 und 4)
  const check = deck?.check ?? null;
  const shared = deck?.status === 'shared';
  const hitPositions = [...new Set(check?.hits.map((hit) => hit.position) ?? [])];
  const privateHits = check?.hits.filter((hit) => hit.kind !== 'euro').length ?? 0;
  // „Mit Rheintal teilen bis“: drei Tage vor dem Termin (Vorlage J-Deck)
  const shareBy = dates.day(
    new Date(new Date(view.meeting.startsAt).getTime() - 3 * 86_400_000).toISOString(),
  );
  const deckKey = deckQueryOptions(
    accessToken,
    view.meeting.relationshipId,
    view.meeting.id,
  ).queryKey;
  const [preview, setPreview] = useState<DeckSharePreview | null>(null);
  const [released, setReleased] = useState<string[]>([]);
  const [shareFailed, setShareFailed] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const openShare = useMutation({
    mutationFn: async (removeKeys: string[]) => {
      if (removeKeys.length > 0) {
        client.setQueryData(
          deckKey,
          await removeDeckHits(
            accessToken,
            view.meeting.relationshipId,
            view.meeting.id,
            removeKeys,
          ),
        );
      }
      return deckSharePreview(accessToken, view.meeting.relationshipId, view.meeting.id);
    },
    onMutate: () => {
      setFailed(false);
      setShareFailed(false);
    },
    onSuccess: (result) => {
      setReleased([]);
      setPreview(result);
    },
    onError: () => setFailed(true),
  });
  const share = useMutation({
    mutationFn: () =>
      shareDeck(accessToken, view.meeting.relationshipId, view.meeting.id, {
        token: preview?.token ?? '',
        released,
      }),
    onMutate: () => setShareFailed(false),
    onSuccess: (result) => {
      client.setQueryData(deckKey, result);
      setPreview(null);
      setMessage(text.sharedDone(result.deck?.version ?? 1, view.meeting.supplier));
    },
    onError: () => setShareFailed(true),
  });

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
                deck.status === 'shared',
              )
            : text.subEmpty
        }
        aside={
          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="secondary"
              onClick={() => ask({ supplier: view.meeting.relationshipId })}
            >
              {text.ask}
            </Button>
            {/* K3-e.2 (E-K3-28, Vorlage J-Deck): Folienfenster und Moderatoransicht */}
            <Button variant="secondary" onClick={() => startPresentation(view.meeting.id)}>
              {text.present}
            </Button>
          </div>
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
      {message && <StatusLine message={message} onHidden={() => setMessage(null)} />}
      {deck && shared ? (
        <NextCard
          kicker={text.sharedKicker(deck.version, dates.dayTime(deck.sharedAt ?? deck.builtAt))}
          title={text.sharedTitle(deck.version, view.meeting.supplier)}
          text={text.sharedText}
          action={{ label: text.backToMeeting, href: meetingHref(view.meeting.id, 'vorbereiten') }}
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
      ) : deck ? (
        <NextCard
          kicker={text.shareKicker(view.meeting.supplier, shareBy)}
          title={text.checkTitle(privateHits, hitPositions.length)}
          text={text.checkText(hitPositions, gaps.length)}
          action={
            !view.canBuild
              ? { label: text.viewSlide(gaps[0] ?? 1), href: `${base}?folie=${gaps[0] ?? 1}` }
              : hitPositions.length > 0
                ? {
                    label: text.adjustAndShare(hitPositions),
                    onClick: () => openShare.mutate(check?.hits.map((hit) => hit.key) ?? []),
                    loading: openShare.isPending,
                  }
                : {
                    label: text.shareOpen,
                    onClick: () => openShare.mutate([]),
                    loading: openShare.isPending,
                  }
          }
          {...(view.canBuild && hitPositions.length > 0
            ? {
                secondary: (
                  <Button variant="dark" onClick={() => openShare.mutate([])}>
                    {text.shareOpen}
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
          {/* Wo ein zweiter Knopf in Als Nächstes keinen Platz hat: neu bauen unter den Folien */}
          {view.canBuild && !shared && (
            <Button
              variant="secondary"
              className="self-start wide:col-start-1"
              loading={build.isPending}
              onClick={() => build.mutate()}
            >
              {text.rebuild}
            </Button>
          )}
          <div className="flex min-w-0 flex-col gap-4 wide:col-start-2 wide:row-span-2 wide:row-start-1">
            <SlidePreview entry={current} />
            <PrivateNote title={text.speakerNote} chip={text.privateChip} label={text.speakerNote}>
              <p className="whitespace-pre-line text-base">{current.speakerNote ?? text.noNote}</p>
            </PrivateNote>
          </div>
          <aside className="flex min-w-0 flex-col gap-5.5 wide:col-start-3 wide:row-span-2 wide:row-start-1">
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
                detail={shared ? text.visibleShared(view.meeting.supplier) : text.visibleDraft}
                value={
                  shared ? (
                    <Badge variant="shared">{text.visibleSharedChip}</Badge>
                  ) : (
                    <Badge>{text.visibleChip}</Badge>
                  )
                }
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
            {check && (
              <RowGroup label={text.checked}>
                {privateHits === 0 && (
                  <Row
                    lead={<Badge variant="success">{text.checkOk}</Badge>}
                    title={text.checkNothingPrivate}
                    wrap
                  />
                )}
                <Row
                  lead={
                    <Badge variant={check.sourced === check.contentSlides ? 'success' : 'warning'}>
                      {check.sourced === check.contentSlides ? text.checkOk : text.checkReview}
                    </Badge>
                  }
                  title={text.checkSources(check.sourced, check.contentSlides)}
                  wrap
                />
                {check.hits.map((hit) => (
                  <Row
                    key={hit.key}
                    lead={
                      check.released.includes(hit.key) ? (
                        <Badge>{text.checkReleased}</Badge>
                      ) : (
                        <Badge variant="warning">{text.checkReview}</Badge>
                      )
                    }
                    title={text.checkHit(hit.position, hit.text)}
                    wrap
                  />
                ))}
                {check.gaps.length > 0 && (
                  <Row
                    lead={<Badge variant="warning">{text.checkGap}</Badge>}
                    title={text.checkGaps(check.gaps)}
                    wrap
                  />
                )}
              </RowGroup>
            )}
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
      {/* E-K0-01: Dialog „So teilen“; Teilen bindet gegenüber und braucht das Token */}
      <ReleaseDialog
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={text.dialogTitle}
        subtitle={preview ? text.dialogSubtitle(view.meeting.supplier, preview.version) : undefined}
        closeLabel={text.dialogClose}
        actions={
          <>
            <Button
              variant="mint"
              loading={share.isPending}
              disabled={!preview || preview.check.hits.some((hit) => !released.includes(hit.key))}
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
        {preview && (
          <>
            <RowGroup label={text.dialogWhat}>
              <Row title={text.dialogSlides(preview.slides)} detail={text.dialogNotes} wrap />
              {preview.check.gaps.length > 0 && (
                <Row
                  title={text.dialogGaps(preview.check.gaps.map((gap) => gap.position))}
                  detail={text.dialogGapsDetail}
                  wrap
                />
              )}
            </RowGroup>
            {preview.check.hits.length > 0 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="px-1 pb-2 font-semibold text-muted-foreground text-sm uppercase tracking-label">
                  {text.dialogHits}
                </legend>
                <div className="flex flex-col divide-y divide-row-line overflow-hidden rounded-md bg-card">
                  {preview.check.hits.map((hit) => {
                    const id = `treffer-${hit.key}`;
                    return (
                      <div key={hit.key} className="flex items-start gap-3 px-3.5 py-3">
                        <Checkbox
                          id={id}
                          className="mt-0.5"
                          checked={released.includes(hit.key)}
                          onCheckedChange={(checked) =>
                            setReleased((current) =>
                              checked === true
                                ? [...current, hit.key]
                                : current.filter((key) => key !== hit.key),
                            )
                          }
                        />
                        <label htmlFor={id} className="flex min-w-0 flex-col gap-0.5">
                          <span className="font-semibold text-ink text-row">
                            {text.dialogHit(hit.position, hit.text)}
                          </span>
                          <span className="text-detail text-muted-foreground">
                            {text.dialogRelease}
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            )}
            <p className="text-detail text-muted-foreground">
              {text.dialogNote(view.meeting.supplier)}
            </p>
            {shareFailed && (
              <p role="alert" className="text-destructive text-sm">
                {text.shareFailed}
              </p>
            )}
          </>
        )}
      </ReleaseDialog>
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
export function SlidePreview({ entry }: { entry: SlideView }) {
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

/**
 * E-K3-25 (K3-d.4): die geteilte Fassung auf der heutigen Terminseite des Lieferanten, nur lesen:
 * je Folie Titel, Aussage oder Lücke und die Quellen; ohne Sprechernotizen. Die neue Lieferantenseite
 * kommt mit K5.
 */
export function SupplierDeck({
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
    ...supplierDeckQueryOptions(accessToken, relationshipId, meetingId),
    enabled: accessToken !== '',
  });
  const deck = query.data?.deck;
  if (!deck) return null;
  return (
    <RowGroup tone="shared" label={text.supplierLabel(deck.version, dates.dayTime(deck.sharedAt))}>
      {deck.slides.map((slide) => (
        <Row
          key={slide.id}
          lead={
            <span className="w-6 font-display font-semibold text-muted-foreground text-sm tabular-nums">
              {slide.position}
            </span>
          }
          title={slide.title}
          detail={
            [
              slide.gap ? text.gapTitle(slide.gapPerson) : slide.claim,
              ...slide.lines.slice(0, 3),
              slide.sources.length > 0
                ? slide.sources
                    .map((source) =>
                      source.date ? `${source.title} · ${dates.date(source.date)}` : source.title,
                    )
                    .join(', ')
                : null,
            ]
              .filter(Boolean)
              .join(' · ') || undefined
          }
          wrap
        />
      ))}
    </RowGroup>
  );
}
