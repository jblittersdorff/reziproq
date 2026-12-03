import {
  reportSlug,
  type ValuePeriod,
  type ValueResults,
  type ValueReview,
  type ValueType,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { LockIcon } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChartBars, ChartCard } from '@/components/ui/chart-card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Mirror } from '@/components/ui/mirror';
import { Monogram } from '@/components/ui/monogram';
import { NextStep, NextStepArrow } from '@/components/ui/next-step';
import { PageTitle } from '@/components/ui/page-title';
import { Row, RowGroup, RowHead, RowHeads } from '@/components/ui/row-group';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SoWhat, type SoWhatPoint } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { Tile, TileMetric } from '@/components/ui/tile';
import { ExportButton } from '@/features/impact/portfolio-pages';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { ApiError, snoozeDueTopic, valueResultsQueryOptions } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useLocale, useMessages } from '@/lib/i18n';
import { valueMessages } from './value-messages';

// WK-01 (K4-b.3), nach Vorlage Uebersicht (1440) und A-Uebersicht (Telefon): Ergebnisse. Gesichert
// zählt im Zeitraum der Bestätigung (E-K4-9), je Wertart ohne Summe. Abweichungen von der Vorlage:
// Titel „Ergebnisse“ (E-K2-8); der Spiegel zeigt für die Lieferanten „noch keine Schätzung“, bis
// K4-d sie rechnet (E-K4-10); Reibung, Wertbericht und Beziehungsrendite kommen mit K4-d und K4-f;
// „Mappe öffnen“ führt in die Mappe „Wirkung freigeben“ (K4-c.3); „Morgen erinnern“ kommt mit dem
// Fokus-Thema in Heute (K4-c.5).

type Text = (typeof valueMessages)['de'];

/** Tausend Euro ohne Nachkommastelle, z. B. „412 T€“ */
export function useKilo() {
  const format = useFormat();
  return (cents: number, currency: string, digits = 0) =>
    format.kilo({ amountCents: cents, currency }, digits);
}

/**
 * K4-d.3b (Vorlage Uebersicht): Spanne in ganzen Tausend, ab 500 T€ in Mio. € mit einer Stelle
 * („0,6 bis 0,9 Mio. €“)
 */
function useRange(text: Text) {
  const kilo = useKilo();
  const format = useFormat();
  return (lowCents: number, highCents: number, currency: string) => {
    if (highCents < 50_000_000)
      return text.range(kilo(lowCents, currency), kilo(highCents, currency));
    const millions = (cents: number) =>
      new Intl.NumberFormat(format.locale, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }).format(cents / 100_000_000);
    return text.rangeMillions(millions(lowCents), millions(highCents));
  };
}

/** Mappe „Wirkung freigeben“ (K4-c.3) */
export const releaseHref = (review: ValueReview) => `/mappe/wert/${review.bookingId}`;

export function ResultsPage({ period }: { period: ValuePeriod }) {
  const text = useMessages(valueMessages);
  const accessToken = useToken();
  const navigate = useNavigate();
  useDocumentTitle(text.title);
  const query = useQuery({
    ...valueResultsQueryOptions(accessToken, period),
    enabled: accessToken !== '',
  });
  const switcher = (
    <SegmentedControl
      label={text.periodLabel}
      value={period}
      options={(['quartal', 'jahr', 'seit-start'] as const).map((value) => ({
        value,
        label: text.periods[value],
      }))}
      onChange={(value) =>
        void navigate({ to: '/wert', search: { zeitraum: value }, replace: true })
      }
      className="hidden self-start shell:inline-flex"
    />
  );

  if (query.isError) {
    const denied = query.error instanceof ApiError && query.error.status === 403;
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.title} />
        {denied ? (
          <EmptyState
            size="lg"
            icon={<LockIcon aria-hidden />}
            title={text.deniedTitle}
            description={text.denied}
          />
        ) : (
          <ErrorState title={text.failed} />
        )}
      </div>
    );
  }
  const data = query.data;
  if (!data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.title} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  return <Results data={data} text={text} switcher={switcher} />;
}

