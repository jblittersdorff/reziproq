import type { ValueOpportunity } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Badge } from '@/components/ui/badge';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { useToken } from '@/features/ratings/use-rating';
import { valueOpportunitiesQueryOptions } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useMessages, useT } from '@/lib/i18n';
import { useKilo } from './results-page';
import { valueMessages } from './value-messages';

// WK-01 (K4-d.3b, T4-04, Vorlage W-Initiative): Potenzial aus dem Wertfinder als Blatt über dem
// Wertkonto (E-K0-01). Rechenweg aus der Vorlage des Hebels mit Eingaben und Herkunft, Sicherheit,
// Nutzen für beide Seiten und Datenlücken. Nur für euch: Der Lieferant sieht nie Rechenweg, Spanne
// oder die Schätzung für ihn (E-K0-31).

export function PotentialSheet({
  relationshipId,
  relationshipName,
  potentialId,
}: {
  relationshipId: string;
  relationshipName: string;
  potentialId: string;
}) {
  const t = useT();
  const text = useMessages(valueMessages);
  const accessToken = useToken();
  const navigate = useNavigate();
  const query = useQuery({
    ...valueOpportunitiesQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  const close = () =>
    void navigate({
      to: '/beziehungen/$id/wert',
      params: { id: relationshipId },
      search: {},
      replace: true,
    });
  const potential = query.data?.opportunities.find((entry) => entry.id === potentialId);
  return (
    <Sheet
      open
      onClose={close}
      title={potential?.title ?? text.potentialSheetTitle}
      subtitle={text.potentialSheetSubtitle(relationshipName)}
      closeLabel={text.close}
    >
      {query.isError ? (
        <ErrorState title={text.potentialFailed} />
      ) : !query.data ? (
        <LoadingState label={text.potentialLoading} />
      ) : !potential ? (
        <p className="text-base text-muted-foreground">{text.potentialGone}</p>
      ) : (
        <PotentialBody
          potential={potential}
          relationshipName={relationshipName}
          gaps={query.data.dataGaps
            .filter((gap) => gap.templatesBlocked.includes(potential.templateKey))
            .map((gap) => gap.description)}
          labels={t.opportunities}
        />
      )}
    </Sheet>
  );
}

function PotentialBody({
  potential,
  relationshipName,
  gaps,
  labels,
}: {
  potential: ValueOpportunity;
  relationshipName: string;
  gaps: string[];
  labels: ReturnType<typeof useT>['opportunities'];
}) {
  const text = useMessages(valueMessages);
  const format = useFormat();
  const kilo = useKilo();
  const money = (cents: number) => kilo(cents, potential.currency);
  const value = (step: ValueOpportunity['steps'][number]) => {
    const one = (raw: string) =>
      step.unit === 'cents'
        ? format.money(
            { amountCents: Number(raw), currency: potential.currency },
            // ganze Euro ohne Nachkommastellen: 4.200.000 €, 3.044 € bis 4.348 €
            { wholeUnits: Number(raw) % 100 === 0 },
          )
        : step.unit === 'rate'
          ? `${format.number(Number(raw) * 100)} %`
          : format.number(Number(raw));
    return step.low === step.high ? one(step.low) : text.range(one(step.low), one(step.high));
  };
  const low = potential.confidence === 'low';
  return (
    <div className="flex flex-col gap-5.5">
      <p className="text-base">{potential.reason}</p>
      <RowGroup label={text.potentialBenefitLabel}>
        <Row
          title={text.potentialForUs}
          detail={low ? text.lowConfidence : labels.confidence[potential.confidence]}
          value={`${text.range(money(potential.buyer.low), money(potential.buyer.high))} ${
            text.valueTypes[potential.impactType]
          }`}
          valueTone={low ? 'muted' : 'strong'}
          wrap
        />
        <Row
          title={text.potentialForSupplier(relationshipName)}
          detail={text.potentialEstimateNote}
          value={
            potential.supplier
              ? text.approx(
                  text.range(money(potential.supplier.low), money(potential.supplier.high)),
                )
              : (potential.supplierEffect ?? text.noEstimate)
          }
          wrap
        />
      </RowGroup>
      {potential.steps.length > 0 && (
        <RowGroup label={text.potentialCalculation}>
          {potential.steps.map((step) => (
            <Row
              key={step.key}
              title={labels.fields[step.key] ?? step.key}
              detail={labels.source[step.source] ?? step.source}
              value={value(step)}
              wrap
            />
          ))}
        </RowGroup>
      )}
      <p className="px-1 text-muted-foreground text-sm">
        {labels.confidenceReason[potential.confidenceReason] ?? potential.confidenceReason}
      </p>
      {gaps.length > 0 && (
        <RowGroup label={text.potentialGaps}>
          {gaps.map((gap) => (
            <Row
              key={gap}
              title={gap}
              value={<Badge variant="warning">{text.potentialGapChip}</Badge>}
            />
          ))}
        </RowGroup>
      )}
      <PrivateNote title={text.privateTitle} chip={text.privateChip}>
        <p className="text-base">{text.potentialPrivate(relationshipName)}</p>
      </PrivateNote>
    </div>
  );
}
