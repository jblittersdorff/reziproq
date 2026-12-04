import type { SupplierFriction } from '@reziproq/shared';
import { Row, RowGroup } from '@/components/ui/row-group';
import { dayMonth } from '@/features/akte/akte-view';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { supplierFrictionMessages } from './supplier-friction-messages';

const kilo = (cents: number, locale: Locale) =>
  new Intl.NumberFormat(localeTags[locale]).format(Math.round(cents / 100_000));

const percent = (value: number, locale: Locale) =>
  new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 2 }).format(value);

/**
 * Reibung eines Kunden aus den eigenen Daten (LA-01 KN-48, K5-e.2, E-K5-21): Eilabrufe im Zeitraum,
 * je Kostenart Spanne und Quelle, dazu die eigene Untergrenze für einen Deal. Nur für den Lieferanten
 * in „Nur für dich“; am Deal lässt sich höchstens die Spanne teilen (T5-LA3).
 */
export function SupplierFrictionGroup({
  friction,
  customer,
}: {
  friction: SupplierFriction;
  customer: string;
}) {
  const text = useMessages(supplierFrictionMessages);
  const { locale } = useLocale();
  return (
    <div className="flex flex-col gap-2">
      <RowGroup label={text.label(customer)}>
        <Row
          title={text.total(
            friction.events,
            kilo(friction.lowCents, locale),
            kilo(friction.highCents, locale),
          )}
          detail={text.period(
            dayMonth(`${friction.periodFrom}T12:00:00Z`, locale),
            dayMonth(`${friction.periodTo}T12:00:00Z`, locale),
          )}
          wrap
        />
        {friction.parts.map((part) => (
          <Row
            key={part.key}
            title={`${text.parts[part.key] ?? part.key}: ${text.range(
              kilo(part.lowCents, locale),
              kilo(part.highCents, locale),
            )}`}
            detail={text.source(part.source)}
            wrap
          />
        ))}
        {friction.floor && (
          <Row
            title={text.floor(
              percent(friction.floor.discountPercent, locale),
              friction.floor.bindingMonths,
            )}
            detail={text.floorDetail}
            wrap
          />
        )}
      </RowGroup>
      <p className="px-1 text-muted-foreground text-sm">{text.footnote(customer)}</p>
    </div>
  );
}