function Results({
  data,
  text,
  switcher,
}: {
  data: ValueResults;
  text: Text;
  switcher: ReactNode;
}) {
  const kilo = useKilo();
  const { locale } = useLocale();
  // WB-01 (K4-f.2): „bis Mo 30.11.“ und „gesendet 02.11.“ in der Zeile Wertbericht
  const reportWeekday = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T12:00:00Z`));
  const reportDay = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'Europe/Berlin',
    }).format(new Date(iso));
  const money = (cents: number) => kilo(cents, data.currency);
  const total = (type: ValueType) => data.totals.find((line) => line.valueType === type);
  const ebit = total('ebit');
  const pct =
    ebit?.targetCents && ebit.targetCents > 0
      ? Math.round((ebit.securedCents / ebit.targetCents) * 100)
      : null;
  const nothing =
    data.totals.every((line) => line.securedCents === 0 && line.inReviewCents === 0) &&
    data.relationships.length === 0;

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={text.title}
        where={
          <>
            <span className="hidden shell:inline">
              {text.where(data.organizationName, data.fiscalYear, data.today)}
            </span>
            <span className="shell:hidden">{text.wherePhone(data.fiscalYear, data.today)}</span>
          </>
        }
        aside={
          <span className="hidden shell:block">
            <ExportButton view="geschaeftsjahr" fiscalYear={data.fiscalYear} />
          </span>
        }
      />
      {switcher}
      {nothing ? (
        <EmptyState size="lg" title={text.emptyTitle} description={text.empty} />
      ) : (
        <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="flex min-w-0 flex-col gap-5.5">
            {data.next && <Next review={data.next} currency={data.currency} text={text} />}
            <Summary data={data} text={text} pct={pct} money={money} />
            <Tiles data={data} text={text} money={money} />
            <Quarters data={data} text={text} money={money} />
            <Accounts data={data} text={text} money={money} />
          </div>
          <aside className="hidden min-w-0 flex-col gap-5.5 shell:flex">
            {data.booked && (
              <RowGroup label={text.bookedLabel}>
                <Row
                  title={text.bookedTitle(data.booked.from)}
                  detail={text.bookedSub(money(data.booked.cents))}
                  wrap
                />
              </RowGroup>
            )}
            {data.friction && (
              // K4-d.3b (KN-16, Vorlage Uebersicht): die Beziehung mit den meisten Eilabrufen
              <RowGroup label={text.frictionLabel}>
                <Row
                  title={text.frictionLine(
                    data.friction.rushOrders,
                    data.friction.name,
                    text.range(money(data.friction.lowCents), money(data.friction.highCents)),
                  )}
                  href={`/beziehungen/${data.friction.relationshipId}/wert`}
                  renderLink={routerLink}
                  value={<Badge variant="neutral">{text.frictionChip}</Badge>}
                  wrap
                />
              </RowGroup>
            )}
            <RowGroup label={text.maturityLabel}>
              <div className="flex flex-col gap-2 px-5 py-4">
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-base">
                  {data.maturity.map((entry) => (
                    <div key={entry.level} className="contents">
                      <dt>{text.maturity[entry.level - 1]}</dt>
                      <dd className="text-right font-semibold tabular-nums">{entry.count}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-muted-foreground text-sm">{text.maturityNote}</p>
              </div>
            </RowGroup>
            {/* WB-01 (K4-f.2, Vorlage Uebersicht): der neueste Wertbericht */}
            {data.report && (
              <RowGroup label={text.reportLabel}>
                <Row
                  href={`/wert/bericht/${reportSlug(data.report.period)}`}
                  renderLink={routerLink}
                  title={text.reportTitle(data.report.period)}
                  detail={
                    data.report.status === 'gesendet' && data.report.sentAt
                      ? text.reportSent(reportDay(data.report.sentAt), data.report.recipientName)
                      : text.reportDraft(
                          data.report.recipientName,
                          reportWeekday(data.report.dueOn),
                        )
                  }
                  value={
                    <Badge variant={data.report.status === 'gesendet' ? 'success' : 'neutral'}>
                      {text.reportChip[data.report.status]}
                    </Badge>
                  }
                  wrap
                />
              </RowGroup>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

/** Als Nächstes: Mappe „Wirkung freigeben“ in Prüfung (auch im Wertkonto) */
export function Next({
  review,
  currency,
  text,
}: {
  review: ValueReview;
  currency: string;
  text: Text;
}) {
  const kilo = useKilo();
  const accessToken = useToken();
  const client = useQueryClient();
  // K4-c.5 (Vorlage Uebersicht): „Morgen erinnern“ stellt „Wirkung freigeben“ in Heute bis morgen
  // 07:00 zurück; nur, wer freigibt, hat es (E-K4-16)
  const remind = useMutation({
    mutationFn: () => snoozeDueTopic(accessToken, 'value_release', review.bookingId),
    onSuccess: () => client.invalidateQueries({ queryKey: ['heute'] }),
  });
  const amount = kilo(review.cents, currency);
  const type = review.valueType === 'ebit' ? 'EBIT' : '';
  return (
    <>
      <NextStep
        eyebrow={
          <>
            <span className="hidden shell:inline">{text.nextEyebrow(review.waitingSince)}</span>
            <span className="shell:hidden">{text.nextEyebrowPhone}</span>
          </>
        }
        title={
          <>
            <span className="hidden shell:inline">
              {text.nextTitle(review.initiativeTitle, review.from, review.to, amount, type)}
            </span>
            <span className="shell:hidden">
              {text.nextTitlePhone(review.initiativeTitle, review.from, review.to, amount)}
            </span>
          </>
        }
        text={
          <span className="hidden shell:inline">
            {text.nextText(review.from, review.to, review.planDeviationPct)}
          </span>
        }
        action={
          <Button variant="mint" size="hero" asChild>
            {routerLink({
              href: releaseHref(review),
              className: '',
              children: (
                <>
                  {text.nextAction}
                  <NextStepArrow />
                </>
              ),
            })}
          </Button>
        }
        {...(review.remind
          ? {
              secondary: (
                <Button
                  variant="dark"
                  size="lg"
                  loading={remind.isPending}
                  disabled={remind.isSuccess}
                  onClick={() => remind.mutate()}
                >
                  {remind.isSuccess ? text.reminded : text.remind}
                </Button>
              ),
            }
          : {})}
      />
      {remind.isError && <StatusLine tone="warning" message={text.remindFailed} />}
    </>
  );
}

function Summary({
  data,
  text,
  pct,
  money,
}: {
  data: ValueResults;
  text: Text;
  pct: number | null;
  money: (cents: number) => string;
}) {
  const ebit = data.totals.find((line) => line.valueType === 'ebit');
  const secured = money(ebit?.securedCents ?? 0);
  const best = data.groups[0];
  const review = data.reviews[0];
  const range = useRange(text);
  const kilo = useKilo();
  // K4-d.3b (E-K4-10, E-K4-22): Wert für Lieferanten, geschätzt, im Geschäftsjahr
  const estimate = data.supplierEstimate
    ? text.approx(
        text.range(
          kilo(data.supplierEstimate.lowCents, data.currency),
          kilo(data.supplierEstimate.highCents, data.currency),
        ),
      )
    : null;
  const ownCents = ebit?.securedCents ?? 0;
  const estimatePercent =
    data.supplierEstimate && ownCents > 0
      ? Math.min(
          100,
          Math.round(
            ((data.supplierEstimate.lowCents + data.supplierEstimate.highCents) / 2 / ownCents) *
              100,
          ),
        )
      : null;
  const points: SoWhatPoint[] = [
    ...(best
      ? [
          {
            key: 'gruppe',
            status: text.statusRunning,
            tone: 'success' as const,
            text: text.groupPoint(
              best.name,
              money(best.securedCents),
              Math.round((best.securedCents / best.targetCents) * 100),
            ),
          },
        ]
      : []),
    ...(review
      ? [
          {
            key: 'pruefen',
            status: text.statusReview,
            tone: 'warning' as const,
            text: text.reviewPoint(
              review.initiativeTitle,
              review.from,
              review.to,
              money(review.cents),
            ),
            href: releaseHref(review),
          },
        ]
      : []),
    ...(data.potentials.count > 0
      ? [
          {
            key: 'potenzial',
            status: text.statusPotential,
            tone: 'shared' as const,
            // Vorlage Uebersicht: alle offenen Potenziale, Summe nur EBIT mit Sicherheit hoch oder
            // mittel, dazu die Beziehung ohne freigegebenen Plan
            text: text.potentialPoint(
              Math.max(data.potentials.found, data.potentials.count),
              range(data.potentials.lowCents, data.potentials.highCents, data.currency),
              data.potentials.withoutPlan,
            ),
          },
        ]
      : []),
  ];
  const avoidance = money(
    data.totals.find((line) => line.valueType === 'cost_avoidance')?.securedCents ?? 0,
  );
  const cash = money(data.totals.find((line) => line.valueType === 'cash')?.securedCents ?? 0);
  return (
    <SoWhat
      heading={text.summaryHeading}
      sources={text.sources}
      statement={
        <span className="hidden shell:inline">
          {text.statement(secured, pct, data.period)}
          {estimate && data.period === 'jahr' && data.supplierEstimate
            ? text.statementEstimate(
                data.fiscalYear,
                text.range(
                  kilo(data.supplierEstimate.lowCents, data.currency),
                  kilo(data.supplierEstimate.highCents, data.currency),
                ),
              )
            : null}
        </span>
      }
      points={points}
      className="[&_ul]:hidden shell:[&_ul]:flex"
      source={<span className="hidden shell:inline">{text.mirrorNote}</span>}
    >
      <Mirror
        label={text.mirrorLabel(secured, estimate)}
        own={{ percent: 100, text: text.mirrorOwn, value: secured }}
        counterpart={{
          percent: estimatePercent,
          text: text.mirrorCounterpart,
          value: estimate ?? text.noEstimate,
        }}
      />
      <p className="text-muted-foreground text-sm shell:hidden">
        {text.phoneLine(pct, avoidance, cash)}
      </p>
    </SoWhat>
  );
}

function Tiles({
  data,
  text,
  money,
}: {
  data: ValueResults;
  text: Text;
  money: (cents: number) => string;
}) {
  return (
    <div className="hidden flex-col gap-2 shell:flex">
      <div className="grid gap-5.5 sm:grid-cols-3">
        {data.totals.map((line) => (
          <Tile key={line.valueType} className="gap-2">
            <span className="font-semibold text-muted-foreground text-sm uppercase tracking-label">
              {text.tiles[line.valueType]}
            </span>
            <TileMetric
              value={money(line.securedCents)}
              label={
                line.valueType === 'ebit'
                  ? text.tileEbit(
                      line.targetCents === null ? null : money(line.targetCents),
                      line.inReviewCents > 0 ? money(line.inReviewCents) : null,
                    )
                  : line.valueType === 'cash'
                    ? `${text.tileCount(line.initiatives)} · ${text.workingCapital}`
                    : text.tileCount(line.initiatives)
              }
            />
          </Tile>
        ))}
      </div>
      <p className="px-1 text-muted-foreground text-sm">{text.neverAdded}</p>
    </div>
  );
}

function Quarters({
  data,
  text,
  money,
}: {
  data: ValueResults;
  text: Text;
  money: (cents: number) => string;
}) {
  const max = Math.max(1, ...data.quarters.map((entry) => entry.securedCents));
  if (data.quarters.length === 0) return null;
  return (
    <ChartCard
      title={text.quartersTitle(data.fiscalYear)}
      source={text.quartersSource}
      className="hidden shell:flex"
    >
      <ChartBars
        items={data.quarters.map((entry) => ({
          key: String(entry.quarter),
          label: text.quarter(entry.quarter, entry.current),
          share: entry.securedCents / max,
          value: money(entry.securedCents),
        }))}
      />
    </ChartCard>
  );
}

function Accounts({
  data,
  text,
  money,
}: {
  data: ValueResults;
  text: Text;
  money: (cents: number) => string;
}) {
  const headingId = useId();
  if (data.relationships.length === 0 && data.others.count === 0) return null;
  const range = (low: number, high: number) => text.range(money(low), money(high));
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="sr-only">
        {text.accountsLabel}
      </h2>
      <RowHeads>
        <RowHead className="flex-1">{text.accountsLabel}</RowHead>
        <RowHead>{text.forYou}</RowHead>
        <RowHead className="w-36">{text.forSupplier}</RowHead>
        <span className="w-4" />
      </RowHeads>
      <RowGroup>
        {data.relationships.map((row) => (
          <Row
            key={row.relationshipId}
            href={`/beziehungen/${row.relationshipId}/wert`}
            renderLink={routerLink}
            lead={<Monogram name={row.name} tone="petrol" />}
            title={row.name}
            detail={text.rowMeta(
              row.materialGroup,
              row.initiatives,
              row.targetCents === null ? null : money(row.targetCents),
              row.potential ? range(row.potential.lowCents, row.potential.highCents) : null,
              row.planApproved,
            )}
            value={
              <span className="flex items-center gap-4">
                <span className="font-display font-semibold tabular-nums">
                  {money(row.securedCents)}
                </span>
                <span className="hidden w-36 text-petrol text-sm shell:inline">
                  {row.supplierEstimate
                    ? text.approx(
                        range(row.supplierEstimate.lowCents, row.supplierEstimate.highCents),
                      )
                    : text.noEstimate}
                </span>
              </span>
            }
            wrap
          />
        ))}
        {data.others.count > 0 && (
          <Row
            title={text.others(data.others.count)}
            detail={text.othersSub(money(data.others.securedCents))}
            wrap
          />
        )}
      </RowGroup>
    </section>
  );
}
