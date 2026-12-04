import type { Deal, DealOption } from '@reziproq/shared';
import { Badge } from '@/components/ui/badge';
import { PrivateNote } from '@/components/ui/private-note';
import { dayMonth } from '@/features/akte/akte-view';
import type { Locale } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import type { dealMessages } from './deal-messages';

type Text = (typeof dealMessages)['de'];
type Valuation = NonNullable<Deal['valuation']>;

/** Betrag in T€ mit Vorzeichen: „+63 T€“, „−8 T€“, „0 T€“ */
function signed(cents: number, locale: Locale, plus = true) {
  const value = Math.round(cents / 100_000);
  const text = new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 0 })
    .format(Math.abs(value))
    .concat(' T€');
  if (value < 0) return `−${text}`;
  return value > 0 && plus ? `+${text}` : text;
}

/** Spanne für das Gegenüber, immer mit „≈“ (T5-17): „≈ +5 bis 35 T€“, „≈ −8 bis +22 T€“ */
function range(option: DealOption, locale: Locale) {
  const counterpart = option.counterpart;
  if (!counterpart) return null;
  if (counterpart.lowCents === 0 && counterpart.highCents === 0) return signed(0, locale);
  const low = signed(counterpart.lowCents, locale).replace(' T€', '');
  const high = signed(counterpart.highCents, locale, counterpart.lowCents < 0);
  return `≈ ${low} ${locale === 'de' ? 'bis' : 'to'} ${high}`;
}

function title(option: DealOption, text: Text, locale: Locale) {
  const name =
    option.kind === 'annahme_mit_bedingung'
      ? text.options.acceptCondition
      : option.kind === 'annahme'
        ? option.code === 'B'
          ? text.options.acceptAsProposed
          : text.options.accept
        : option.kind === 'gegenvorschlag'
          ? text.options.counter(
              new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 2 }).format(
                option.discountPercent ?? 0,
              ),
            )
          : text.options.decline;
  return `${option.code} · ${name}`;
}

function detail(option: DealOption, text: Text, counterpart: string) {
  if (option.kind === 'ablehnung') return text.options.declineDetail;
  if (option.kind === 'gegenvorschlag') {
    return option.counterpart && option.counterpart.trend !== 'plus'
      ? `${text.options.likeA} · ${text.options.maybeMinus(counterpart)}`
      : text.options.likeA;
  }
  if (option.outside) return text.options.outsideDetail(option.binding.option ?? 0);
  if (option.preview && option.binding.proposed !== null && option.binding.option !== null) {
    return text.options.lessBinding(option.binding.proposed, option.binding.option, option.preview);
  }
  return text.options.asProposed;
}

/**
 * Optionen auf den Vorschlag des Gegenübers (DL-01 Ablauf 3 und 4, K5-d.2, Vorlage K5-Deal-Mappe):
 * je Option Wert für euch und Spanne „≈“ für das Gegenüber, Mandat-Stand und Empfehlung, darunter die
 * Herleitung der empfohlenen Option. Nur beim Käufer, als private Fläche; der Wert des Gegenübers
 * steht nie in geteilten Daten (T5-17).
 */
export function DealOptionsNote({
  valuation,
  counterpart,
  lead,
  text,
  locale,
}: {
  valuation: Valuation;
  counterpart: string;
  lead: string | null;
  text: Text;
  locale: Locale;
}) {
  const shown = valuation.options.find((option) => option.recommended) ?? valuation.options[0];
  return (
    <PrivateNote title={text.options.title} chip={text.options.chip} label={text.options.label}>
      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground text-sm">
          {text.options.basis[valuation.basis]?.(counterpart)}
          {/* K5-e.1 (E-K5-4): Spanne zurückgezogen, gerechnet wird wieder mit Branchenwerten */}
          {valuation.rangeWithdrawnAt
            ? ` ${text.options.withdrawn(counterpart, dayMonth(valuation.rangeWithdrawnAt, locale))}`
            : ''}
        </p>
        <ul className="flex flex-col gap-3">
          {valuation.options.map((option) => {
            const chip = option.recommended
              ? { label: text.options.recommended, tone: 'success' as const }
              : option.outside && lead
                ? { label: text.options.onlyLead(lead), tone: 'warning' as const }
                : option.kind === 'gegenvorschlag' && option.counterpart?.trend !== 'plus'
                  ? { label: text.options.unlikely, tone: 'neutral' as const }
                  : null;
            const own =
              option.ownCentsPerYear === null ? null : signed(option.ownCentsPerYear, locale);
            return (
              <li
                key={option.code}
                className="flex flex-col gap-1 border-line-soft border-t pt-3 first:border-t-0 first:pt-0 shell:flex-row shell:items-start shell:gap-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{title(option, text, locale)}</p>
                  <p className="text-muted-foreground text-sm">
                    {detail(option, text, counterpart)}
                  </p>
                  {chip && (
                    <Badge variant={chip.tone} className="mt-1">
                      {chip.label}
                    </Badge>
                  )}
                </div>
                {own === null ? (
                  <p className="text-muted-foreground text-sm">{text.options.noData}</p>
                ) : (
                  <dl className="grid grid-cols-2 gap-x-4 text-sm shell:w-64">
                    <dt className="text-muted-foreground">{text.options.forYou}</dt>
                    <dt className="text-muted-foreground">{text.options.forThem(counterpart)}</dt>
                    <dd className="font-semibold text-ink">{own}</dd>
                    <dd className="text-ink">{range(option, locale)}</dd>
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
        {shown && shown.calc.length > 0 && (
          <div className="text-sm">
            <p className="font-medium">{text.options.calc}</p>
            <ul className="list-disc pl-5 text-muted-foreground">
              {shown.calc.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </PrivateNote>
  );
}

/**
 * „Nur für euch“ am geltenden Deal (K5-d.4, DL-01 Deal als Objekt): Wert für euch im Jahr und im
 * ersten Jahr, Schätzung für das Gegenüber als Spanne „≈“, darunter der Rechenweg. Nur beim Käufer.
 */
export function DealWorthNote({
  worth,
  counterpart,
  text,
  locale,
}: {
  worth: NonNullable<Deal['worth']>;
  counterpart: string;
  text: Text;
  locale: Locale;
}) {
  const own = signed(worth.ownCentsPerYear, locale, false);
  const low = signed(worth.counterpart.lowCents, locale).replace(' T€', '');
  const high = signed(worth.counterpart.highCents, locale, worth.counterpart.lowCents < 0);
  return (
    <PrivateNote
      title={text.worth.title}
      chip={text.worth.chip}
      label={text.worth.label}
      statement={text.worth.statement(own)}
    >
      <div className="flex flex-col gap-2">
        {worth.ownCentsFirstYear !== null && worth.ownCentsFirstYear !== worth.ownCentsPerYear && (
          <p>{text.worth.firstYear(signed(worth.ownCentsFirstYear, locale, false))}</p>
        )}
        <p>
          {text.worth.counterpart(
            counterpart,
            `≈ ${low} ${locale === 'de' ? 'bis' : 'to'} ${high}`,
          )}
        </p>
        {worth.calc.length > 0 && (
          <ul className="list-disc pl-5 text-muted-foreground text-sm">
            {worth.calc.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
      </div>
    </PrivateNote>
  );
}
