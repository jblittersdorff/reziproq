import type { Deal } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Monogram } from '@/components/ui/monogram';
import { Row, RowGroup } from '@/components/ui/row-group';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import {
  ApiError,
  dealQueryOptions,
  shareCostRange,
  supplierFrictionQueryOptions,
  withdrawCostRange,
} from '@/lib/api';
import type { Locale } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import type { dealMessages } from './deal-messages';

type Text = (typeof dealMessages)['de'];

const kilo = (cents: number, locale: Locale) =>
  new Intl.NumberFormat(localeTags[locale]).format(Math.round(cents / 100_000));

/**
 * Kostenspanne des Lieferanten am Deal (LA-01 KN-49, K5-e.1, E-K5-20): in der Mitte, beide Seiten
 * sehen nur die Spanne. Der Lieferant teilt sie freiwillig und zieht sie zurück, beides nur durch
 * einen Menschen mit dem Token des gezeigten Stands; Herleitung, Marge und Untergrenze bleiben bei
 * ihm (K5-e.2).
 */
export function DealCostRange({
  deal,
  side,
  supplier,
  customer,
  text,
  locale,
}: {
  deal: Deal;
  side: 'buyer' | 'supplier';
  /** Name des Lieferanten, beim Lieferanten „ihr“ */
  supplier: string;
  /** Name des Kunden für den Hinweis beim Lieferanten */
  customer: string;
  text: Text;
  locale: Locale;
}) {
  const range = deal.costRange;
  const canShare = side === 'supplier' && deal.next.canShareRange;
  if (!range && !canShare) return null;
  const active = range !== null && range.withdrawnAt === null;
  return (
    <div className="flex flex-col gap-3">
      {range && (
        <RowGroup
          tone="shared"
          label={side === 'supplier' ? text.costRange.own : text.costRange.heading(supplier)}
        >
          <Row
            lead={<Monogram name={supplier} tone={side === 'supplier' ? 'ink' : 'petrol'} />}
            title={`${text.costRange.what}: ${text.costRange.value(
              kilo(range.lowCents, locale),
              kilo(range.highCents, locale),
            )}`}
            detail={
              range.withdrawnAt && range.withdrawnByName
                ? `${text.costRange.withdrawnBy(range.withdrawnByName, dayMonth(range.withdrawnAt, locale))} · ${text.costRange.back}`
                : text.costRange.sharedBy(range.sharedByName, dayMonth(range.sharedAt, locale))
            }
            wrap
          />
        </RowGroup>
      )}
      {canShare &&
        (active ? (
          <Withdraw deal={deal} text={text} />
        ) : (
          <Share deal={deal} customer={customer} text={text} />
        ))}
    </div>
  );
}

function useDone(deal: Deal, onError: (message: string) => void, text: Text) {
  const accessToken = useToken();
  const client = useQueryClient();
  return {
    accessToken,
    onSuccess: (next: Deal) => {
      client.setQueryData(
        dealQueryOptions(accessToken, `/kunden/${deal.relationshipId}`, deal.id).queryKey,
        next,
      );
      void client.invalidateQueries({ queryKey: ['deals'] });
    },
    onError: (error: unknown) =>
      onError(
        error instanceof ApiError && error.status === 409
          ? text.states.changed
          : error instanceof ApiError && error.status === 403
            ? text.states.denied
            : text.states.sendFailed,
      ),
  };
}

function Share({ deal, customer, text }: { deal: Deal; customer: string; text: Text }) {
  // K5-e.2 (LA-01 KN-48): Vorschlag aus der eigenen Reibung, solange niemand selbst etwas eingibt
  const accessToken = useToken();
  const friction = useQuery({
    ...supplierFrictionQueryOptions(accessToken, deal.relationshipId),
    enabled: accessToken !== '',
  }).data?.friction;
  const suggested = (cents: number | undefined) =>
    cents === undefined ? '' : String(Math.round(cents / 100_000));
  const [typedLow, setLow] = useState<string | null>(null);
  const [typedHigh, setHigh] = useState<string | null>(null);
  const low = typedLow ?? suggested(friction?.lowCents);
  const high = typedHigh ?? suggested(friction?.highCents);
  const [message, setMessage] = useState<string | null>(null);
  const done = useDone(deal, setMessage, text);
  const share = useMutation({
    mutationFn: () =>
      shareCostRange(done.accessToken, deal.relationshipId, deal.id, {
        lowCents: Number(low) * 100_000,
        highCents: Number(high) * 100_000,
        token: deal.token,
      }),
    onSuccess: done.onSuccess,
    onError: done.onError,
  });
  const valid = /^\d+$/.test(low) && /^\d+$/.test(high) && Number(high) >= Number(low);
  return (
    <form
      aria-label={text.costRange.share}
      className="flex flex-col gap-3 rounded-lg bg-card p-5 shadow-inset-line"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) {
          setMessage(text.costRange.invalid);
          return;
        }
        share.mutate();
      }}
    >
      <p className="text-sm">{text.costRange.hint(customer)}</p>
      {friction && typedLow === null && typedHigh === null && (
        <p className="text-muted-foreground text-sm">
          {text.costRange.fromFriction(friction.events)}
        </p>
      )}
      <div className="grid gap-3 shell:grid-cols-2">
        <FormField label={text.costRange.low}>
          {(field) => (
            <Input
              {...field}
              inputMode="numeric"
              value={low}
              onChange={(event) => setLow(event.target.value.trim())}
            />
          )}
        </FormField>
        <FormField label={text.costRange.high}>
          {(field) => (
            <Input
              {...field}
              inputMode="numeric"
              value={high}
              onChange={(event) => setHigh(event.target.value.trim())}
            />
          )}
        </FormField>
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      <div>
        <Button type="submit" variant="secondary" loading={share.isPending}>
          {text.costRange.share}
        </Button>
      </div>
    </form>
  );
}

function Withdraw({ deal, text }: { deal: Deal; text: Text }) {
  const [message, setMessage] = useState<string | null>(null);
  const done = useDone(deal, setMessage, text);
  const withdraw = useMutation({
    mutationFn: () => withdrawCostRange(done.accessToken, deal.relationshipId, deal.id, deal.token),
    onSuccess: done.onSuccess,
    onError: done.onError,
  });
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button variant="secondary" loading={withdraw.isPending} onClick={() => withdraw.mutate()}>
          {text.costRange.withdraw}
        </Button>
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
