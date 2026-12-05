import {
  roundedThousands,
  type StrategyItem,
  type StrategyPart,
  type StrategyQuestion,
  type StrategyView,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { GuideQuestions } from '@/components/ui/guide-questions';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { PhaseSwitch } from '@/components/ui/phase-switch';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SectionCard } from '@/components/ui/section-card';
import { StatusLine } from '@/components/ui/status-line';
import { Textarea } from '@/components/ui/textarea';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import {
  answerStrategyQuestion,
  confirmStrategyPart,
  continueStrategy,
  decideStrategyItem,
  strategyPartsQueryOptions,
} from '@/lib/api';
import { useHashScroll } from '@/lib/hash-scroll';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { formatKilo, formatMoney, localeTags } from '@/lib/money';
import { useNarrow } from '@/lib/use-narrow';
import { AuthorSheet } from './author-sheet';
import { RoadmapSection } from './roadmap-section';
import { strategyMessages } from './strategy-messages';

// ST-01 (K6-a, E-K6-7, E-K6-8), nach Vorlage K6-Strategie: eine Version der Strategie in vier
// Teilen. Kopf mit Version, Status, Vorgänger und Freigabe; Teile-Umschalter mit Stand je Teil; Als
// Nächstes; der gezeigte Teil offen, die übrigen als Zeile mit Zusammenfassung; rechts „Seit Version
// x geändert“, Fragen an das Team, die Regel und der Lauf. Unter 760 px wird der Umschalter eine Liste
// der Teile, ein Teil öffnet als eigene Ansicht, die rechte Spalte steht darunter (NAV-10, Regel 5).
//
// Bewusste Abweichungen: Den Wert der Strategie (Vorlage: „Hebel, Initiativen und Wert“) rechnet erst
// die Wert-Engine mit der Freigabe-Mappe (K6-c, G-6); bis dahin nennt Teil 4 Initiativen ohne Wert.
// Gibt es für die Warengruppe noch keine Version, bleibt der bisherige Einstieg in die Schritte, bis
// Reziproq Entwürfe erstellt (K6-b, E-K6-7).

type Text = (typeof strategyMessages)['de'];
type PartNumber = StrategyPart['part'];

/** Adresse der Seite mit Teil und Version; der Router braucht den ganzen Pfad, nicht nur „?teil=“ */
const strategyHref = (
  base: string,
  options: { part?: number; version?: number | undefined; hash?: string } = {},
) => {
  const search = [
    options.version ? `version=${options.version}` : null,
    options.part ? `teil=${options.part}` : null,
  ].filter(Boolean);
  return `${base}${search.length > 0 ? `?${search.join('&')}` : ''}${options.hash ? `#${options.hash}` : ''}`;
};

/** Volumen einer Vergabe: ab einer Million „3,6 Mio. €“, darunter „600 T€“ */
const volume = (cents: number, locale: Locale) =>
  cents >= 100_000_000
    ? formatMoney({ amountCents: cents, currency: 'EUR' }, locale, { compact: true })
    : formatKilo({ amountCents: cents, currency: 'EUR' }, locale);

/** Termin eines Ziels als Quartal, „Q4/2028“ (Vorlage WG-Start) */
const quarter = (date: string) =>
  `Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}/${date.slice(0, 4)}`;

