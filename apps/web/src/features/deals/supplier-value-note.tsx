import {
  type DealTerm,
  type SupplierValueInputs,
  supplierDealValue,
  supplierOptions,
} from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { PrivateNote } from '@/components/ui/private-note';
import { useToken } from '@/features/ratings/use-rating';
import { customerRatingQueryOptions, supplierFrictionQueryOptions } from '@/lib/api';
import { type Locale, useLocale } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import type { dealMessages } from './deal-messages';

type Text = (typeof dealMessages)['de'];

/** Betrag in T€ mit Vorzeichen */
function kilo(cents: number, locale: Locale, plus = true) {
  const value = Math.round(cents / 100_000);
  const text = `${new Intl.NumberFormat(localeTags[locale]).format(Math.abs(value))} T€`;
  if (value < 0) return `−${text}`;
  return plus && value > 0 ? `+${text}` : text;
}

/** „≈ +7 bis 37 T€“ oder „≈ −8 bis +22 T€“ */
function range(low: number, high: number, locale: Locale) {
  const from = kilo(low, locale).replace(' T€', '');
  return `≈ ${from} ${locale === 'de' ? 'bis' : 'to'} ${kilo(high, locale, low < 0)}`;
}

/** Eingaben aus Kundenwert (Umsatz) und Reibung (Spanne, Untergrenze); null, solange etwas fehlt */
function useInputs(relationshipId: string): {
  inputs: SupplierValueInputs | null;
  loading: boolean;
} {
  const accessToken = useToken();
  const enabled = accessToken !== '';
  const rating = useQuery({ ...customerRatingQueryOptions(accessToken, relationshipId), enabled });
  const friction = useQuery({
    ...supplierFrictionQueryOptions(accessToken, relationshipId),
    enabled,
  });
  const revenue = rating.data?.rating?.revenue?.amountCents;
  const own = friction.data?.friction;
  return {
    loading: rating.isPending || friction.isPending,
    inputs:
      revenue && own
        ? {
            revenueCents: revenue,
            friction: { lowCents: own.lowCents, highCents: own.highCents },
            floor: own.floor,
          }
        : null,
  };
}

/**
 * „Nur für <Lieferant>“ beim Vorschlagen (K5-e.3, Vorlage L5-Deal-Mappe): rechnet live, was die
 * Bedingungen im Formular euch und dem Kunden bringen, mit Lage zur Untergrenze und den Optionen
 * A (wie im Formular), B (Untergrenze) und C (abwarten). Nur beim Lieferanten (T5-LA3).
 */
export function SupplierProposalValue({
  relationshipId,
  terms,
  own,
  customer,
  text,
}: {
  relationshipId: string;
  terms: DealTerm[];
  own: string;
  customer: string;
  text: Text;
}) {
  const { locale } = useLocale();
  const { inputs, loading } = useInputs(relationshipId);
  if (loading) return null;
  const v = text.supplierValue;
  if (!inputs) {
    return (
      <PrivateNote title={v.title(own)} chip={v.chip} label={v.label}>
        <p>{v.missing}</p>
      </PrivateNote>
    );
  }
  const options = supplierOptions(inputs, terms);
  const current = options[0]?.value ?? null;
  return (
    <PrivateNote
      title={v.title(own)}
      chip={v.chip}
      label={v.label}
      statement={
        current
          ? `${v.net(range(current.ownLowCents, current.ownHighCents, locale))} ${current.floor ? v.floor[current.floor] : ''}`
          : v.noPrice
      }
    >
      <div className="flex flex-col gap-3">
        {current && <p>{v.customer(customer, kilo(current.customerCentsPerYear, locale))}</p>}
        <ul className="flex flex-col gap-3">
          {options.map((option) => {
            const title = option.code === 'A' ? v.a : option.code === 'B' ? v.b : v.c;
            const ownRange = option.value
              ? range(option.value.ownLowCents, option.value.ownHighCents, locale)
              : `${kilo(option.waitHighCents ?? 0, locale).replace(' T€', '')} ${locale === 'de' ? 'bis' : 'to'} ${kilo(option.waitLowCents ?? 0, locale)}`;
            return (
              <li
                key={option.code}
                className="flex flex-col gap-1 border-line-soft border-t pt-3 first:border-t-0 first:pt-0 shell:flex-row shell:items-start shell:gap-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{title}</p>
                  {option.code === 'C' && (
                    <p className="text-muted-foreground text-sm">{v.cDetail}</p>
                  )}
                  {option.value?.floor && (
                    <p className="text-muted-foreground text-sm">{v.floor[option.value.floor]}</p>
                  )}
                  {option.recommended && (
                    <Badge variant="success" className="mt-1">
                      {v.recommended}
                    </Badge>
                  )}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 text-sm shell:w-64">
                  <dt className="text-muted-foreground">{v.forYou}</dt>
                  <dt className="text-muted-foreground">{v.forThem(customer)}</dt>
                  <dd className="font-semibold text-ink">
                    {option.value || option.code === 'C' ? ownRange : '–'}
                  </dd>
                  <dd className="text-ink">
                    {option.value
                      ? kilo(option.value.customerCentsPerYear, locale)
                      : kilo(0, locale)}
                  </dd>
                </dl>
              </li>
            );
          })}
        </ul>
        <p className="text-muted-foreground text-sm">{v.basis}</p>
      </div>
    </PrivateNote>
  );
}

/**
 * „Nur für <Lieferant>“ beim Bestätigen (K5-e.3, Vorlage L5-Bestaetigen-Mobil): Lage der Antwort
 * des Kunden zur eigenen Untergrenze und was sie netto bringt. Nur beim Lieferanten.
 */
export function SupplierConfirmValue({
  relationshipId,
  terms,
  own,
  text,
}: {
  relationshipId: string;
  terms: DealTerm[];
  own: string;
  text: Text;
}) {
  const { locale } = useLocale();
  const { inputs } = useInputs(relationshipId);
  if (!inputs) return null;
  const value = supplierDealValue(inputs, terms);
  if (!value) return null;
  const v = text.supplierValue;
  const net = range(value.ownLowCents, value.ownHighCents, locale);
  return (
    <PrivateNote title={v.title(own)} chip={v.chip} label={v.label}>
      <p>
        {[value.floor ? v.floor[value.floor] : null, value.preview ? v.netPreview(net) : v.net(net)]
          .filter(Boolean)
          .join(' ')}
      </p>
    </PrivateNote>
  );
}
