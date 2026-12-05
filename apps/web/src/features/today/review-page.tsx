import type { ReviewCascade, ReviewDecision, ReviewItem, ReviewRating } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { AiDraft, SourcePill } from '@/components/ui/ai-draft';
import { BackLink } from '@/components/ui/back-link';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NativeSelect } from '@/components/ui/native-select';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { ScaleDots } from '@/components/ui/scale-dots';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Textarea } from '@/components/ui/textarea';
import { useMe } from '@/features/auth/use-me';
import { WavePreviewDetails } from '@/features/feedback/wave-preview';
import { invitationMessages } from '@/features/invitations/invitation-messages';
import { InvitationPreviewDetails } from '@/features/invitations/invitation-preview';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { shortDate } from '@/features/start/next-action';
import { ApiError, decideReview, reviewStackQueryOptions } from '@/lib/api';
import { appNow } from '@/lib/clock';
import { type Locale, useLocale, useMessages, useT } from '@/lib/i18n';
import { formatMoney, localeTags } from '@/lib/money';
import { cn } from '@/lib/utils';
import { reviewMessages } from './review-messages';
import { SelfAssessmentDetails } from './self-assessment-preview';

type Text = (typeof reviewMessages)['de'];
type Mode = 'view' | 'discard' | 'adjust' | 'assign';

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (value: Date) =>
  `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;

/** „heute 06:02“, „gestern 18:30“ oder „Mo 23.11. 06:02“ */
function whenText(text: Text, locale: string, iso: string) {
  const value = new Date(iso);
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(
    value,
  );
  const now = appNow();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (localDay(value) === localDay(now)) return text.today(time);
  if (localDay(value) === localDay(yesterday)) return text.yesterday(time);
  return `${shortDate(locale, localDay(value))} ${time}`;
}

/** Zeilen eines Eingangs zum Zuordnen: Termin, Vorschlag, Begründung */
function inboundLines(
  text: Text,
  types: Record<string, string>,
  locale: string,
  item: ReviewItem,
): string[] {
  const inbound = item.inbound;
  if (!inbound) return item.lines;
  const date = new Date(inbound.startsAt);
  const when = `${shortDate(locale, localDay(date))} ${new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)}`;
  const names = inbound.suggestions.map((entry) => entry.name).join(', ');
  const suggestion =
    inbound.suggestionKind === 'event'
      ? text.inbound.event
      : inbound.suggestions.length > 0
        ? inbound.kind === 'mail'
          ? text.inbound.mailSuggestion(names)
          : text.inbound.suggestion(names, types[inbound.suggestedType] ?? inbound.suggestedType)
        : text.inbound.none;
  return [
    inbound.kind === 'mail' ? text.inbound.mailFrom(inbound.from ?? '–') : text.inbound.when(when),
    suggestion,
    ...(inbound.reason ? [text.inbound.reason(inbound.reason)] : []),
  ];
}

/**
 * Kurz prüfen (HE-01, UX-20 `DraftStack`; Vorlagen K1-Kurz-Pruefen, K1-Kurz-Pruefen-Mobil): ein
 * Entwurf nach dem anderen mit Kontext, Text und Quellen. Übernehmen (Enter), Anpassen, Verwerfen mit
 * Grund (V), Später; Fortschritt als Balken; am Ende „Alles geprüft. x von y übernommen.“ Die Wahl
 * für Grund und Text klappt in der Karte auf, ohne Überlagerung (E-K0-01).
 */
export function ReviewPage({ start }: { start?: string | undefined }) {
  const text = useMessages(reviewMessages);
  const invitation = useMessages(invitationMessages);
  useDocumentTitle(text.title);
  // K5-e.5 (LA-01): Beim Lieferanten geht Gesendetes an den Kunden, nur durch den Menschen
  const me = useMe();
  const supplierSide = Boolean(
    me.data?.permissions.viewCustomers && !me.data.permissions.viewBuyerAreas,
  );
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const query = useQuery({
    ...reviewStackQueryOptions(accessToken, start),
    enabled: accessToken !== '',
  });
  // Der Stapel bleibt, wie er beim Öffnen war; Neuladen nach einer Entscheidung ordnet nichts um.
  const [items, setItems] = useState<ReviewItem[] | null>(null);
  const [minutes, setMinutes] = useState(0);
  // K2-e.1: Die rechte Spalte gehört zur Karte, die gerade offen ist (Vorlage K2-Bewertung)
  const [current, setCurrent] = useState<ReviewItem | null>(null);
  useEffect(() => {
    if (items || !query.data) return;
    const all = query.data.items;
    // ?entwurf= nennt das Fokus-Thema oder den Entwurf selbst (K2-e.4: Karte der Runde)
    const first = start
      ? all.findIndex((item) => item.id === start || item.sourceId === start)
      : -1;
    setItems(first > 0 ? [...all.slice(first), ...all.slice(0, first)] : all);
    setMinutes(query.data.minutes);
  }, [items, query.data, start]);

  const header = (where?: string) => (
    <PageTitle
      title={text.title}
      where={where}
      back={<BackLink label={text.back} href="/heute" renderLink={routerLink} />}
    />
  );
  if (query.isError && !items) {
    return (
      <div className="flex flex-col gap-5.5">
        {header()}
        <ErrorState
          title={text.failed}
          action={
            <Button variant="secondary" onClick={() => query.refetch()}>
              {text.retry}
            </Button>
          }
        />
      </div>
    );
  }
  if (!items) {
    return (
      <div className="flex flex-col gap-5.5">
        {header()}
        <LoadingState label={text.loading} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5.5">
      {header(
        current?.cascade
          ? // K8-c.3 (Vorlage K8-Weitergabe): woher die Entwürfe kommen und wie viele dir gehören
            text.cascade.where(
              current.cascade.title,
              current.cascade.by,
              current.cascade.entries.filter((entry) => entry.mine).length,
              current.cascade.entries.length,
              minutes,
            )
          : items.length > 0
            ? text.where(items.length, minutes)
            : undefined,
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {items.length === 0 ? (
            <RowGroup>
              <Row title={text.empty} href="/heute" renderLink={routerLink} />
            </RowGroup>
          ) : (
            <Stack
              items={items}
              onCurrent={setCurrent}
              doneText={supplierSide ? text.supplierDoneText : text.doneText}
            />
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          {current?.rating ? (
            <RatingAside rating={current.rating} />
          ) : current?.cascade ? (
            <CascadeAside cascade={current.cascade} text={text} />
          ) : (
            <>
              <RowGroup label={text.effects.label}>
                {current?.adjust === 'round' ? (
                  <>
                    <Row title={text.accept} detail={text.effects.roundAccept} wrap />
                    <Row title={text.adjustRound} detail={text.effects.roundAdjust} wrap />
                  </>
                ) : current?.adjust === 'wave' ? (
                  <>
                    <Row title={text.accept} detail={text.effects.waveAccept} wrap />
                    <Row title={text.adjustRound} detail={text.effects.waveAdjust} wrap />
                  </>
                ) : current?.routineReply ? (
                  <>
                    <Row
                      title={text.routine.send(current.routineReply.recipient)}
                      detail={text.routine.effectSend(current.routineReply.recipient)}
                      wrap
                    />
                    <Row title={text.adjust} detail={text.effects.adjust} wrap />
                  </>
                ) : current?.selfAssessment ? (
                  // K5-e.5: Senden durch den Menschen; Anpassen kommt mit den Hilfen am Entwurf
                  <Row
                    title={text.selfAssessment.send(current.selfAssessment.customer)}
                    detail={text.selfAssessment.effectSend(current.selfAssessment.customer)}
                    wrap
                  />
                ) : current?.invitation ? (
                  // K2-f.4 (E-K2-48): Übernehmen legt bereit, gesendet wird im Profil-Blatt
                  <>
                    <Row title={text.accept} detail={invitation.effectAccept} wrap />
                    <Row title={text.adjust} detail={invitation.effectAdjust} wrap />
                  </>
                ) : (
                  <>
                    <Row title={text.accept} detail={text.effects.accept} wrap />
                    <Row title={text.adjust} detail={text.effects.adjust} wrap />
                  </>
                )}
                <Row
                  title={text.discard}
                  detail={
                    current?.selfAssessment
                      ? text.selfAssessment.effectDiscard
                      : text.effects.discard
                  }
                  wrap
                />
              </RowGroup>
              <PrivateNote title={(supplierSide ? text.supplierNever : text.never).title}>
                {(supplierSide ? text.supplierNever : text.never).text}
              </PrivateNote>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function Stack({
  items,
  onCurrent,
  doneText,
}: {
  items: ReviewItem[];
  onCurrent?: (item: ReviewItem | null) => void;
  doneText: string;
}) {
  const text = useMessages(reviewMessages);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<('accepted' | 'discarded' | 'snoozed')[]>([]);
  const total = items.length;
  const done = index >= total;
  const accepted = results.filter((result) => result === 'accepted').length;
  const current = items[index];
  useEffect(() => onCurrent?.(current ?? null), [current, onCurrent]);
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="whitespace-nowrap font-semibold text-muted-strong text-sm tabular-nums">
          {done ? text.finished : text.counter(index + 1, total)}
        </span>
        <div
          role="progressbar"
          aria-label={text.progress}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={Math.min(index, total)}
          className="flex min-w-0 flex-1 gap-1.5"
        >
          {items.map((item, position) => (
            <span
              key={item.id}
              className={cn(
                'h-1.5 flex-1 rounded-full',
                position < index ? 'bg-petrol' : position === index ? 'bg-mint' : 'bg-track',
              )}
            />
          ))}
        </div>
      </div>
      {done || !current ? (
        <section className="flex flex-col items-start gap-3 rounded-lg bg-card p-5">
          <p role="status" className="font-display font-semibold text-lg tracking-section">
            {text.done(accepted, total)}
          </p>
          <p className="text-base text-muted-strong">{doneText}</p>
          <Button variant="secondary" asChild>
            {routerLink({ href: '/heute', className: 'no-underline', children: text.backToToday })}
          </Button>
        </section>
      ) : (
        <DraftCard
          key={current.id}
          item={current}
          onDecided={(result) => {
            setResults((previous) => [...previous, result]);
            setIndex((previous) => previous + 1);
          }}
        />
      )}
    </>
  );
}

/** Ein Entwurf mit seinen Knöpfen; Grund und angepasster Text klappen in der Karte auf */
function DraftCard({
  item,
  onDecided,
}: {
  item: ReviewItem;
  onDecided: (result: 'accepted' | 'discarded' | 'snoozed') => void;
}) {
  const text = useMessages(reviewMessages);
  const invitation = useMessages(invitationMessages);
  const t = useT();
  const { locale } = useLocale();
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const client = useQueryClient();
  // Eingang ohne eindeutigen Vorschlag: die Wahl der Beziehung steht gleich offen.
  const inbound = item.inbound;
  const needsChoice =
    inbound !== null && (inbound.suggestionKind === 'several' || inbound.suggestionKind === 'none');
  const [mode, setMode] = useState<Mode>(needsChoice ? 'assign' : 'view');
  const [reason, setReason] = useState('');
  const [edited, setEdited] = useState(item.text ?? '');
  const [choice, setChoice] = useState(
    inbound?.suggestionKind === 'event'
      ? 'event'
      : inbound?.suggestionKind === 'supplier'
        ? (inbound.suggestions[0]?.relationshipId ?? '')
        : '',
  );
  const fieldId = useId();
  const navigate = useNavigate();
  const decide = useMutation({
    mutationFn: (decision: ReviewDecision) => decideReview(accessToken, item.id, decision),
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: ['heute'] });
      // K2-e.4c (E-K2-28): die als Entwurf angelegte Runde im bisherigen Ablauf weiterbearbeiten
      if (result.href) {
        void navigate({ to: result.href });
        return;
      }
      onDecided(result.state);
    },
  });
  const choiceNeeded =
    decide.error instanceof ApiError && decide.error.status === 422 && item.source === 'inbound';
  const assign = () => {
    if (!choice || decide.isPending) return;
    decide.mutate(
      choice === 'event'
        ? { decision: 'uebernehmen', asEvent: true }
        : { decision: 'uebernehmen', relationshipIds: [choice] },
    );
  };
  const accept = () => {
    if (!item.canAccept || decide.isPending) return;
    decide.mutate({ decision: 'uebernehmen' });
  };
  // K5-e.5 (LA-01): Was an den Kunden geht, sendet nur der Knopf; Enter und Wischen nach rechts
  // übernehmen hier nicht, damit nichts aus Versehen hinausgeht
  const quickAccept = !item.selfAssessment && !item.routineReply;
  const rating = item.rating;
  // Vorlage K2-Bewertung: Übernehmen, Anpassen, Später; verwerfen gibt es bei der Bewertung nicht
  const openDiscard = () => {
    if (!rating) setMode('discard');
  };

  // Tastatur (Vorlage): Enter übernimmt, V öffnet Verwerfen; nicht beim Schreiben in einem Feld.
  const keys = useRef({ accept, openDiscard, mode, quickAccept });
  keys.current = { accept, openDiscard, mode, quickAccept };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (keys.current.mode !== 'view' || event.metaKey || event.ctrlKey || event.altKey) return;
      if (target?.closest('input, textarea, select, [contenteditable="true"], dialog')) return;
      if (event.key === 'Enter' && !target?.closest('a, button')) {
        if (!keys.current.quickAccept) return;
        event.preventDefault();
        keys.current.accept();
      } else if (event.key === 'v' || event.key === 'V') {
        event.preventDefault();
        keys.current.openDiscard();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Wischen auf dem Telefon: nach rechts übernimmt, nach links öffnet Verwerfen (Vorlage mobil).
  const swipe = useRef<{ x: number; id: number } | null>(null);
  const lines = inboundLines(text, t.meetings.types as Record<string, string>, locale, item);
  const context = rating
    ? text.rating.context(rating.round.name, rating.openCount)
    : item.cascade
      ? // K8-c.3: Lieferant, Art der Folge und die Entscheidung als Herkunft
        [
          item.counterpart,
          text.cascade.kinds[item.cascade.kind],
          text.cascade.from(item.cascade.option),
        ]
          .filter(Boolean)
          .join(' · ')
      : [
          item.counterpart,
          (inbound?.kind === 'mail' ? text.kinds.inbound_mail : text.kinds[item.kind]) ?? null,
          item.subject,
        ]
          .filter(Boolean)
          .join(' · ');
  const reasonValid = reason.trim().length >= 3;

  return (
    <div
      onPointerDown={(event) => {
        if (event.pointerType === 'touch' && mode === 'view') {
          swipe.current = { x: event.clientX, id: event.pointerId };
        }
      }}
      onPointerUp={(event) => {
        const start = swipe.current;
        swipe.current = null;
        if (!start || start.id !== event.pointerId) return;
        const distance = event.clientX - start.x;
        if (distance > 96) {
          if (quickAccept) accept();
        } else if (distance < -96) openDiscard();
      }}
      className="touch-pan-y"
    >
      <AiDraft
        heading={text.heading(whenText(text, locale, item.createdAt))}
        sourcesLabel={text.sources}
        sources={
          item.selfAssessment
            ? // K5-e.5: die Fundstelle steht je Antwort; oben nur, aus wie vielen Unterlagen
              [{ key: 'unterlagen', label: text.selfAssessment.documents(item.sources.length) }]
            : item.sources.map((source) => ({ key: source, label: source }))
        }
        className="gap-4"
        actions={
          <div className="flex w-full flex-col gap-3">
            {mode === 'assign' && inbound && (
              <form
                className="flex flex-col gap-2 rounded-md bg-paper p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  assign();
                }}
              >
                <label htmlFor={fieldId} className="font-semibold text-sm">
                  {inbound.kind === 'mail' ? text.fileLabel : text.assignLabel}
                </label>
                <NativeSelect
                  id={fieldId}
                  value={choice}
                  onChange={(event) => setChoice(event.target.value)}
                >
                  <option value="">{text.assignChoose}</option>
                  {inbound.options.map((option) => (
                    <option key={option.relationshipId} value={option.relationshipId}>
                      {option.name}
                    </option>
                  ))}
                  {/* Eine Mail gehört zu genau einem Lieferanten, nie zu einem Ereignis (IN-04) */}
                  {inbound.kind !== 'mail' && <option value="event">{text.assignEvent}</option>}
                </NativeSelect>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={!choice} loading={decide.isPending}>
                    {inbound.kind === 'mail' ? text.fileSubmit : text.assignSubmit}
                  </Button>
                  <Button type="button" variant="secondary" onClick={openDiscard}>
                    {text.discard}
                  </Button>
                  {needsChoice ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => decide.mutate({ decision: 'spaeter' })}
                    >
                      {text.later}
                    </Button>
                  ) : (
                    <Button type="button" variant="ghost" onClick={() => setMode('view')}>
                      {text.cancel}
                    </Button>
                  )}
                </div>
              </form>
            )}
            {mode === 'discard' && (
              <form
                className="flex flex-col gap-2 rounded-md bg-paper p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (reasonValid) decide.mutate({ decision: 'verwerfen', reason: reason.trim() });
                }}
              >
                <label htmlFor={fieldId} className="font-semibold text-sm">
                  {text.reasonLabel}
                </label>
                <Textarea
                  id={fieldId}
                  value={reason}
                  autoFocus
                  rows={2}
                  onChange={(event) => setReason(event.target.value)}
                  aria-describedby={`${fieldId}-hint`}
                />
                <p id={`${fieldId}-hint`} className="text-muted-foreground text-sm">
                  {text.reasonHint}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={!reasonValid}
                    loading={decide.isPending}
                  >
                    {text.discardNow}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setMode(needsChoice ? 'assign' : 'view')}
                  >
                    {text.cancel}
                  </Button>
                </div>
              </form>
            )}
            {mode === 'adjust' && rating && (
              <RatingAdjust
                rating={rating}
                pending={decide.isPending}
                onCancel={() => setMode('view')}
                onSubmit={(ratings, reason) =>
                  decide.mutate({
                    decision: 'uebernehmen',
                    ratings,
                    ...(reason ? { reason } : {}),
                  })
                }
              />
            )}
            {mode === 'adjust' && item.adjust !== 'place' && item.adjust !== 'rating' && (
              <form
                className="flex flex-col gap-2 rounded-md bg-paper p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (edited.trim())
                    decide.mutate({ decision: 'uebernehmen', text: edited.trim() });
                }}
              >
                <label htmlFor={fieldId} className="font-semibold text-sm">
                  {item.adjust === 'title'
                    ? text.titleLabel
                    : item.invitation
                      ? invitation.messageLabel
                      : text.textLabel}
                </label>
                <Textarea
                  id={fieldId}
                  value={edited}
                  autoFocus
                  rows={item.adjust === 'title' ? 2 : 6}
                  onChange={(event) => setEdited(event.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={!edited.trim()} loading={decide.isPending}>
                    {item.routineReply ? text.routine.sendAdjusted : text.acceptAdjusted}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setMode('view')}>
                    {text.cancel}
                  </Button>
                </div>
              </form>
            )}
            {mode === 'view' && (
              <>
                {/* Telefon: Verwerfen und Übernehmen nebeneinander, mit einer Hand erreichbar */}
                <div className="grid grid-cols-2 gap-2.5 shell:flex shell:flex-wrap shell:items-center">
                  {!rating && (
                    <Button
                      className="h-13 shell:order-2 shell:h-11"
                      variant="secondary"
                      onClick={openDiscard}
                    >
                      {text.discard}
                    </Button>
                  )}
                  <Button
                    className={cn(
                      'h-13 shell:order-first shell:h-11',
                      // Telefon: „An <Kunde> senden“ ist lang und steht über die ganze Breite
                      item.selfAssessment && 'order-first col-span-2',
                    )}
                    disabled={!item.canAccept}
                    loading={decide.isPending}
                    onClick={accept}
                  >
                    {item.selfAssessment
                      ? text.selfAssessment.send(item.selfAssessment.customer)
                      : item.routineReply
                        ? text.routine.send(item.routineReply.recipient)
                        : text.accept}
                  </Button>
                  {inbound ? (
                    <Button
                      className="shell:order-1"
                      variant="secondary"
                      onClick={() => setMode('assign')}
                    >
                      {text.adjust}
                    </Button>
                  ) : item.adjust === 'round' || item.adjust === 'wave' ? (
                    <Button
                      className="shell:order-1"
                      variant="secondary"
                      loading={decide.isPending && decide.variables?.decision === 'uebernehmen'}
                      onClick={() => decide.mutate({ decision: 'uebernehmen', asDraft: true })}
                    >
                      {text.adjustRound}
                    </Button>
                  ) : item.adjust === 'place' ? (
                    item.href &&
                    routerLink({
                      href: item.href,
                      className:
                        'inline-flex h-11 items-center justify-center rounded-full bg-control px-5 font-semibold text-ink text-sm no-underline hover:bg-line focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 shell:order-1',
                      children: text.adjustAtPlace,
                    })
                  ) : (
                    <Button
                      className="shell:order-1"
                      variant="secondary"
                      onClick={() => setMode('adjust')}
                    >
                      {text.adjust}
                    </Button>
                  )}
                  <Button
                    className="shell:order-3"
                    variant="ghost"
                    loading={decide.isPending && decide.variables?.decision === 'spaeter'}
                    onClick={() => decide.mutate({ decision: 'spaeter' })}
                  >
                    {text.later}
                  </Button>
                  <span className="col-span-2 hidden text-muted-foreground text-sm shell:order-4 shell:ml-auto shell:inline">
                    {rating ? text.keysAccept : quickAccept ? text.keys : text.keysSend}
                  </span>
                </div>
                <p className="text-center text-muted-foreground text-sm shell:hidden">
                  {rating ? text.swipeAccept : quickAccept ? text.swipe : text.swipeSend}
                </p>
              </>
            )}
            {decide.isError && (
              <p role="alert" className="text-destructive text-sm">
                {choiceNeeded ? text.needsChoice : text.failedDecision}
              </p>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            {context && <p className="text-detail text-muted-foreground">{context}</p>}
            <h2 className="text-balance font-display font-semibold text-section text-ink tracking-section">
              {item.title}
            </h2>
          </div>
          {rating ? (
            <RatingCriteria rating={rating} />
          ) : (
            lines.length > 0 && (
              <ul className="flex flex-col gap-1.5 rounded-md bg-paper px-4.5 py-4 text-base leading-relaxed">
                {/* Gleiche Aussagen zählen einmal; die Aussage ist der Schlüssel. */}
                {[...new Set(lines)].map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )
          )}
          {/* K2-f.2 (T2-I28): Fragen, Personen beider Seiten, Frist, Mail-Vorschau, Anonymität */}
          {item.wave && (
            <WavePreviewDetails wave={item.wave} counterpart={item.counterpart ?? ''} />
          )}
          {/* K2-f.4 (T2-I24): Rolle, Ablauf des Links und die Mail */}
          {item.invitation && <InvitationPreviewDetails invitation={item.invitation} />}
          {/* K5-f.3 (AU-01): an wen und was hinausgeht, genau so, wie es gesendet wird */}
          {item.routineReply && (
            <div className="flex flex-col gap-1 rounded-md bg-paper px-4.5 py-3.5">
              <p className="text-detail text-muted-foreground">
                {text.routine.to(item.routineReply.recipient, item.routineReply.subject)}
              </p>
              <p className="whitespace-pre-line text-base leading-relaxed">{item.text}</p>
            </div>
          )}
          {/* K5-e.5 (T5-LA4): je Antwort die Fundstelle, offene Fragen leer und markiert */}
          {item.selfAssessment && <SelfAssessmentDetails assessment={item.selfAssessment} />}
        </div>
      </AiDraft>
    </div>
  );
}

/** „18.11.“ wie in der Vorlage, ohne Wochentag */
function dayMonth(locale: Locale, date: string) {
  return new Intl.DateTimeFormat(localeTags[locale], {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

/** Land als Name in der Sprache der Seite, z. B. „Litauen“ */
function countryName(locale: Locale, code: string | null) {
  if (!code) return null;
  try {
    return new Intl.DisplayNames([localeTags[locale]], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * BZ-01 (K2-e.1, Vorlage K2-Bewertung): Lieferant mit Warengruppe, Land und Spend, dann je Kriterium
 * Wert 1 bis 5 als Kreise, Grund und Quellen (E-K2-19).
 */
function RatingCriteria({ rating }: { rating: ReviewRating }) {
  const text = useMessages(reviewMessages);
  const { locale } = useLocale();
  const { supplier } = rating;
  const facts = [
    supplier.name,
    supplier.groups[0] ?? null,
    countryName(locale, supplier.country),
    supplier.spend ? formatMoney(supplier.spend, locale, { compact: true }) : null,
  ].filter((part): part is string => Boolean(part));
  const extreme = rating.criteria.some((entry) => entry.value === 1 || entry.value === 5);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-detail text-muted-foreground">{text.rating.supplier(facts)}</p>
      <RowGroup label={text.rating.criteria}>
        {rating.criteria.map((entry) => (
          <Row
            key={entry.key}
            title={text.rating.criterion(entry.label, entry.value)}
            detail={
              <span className="flex flex-col gap-1.5">
                {entry.reason && <span>{entry.reason}</span>}
                {entry.sources.length > 0 && (
                  <span className="flex flex-wrap gap-1.5">
                    {entry.sources.map((source) => (
                      <SourcePill key={source} source={{ key: source, label: source }} />
                    ))}
                  </span>
                )}
              </span>
            }
            value={<ScaleDots value={entry.value} label={text.rating.of(entry.value)} />}
            wrap
          />
        ))}
      </RowGroup>
      <p className="text-muted-foreground text-sm">{text.rating.rationale(extreme)}</p>
    </div>
  );
}

/** Anpassen: Wert 1 bis 5 je Kriterium; weicht einer ab, braucht es einen Grund (T2-10) */
function RatingAdjust({
  rating,
  pending,
  onCancel,
  onSubmit,
}: {
  rating: ReviewRating;
  pending: boolean;
  onCancel: () => void;
  onSubmit: (ratings: { key: string; value: number }[], reason: string | null) => void;
}) {
  const text = useMessages(reviewMessages);
  const reviewText = text;
  const fieldId = useId();
  const [values, setValues] = useState<Record<string, number>>(
    Object.fromEntries(rating.criteria.map((entry) => [entry.key, entry.value])),
  );
  const [reason, setReason] = useState('');
  const changed = rating.criteria.some((entry) => values[entry.key] !== entry.value);
  const reasonValid = reason.trim().length >= 3;
  const ready = !changed || reasonValid;
  return (
    <form
      className="flex flex-col gap-4 rounded-md bg-paper p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        onSubmit(
          rating.criteria.map((entry) => ({
            key: entry.key,
            value: values[entry.key] ?? entry.value,
          })),
          changed ? reason.trim() : null,
        );
      }}
    >
      {rating.criteria.map((entry) => (
        <div key={entry.key} className="flex flex-col gap-1.5">
          {/* Sichtbarer Name; Screenreader lesen ihn aus der Legende des Schalters */}
          <span aria-hidden className="font-semibold text-sm">
            {entry.label}
          </span>
          <SegmentedControl
            label={entry.label}
            value={String(values[entry.key] ?? entry.value)}
            onChange={(next) =>
              setValues((previous) => ({ ...previous, [entry.key]: Number(next) }))
            }
            options={['1', '2', '3', '4', '5'].map((value) => ({ value, label: value }))}
          />
        </div>
      ))}
      <div className="flex flex-col gap-2">
        <label htmlFor={fieldId} className="font-semibold text-sm">
          {text.rating.reasonLabel}
        </label>
        <Textarea
          id={fieldId}
          value={reason}
          rows={2}
          onChange={(event) => setReason(event.target.value)}
          aria-describedby={`${fieldId}-hint`}
        />
        <p id={`${fieldId}-hint`} className="text-muted-foreground text-sm">
          {changed && !reasonValid ? text.rating.reasonMissing : text.rating.reasonHint}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!ready} loading={pending}>
          {changed ? text.rating.acceptAdjusted : reviewText.accept}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {text.cancel}
        </Button>
      </div>
    </form>
  );
}

/** Rechte Spalte der Bewertung: Warum nicht leer, eigene Bewertungen der Runde, privat */
/**
 * K8-c.3 (SZ-01 Weitergabe, Vorlage K8-Weitergabe): was Übernehmen bewirkt, alle Entwürfe aus der
 * Entscheidung mit Person und Stand und was der Lieferant davon sieht
 */
function CascadeAside({ cascade, text }: { cascade: ReviewCascade; text: Text }) {
  const mine = cascade.entries.filter((entry) => entry.mine && entry.state === 'offen');
  return (
    <>
      <RowGroup label={text.effects.label}>
        <Row title={text.accept} detail={text.cascade.accept[cascade.kind]} wrap />
        <Row title={text.adjust} detail={text.cascade.adjust} wrap />
        <Row title={text.discard} detail={text.effects.discard} wrap />
      </RowGroup>
      <RowGroup label={text.cascade.all(cascade.entries.length)}>
        {cascade.entries.map((entry) => (
          <Row
            key={entry.id}
            lead={<Monogram name={entry.supplier ?? cascade.title} />}
            title={entry.title}
            detail={entry.mine ? text.cascade.you(entry.current) : entry.person}
            value={
              entry.mine && entry.state === 'offen'
                ? text.cascade.position(mine.indexOf(entry) + 1, mine.length)
                : text.cascade.states[entry.state]
            }
            wrap
          />
        ))}
      </RowGroup>
      <p className="px-1 text-muted-foreground text-sm">{text.cascade.until(cascade.lead)}</p>
      <PrivateNote
        title={cascade.supplier ? text.cascade.sees(cascade.supplier) : text.cascade.seesNone}
      >
        {text.cascade.seesText}
      </PrivateNote>
    </>
  );
}

function RatingAside({ rating }: { rating: ReviewRating }) {
  const text = useMessages(reviewMessages);
  const { locale } = useLocale();
  return (
    <>
      <RowGroup label={text.rating.whyLabel}>
        <Row
          title={text.rating.whyTitle}
          detail={text.rating.whyText(rating.prefilled.total, rating.prefilled.unchanged)}
          wrap
        />
      </RowGroup>
      <RowGroup label={text.rating.mineLabel}>
        {rating.mine.map((entry) => (
          <Row
            key={entry.supplier}
            title={entry.supplier}
            detail={
              entry.current
                ? text.rating.now
                : entry.submittedOn
                  ? text.rating.submitted(dayMonth(locale, entry.submittedOn), entry.changed)
                  : undefined
            }
            value={text.rating.states[entry.state]}
            valueTone={entry.current ? 'accent' : 'muted'}
            wrap
          />
        ))}
      </RowGroup>
      <PrivateNote title={text.rating.privateTitle} chip={text.rating.privateChip}>
        {text.rating.privateText(rating.supplier.name)}
      </PrivateNote>
    </>
  );
}
