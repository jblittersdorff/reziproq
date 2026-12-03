import type {
  CreatedPotentialInitiative,
  PotentialInitiative,
  ValueOpportunity,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type * as React from 'react';
import { useState } from 'react';
import { AiDraft } from '@/components/ui/ai-draft';
import { Badge } from '@/components/ui/badge';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { NextCard } from '@/components/ui/next-card';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { StatusLine } from '@/components/ui/status-line';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import {
  ApiError,
  createPotentialInitiative,
  potentialInitiativeQueryOptions,
  valueOpportunitiesQueryOptions,
} from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useMessages, useT } from '@/lib/i18n';
import { useKilo } from './results-page';
import { valueMessages } from './value-messages';

// WK-01 (K4-d.3b, T4-04, Vorlage W-Initiative): Potenzial aus dem Wertfinder als Blatt über dem
// Wertkonto (E-K0-01). Rechenweg aus der Vorlage des Hebels mit Eingaben und Herkunft, Sicherheit,
// Nutzen für beide Seiten und Datenlücken. Nur für euch: Der Lieferant sieht nie Rechenweg, Spanne
// oder die Schätzung für ihn (E-K0-31).
// K4-f.3 (E-K4-34, Drehbuch K4 Schritt 3): Ist das Potenzial offen, steht oben „Als Nächstes“ mit
// „Als Initiative anlegen“ (nur SRO und Admin, bindend mit Token) und unten der Entwurf von
// Reziproq: Rechenregel, Baseline mit Herkunft, Zeitraum, Verantwortliche und wer sie sieht.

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
        <InitiativeFrame relationshipId={relationshipId} potential={potential}>
          {(draft) => (
            <PotentialBody
              potential={potential}
              relationshipName={relationshipName}
              gaps={query.data.dataGaps
                .filter((gap) => gap.templatesBlocked.includes(potential.templateKey))
                .map((gap) => gap.description)}
              labels={t.opportunities}
              draft={draft}
            />
          )}
        </InitiativeFrame>
      )}
    </Sheet>
  );
}

/**
 * K4-f.3: lädt den Vorschlag von Reziproq, zeigt oben „Als Nächstes“ und gibt den Entwurf an den
 * Inhalt des Blatts weiter. Nach dem Anlegen bleibt die Karte mit „Initiative ansehen“ stehen.
 */
function InitiativeFrame({
  relationshipId,
  potential,
  children,
}: {
  relationshipId: string;
  potential: ValueOpportunity;
  children: (draft: React.ReactNode) => React.ReactNode;
}) {
  const text = useMessages(valueMessages);
  const accessToken = useToken();
  const client = useQueryClient();
  const [created, setCreated] = useState<CreatedPotentialInitiative | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const candidate = potential.status === 'new' || potential.status === 'adopted';
  const proposal = useQuery({
    ...potentialInitiativeQueryOptions(accessToken, relationshipId, potential.id),
    enabled: accessToken !== '' && candidate,
  });
  const baseline = useBaselineText(proposal.data, potential.currency);
  const create = useMutation({
    mutationFn: () =>
      createPotentialInitiative(
        accessToken,
        relationshipId,
        potential.id,
        proposal.data?.token ?? '',
      ),
    onSuccess: async (result) => {
      setMessage(null);
      setCreated(result);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['wert'] }),
        client.invalidateQueries({ queryKey: ['heute'] }),
        client.invalidateQueries({ queryKey: ['beziehungen', relationshipId] }),
      ]);
    },
    onError: async (error) => {
      const changed = error instanceof ApiError && error.status === 409;
      setMessage(changed ? text.initiativeChanged : text.initiativeFailed);
      if (changed) {
        await client.invalidateQueries({
          queryKey: potentialInitiativeQueryOptions(accessToken, relationshipId, potential.id)
            .queryKey,
        });
      }
    },
  });
  const data = proposal.data;
  const name = data?.supplier ?? '';
  const next = created ? (
    <NextCard
      kicker={text.initiativeDoneKicker}
      title={text.initiativeDoneTitle(created.baselineFrozen)}
      text={text.initiativeDoneText(name, created.visibility === 'internal')}
      action={{
        label: text.initiativeOpen,
        href: `/beziehungen/${relationshipId}/initiativen/${created.initiativeId}`,
      }}
      renderLink={routerLink}
      headingAs="h3"
    />
  ) : data?.open && data.canCreate ? (
    <NextCard
      kicker={text.initiativeKicker}
      title={text.initiativeTitle(data.title, data.baseline !== null)}
      text={text.initiativeText(baseline)}
      action={{
        label: text.initiativeCreate,
        onClick: () => create.mutate(),
        loading: create.isPending,
      }}
      headingAs="h3"
    />
  ) : null;
  const draft =
    data?.open && !created ? (
      <InitiativeDraft proposal={data} currency={potential.currency} />
    ) : null;
  return (
    <div className="flex flex-col gap-5.5">
      {message && <StatusLine message={message} tone="warning" onHidden={() => setMessage(null)} />}
      {next}
      {children(draft)}
    </div>
  );
}

