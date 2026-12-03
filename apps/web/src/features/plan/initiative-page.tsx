import type { Commitment, InitiativeDetail, ValueAccount } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { NextStep } from '@/components/ui/next-step';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { AuditHistory } from '@/features/audit/audit-history';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { useKilo } from '@/features/value/results-page';
import { valueMessages } from '@/features/value/value-messages';
import {
  commitmentsQueryOptions,
  initiativeQueryOptions,
  planPageQueryOptions,
  valueAccountQueryOptions,
} from '@/lib/api';
import { useLocale, useMessages, useT } from '@/lib/i18n';
import { initiativeMessages } from './initiative-messages';

// GP-01 (K4-e.4), nach Vorlage P-Initiative: eine Initiative im Gemeinsamen Plan. Ziel, Nutzen für
// beide Seiten, Meilensteine und Zusagen sehen beide Seiten; die Wirkung (Werte, Rechenregel) steht
// privat daneben und kommt aus dem Wertkonto. Abweichung von der Vorlage: Als Nächstes nennt den
// Meilenstein ohne vorbereitete Eckpunkte; die bereitet Reziproq erst mit einer Vorlage dafür vor.
// E-K4-30, bewusste Abweichung (die Vorlage zeigt nur): Bis die Seite selbst bearbeitet, führen
// „Meilensteine und Status bearbeiten“ und „Wirkung im Detail“ zu den Seiten unter /lieferanten/<id>.

export function InitiativePage({
  relationshipId,
  initiativeId,
}: {
  relationshipId: string;
  initiativeId: string;
}) {
  const text = useMessages(initiativeMessages);
  const accessToken = useToken();
  const base = `/suppliers/${relationshipId}` as const;
  const enabled = accessToken !== '';
  const detail = useQuery({ ...initiativeQueryOptions(accessToken, base, initiativeId), enabled });
  const plan = useQuery({ ...planPageQueryOptions(accessToken, relationshipId), enabled });
  const commitments = useQuery({ ...commitmentsQueryOptions(accessToken, base), enabled });
  const account = useQuery({ ...valueAccountQueryOptions(accessToken, relationshipId), enabled });
  useDocumentTitle(detail.data ? text.documentTitle(detail.data.initiative.title) : text.back);
  const back = (
    <BackLink
      label={text.back}
      href={`/beziehungen/${relationshipId}/plan`}
      renderLink={routerLink}
    />
  );
  if (detail.isError || !detail.data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.back} back={back} />
        {detail.isError ? (
          <ErrorState
            title={text.failed}
            action={
              <Button variant="secondary" onClick={() => detail.refetch()}>
                {text.retry}
              </Button>
            }
          />
        ) : (
          <LoadingState label={text.loading} />
        )}
      </div>
    );
  }
  return (
    <Initiative
      relationshipId={relationshipId}
      data={detail.data}
      supplier={plan.data?.supplier ?? ''}
      commitments={[
        ...(commitments.data?.buyer ?? []),
        ...(commitments.data?.supplier ?? []),
      ].filter((entry) => entry.initiative?.id === initiativeId)}
      account={account.data ?? null}
      back={back}
    />
  );
}

