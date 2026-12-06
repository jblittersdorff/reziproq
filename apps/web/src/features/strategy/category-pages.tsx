import type {
  CategoryBoard,
  CategoryDate,
  CategoryNext,
  CategoryOverview,
  CategoryStrategyState,
  MarketSignalItem,
} from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { BoxesIcon } from 'lucide-react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Collapsible } from '@/components/ui/collapsible';
import { DateList } from '@/components/ui/date-list';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { MeterBar } from '@/components/ui/meter-bar';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SectionCard } from '@/components/ui/section-card';
import { ShareStack, type ShareStackTone } from '@/components/ui/share-stack';
import { dayMonth } from '@/features/akte/akte-view';
import { marketSignalMessages } from '@/features/market/market-signal-messages';
import { MarketSignalSheet } from '@/features/market/market-signal-sheet';
import {
  ProductGroupsSection,
  TeamSection,
} from '@/features/material-groups/material-groups-pages';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import {
  categoryBoardQueryOptions,
  categoryCostQueryOptions,
  categoryOverviewQueryOptions,
  categorySteeringQueryOptions,
  materialGroupDetailQueryOptions,
} from '@/lib/api';
import { type Locale, useLocale, useMessages, useT } from '@/lib/i18n';
import { formatKilo, formatMoney, localeTags } from '@/lib/money';
import { monogram } from '@/lib/monogram';
import { categoryMessages } from './category-messages';
import { CostSection, ShouldCostSheet } from './cost-section';
import { SourcingSection } from './sourcing-page';
import { SteeringSection } from './steering-section';

// ST-01 (K6-f, E-K6-9), nach den Vorlagen WG-Uebersicht und WG-Start: Warengruppen mit Stand der
// Strategie als Chip und Wert gegen Ziel als Balken (nur EBIT); eine Warengruppe mit Anteilen Ist und
// Soll aus der Supplier Map, Lieferanten, Zielen, Wert, Team und Terminen.
//
// Bewusste Abweichungen: Marktsignale folgen mit MS-01 (K6-e); „Entwurf erstellen lassen“ und
// „Entwurf fortschreiben“ mit dem Autor (K6-b). Team und Produktgruppen lassen sich unter der
// Warengruppe weiter pflegen (aufklappbar), bis die Einstellungen sie übernehmen.

type Text = (typeof categoryMessages)['de'];

const kilo = (cents: number, locale: Locale) =>
  formatKilo({ amountCents: cents, currency: 'EUR' }, locale);
const millions = (cents: number, locale: Locale) =>
  formatMoney({ amountCents: cents, currency: 'EUR' }, locale, { compact: true });
const percentOf = (secured: number, target: number) =>
  target > 0 ? Math.round((secured / target) * 100) : 0;

/** „Mi 09.12.“ */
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

const short = (date: string, locale: Locale) => dayMonth(`${date}T12:00:00Z`, locale);

function strategyChip(state: CategoryStrategyState, text: Text, locale: Locale) {
  if (state.kind === 'freigabe' && state.releasePlannedOn) {
    return (
      <Badge variant="ink">{text.chips.freigabe(short(state.releasePlannedOn, locale))}</Badge>
    );
  }
  if (state.kind === 'gilt') return <Badge variant="success">{text.chips.gilt}</Badge>;
  if (state.kind === 'entwurf') return <Badge variant="shared">{text.chips.entwurf}</Badge>;
  return <Badge variant="neutral">{text.chips.keine}</Badge>;
}

function strategyLine(state: CategoryStrategyState, text: Text, locale: Locale) {
  if (state.kind === 'freigabe' && state.version && state.releasePlannedOn) {
    return text.state.freigabe(
      state.version,
      state.openSuggestions,
      weekdayDay(state.releasePlannedOn, locale),
    );
  }
  if (state.kind === 'gilt') {
    return text.state.gilt(state.reviewOn ? short(state.reviewOn, locale) : null);
  }
  if (state.kind === 'entwurf') return text.state.entwurf(state.draftByReziproq, state.questions);
  return text.state.keine;
}

