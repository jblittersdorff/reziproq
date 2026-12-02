import type { ValueAccount, ValueInitiative, ValueType } from '@reziproq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LockIcon } from 'lucide-react';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Mirror } from '@/components/ui/mirror';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat, type SoWhatPoint } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { AmountForm } from '@/features/insights/insight-pages';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import {
  ApiError,
  approveSupplierTarget,
  proposeSupplierTarget,
  supplierRingsQueryOptions,
  valueAccountQueryOptions,
} from '@/lib/api';
import { useMessages, useT } from '@/lib/i18n';
import { PotentialSheet } from './potential-sheet';
import { Next, releaseHref, useKilo } from './results-page';
import { valueMessages } from './value-messages';

// WK-01 (K4-b.4), nach Vorlage W-Initiative: Wertkonto einer Beziehung, nur für den Käufer. Gesichert
// im Geschäftsjahr nach Bestätigung (E-K4-9), je Wertart ohne Summe; Zeile „Was <Lieferant> sieht“
// (E-K0-31). Abweichungen von der Vorlage: Zurück-Link „Ergebnisse“ (E-K2-8); Als Nächstes ist die
// Mappe in Prüfung, das Anlegen aus dem Potenzial kommt mit K4-d; Reibung, Beziehungsrendite,
// „Was der Wertfinder geprüft hat“ und die Schätzung für den Lieferanten kommen mit K4-d (E-K4-10).
// Gebuchte Initiativen führen seit K4-e.6 auf ihre Seite im Gemeinsamen Plan (GP-01); Initiativen
// ohne Wirkung dorthin, wo man sie einrichtet, bis die Initiative das selbst kann (E-K4-30).

type Text = (typeof valueMessages)['de'];

const initiativeHref = (relationshipId: string, initiativeId: string) =>
  `/beziehungen/${relationshipId}/initiativen/${initiativeId}`;
const setupHref = (relationshipId: string, initiativeId: string) =>
  `/lieferanten/${relationshipId}/wirkung/initiativen/${initiativeId}`;

/** K4-d.3b: Potenzial als Blatt über dem Wertkonto (E-K0-01) */
const potentialHref = (relationshipId: string, potentialId: string) =>
  `/beziehungen/${relationshipId}/wert?potenzial=${potentialId}`;

export function AccountPage({
  relationshipId,
  potentialId = null,
}: {
  relationshipId: string;
  potentialId?: string | null;
}) {
  const text = useMessages(valueMessages);
  const accessToken = useToken();
  const query = useQuery({
    ...valueAccountQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  const back = <BackLink label={text.title} href="/wert" />;
  const title = query.data ? text.accountTitle(query.data.name) : text.accountTitleBare;
  useDocumentTitle(title);

  if (query.isError) {
    const denied = query.error instanceof ApiError && query.error.status === 403;
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.accountTitleBare} back={back} />
        {denied ? (
          <EmptyState
            size="lg"
            icon={<LockIcon aria-hidden />}
            title={text.accountDeniedTitle}
            description={text.accountDenied}
          />
        ) : (
          <ErrorState title={text.accountFailed} />
        )}
      </div>
    );
  }
  const data = query.data;
  if (!data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.accountTitleBare} back={back} />
        <LoadingState label={text.accountLoading} />
      </div>
    );
  }
  return (
    <>
      <Account data={data} text={text} back={back} title={title} />
      {potentialId && (
        <PotentialSheet
          relationshipId={relationshipId}
          relationshipName={data.name}
          potentialId={potentialId}
        />
      )}
    </>
  );
}