function Initiative({
  relationshipId,
  data,
  supplier,
  commitments,
  account,
  back,
}: {
  relationshipId: string;
  data: InitiativeDetail;
  supplier: string;
  commitments: Commitment[];
  account: ValueAccount | null;
  back: ReactNode;
}) {
  const text = useMessages(initiativeMessages);
  const values = useMessages(valueMessages);
  const t = useT();
  const kilo = useKilo();
  const { locale } = useLocale();
  const { initiative } = data;
  // K4-f.3 (E-K4-34): aus einem Potenzial angelegt, solange der Plan gilt; nur für euch
  const internal = initiative.visibility === 'internal';
  const day = (iso: string) =>
    new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(
      new Date(`${iso}T12:00:00Z`),
    );
  const next = initiative.milestones
    .filter((milestone) => milestone.doneOn === null)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn))[0];
  const value = account?.initiatives.find((entry) => entry.initiativeId === initiative.id) ?? null;
  const reviews = account?.reviews.filter((entry) => entry.initiativeId === initiative.id) ?? [];
  const currency = account?.currency ?? 'EUR';
  const lever = value?.lever ? (t.impact.leverRules as Record<string, string>)[value.lever] : null;
  const detailRow = (
    <Row
      href={`/lieferanten/${relationshipId}/wirkung/initiativen/${initiative.id}`}
      renderLink={routerLink}
      title={text.valueDetail}
      detail={text.valueDetailText}
      wrap
    />
  );
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={initiative.title}
        where={text.where(initiative.startsOn, initiative.endsOn, supplier, internal)}
        back={back}
      />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {next && (
            <NextStep
              eyebrow={text.nextKicker(day(next.dueOn))}
              title={next.title}
              text={text.nextText(supplier, internal)}
            />
          )}
          <RowGroup label={text.goalLabel(internal)}>
            <Row title={text.goal} detail={initiative.goal} wrap />
            <Row title={text.benefitOwn} detail={initiative.benefitBuyer} wrap />
            <Row title={text.benefitSupplier(supplier)} detail={initiative.benefitSupplier} wrap />
            <Row
              title={text.owners}
              detail={`${initiative.ownerBuyerName} · ${initiative.ownerSupplierName}`}
              wrap
            />
          </RowGroup>
          <RowGroup label={text.milestonesLabel}>
            {initiative.milestones.length === 0 && commitments.length === 0 ? (
              <Row title={text.noMilestones} />
            ) : (
              <>
                {[...initiative.milestones]
                  .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
                  .map((milestone) => (
                    <Row
                      key={milestone.id}
                      title={milestone.title}
                      detail={day(milestone.dueOn)}
                      value={
                        <Badge variant={milestone.doneOn ? 'success' : 'neutral'}>
                          {milestone.doneOn
                            ? text.milestoneDone(day(milestone.doneOn))
                            : text.milestoneOpen}
                        </Badge>
                      }
                      wrap
                    />
                  ))}
                {commitments.map((commitment) => (
                  <Row
                    key={commitment.id}
                    title={commitment.title}
                    detail={text.commitmentDetail(
                      commitment.side === 'supplier' ? supplier : text.ownSide,
                      day(commitment.dueOn),
                    )}
                    value={
                      <Badge variant={commitment.status === 'kept' ? 'success' : 'neutral'}>
                        {text.commitmentStatus[commitment.status]}
                      </Badge>
                    }
                    wrap
                  />
                ))}
              </>
            )}
            {data.canEdit && (
              <Row
                href={`/lieferanten/${relationshipId}/plan/initiativen/${initiative.id}`}
                renderLink={routerLink}
                title={text.editMilestones}
              />
            )}
          </RowGroup>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          {account && (
            <PrivateNote title={text.valueTitle} chip={text.valueChip}>
              {/* K4-f.3: mit Rechenregel, aber noch ohne gebuchten Monat (frisch aus einem Potenzial) */}
              {value && (value.securedCents > 0 || reviews.length > 0 || lever) ? (
                <RowGroup>
                  {value.securedCents === 0 && reviews.length === 0 && (
                    <Row title={text.noMonths} wrap />
                  )}
                  {value.confirmedFrom && value.confirmedTo && (
                    <Row
                      href={`/beziehungen/${relationshipId}/wert`}
                      renderLink={routerLink}
                      title={values.confirmed(
                        value.confirmedFrom,
                        value.confirmedTo,
                        value.planDeviationPct,
                      )}
                      value={kilo(value.securedCents, currency)}
                      wrap
                    />
                  )}
                  {reviews.map((review) => (
                    <Row
                      key={review.bookingId}
                      href={`/mappe/wert/${review.bookingId}`}
                      renderLink={routerLink}
                      title={text.inReview(review.from, review.to)}
                      value={kilo(review.cents, currency)}
                      wrap
                    />
                  ))}
                  {lever && <Row title={text.rule(lever)} wrap />}
                  {detailRow}
                </RowGroup>
              ) : (
                <>
                  <p className="text-base">{text.noValue}</p>
                  <RowGroup>{detailRow}</RowGroup>
                </>
              )}
            </PrivateNote>
          )}
          <section aria-labelledby="initiative-verlauf" className="flex flex-col gap-4">
            <h2 id="initiative-verlauf" className="font-semibold text-lg">
              {text.historyLabel}
            </h2>
            <AuditHistory objectType="initiative" objectId={initiative.id} />
          </section>
        </aside>
      </div>
    </div>
  );
}