function Next({
  next,
  text,
  locale,
  withGroupLink,
}: {
  next: CategoryNext;
  text: Text;
  locale: Locale;
  withGroupLink: boolean;
}) {
  const quote = (title: string) => (locale === 'de' ? `„${title}“` : `“${title}”`);
  const levers = next.levers.map(quote).join(locale === 'de' ? ' und ' : ' and ');
  const strategy = `/warengruppen/${next.groupId}/strategie`;
  return (
    <NextCard
      kicker={text.next.kicker(
        next.groupName,
        next.partsDueOn ? weekdayDay(next.partsDueOn, locale) : null,
      )}
      title={text.next.title(
        next.levers.length,
        next.releasePlannedOn ? weekdayDay(next.releasePlannedOn, locale) : null,
      )}
      text={text.next.text(levers)}
      action={
        withGroupLink
          ? { label: text.next.open, href: strategy }
          : { label: text.next.review, href: `${strategy}?teil=3#vorschlaege` }
      }
      renderLink={routerLink}
      {...(withGroupLink
        ? {
            secondary: routerLink({
              href: `/warengruppen/${next.groupId}`,
              className: buttonVariants({
                variant: 'dark',
                size: 'lg',
                className: 'w-full shell:w-auto',
              }),
              children: text.next.group,
            }),
          }
        : {})}
    />
  );
}

function Dates({ dates, text, locale }: { dates: CategoryDate[]; text: Text; locale: Locale }) {
  return (
    <DateList
      label={text.dates}
      locale={locale}
      renderLink={routerLink}
      items={dates.map((date) => ({
        key: `${date.kind}-${date.groupName}-${date.date}`,
        date: date.date,
        title: text.dateTitle[date.kind](date.groupName),
        sub: `${weekdayDay(date.date, locale).split(' ')[0]} · ${text.dateSub[date.kind]}`,
        href: date.href,
      }))}
    />
  );
}

/** Warengruppen (`/warengruppen`, Vorlage WG-Uebersicht) */
export function CategoryBoardPage() {
  const text = useMessages(categoryMessages);
  const groupsText = useT().materialGroupsPage;
  const { locale } = useLocale();
  const accessToken = useToken();
  const query = useQuery({
    ...categoryBoardQueryOptions(accessToken),
    enabled: accessToken !== '',
  });
  const board = query.data;
  useDocumentTitle(board?.label.plural ?? text.loading);
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.failed} />
        <ErrorState title={text.failed} />
      </div>
    );
  }
  if (!board) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  if (board.groups.length === 0) {
    // Ohne Warengruppen zwei Wege: anlegen oder importieren (WG-01), sonst der Hinweis auf den Admin
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={board.label.plural} />
        <EmptyState
          size="lg"
          icon={<BoxesIcon aria-hidden />}
          title={groupsText.emptyTitle}
          description={board.canManage ? groupsText.emptyText : groupsText.emptyReadOnly}
          {...(board.canManage
            ? {
                action: (
                  <div className="flex flex-wrap gap-2">
                    {routerLink({
                      href: '/einstellungen/warengruppen/neu',
                      className: buttonVariants(),
                      children: groupsText.create,
                    })}
                    {routerLink({
                      href: '/einstellungen/warengruppen/import',
                      className: buttonVariants({ variant: 'secondary' }),
                      children: groupsText.import,
                    })}
                  </div>
                ),
              }
            : {})}
        />
      </div>
    );
  }
  const valued = board.groups.filter((group) => group.value !== null);
  const sub = [
    text.head(
      board.totals.groups,
      board.label.plural,
      millions(board.totals.spendCents, locale),
      board.year,
    ),
    board.totals.targetCents > 0
      ? text.secured(
          kilo(board.totals.securedCents, locale),
          kilo(board.totals.targetCents, locale),
        )
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={board.label.plural}
        where={sub}
        {...(board.canManage
          ? {
              aside: routerLink({
                href: '/einstellungen/warengruppen',
                className: buttonVariants({ variant: 'secondary' }),
                children: text.manage,
              }),
            }
          : {})}
      />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {board.next && <Next next={board.next} text={text} locale={locale} withGroupLink />}
          {valued.length > 0 && <ValueBars board={board} text={text} locale={locale} />}
          <RowGroup label={text.groups(board.label.plural, board.groups.length)}>
            {board.groups.map((group) => (
              <Row
                key={group.id}
                href={`/warengruppen/${group.id}`}
                renderLink={routerLink}
                lead={<Monogram name={group.name} label={group.code} />}
                title={group.name}
                detail={[
                  group.lead?.name ?? text.noLead,
                  millions(group.spendCents, locale),
                  strategyLine(group.strategy, text, locale),
                ].join(' · ')}
                value={strategyChip(group.strategy, text, locale)}
                wrap
              />
            ))}
          </RowGroup>
          <p className="px-1 text-muted-foreground text-sm">{text.rule}</p>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <Signals signals={board.signals} withGroup />
          {board.dates.length > 0 ? (
            <Dates dates={board.dates} text={text} locale={locale} />
          ) : (
            <RowGroup label={text.dates}>
              <Row title={text.noDates} />
            </RowGroup>
          )}
        </aside>
      </div>
    </div>
  );
}