function Account({
  data,
  text,
  back,
  title,
}: {
  data: ValueAccount;
  text: Text;
  back: React.ReactNode;
  title: string;
}) {
  const t = useT();
  const kilo = useKilo();
  const money = (cents: number) => kilo(cents, data.currency);
  const ebit = data.totals.find((line) => line.valueType === 'ebit');
  const secured = money(ebit?.securedCents ?? 0);
  const review = data.reviews[0];
  const withValue = data.initiatives.filter((item) => item.valueType !== null);
  const without = data.initiatives.filter((item) => item.valueType === null);
  const securedEbit = withValue.filter(
    (item) => item.valueType === 'ebit' && item.securedCents > 0,
  );
  // K4-d.3b (Vorlage W-Initiative, „Ausgleich“): das Potenzial, das dem Lieferanten am meisten bringt
  const compensation = data.potentials
    .filter((entry) => entry.supplier && entry.supplier.highCents > 0)
    .sort((a, b) => (b.supplier?.highCents ?? 0) - (a.supplier?.highCents ?? 0))[0];
  // K4-d.3b (E-K4-10, E-K4-22): Wert für den Lieferanten, geschätzt
  const estimate = data.supplierEstimate
    ? text.approx(
        text.range(money(data.supplierEstimate.lowCents), money(data.supplierEstimate.highCents)),
      )
    : null;
  const ownCents = ebit?.securedCents ?? 0;
  const share =
    data.supplierEstimate && ownCents > 0
      ? (data.supplierEstimate.lowCents + data.supplierEstimate.highCents) / 2 / ownCents
      : null;
  const points: SoWhatPoint[] = [
    ...(securedEbit.length > 0
      ? [
          {
            key: 'gesichert',
            status: text.statusSecured,
            tone: 'success' as const,
            text: securedEbit.map((item) => `${item.title} ${money(item.securedCents)}`).join(', '),
          },
        ]
      : []),
    ...(review
      ? [
          {
            key: 'pruefen',
            status: text.statusReview,
            tone: 'warning' as const,
            text: text.accountReviewPoint(
              review.initiativeTitle,
              review.from,
              review.to,
              money(review.cents),
            ),
            href: releaseHref(review),
          },
        ]
      : []),
    ...(compensation?.supplier
      ? [
          {
            key: 'ausgleich',
            status: text.statusCompensation,
            tone: 'shared' as const,
            text: text.compensationPoint(
              compensation.title,
              data.name,
              text.range(
                money(compensation.supplier.lowCents),
                money(compensation.supplier.highCents),
              ),
            ),
            href: potentialHref(data.relationshipId, compensation.id),
          },
        ]
      : []),
  ];
  // Vorlage W-Initiative: realisiert (R5) mit dem Ziel; sonst Rechenregel und bestätigte Monate.
  // Mit Savings-Referenz zählt die Initiative nirgends (PNL-10)
  const detail = (item: ValueInitiative) =>
    (item.excluded
      ? [text.maturity[item.level - 1], text.excluded]
      : item.level >= 5 || !item.lever
        ? [text.maturity[item.level - 1], item.goal]
        : [
            text.maturity[item.level - 1],
            t.impact.leverRules[item.lever] ?? null,
            item.confirmedFrom && item.confirmedTo
              ? text.confirmed(item.confirmedFrom, item.confirmedTo, item.planDeviationPct)
              : null,
          ]
    )
      .filter(Boolean)
      .join(' · ');
  const groups = (['ebit', 'cost_avoidance', 'cash'] as ValueType[])
    .map((valueType) => ({
      valueType,
      items: withValue.filter((item) => item.valueType === valueType),
      reviews: data.reviews.filter((entry) => entry.valueType === valueType),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={title} back={back} where={text.accountWhere(data.fiscalYear, data.name)} />
      {data.initiatives.length === 0 && data.potentials.length === 0 ? (
        <>
          <EmptyState
            size="lg"
            title={text.accountEmptyTitle}
            description={text.accountEmpty(data.name)}
          />
          {/* K4-c.6: Ein Ziel lässt sich vorschlagen, bevor es Initiativen gibt */}
          <Target relationshipId={data.relationshipId} text={text} />
        </>
      ) : (
        <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="flex min-w-0 flex-col gap-5.5">
            {review && <Next review={review} currency={data.currency} text={text} />}
            <SoWhat
              heading={text.summaryHeading}
              sources={text.accountSources}
              statement={`${text.accountStatement(
                secured,
                data.targetCents === null ? null : money(data.targetCents),
              )}${share === null ? '' : text.accountComparison(data.name, data.fiscalYear, share)}`}
              points={points}
            >
              <Mirror
                label={text.accountMirrorLabel(secured, data.name, estimate)}
                own={{ percent: 100, text: text.accountMirrorOwn, value: `${secured} EBIT` }}
                counterpart={{
                  percent: share === null ? null : Math.min(100, Math.round(share * 100)),
                  text: text.accountMirrorCounterpart(data.name),
                  value: estimate ?? text.noEstimate,
                }}
              />
            </SoWhat>
            {groups.map((group) => (
              <RowGroup
                key={group.valueType}
                label={text.bookedGroup(data.fiscalYear, text.valueTypes[group.valueType])}
              >
                {group.items.map((item) => (
                  <Row
                    key={item.initiativeId}
                    href={initiativeHref(data.relationshipId, item.initiativeId)}
                    renderLink={routerLink}
                    title={item.title}
                    detail={detail(item)}
                    {...(item.excluded
                      ? {}
                      : { value: money(item.securedCents), valueTone: 'strong' as const })}
                    wrap
                  />
                ))}
                {group.reviews.map((entry) => (
                  <Row
                    key={`pruefung-${entry.initiativeId}`}
                    href={releaseHref(entry)}
                    renderLink={routerLink}
                    title={text.inReview}
                    detail={`${entry.initiativeTitle} ${text.span(entry.from, entry.to)}`}
                    value={<Badge variant="warning">{money(entry.cents)}</Badge>}
                    wrap
                  />
                ))}
              </RowGroup>
            ))}
            {without.length > 0 && (
              <RowGroup label={text.withoutImpact}>
                {without.map((item) => (
                  <Row
                    key={item.initiativeId}
                    href={setupHref(data.relationshipId, item.initiativeId)}
                    renderLink={routerLink}
                    title={item.title}
                    detail={text.maturity[item.level - 1]}
                    wrap
                  />
                ))}
              </RowGroup>
            )}
            {data.potentials.length > 0 && (
              <RowGroup
                label={text.potentialsGroup(
                  data.finder?.runAt ??
                    data.potentials.map((entry) => entry.foundAt).sort()[0] ??
                    '',
                )}
              >
                {data.potentials.map((entry) => {
                  const low = entry.confidence === 'low';
                  const range = text.range(money(entry.lowCents), money(entry.highCents));
                  return (
                    <Row
                      key={entry.id}
                      // K4-d.3b (T4-04): Potenzial öffnet als Blatt über dem Wertkonto
                      href={potentialHref(data.relationshipId, entry.id)}
                      renderLink={routerLink}
                      title={entry.title}
                      detail={[
                        low ? text.lowConfidence : text.confidence[entry.confidence],
                        entry.supplier
                          ? text.supplierEstimate(
                              data.name,
                              text.range(
                                money(entry.supplier.lowCents),
                                money(entry.supplier.highCents),
                              ),
                            )
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      value={`${range} ${text.valueTypeShort[entry.valueType]}`}
                      valueTone={low ? 'muted' : 'strong'}
                      wrap
                    />
                  );
                })}
              </RowGroup>
            )}
            <p className="px-1 text-muted-foreground text-sm">{text.accountFootnote}</p>
            {data.friction && <Friction data={data} friction={data.friction} text={text} />}
          </div>
          <aside className="flex min-w-0 flex-col gap-5.5">
            <Target relationshipId={data.relationshipId} text={text} />
            {data.finder && (
              // Vorlage W-Initiative: „Was der Wertfinder geprüft hat“
              <RowGroup label={text.finderTitle}>
                <Row
                  title={text.finderLine(
                    data.finder.levers,
                    data.finder.signals,
                    data.finder.gaps.length,
                  )}
                  detail={text.finderDetail(data.finder.runAt, data.finder.gaps)}
                  wrap
                />
              </RowGroup>
            )}
            <PrivateNote title={text.seesTitle(data.name)} chip={text.seesChip}>
              <p className="text-base">{text.sees(data.name)}</p>
            </PrivateNote>
          </aside>
        </div>
      )}
    </div>
  );
}

/**
 * K4-c.6 (AW-01, E-K4-19): Ziel des Geschäftsjahrs für diese Beziehung, aus dem bisherigen Überblick
 * hierher. Der SRO (oder ein Admin) schlägt vor, der Lead oder ein Admin gibt frei; erst das
 * freigegebene Ziel zählt in Ergebnisse und Wertkonto.
 */
function Target({ relationshipId, text }: { relationshipId: string; text: Text }) {
  const accessToken = useToken();
  const client = useQueryClient();
  const kilo = useKilo();
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const query = useQuery({
    ...supplierRingsQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  const data = query.data;
  if (!data) return null;
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ['suppliers', relationshipId, 'ringe'] });
    await client.invalidateQueries({ queryKey: ['wert'] });
  };
  const target = data.target;
  const approve = async () => {
    setFailed(false);
    try {
      await approveSupplierTarget(accessToken, relationshipId, data.fiscalYear);
      await refresh();
    } catch {
      setFailed(true);
    }
  };
  const control =
    target && !target.approved && data.canApprove ? (
      <Button variant="outline" onClick={() => void approve()}>
        {text.targetApprove}
      </Button>
    ) : !target?.approved && data.canPropose && !editing ? (
      <Button variant="outline" onClick={() => setEditing(true)}>
        {target ? text.targetChange : text.targetPropose}
      </Button>
    ) : undefined;
  return (
    <div className="flex flex-col gap-3">
      {failed && <StatusLine tone="warning" message={text.targetFailed} />}
      <RowGroup label={text.targetLabel(data.fiscalYear)}>
        <Row
          title={
            target ? `${kilo(target.ebitTargetCents, data.currency)} EBIT` : text.targetMissing
          }
          detail={
            target
              ? target.approved
                ? text.targetApproved
                : text.targetProposed
              : data.canPropose
                ? text.targetMissingDetail
                : text.targetMissingReadOnly
          }
          wrap
          {...(control ? { control } : {})}
        />
      </RowGroup>
      {editing && (
        <AmountForm
          label={text.targetField(data.fiscalYear)}
          submitLabel={text.targetSave}
          onCancel={() => setEditing(false)}
          onSubmit={async (amountCents) => {
            await proposeSupplierTarget(accessToken, relationshipId, {
              year: data.fiscalYear,
              amountCents,
            });
            await refresh();
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}

/**
 * K4-d.3b (KN-16, Vorlage W-Initiative): Reibung, was die eigene Seite dem Lieferanten an Kosten
 * verursacht. Eilabrufe der 12 Monate als Satz, darunter das jüngste Ereignis je Art.
 */
function Friction({
  data,
  friction,
  text,
}: {
  data: ValueAccount;
  friction: NonNullable<ValueAccount['friction']>;
  text: Text;
}) {
  const kilo = useKilo();
  const money = (cents: number) => kilo(cents, data.currency);
  const oneDecimal = (cents: number) => kilo(cents, data.currency, 1);
  const forecast = data.potentials.some((entry) => entry.supplier && entry.supplier.highCents > 0);
  return (
    <div className="flex flex-col gap-2">
      <RowGroup label={text.frictionHeading(data.name)}>
        {friction.rushOrders > 0 && (
          <Row
            title={text.frictionStatement(
              friction.rushOrders,
              text.range(money(friction.lowCents), money(friction.highCents)),
              data.name,
            )}
            wrap
          />
        )}
        {friction.events.map((event) => (
          <Row
            key={event.id}
            title={`${text.frictionKinds[event.kind]}${
              event.kind === 'eilabruf' && event.reference ? ` ${event.reference}` : ''
            }`}
            detail={text.frictionEventDetail(
              event.occurredAt,
              event.kind === 'eilabruf' ? null : event.reference,
              event.leadDays,
              event.source,
              text.range(oneDecimal(event.lowCents), oneDecimal(event.highCents)),
              data.name,
            )}
            value={<Badge variant="neutral">{text.frictionChip}</Badge>}
            wrap
          />
        ))}
      </RowGroup>
      {forecast && <p className="px-1 text-muted-foreground text-sm">{text.frictionNote}</p>}
    </div>
  );
}