/** „Mi 09.12.“ für einen Tag (JJJJ-MM-TT) */
function weekdayDay(date: string, locale: Locale) {
  const at = new Date(`${date}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    timeZone: 'Europe/Berlin',
  })
    .format(at)
    .replace('.', '');
  return `${weekday} ${dayMonth(at.toISOString(), locale)}`;
}

export function StrategyPage({
  groupId,
  version,
  part,
}: {
  groupId: string;
  version: number | undefined;
  part: number | undefined;
}) {
  const text = useMessages(strategyMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const narrow = useNarrow();
  const base = `/warengruppen/${groupId}/strategie`;
  const queryClient = useQueryClient();
  const options = strategyPartsQueryOptions(accessToken, groupId, version);
  const query = useQuery({ ...options, enabled: accessToken !== '' });
  const [message, setMessage] = useState<{ text: string; tone?: 'warning' } | null>(null);
  const [authorOpen, setAuthorOpen] = useState(false);
  const view = query.data;
  const title = view?.version
    ? text.title(view.group.name, view.version.year)
    : (view?.group.name ?? text.titleLoading);
  useDocumentTitle(title);
  useHashScroll(Boolean(view));

  const done = (next: StrategyView, note: string) => {
    queryClient.setQueryData(options.queryKey, next);
    setMessage({ text: note });
  };
  const failed = () => setMessage({ text: text.retryFailed, tone: 'warning' });
  const decide = useMutation({
    mutationFn: (input: { item: StrategyItem; decision: 'uebernehmen' | 'verwerfen' }) =>
      decideStrategyItem(accessToken, groupId, input.item.id, input.decision),
    onSuccess: (next, input) => done(next, text.decided[input.decision](input.item.body.title)),
    onError: failed,
  });
  const confirm = useMutation({
    mutationFn: (input: { part: StrategyPart }) =>
      confirmStrategyPart(accessToken, groupId, input.part.id),
    onSuccess: (next, input) => done(next, text.confirmed(input.part.part)),
    onError: failed,
  });
  const answer = useMutation({
    mutationFn: (input: { id: string; body: { answer: string } | { unknown: true } }) =>
      answerStrategyQuestion(accessToken, groupId, input.id, input.body),
    onSuccess: (next) => done(next, text.answered),
    onError: failed,
  });
  const navigate = useNavigate();
  const continueDraft = useMutation({
    mutationFn: () => continueStrategy(accessToken, groupId),
    onSuccess: (next) => {
      // Der neue Entwurf ist die aktuelle Version der Seite (ohne ?version=)
      queryClient.setQueryData(
        strategyPartsQueryOptions(accessToken, groupId, undefined).queryKey,
        next,
      );
      setMessage({ text: text.draftCreated(next.version?.version ?? 0) });
      void navigate({ to: '/warengruppen/$id/strategie', params: { id: groupId }, search: {} });
    },
    onError: failed,
  });

  const back = (
    <BackLink
      label={view?.group.name ?? text.titleLoading}
      href={`/warengruppen/${groupId}`}
      renderLink={routerLink}
    />
  );
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.titleLoading} back={back} />
        <ErrorState title={text.failed} />
      </div>
    );
  }
  if (!view) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.titleLoading} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  // Ohne Version: Reziproq entwirft aus den Daten (K6-b.2, E-K6-10, Vorlage K6-Autor)
  if (!view.version) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={view.group.name} back={back} />
        {message && (
          <StatusLine
            message={message.text}
            {...(message.tone ? { tone: message.tone } : {})}
            onHidden={() => setMessage(null)}
          />
        )}
        <EmptyState
          size="lg"
          title={text.author.emptyTitle(view.group.name)}
          description={text.author.emptyText}
          action={<Button onClick={() => setAuthorOpen(true)}>{text.author.open}</Button>}
        />
        <AuthorSheet
          groupId={groupId}
          open={authorOpen}
          onClose={() => setAuthorOpen(false)}
          onCreated={(next) => {
            setAuthorOpen(false);
            done(next, text.author.created);
          }}
        />
      </div>
    );
  }

  const current = view.version;
  const open = ['entwurf', 'vorgelegt', 'wiedervorlage'].includes(current.status);
  const shownVersion = version;
  const nowPart =
    view.parts.find((entry) => entry.state === 'jetzt') ??
    view.parts.find((entry) => entry.state !== 'bestaetigt');
  const shown = (part ?? nowPart?.part ?? 1) as PartNumber;
  // Telefon: ohne gewählten Teil die Liste der Teile, mit Teil nur dieser (eigene Ansicht)
  const listOnly = narrow && part === undefined;
  const sub = [
    text.version(current.version),
    text.statuses[current.status],
    current.status === 'freigegeben' && current.releasedAt
      ? text.released(dayMonth(current.releasedAt, locale))
      : null,
    open && current.previous
      ? text.from(current.previous.version, dayMonth(current.previous.createdAt, locale))
      : null,
    open && current.releasePlannedOn
      ? text.release(weekdayDay(current.releasePlannedOn, locale))
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  // Eine frühere Version führt als Pille zur aktuellen zurück
  const latest = Math.max(...view.versions.map((entry) => entry.version));
  const toLatest =
    shownVersion !== undefined && shownVersion !== latest
      ? routerLink({
          href: base,
          className: buttonVariants({ variant: 'secondary' }),
          children: text.newer(latest),
        })
      : undefined;

  const summaryRow = (entry: StrategyPart) => (
    <Row
      key={entry.id}
      href={strategyHref(base, { part: entry.part, version: shownVersion })}
      renderLink={routerLink}
      title={text.partHeading(entry.part, text.parts[entry.part - 1] ?? '')}
      detail={partSummary(entry, text)}
      value={<PartChip part={entry} text={text} locale={locale} />}
      wrap
    />
  );
  const before = view.parts.filter((entry) => entry.part < shown);
  const after = view.parts.filter((entry) => entry.part > shown);
  const shownPart = view.parts.find((entry) => entry.part === shown);

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={title} where={sub} back={back} {...(toLatest ? { aside: toLatest } : {})} />
      {!narrow && (
        <PhaseSwitch
          label={text.partsLabel}
          items={view.parts.map((entry) => ({
            key: String(entry.part),
            label: text.parts[entry.part - 1] ?? '',
            href: strategyHref(base, { part: entry.part, version: shownVersion }),
            done: entry.state === 'bestaetigt',
          }))}
          shown={String(shown)}
          current={String(nowPart?.part ?? 0)}
          currentLabel={text.partNow}
          doneLabel={text.partDone}
          renderLink={routerLink}
          className="max-w-190"
        />
      )}
      {message && (
        <StatusLine
          message={message.text}
          {...(message.tone ? { tone: message.tone } : {})}
          onHidden={() => setMessage(null)}
        />
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {view.can.continue && (!narrow || listOnly) && (
            <NextCard
              kicker={text.continueKicker}
              title={text.continueTitle(current.version)}
              text={text.continueText}
              action={{
                label: text.continueAction,
                onClick: () => continueDraft.mutate(),
                loading: continueDraft.isPending,
              }}
            />
          )}
          {open && (!narrow || listOnly) && (
            <Next
              base={base}
              view={view}
              nowPart={nowPart}
              text={text}
              locale={locale}
              version={shownVersion}
              confirming={confirm.isPending}
              onConfirm={(entry) => confirm.mutate({ part: entry })}
            />
          )}
          {listOnly ? (
            <RowGroup label={text.partsLabel}>{view.parts.map(summaryRow)}</RowGroup>
          ) : (
            <>
              {narrow
                ? routerLink({
                    href: strategyHref(base, { version: shownVersion }),
                    className: buttonVariants({ variant: 'secondary', className: 'self-start' }),
                    children: text.partsLabel,
                  })
                : before.length > 0 && <RowGroup>{before.map(summaryRow)}</RowGroup>}
              {shownPart && (
                <PartView
                  part={shownPart}
                  view={view}
                  text={text}
                  locale={locale}
                  guide={view.guide[shownPart.part - 1] ?? []}
                  busy={decide.isPending}
                  onDecide={(item, decision) => decide.mutate({ item, decision })}
                />
              )}
              {!narrow && after.length > 0 && <RowGroup>{after.map(summaryRow)}</RowGroup>}
            </>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <Changes base={base} view={view} text={text} version={shownVersion} />
          <Questions
            questions={view.questions}
            text={text}
            busy={answer.isPending}
            onAnswer={(id, body) => answer.mutate({ id, body })}
          />
          <SectionCard label={text.rule}>
            <div className="flex flex-col gap-2">
              <Badge variant="neutral">{text.ruleChip}</Badge>
              <p className="text-sm">{text.ruleText}</p>
            </div>
          </SectionCard>
          <RowGroup label={text.run}>
            <Row
              title={
                current.continuedAt
                  ? text.continued(dayMonth(current.continuedAt, locale))
                  : text.notContinued
              }
              detail={text.runDetail(current.continuedNote, current.sources)}
              wrap
            />
          </RowGroup>
        </aside>
      </div>
    </div>
  );
}

function PartChip({ part, text, locale }: { part: StrategyPart; text: Text; locale: Locale }) {
  if (part.state === 'bestaetigt' && part.confirmedAt) {
    return (
      <Badge variant="success">
        {text.partStates.confirmed(dayMonth(part.confirmedAt, locale))}
      </Badge>
    );
  }
  return (
    <Badge variant={part.state === 'jetzt' ? 'ink' : 'shared'}>
      {part.state === 'jetzt' ? text.partStates.jetzt : text.partStates.entwurf}
    </Badge>
  );
}

/** Zusammenfassung eines Teils für die Zeile (Vorlage: „Team 5, 4 Produktgruppen, …“) */
function partSummary(part: StrategyPart, text: Text) {
  const live = part.items.filter((item) => item.state !== 'verworfen');
  if (live.length === 0) return text.summary.empty;
  const count = (kind: StrategyItem['kind']) => live.filter((item) => item.kind === kind).length;
  if (part.part === 1) {
    const goals = live.filter((item) => item.kind === 'ziel');
    const active = goals.filter((item) => !item.body.deferredReason);
    return text.summary.frame(
      count('team'),
      count('produktgruppe'),
      active.length,
      new Set(active.map((item) => item.body.dimension)).size,
      goals.length - active.length,
    );
  }
  if (part.part === 2) {
    const publicSources = new Set(
      live.flatMap((item) =>
        item.sources
          .filter((source) => source.kind === 'oeffentlich')
          .map((source) => source.label),
      ),
    );
    return text.summary.situation(publicSources.size);
  }
  if (part.part === 3) {
    return text.summary.direction(
      count('swot'),
      count('hebel'),
      live.filter((item) => item.state === 'vorschlag').length,
    );
  }
  return text.summary.execution(
    count('initiative'),
    count('vergabe'),
    count('mandat'),
    live.every((item) => item.origin !== 'human'),
  );
}

function Next({
  base,
  view,
  nowPart,
  text,
  locale,
  version,
  confirming,
  onConfirm,
}: {
  base: string;
  view: StrategyView;
  nowPart: StrategyPart | undefined;
  text: Text;
  locale: Locale;
  version: number | undefined;
  confirming: boolean;
  onConfirm: (part: StrategyPart) => void;
}) {
  if (!view.version) return null;
  if (!nowPart) {
    // K6-c.2: Alle vier Teile bestätigt; der Lead hält die Freigabe in der Mappe fest
    const release = view.version.releasePlannedOn
      ? weekdayDay(view.version.releasePlannedOn, locale)
      : null;
    return (
      <NextCard
        kicker={text.folderKicker(release)}
        title={text.folderTitle}
        text={text.folderText(text.folderLead)}
        action={{ label: text.openFolder, href: `/mappe/strategie/${view.version.id}` }}
        renderLink={routerLink}
      />
    );
  }
  const due = view.version.partsDueOn ? weekdayDay(view.version.partsDueOn, locale) : null;
  const name = text.parts[nowPart.part - 1] ?? '';
  const suggestions = nowPart.items.filter((item) => item.state === 'vorschlag');
  const questions =
    view.questions.length > 0
      ? routerLink({
          href: strategyHref(base, { part: nowPart.part, version, hash: 'fragen' }),
          className: buttonVariants({
            variant: 'dark',
            size: 'lg',
            className: 'w-full shell:w-auto',
          }),
          children: text.next.questions(view.questions.length),
        })
      : undefined;
  if (suggestions.length > 0) {
    const levers = suggestions.every((item) => item.kind === 'hebel');
    const pairs = suggestions
      .map((item) => item.body.pairing?.join(' · '))
      .filter((pair): pair is string => Boolean(pair));
    return (
      <NextCard
        kicker={text.next.kicker(due)}
        title={text.next.suggestions(suggestions.length, levers)}
        text={text.next.suggestionsText(
          pairs.length > 0 ? pairs.join(locale === 'de' ? ' und ' : ' and ') : null,
          nowPart.part,
        )}
        action={{
          label: text.next.review,
          href: strategyHref(base, { part: nowPart.part, version, hash: 'vorschlaege' }),
        }}
        renderLink={routerLink}
        {...(questions ? { secondary: questions } : {})}
      />
    );
  }
  if (nowPart.confirmable) {
    return (
      <NextCard
        kicker={text.next.kicker(due)}
        title={text.next.confirmTitle(nowPart.part, name)}
        text={text.next.confirmText}
        action={{
          label: text.next.confirm,
          onClick: () => onConfirm(nowPart),
          loading: confirming,
        }}
        {...(questions ? { secondary: questions } : {})}
      />
    );
  }
  return (
    <NextCard
      kicker={text.next.kicker(due)}
      title={text.next.waitTitle(nowPart.part, name)}
      text={text.next.waitText}
      action={{ label: text.next.look, href: strategyHref(base, { part: nowPart.part, version }) }}
      renderLink={routerLink}
      {...(questions ? { secondary: questions } : {})}
    />
  );
}

function PartView({
  part,
  view,
  text,
  locale,
  guide,
  busy,
  onDecide,
}: {
  part: StrategyPart;
  view: StrategyView;
  text: Text;
  locale: Locale;
  guide: string[];
  busy: boolean;
  onDecide: (item: StrategyItem, decision: 'uebernehmen' | 'verwerfen') => void;
}) {
  const [help, setHelp] = useState(false);
  const name = text.parts[part.part - 1] ?? '';
  const live = part.items.filter((item) => item.state !== 'verworfen');
  const of = (kind: StrategyItem['kind']) => live.filter((item) => item.kind === kind);
  const actions = (item: StrategyItem) =>
    item.state === 'vorschlag' && view.can.decide && part.state !== 'bestaetigt' ? (
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          aria-label={text.takeLabel(item.body.title)}
          onClick={() => onDecide(item, 'uebernehmen')}
        >
          {text.take}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          aria-label={text.discardLabel(item.body.title)}
          onClick={() => onDecide(item, 'verwerfen')}
        >
          {text.discard}
        </Button>
      </div>
    ) : undefined;
  const stateChip = (item: StrategyItem) => (
    <Badge
      variant={
        item.state === 'vorschlag' ? 'shared' : item.state === 'verworfen' ? 'neutral' : 'success'
      }
    >
      {text.itemStates[item.state]}
    </Badge>
  );
  /** K6-c: Initiativen mit Rechenweg zeigen ihre Spanne, die übrigen ihren Stand */
  const valueOrState = (item: StrategyItem) => {
    const line = view.value.lines.find((entry) => entry.itemId === item.id);
    if (!line) return stateChip(item);
    return (
      <span className={line.counted ? 'font-semibold text-ink' : 'text-muted-foreground'}>
        {kiloRange(line.lowCents, line.highCents, text, locale)}
      </span>
    );
  };
  /** KI-Entwurf in der Zeile: „Entwurf von Reziproq“ und Quellen (Designsprache Regel 4) */
  const draftLine = (item: StrategyItem) =>
    item.state === 'vorschlag' && item.origin !== 'human'
      ? `${text.fromReziproq} · ${text.sources(item.sources.map((source) => source.label).join(', '))}`
      : null;
  const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');

  return (
    <section
      id={`teil-${part.part}`}
      aria-labelledby={`teil-${part.part}-titel`}
      className="flex scroll-mt-6 flex-col gap-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2
          id={`teil-${part.part}-titel`}
          className="font-semibold text-muted-foreground text-sm uppercase tracking-label"
        >
          {text.partHeading(part.part, name)}
          {part.part === 3 && ` · ${text.richtungLong}`}
        </h2>
        <PartChip part={part} text={text} locale={locale} />
        {guide.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            aria-expanded={help}
            aria-label={text.guide(part.part)}
            onClick={() => setHelp((value) => !value)}
          >
            ?
          </Button>
        )}
      </div>
      {help && <GuideQuestions title={text.guideTitle} questions={guide} headingAs="h3" />}
      {part.part === 1 && (
        <>
          {of('team').length > 0 && (
            <RowGroup label={text.team} level={3}>
              {of('team').map((item) => (
                <Row
                  key={item.id}
                  lead={<Monogram name={item.body.title} />}
                  title={item.body.title}
                  detail={item.body.role}
                />
              ))}
            </RowGroup>
          )}
          {of('produktgruppe').length > 0 && (
            <RowGroup label={text.productGroups} level={3}>
              {of('produktgruppe').map((item) => (
                <Row key={item.id} title={item.body.title} detail={item.body.detail} wrap />
              ))}
            </RowGroup>
          )}
          {of('meilenstein').length > 0 && (
            <RowGroup label={text.milestones} level={3}>
              {of('meilenstein').map((item) => (
                <Row
                  key={item.id}
                  title={item.body.title}
                  value={item.body.due ? weekdayDay(item.body.due, locale) : null}
                />
              ))}
            </RowGroup>
          )}
          {of('ziel').some((item) => !item.body.deferredReason) && (
            <RowGroup label={text.goals} level={3}>
              {of('ziel')
                .filter((item) => !item.body.deferredReason)
                .map((item) => (
                  <Row
                    key={item.id}
                    title={item.body.title}
                    detail={text.goal(
                      item.body.metric ?? null,
                      [item.body.ist, item.body.next, item.body.soll].filter(Boolean).join(' → '),
                      item.body.due ? quarter(item.body.due) : null,
                    )}
                    value={item.body.dimension ? text.dimensions[item.body.dimension] : null}
                    wrap
                  />
                ))}
            </RowGroup>
          )}
          {of('ziel').some((item) => item.body.deferredReason) && (
            <RowGroup label={text.deferred} level={3}>
              {of('ziel')
                .filter((item) => item.body.deferredReason)
                .map((item) => (
                  <Row
                    key={item.id}
                    title={item.body.title}
                    detail={text.deferredBecause(item.body.deferredReason ?? '')}
                    value={item.body.dimension ? text.dimensions[item.body.dimension] : null}
                    wrap
                  />
                ))}
            </RowGroup>
          )}
          {of('begruendung').map((item) => (
            <SectionCard key={item.id} label={text.reason}>
              <p>{item.body.title}</p>
            </SectionCard>
          ))}
        </>
      )}
      {part.part === 2 &&
        (['intern', 'lieferanten', 'markt'] as const)
          .filter((section) => of('lage').some((item) => item.body.section === section))
          .map((section) => (
            <RowGroup key={section} label={text.sections[section]} level={3}>
              {of('lage')
                .filter((item) => item.body.section === section)
                .map((item) => (
                  <Row
                    key={item.id}
                    title={item.body.title}
                    detail={join(
                      item.body.today && item.body.future
                        ? text.force(item.body.today, item.body.future)
                        : null,
                      text.sources(item.sources.map((source) => source.label).join(', ')),
                    )}
                    wrap
                  />
                ))}
            </RowGroup>
          ))}
      {/* WZ-01 (K8-b.3): Roadmaps der Lieferanten als Quelle für Teil 2 */}
      {part.part === 2 && <RoadmapSection groupId={view.group.id} />}
      {part.part === 3 && (
        <>
          {of('swot').length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              {(['s', 'w', 'o', 't'] as const).map((quadrant) => (
                <RowGroup
                  key={quadrant}
                  level={3}
                  label={text.quadrants[quadrant].label}
                  intro={
                    <p className="px-1 text-muted-foreground text-sm">
                      {text.quadrants[quadrant].intro}
                    </p>
                  }
                >
                  {of('swot')
                    .filter((item) => item.body.quadrant === quadrant)
                    .map((item) => (
                      <Row
                        key={item.id}
                        lead={<Badge variant="neutral">{item.code}</Badge>}
                        title={item.body.title}
                        detail={draftLine(item) ?? item.sources[0]?.label}
                        {...(item.state === 'vorschlag' ? { value: stateChip(item) } : {})}
                        control={actions(item)}
                        wrap
                      />
                    ))}
                </RowGroup>
              ))}
            </div>
          )}
          {of('hebel').length > 0 && (
            <RowGroup id="vorschlaege" label={text.levers(of('hebel').length)} level={3}>
              {of('hebel').map((item) => (
                <Row
                  key={item.id}
                  lead={<Badge variant="neutral">{item.body.pairing?.join(' · ')}</Badge>}
                  title={item.body.title}
                  detail={join(
                    item.body.detail,
                    item.body.certainty === 'niedrig' ? text.lowCertainty : null,
                    draftLine(item),
                  )}
                  value={stateChip(item)}
                  control={actions(item)}
                  wrap
                />
              ))}
            </RowGroup>
          )}
          <p className="px-1 text-muted-foreground text-sm">{text.pairingNote}</p>
          {of('map').length > 0 && (
            <RowGroup label={text.map(view.version ? view.version.year + 1 : 0)} level={3}>
              {of('map').map((item) => {
                const now = item.body.shareNow ?? 0;
                const target = item.body.shareTarget ?? 0;
                const year = view.version ? view.version.year + 1 : 0;
                const ended = item.body.targetType === 'beenden';
                return (
                  <Row
                    key={item.id}
                    lead={<Monogram name={item.body.title} label={item.code ?? undefined} />}
                    title={item.body.title}
                    detail={join(
                      text.share(now, target),
                      ended
                        ? text.ended(year)
                        : item.body.targetType
                          ? text.targetTypes[item.body.targetType]
                          : null,
                      !ended && item.body.relation ? text.relations[item.body.relation] : null,
                    )}
                    value={
                      ended ? (
                        <Badge variant="warning">{text.trendOut}</Badge>
                      ) : target > now ? (
                        <Badge variant="success" aria-label={text.trendUp}>
                          ↑
                        </Badge>
                      ) : null
                    }
                    wrap
                  />
                );
              })}
            </RowGroup>
          )}
        </>
      )}
      {part.part === 4 && (
        <>
          {of('initiative').length > 0 && (
            <RowGroup label={text.initiatives} level={3}>
              {of('initiative').map((item) => (
                <Row
                  key={item.id}
                  lead={
                    item.body.pairing ? (
                      <Badge variant="neutral">{item.body.pairing.join(' · ')}</Badge>
                    ) : undefined
                  }
                  title={item.body.title}
                  detail={join(
                    item.body.detail,
                    item.body.certainty === 'niedrig' ? text.lowCertainty : null,
                    draftLine(item),
                  )}
                  value={valueOrState(item)}
                  control={actions(item)}
                  wrap
                />
              ))}
            </RowGroup>
          )}
          <ValueSummary view={view} text={text} locale={locale} />
          {of('vergabe').length > 0 && (
            <RowGroup label={text.awards} level={3}>
              {of('vergabe').map((item) => (
                <Row
                  key={item.id}
                  title={item.body.title}
                  detail={join(
                    item.body.period,
                    item.body.volumeCents !== undefined
                      ? volume(item.body.volumeCents, locale)
                      : null,
                    item.body.checks && item.body.checks.length > 0
                      ? text.checks(item.body.checks.map((check) => check.question).join(' '))
                      : null,
                  )}
                  wrap
                />
              ))}
            </RowGroup>
          )}
          {of('mandat').length > 0 && (
            <RowGroup label={text.mandates} level={3}>
              {of('mandat').map((item) => (
                <Row
                  key={item.id}
                  lead={<Monogram name={item.body.title} />}
                  title={item.body.title}
                  detail={item.body.detail}
                  wrap
                />
              ))}
            </RowGroup>
          )}
          {/* SZ-01 (K8-c.1): Regeln für Anteile, gegen die der Anteile-Rechner prüft */}
          {of('regel').length > 0 && (
            <RowGroup label={text.shareRules} level={3}>
              {of('regel').map((item) => (
                <Row key={item.id} title={item.body.title} wrap />
              ))}
            </RowGroup>
          )}
        </>
      )}
    </section>
  );
}

export function Changes({
  base,
  view,
  text,
  version,
}: {
  base: string;
  view: StrategyView;
  text: Text;
  version: number | undefined;
}) {
  const previous = view.version?.previous;
  if (!previous) return null;
  const all = view.parts.flatMap((part) =>
    part.items
      .filter((item) => item.changedSincePrevious && item.state !== 'verworfen')
      .map((item) => ({ item, part: part.part })),
  );
  // Initiativen eines neuen Hebels stehen mit dem Hebel in der Liste, nicht einzeln (Vorlage)
  const pairOf = (item: StrategyItem) => item.body.pairing?.join('·') ?? null;
  const leverPairs = new Set(
    all.filter(({ item }) => item.kind === 'hebel').map(({ item }) => pairOf(item)),
  );
  const changed = all.filter(
    ({ item }) => !(item.kind === 'initiative' && pairOf(item) && leverPairs.has(pairOf(item))),
  );
  const name = (item: StrategyItem) => item.body.short ?? item.body.title;
  return (
    <RowGroup label={text.changes(previous.version, changed.length)}>
      {changed.length === 0 ? (
        <Row title={text.noChanges} />
      ) : (
        changed.map(({ item, part }) => (
          <Row
            key={item.id}
            href={strategyHref(base, { part, version })}
            renderLink={routerLink}
            title={
              item.kind === 'hebel'
                ? text.changeTitle.hebel(name(item))
                : item.kind === 'initiative'
                  ? text.changeTitle.initiative(name(item))
                  : item.kind === 'swot' && item.body.quadrant && item.code
                    ? text.changeTitle.swot(
                        text.quadrants[item.body.quadrant].name,
                        item.code,
                        name(item),
                      )
                    : name(item)
            }
            detail={
              item.changeNote ??
              [
                text.change.newItem,
                item.state === 'vorschlag' ? text.itemStates.vorschlag : null,
                item.origin === 'signal' ? text.change.fromSignal : null,
              ]
                .filter(Boolean)
                .join(' · ')
            }
            wrap
          />
        ))
      )}
      <Row
        href={strategyHref(base, { version: previous.version })}
        renderLink={routerLink}
        title={text.viewVersion(previous.version)}
      />
    </RowGroup>
  );
}

function Questions({
  questions,
  text,
  busy,
  onAnswer,
}: {
  questions: StrategyQuestion[];
  text: Text;
  busy: boolean;
  onAnswer: (id: string, body: { answer: string } | { unknown: true }) => void;
}) {
  if (questions.length === 0) return null;
  return (
    <RowGroup id="fragen" label={text.questions(questions.length)}>
      {questions.map((question) => (
        <div key={question.id} className="flex flex-col">
          <Row
            lead={<Monogram name={question.to.name} />}
            title={question.question}
            detail={[
              text.questionTo(question.to.name, question.topic),
              question.unknown
                ? text.unknown
                : question.answer
                  ? text.answer(question.answer)
                  : null,
              question.answeredBy ? text.answeredBy(question.answeredBy) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            wrap
          />
          {question.canAnswer && (
            <AnswerForm question={question} text={text} busy={busy} onAnswer={onAnswer} />
          )}
        </div>
      ))}
      <p className="px-5 py-3 text-muted-foreground text-sm">{text.unknownNote}</p>
    </RowGroup>
  );
}

/** E-K6-12: Antwort als Text oder „Weiß ich nicht“; die Antwort wird Quelle für den nächsten Lauf */
function AnswerForm({
  question,
  text,
  busy,
  onAnswer,
}: {
  question: StrategyQuestion;
  text: Text;
  busy: boolean;
  onAnswer: (id: string, body: { answer: string } | { unknown: true }) => void;
}) {
  const [value, setValue] = useState('');
  return (
    <div className="flex flex-col gap-2 px-5 pb-4">
      <Textarea
        aria-label={text.answerLabel(question.question)}
        value={value}
        rows={2}
        onChange={(event) => setValue(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || value.trim() === ''}
          onClick={() => onAnswer(question.id, { answer: value.trim() })}
        >
          {text.send}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => onAnswer(question.id, { unknown: true })}
        >
          {text.dontKnow}
        </Button>
      </div>
    </div>
  );
}

const kilo = (cents: number, locale: Locale) =>
  formatKilo({ amountCents: cents, currency: 'EUR' }, locale);

/** Spanne wie in der Vorlage: „27 bis 63 T€“, gleiche Werte nur einmal: „47 T€“ */
function kiloRange(low: number, high: number, text: Text, locale: Locale) {
  const number = (cents: number) =>
    new Intl.NumberFormat(localeTags[locale]).format(Math.round(cents / 100_000));
  const unit = locale === 'de' ? '\u00a0T€' : 'k€';
  return `${text.range(number(low), number(high))}${unit}`;
}

/** Volumen in Millionen mit einer Stelle: „0,9 Mio. €“, „3,6 Mio. €“ */
const millionsOf = (cents: number, locale: Locale) =>
  `${new Intl.NumberFormat(localeTags[locale], {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(cents / 100_000_000)}${locale === 'de' ? '\u00a0Mio.\u00a0€' : 'm €'}`;

/** K6-c (T6-18): Wert der Strategie mit Rechenweg je Initiative, Summe je Wertart */
export function ValueSummary({
  view,
  text,
  locale,
}: {
  view: StrategyView;
  text: Text;
  locale: Locale;
}) {
  if (view.value.lines.length === 0) return null;
  const basisText = (line: StrategyView['value']['lines'][number]) => {
    const { basis } = line;
    if (basis.kind === 'volume') {
      return text.basisVolume(
        millionsOf(basis.volumeCents, locale),
        String(basis.lowPercent).replace('.', ','),
        String(basis.highPercent).replace('.', ','),
      );
    }
    if (basis.kind === 'share') {
      return text.basisShare(kilo(basis.amountCents, locale), String(basis.sharePercent), basis.of);
    }
    return basis.source;
  };
  const uncounted = view.value.lines.filter((line) => !line.counted);
  return (
    <RowGroup label={text.valueLabel} level={3}>
      {view.value.lines.map((line) => (
        <Row
          key={line.itemId}
          title={line.title}
          detail={basisText(line)}
          value={kiloRange(line.lowCents, line.highCents, text, locale)}
          valueTone={line.counted ? 'strong' : 'muted'}
          wrap
        />
      ))}
      {view.value.totals.map((total) => (
        <Row
          key={total.valueType}
          title={text.total(text.valueTypes[total.valueType])}
          value={text.approx(
            `${text.range(String(roundedThousands(total.lowCents)), String(roundedThousands(total.highCents)))}${locale === 'de' ? '\u00a0T€' : 'k€'}`,
          )}
          valueTone="accent"
        />
      ))}
      {uncounted.length > 0 && (
        <p className="px-5 py-3 text-muted-foreground text-sm">
          {text.uncounted(uncounted.map((line) => line.title).join(', '))}
        </p>
      )}
    </RowGroup>
  );
}