/** MS-01 (K6-e.2): Marktsignale; neue mit Vorschlägen öffnen das Blatt über der Warengruppe */
function Signals({ signals, withGroup }: { signals: MarketSignalItem[]; withGroup: boolean }) {
  const text = useMessages(marketSignalMessages);
  if (signals.length === 0) return null;
  return (
    <RowGroup label={text.list(signals.length)}>
      {signals.map((signal) => (
        <Row
          key={signal.id}
          title={signal.title}
          detail={[
            withGroup ? signal.groupName : null,
            signal.detail ?? (signal.affected.length > 0 ? text.affected(signal.affected) : null),
          ]
            .filter(Boolean)
            .join(' · ')}
          {...(signal.open
            ? {
                value: <Badge variant="shared">{text.isNew}</Badge>,
                href: `/warengruppen/${signal.groupId}?signal=${signal.id}`,
                renderLink: routerLink,
              }
            : {})}
          wrap
        />
      ))}
    </RowGroup>
  );
}

function ValueBars({ board, text, locale }: { board: CategoryBoard; text: Text; locale: Locale }) {
  const valued = board.groups
    .filter((group) => group.value !== null)
    .map((group) => ({
      ...group,
      percent: percentOf(group.value?.securedCents ?? 0, group.value?.targetCents ?? 0),
    }))
    .sort((a, b) => b.percent - a.percent);
  const best = valued[0];
  // Daneben die Warengruppe, deren Strategie gerade entsteht, sonst die schwächste
  const other =
    valued.find((group) => group.id === board.next?.groupId && group.id !== best?.id) ??
    valued[valued.length - 1];
  return (
    <SectionCard label={text.summaryLabel}>
      {best && other && (
        <p>
          {best.id === other.id
            ? text.summaryOne(best.name, best.percent)
            : text.summary(best.name, best.percent, other.name, other.percent)}
          {board.next?.groupId === other.id && ` ${text.closesGap(other.name)}`}
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {valued.map((group) => {
          const value = text.valueOf(
            kilo(group.value?.securedCents ?? 0, locale),
            kilo(group.value?.targetCents ?? 0, locale),
          );
          return (
            <li key={group.id} className="flex flex-col gap-1.5">
              <span className="flex justify-between gap-3 text-sm">
                <span className="font-medium">{group.name}</span>
                <span className="text-muted-foreground">{value}</span>
              </span>
              <MeterBar value={group.percent / 100} label={`${group.name}: ${value}`} />
            </li>
          );
        })}
      </ul>
      <p className="text-muted-foreground text-sm">{text.valueNote(board.year)}</p>
    </SectionCard>
  );
}

/** Warengruppe (`/warengruppen/<id>`, Vorlage WG-Start) */
export function CategoryPage({
  groupId,
  signalId = null,
  costFamily = null,
}: {
  groupId: string;
  /** MS-01 (K6-e.2): offenes Blatt „Marktsignal“ (`?signal=`) */
  signalId?: string | null;
  /** WZ-01 (K8-b.2): offenes Blatt „Soll-Kosten“ (`?soll=`) */
  costFamily?: string | null;
}) {
  const text = useMessages(categoryMessages);
  const navigate = useNavigate();
  const { locale } = useLocale();
  const accessToken = useToken();
  const query = useQuery({
    ...categoryOverviewQueryOptions(accessToken, groupId),
    enabled: accessToken !== '',
  });
  const detail = useQuery({
    ...materialGroupDetailQueryOptions(accessToken, groupId),
    enabled: accessToken !== '',
  });
  // WT-01 (K8-a.3): nach der Freigabe Pipeline, Hypothesen und Zielwächter
  const steering = useQuery({
    ...categorySteeringQueryOptions(accessToken, groupId),
    enabled: accessToken !== '',
  });
  const steers = Boolean(steering.data?.version);
  // WZ-01 (K8-b.2): Abstand zu den Soll-Kosten je Lieferant
  const cost = useQuery({
    ...categoryCostQueryOptions(accessToken, groupId),
    enabled: accessToken !== '',
  });
  const data = query.data;
  useDocumentTitle(data?.group.name ?? text.loading);
  const back = (
    <BackLink
      label={data?.label.plural ?? text.loading}
      href="/warengruppen"
      renderLink={routerLink}
    />
  );
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.failed} back={back} />
        <ErrorState title={text.failed} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  const { strategy } = data;
  const sub = [
    text.groupHead(
      data.suppliers,
      millions(data.spendCents, locale),
      data.year,
      data.group.lead?.name ?? null,
    ),
    strategy.kind === 'keine' || !strategy.year || !strategy.version
      ? text.strategyHead.keine
      : text.strategyHead[strategy.kind](strategy.year, strategy.version),
  ].join(' · ');
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        lead={<Monogram name={data.group.name} label={data.group.code} size="lg" />}
        title={data.group.name}
        where={sub}
        back={back}
        aside={routerLink({
          href: `/warengruppen/${groupId}/strategie`,
          className: buttonVariants({ variant: 'secondary' }),
          children: text.strategy,
        })}
      />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {data.next && <Next next={data.next} text={text} locale={locale} withGroupLink={false} />}
          {steering.data && steers && (
            <SteeringSection groupId={groupId} steering={steering.data} />
          )}
          {data.map && <Shares map={data.map} text={text} />}
          <Suppliers data={data} text={text} locale={locale} />
          {!steers && data.goals.length > 0 && (
            <RowGroup label={text.goals(data.goals.length)}>
              {data.goals.map((goal) => (
                <Row
                  key={goal.title}
                  title={goal.title}
                  detail={[goal.dimension ? text.dimensions[goal.dimension] : null, goal.metric]
                    .filter(Boolean)
                    .join(' · ')}
                  value={[
                    goal.values,
                    goal.due
                      ? `Q${Math.floor((Number(goal.due.slice(5, 7)) - 1) / 3) + 1}/${goal.due.slice(0, 4)}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  wrap
                />
              ))}
            </RowGroup>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.value}>
            {data.value ? (
              <Row
                href="/wert"
                renderLink={routerLink}
                title={text.valueRow(
                  kilo(data.value.securedCents, locale),
                  kilo(data.value.targetCents, locale),
                )}
                detail={text.valueSub(
                  data.year,
                  percentOf(data.value.securedCents, data.value.targetCents),
                )}
              />
            ) : (
              <Row title={text.noValue} />
            )}
          </RowGroup>
          {cost.data && <CostSection groupId={groupId} cost={cost.data} />}
          {/* VG-01 (K8-d.2): Vergaben der Warengruppe (Vorlage K8-Warengruppe) */}
          <SourcingSection groupId={groupId} />
          <Signals signals={data.signals} withGroup={false} />
          <RowGroup label={text.team(data.team.length)}>
            {data.team.map((member) => (
              <Row
                key={`${member.userId}-${member.role}`}
                lead={<Monogram name={member.name} />}
                title={member.name}
                detail={text.roles[member.role as keyof typeof text.roles] ?? member.role}
              />
            ))}
          </RowGroup>
          {data.dates.length > 0 && <Dates dates={data.dates} text={text} locale={locale} />}
        </aside>
      </div>
      <MarketSignalSheet
        signalId={signalId}
        onClose={() =>
          void navigate({ to: '/warengruppen/$id', params: { id: groupId }, search: {} })
        }
      />
      <ShouldCostSheet
        groupId={groupId}
        family={costFamily}
        onClose={() =>
          void navigate({ to: '/warengruppen/$id', params: { id: groupId }, search: {} })
        }
      />
      {detail.data?.canEdit && (
        <Collapsible title={text.maintain}>
          <div className="flex flex-col gap-5.5">
            <TeamSection data={detail.data} />
            <ProductGroupsSection data={detail.data} />
          </div>
        </Collapsible>
      )}
    </div>
  );
}

const tones: ShareStackTone[] = ['ink', 'petrol', 'slate', 'rest'];

function Shares({ map, text }: { map: NonNullable<CategoryOverview['map']>; text: Text }) {
  const segments = (pick: 'shareNow' | 'shareTarget') =>
    map.rows.map((row, index) => ({
      key: row.name,
      text: `${row.code ?? monogram(row.name)} ${row[pick]}`,
      share: row[pick],
      tone: (row.targetType === 'beenden' ? 'risk' : (tones[index] ?? 'rest')) as ShareStackTone,
    }));
  const list = (pick: 'shareNow' | 'shareTarget') =>
    map.rows.map((row) => `${row.name} ${row[pick]} %`).join(', ');
  return (
    <SectionCard label={text.sharesHeading}>
      <div className="flex flex-col gap-3">
        <span className="text-muted-foreground text-sm">{text.sharesNow}</span>
        <ShareStack
          label={text.sharesLabel(text.sharesNow, list('shareNow'))}
          segments={segments('shareNow')}
        />
        <span className="text-muted-foreground text-sm">{text.sharesTarget(map.targetYear)}</span>
        <ShareStack
          label={text.sharesLabel(text.sharesTarget(map.targetYear), list('shareTarget'))}
          segments={segments('shareTarget')}
        />
        <p className="text-muted-foreground text-sm">{text.shares(map.version)}</p>
      </div>
    </SectionCard>
  );
}

function Suppliers({ data, text, locale }: { data: CategoryOverview; text: Text; locale: Locale }) {
  if (data.map) {
    return (
      <RowGroup label={text.suppliers(data.suppliers)}>
        {data.map.rows.map((row) => (
          <Row
            key={row.name}
            {...(row.relationshipId
              ? { href: `/beziehungen/${row.relationshipId}`, renderLink: routerLink }
              : {})}
            lead={<Monogram name={row.name} label={row.code ?? undefined} />}
            title={row.name}
            detail={[
              text.share(row.shareNow, row.shareTarget),
              row.targetType ? text.targetTypes[row.targetType] : null,
              row.relation && row.targetType !== 'beenden' ? text.relations[row.relation] : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            {...(row.mandate
              ? {
                  value: (
                    <Badge variant={row.mandate === 'gilt' ? 'success' : 'neutral'}>
                      {text.mandate[row.mandate]}
                    </Badge>
                  ),
                }
              : {})}
            wrap
          />
        ))}
      </RowGroup>
    );
  }
  return (
    <RowGroup label={text.suppliers(data.suppliers)}>
      {data.supplierRows.map((row) => (
        <Row
          key={row.relationshipId}
          href={`/beziehungen/${row.relationshipId}`}
          renderLink={routerLink}
          lead={<Monogram name={row.name} />}
          title={row.name}
          detail={text.spend(millions(row.spendCents, locale))}
          value={
            <Badge variant={row.mandate === 'gilt' ? 'success' : 'neutral'}>
              {text.mandate[row.mandate]}
            </Badge>
          }
        />
      ))}
    </RowGroup>
  );
}
