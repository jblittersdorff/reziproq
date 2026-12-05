import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SearchXIcon } from 'lucide-react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { NextStep } from '@/components/ui/next-step';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat } from '@/components/ui/so-what';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { shortDate } from '@/features/start/next-action';
import { ApiError, acceptAutonomy, autonomyOfferQueryOptions, deferAutonomy } from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { autonomyMessages } from './autonomy-messages';

/** „19.10.“ bzw. „10/19“ ohne Wochentag */
const dayOf = (locale: 'de' | 'en', date: string) =>
  new Intl.DateTimeFormat(localeTags[locale], { day: '2-digit', month: '2-digit' }).format(
    new Date(`${date}T12:00:00`),
  );
const isoDay = (iso: string) => iso.slice(0, 10);

/**
 * Mappe „Mehr Spielraum für …?“ (AU-01 KN-14, K5-f.2, nach Vorlage K5-Autonomie): was Reziproq
 * anbietet und warum, was sich ändert, wo es gilt, was nie automatisch geht. Annehmen holt im
 * Hintergrund das Token und hebt die eigene Stufe höchstens bis zur Obergrenze der Organisation;
 * „Nicht jetzt“ verschiebt um 30 Tage. Nur die Person selbst sieht ihr Angebot.
 */
export function AutonomyPage({ id }: { id: string }) {
  const text = useMessages(autonomyMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const client = useQueryClient();
  const query = useQuery({
    ...autonomyOfferQueryOptions(accessToken, id),
    enabled: accessToken !== '',
  });
  const offer = query.data;
  const task = offer
    ? (text.tasks[offer.agentKey] ?? {
        name: offer.agentKey,
        change: offer.agentKey,
        what: offer.agentKey,
      })
    : null;
  useDocumentTitle(task ? text.title(task.name) : text.loading);
  const settled = () => {
    void client.invalidateQueries({ queryKey: ['mappe', 'autonomie', id] });
    void client.invalidateQueries({ queryKey: ['mein-agent'] });
    void client.invalidateQueries({ queryKey: ['heute'] });
  };
  const accept = useMutation({
    mutationFn: () => acceptAutonomy(accessToken, id),
    onSuccess: settled,
  });
  const later = useMutation({
    mutationFn: () => deferAutonomy(accessToken, id),
    onSuccess: settled,
  });
  const back = <BackLink label={text.back} href="/mein-agent" renderLink={routerLink} />;

  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.title(text.tasks.routine_replies?.name ?? '')} back={back} />
        {missing ? (
          <EmptyState
            size="lg"
            icon={<SearchXIcon aria-hidden />}
            title={text.notFound}
            description={text.notFoundText}
            action={routerLink({
              href: '/mein-agent',
              className: buttonVariants({ variant: 'secondary' }),
              children: text.toAgent,
            })}
          />
        ) : (
          <ErrorState
            title={text.failed}
            action={
              <Button variant="secondary" onClick={() => query.refetch()}>
                {text.retry}
              </Button>
            }
          />
        )}
      </div>
    );
  }
  if (!offer || !task) {
    return (
      <div className="flex flex-col gap-5.5">
        <LoadingState label={text.loading} />
      </div>
    );
  }

  const percent = offer.decided > 0 ? Math.round((offer.unchanged / offer.decided) * 100) : 0;
  const from = text.levels[offer.fromLevel];
  const to = text.levels[offer.toLevel];
  const capped =
    accept.error instanceof ApiError && accept.error.status === 409
      ? text.capped
      : accept.isError
        ? text.acceptFailed
        : null;
  const decidedOn = offer.decidedAt ? shortDate(locale, isoDay(offer.decidedAt)) : '';

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={text.title(task.name)} where={text.where} back={back} />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {offer.decision === 'offen' ? (
            <NextStep
              eyebrow={text.eyebrow(shortDate(locale, isoDay(offer.offeredAt)))}
              title={task.change}
              text={
                <>
                  {text.text(offer.unchanged, offer.decided, task.what)}
                  {capped && (
                    <span role="alert" className="mt-2 block">
                      {capped}
                    </span>
                  )}
                </>
              }
              action={
                offer.canDecide ? (
                  <Button
                    variant="mint"
                    size="hero"
                    loading={accept.isPending}
                    disabled={later.isPending}
                    onClick={() => accept.mutate()}
                  >
                    {text.accept}
                  </Button>
                ) : undefined
              }
              secondary={
                offer.canDecide ? (
                  <Button
                    variant="dark"
                    loading={later.isPending}
                    disabled={accept.isPending}
                    onClick={() => later.mutate()}
                  >
                    {text.later}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <NextStep
              eyebrow={text.eyebrow(shortDate(locale, isoDay(offer.offeredAt)))}
              title={
                offer.decision === 'angenommen'
                  ? text.accepted(to, decidedOn)
                  : text.deferred(
                      offer.deferUntil ? shortDate(locale, isoDay(offer.deferUntil)) : '',
                    )
              }
              action={routerLink({
                href: '/mein-agent',
                className: buttonVariants({ variant: 'mint', size: 'hero' }),
                children: text.toAgent,
              })}
            />
          )}
          <SoWhat
            heading={text.summaryHeading}
            sources={text.sources}
            statement={text.statement(percent, task.name)}
          >
            <ul className="flex flex-col gap-1.5">
              {offer.breakdown.map((row) => (
                <li key={row.kind} className="flex items-baseline justify-between gap-3">
                  <span>{text.kinds[row.kind] ?? row.kind}</span>
                  <span className="font-semibold tabular-nums">
                    {text.of(row.unchanged, row.decided)}
                  </span>
                </li>
              ))}
            </ul>
          </SoWhat>
          <RowGroup label={text.change.label}>
            <Row
              title={text.change.today(from)}
              detail={text.change.todayDetail}
              value={<Badge variant="neutral">{from}</Badge>}
              wrap
            />
            <Row
              title={text.change.after(to)}
              detail={text.change.afterDetail(offer.organization)}
              value={<Badge variant="shared">{to}</Badge>}
              wrap
            />
            <Row
              href="/erledigt"
              title={text.change.log}
              detail={text.change.logDetail}
              renderLink={routerLink}
              wrap
            />
            <Row title={text.change.reset} detail={text.change.resetDetail(from)} wrap />
          </RowGroup>
          <PrivateNote title={text.never.title}>{text.never.text(offer.organization)}</PrivateNote>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.scope.label}>
            <Row title={text.scope.all} detail={text.scope.allDetail} wrap />
            {offer.mandates.map((mandate) => (
              <Row
                key={mandate.relationshipId}
                href={`/beziehungen/${mandate.relationshipId}/mandat`}
                title={text.scope.mandate(mandate.supplier)}
                detail={
                  mandate.cap
                    ? text.scope.capped(task.name, text.levels[mandate.cap])
                    : text.scope.follows(task.name, from)
                }
                renderLink={routerLink}
                wrap
              />
            ))}
          </RowGroup>
          <RowGroup label={text.origin.label}>
            <Row
              title={text.origin.quota}
              detail={text.origin.quotaDetail(
                offer.decided,
                dayOf(locale, offer.since),
                offer.decided - offer.unchanged,
              )}
              wrap
            />
            <Row
              title={text.origin.goldset(task.name)}
              detail={text.origin.goldsetDetail(offer.goldset.passed, offer.goldset.total)}
              wrap
            />
            <Row title={text.origin.rule} detail={text.origin.ruleDetail} wrap />
          </RowGroup>
          <p className="px-1 text-detail text-muted-foreground">{text.footnote}</p>
        </aside>
      </div>
    </div>
  );
}
