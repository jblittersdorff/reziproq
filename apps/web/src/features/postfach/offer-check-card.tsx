import type { OfferCheck } from '@reziproq/shared';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat } from '@/components/ui/so-what';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { formatKilo, formatMoney, localeTags } from '@/lib/money';
import { offerCheckMessages } from './offer-check-messages';

// PO-01 Ablauf 7 (K7-b.1, T7-12), nach Vorlage K7-Mail: „Geprüft von Reziproq“. Weicht ein Angebot
// von Zusage oder Protokoll ab, nennt Reziproq die Abweichung mit Betrag und Rechenweg. Im Entwurf
// „Zusagen aus Mail“ und im Seitenbereich des Mail-Add-ins (K7-b.2).

const monthName = (period: string, locale: Locale) =>
  new Intl.DateTimeFormat(localeTags[locale], { month: 'long', timeZone: 'UTC' }).format(
    new Date(`${period}T12:00:00Z`),
  );
const percent = (value: number, locale: Locale) =>
  new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 1 }).format(value);

export function OfferCheckCard({ offer }: { offer: OfferCheck }) {
  const text = useMessages(offerCheckMessages);
  const { locale } = useLocale();
  const offered = monthName(offer.offeredBase, locale);
  const agreed = monthName(offer.agreedBase, locale);
  const statement =
    offer.status === 'abweichung'
      ? text.deviates(offer.agreedFrom.kind, offered, agreed)
      : text.fits(agreed);
  const sources = [
    offer.source,
    text.from[offer.agreedFrom.kind],
    offer.volumeCents !== null ? text.contracts : null,
  ].filter((entry): entry is string => Boolean(entry));
  return (
    <SoWhat heading={text.heading} statement={statement} sources={sources}>
      {offer.status === 'abweichung' && (
        <RowGroup>
          {offer.changePercent !== null && (
            <Row
              title={text.change(offer.material, agreed, offered)}
              detail={offer.source ?? undefined}
              value={`${offer.changePercent > 0 ? '+' : ''}${percent(offer.changePercent, locale)} %`}
              wrap
            />
          )}
          {offer.amountCents !== null &&
            offer.volumeCents !== null &&
            offer.costSharePercent !== null &&
            offer.changePercent !== null && (
              <Row
                title={text.cost}
                detail={text.calc(
                  formatMoney({ amountCents: offer.volumeCents, currency: 'EUR' }, locale, {
                    compact: true,
                  }),
                  percent(offer.costSharePercent, locale),
                  percent(offer.changePercent, locale),
                )}
                value={`≈ ${formatKilo({ amountCents: offer.amountCents, currency: 'EUR' }, locale)}`}
                wrap
              />
            )}
        </RowGroup>
      )}
    </SoWhat>
  );
}