/** „12,34 € je Stück“: Werte der Baseline mit Einheit, mehrere mit „und“ */
function useBaselineText(proposal: PotentialInitiative | undefined, currency: string) {
  const text = useMessages(valueMessages);
  const format = useFormat();
  if (!proposal?.baseline) return null;
  return Object.entries(proposal.baseline.inputs)
    .map(([key, raw]) => {
      const unit = text.baselineUnits[key];
      const shown = isMoney(key)
        ? format.money({ amountCents: Number(raw), currency })
        : format.number(Number(raw));
      return unit ? `${shown} ${unit}` : shown;
    })
    .join(text.and);
}

const isMoney = (key: string) =>
  [
    'price_old',
    'price_requested',
    'cost_per_defect',
    'unit_cost_before',
    'inventory_before',
  ].includes(key);

/** Entwurf von Reziproq: was beim Anlegen entsteht (Regel 7: dünner Mint-Rand, Quellen) */
function InitiativeDraft({
  proposal,
  currency,
}: {
  proposal: PotentialInitiative;
  currency: string;
}) {
  const t = useT();
  const text = useMessages(valueMessages);
  const format = useFormat();
  const value = (key: string, raw: string) =>
    isMoney(key)
      ? format.money({ amountCents: Number(raw), currency })
      : format.number(Number(raw));
  const internal = proposal.visibility === 'internal';
  const year = proposal.plan?.year ?? null;
  return (
    <AiDraft
      heading={text.initiativeDraftHeading}
      sourcesLabel={text.initiativeSources}
      sources={[
        { key: 'finder', label: text.initiativeSourceFinder },
        ...(proposal.baseline
          ? [
              {
                key: 'baseline',
                label: proposal.baseline.source.initiativeTitle,
                href: `/beziehungen/${proposal.relationshipId}/initiativen/${proposal.baseline.source.initiativeId}`,
              },
            ]
          : []),
      ]}
    >
      <RowGroup>
        <Row
          title={text.initiativeRule}
          detail={text.initiativeRuleDetail(
            t.impact.effects[proposal.effectType] ?? proposal.effectType,
            proposal.pnlLine.name,
          )}
          value={t.impact.leverRules[proposal.lever] ?? proposal.lever}
          wrap
        />
        {proposal.baseline ? (
          Object.entries(proposal.baseline.inputs).map(([key, raw]) => (
            <Row
              key={key}
              title={t.impact.inputs[key] ?? key}
              detail={text.initiativeBaselineSource(
                proposal.baseline?.source.initiativeTitle ?? '',
                proposal.baseline?.source.version ?? 1,
                proposal.baseline?.source.frozenOn ?? proposal.startsOn,
                proposal.baseline?.source.frozenByName ?? '',
              )}
              value={value(key, raw)}
              valueTone="strong"
              wrap
            />
          ))
        ) : (
          <Row
            title={text.initiativeBaselineMissing}
            detail={text.initiativeBaselineMissingDetail}
            value={<Badge variant="warning">{text.initiativeBaselineMissingValue}</Badge>}
            wrap
          />
        )}
        <Row
          title={text.initiativePeriod}
          detail={`${text.initiativeOwners}: ${proposal.ownerBuyerName} · ${proposal.ownerSupplierName}`}
          value={text.initiativePeriodValue(proposal.startsOn, proposal.endsOn)}
          wrap
        />
        <Row
          title={text.initiativeWho}
          detail={
            internal
              ? text.initiativeInternal(proposal.supplier, year)
              : text.initiativeShared(proposal.supplier, year)
          }
          wrap
        />
      </RowGroup>
      {!proposal.canCreate && (
        <p className="text-muted-foreground text-sm">{text.initiativeWhoCreates}</p>
      )}
    </AiDraft>
  );
}

function PotentialBody({
  potential,
  relationshipName,
  gaps,
  labels,
  draft,
}: {
  potential: ValueOpportunity;
  relationshipName: string;
  gaps: string[];
  labels: ReturnType<typeof useT>['opportunities'];
  draft: React.ReactNode;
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
      {draft}
      <PrivateNote title={text.privateTitle} chip={text.privateChip}>
        <p className="text-base">{text.potentialPrivate(relationshipName)}</p>
      </PrivateNote>
    </div>
  );
}
