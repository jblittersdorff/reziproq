import type { ValuePotentialFolder } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { AiDraft } from '@/components/ui/ai-draft';
import { BackLink } from '@/components/ui/back-link';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PageTitle } from '@/components/ui/page-title';
import { Row, RowGroup } from '@/components/ui/row-group';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { valuePotentialQueryOptions } from '@/lib/api';
import { useMessages, useT } from '@/lib/i18n';
import { potentialSources, usePotentialFormat } from './potential-format';
import { potentialMessages } from './potential-messages';

// WK-01 (K4-d.4), nach Vorlage K1-Warum: Herleitung eines Potenzials. Links der Rechenweg der
// Wert-Engine für uns und die Schätzung für den Lieferanten (nur für uns), darunter der Satz, den
// Reziproq formuliert hat, nur wenn jede Zahl darin im Rechenweg steht (G-6); rechts Lauf und
// Quellen.

/** Eingaben, die nur die Schätzung für den Lieferanten tragen (Rechenweg der Wert-Engine) */
const supplierKeys = new Set(['rush_orders', 'cost_per_rush_cents', 'annual_storage_cost_cents']);

export function PotentialWhy({ potentialId }: { potentialId: string }) {
  const text = useMessages(potentialMessages);
  const accessToken = useToken();
  const query = useQuery({
    ...valuePotentialQueryOptions(accessToken, potentialId),
    enabled: accessToken !== '',
  });
  const back = (
    <BackLink
      label={text.whyBack}
      href={`/mappe/potenzial/${potentialId}`}
      renderLink={routerLink}
    />
  );
  if (query.isError || !query.data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.whyTitle('…')} back={back} />
        {query.isError ? (
          <ErrorState
            title={text.failed}
            action={
              <Button variant="secondary" onClick={() => query.refetch()}>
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
  return <Why data={query.data} back={back} />;
}

function Why({ data, back }: { data: ValuePotentialFolder; back: ReactNode }) {
  const text = useMessages(potentialMessages);
  const t = useT();
  const labels = t.opportunities;
  const { potential, supplier } = data;
  const format = usePotentialFormat(potential.currency);
  const buyer = format.amount(potential.buyer.low, potential.buyer.high);
  const title = text.whyTitle(buyer);
  useDocumentTitle(title);
  const template = labels.templates[potential.templateKey] ?? potential.title;
  const year = Number(potential.createdAt.slice(0, 4));
  const value = (step: ValuePotentialFolder['potential']['steps'][number]) => {
    const one = (raw: string) =>
      step.unit === 'cents'
        ? step.key === 'annual_volume_cents'
          ? format.big(Number(raw))
          : format.kilo(Number(raw), 1)
        : step.unit === 'rate'
          ? format.rate(raw)
          : format.number(raw);
    return step.low === step.high ? one(step.low) : text.range(one(step.low), one(step.high));
  };
  const detail = (step: ValuePotentialFolder['potential']['steps'][number]) => {
    if (step.key === 'annual_volume_cents') return text.volumeDetail;
    if (step.key === 'price_concession') return text.concessionDetail(template);
    if (step.key === 'rush_orders') return text.rushDetail;
    if (step.key === 'cost_per_rush_cents' && data.rate) return data.rate.source;
    return labels.source[step.source] ?? step.source;
  };
  const ours = potential.steps.filter((step) => !supplierKeys.has(step.key));
  const theirs = potential.steps.filter((step) => supplierKeys.has(step.key));
  const concession = potential.steps.find((step) => step.key === 'price_concession');
  const cost = data.run
    ? new Intl.NumberFormat(format.locale, {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(data.run.costMicrocents / 100_000_000)
    : null;
  const sources = potentialSources(data);
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={title} where={text.whyWhere} back={back} />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.calculationLabel}>
            {ours.map((step, index) => (
              <Row
                key={step.key}
                title={labels.fields[step.key] ?? step.key}
                detail={detail(step)}
                value={index === 0 ? value(step) : `× ${value(step)}`}
                wrap
              />
            ))}
            <Row
              title={text.resultForUs}
              detail={text.resultForUsDetail(year + 1, year)}
              value={`= ${buyer} ${potential.impactType === 'ebit' ? 'EBIT' : ''}`.trim()}
              valueTone="accent"
              wrap
            />
          </RowGroup>
          {potential.supplier && (
            <RowGroup label={text.estimateLabel(supplier)}>
              {theirs.map((step) => (
                <Row
                  key={step.key}
                  title={labels.fields[step.key] ?? step.key}
                  detail={detail(step)}
                  value={value(step)}
                  wrap
                />
              ))}
              {data.rushCost && (
                <Row
                  title={text.rushCost(supplier)}
                  detail={text.rushCostDetail}
                  value={text.approx(format.amount(data.rushCost.low, data.rushCost.high))}
                  wrap
                />
              )}
              <Row
                title={
                  data.rushCost && concession
                    ? text.net(supplier, format.rate(concession.low))
                    : text.forSupplier(supplier)
                }
                detail={data.rushCost ? text.netDetail : undefined}
                value={text.approx(
                  text.plus(format.amount(potential.supplier.low, potential.supplier.high)),
                )}
                valueTone="accent"
                wrap
              />
            </RowGroup>
          )}
          {potential.supplier && (
            <p className="px-1 text-muted-foreground text-sm">{text.approxNote}</p>
          )}
          <AiDraft heading={text.saidLabel} sourcesLabel={text.sourcesLabel} sources={[]}>
            <p className="font-display font-semibold text-lg tracking-section">
              {data.statement ? `„${data.statement}“` : text.saidMissing}
            </p>
            <p className="mt-2 text-muted-foreground text-sm">{text.saidNote}</p>
          </AiDraft>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.runLabel}>
            {data.run && cost !== null ? (
              <>
                <Row
                  title={text.runLine(format.dateTime(data.run.at), data.run.steps, cost)}
                  detail={text.runTriggers[data.run.trigger]}
                  wrap
                />
                <Row title={text.runMay} wrap />
              </>
            ) : (
              <Row title={text.noRun} />
            )}
          </RowGroup>
          <RowGroup label={text.sourcesLabel}>
            {sources.map((source) =>
              source === 'spend' ? (
                <Row key={source} title={text.sourceSpend} detail={text.sourceSpendDetail} wrap />
              ) : source === 'friction' ? (
                <Row
                  key={source}
                  title={text.sourceFriction}
                  detail={text.sourceFrictionDetail}
                  wrap
                />
              ) : source === 'rate' && data.rate ? (
                <Row
                  key={source}
                  title={data.rate.source}
                  detail={text.sourceRate(data.rate.version)}
                  wrap
                />
              ) : (
                <Row
                  key={source}
                  title={text.sourceTemplate(template)}
                  detail={text.sourceTemplateDetail}
                  wrap
                />
              ),
            )}
          </RowGroup>
        </aside>
      </div>
    </div>
  );
}
