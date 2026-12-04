import type { DealMandate, MandateCheck } from '@reziproq/shared';
import { Badge } from '@/components/ui/badge';
import { PrivateNote } from '@/components/ui/private-note';
import type { Locale } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import type { dealMessages } from './deal-messages';

type Text = (typeof dealMessages)['de'];

/** Zahl mit Minus als Strich, z. B. −1,5 */
const number = (value: number, locale: Locale) =>
  new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 2 })
    .format(value)
    .replace('-', '−');

/** Was die Bedingung verlangt, z. B. „Prognose 6 Monate verbindlich“ */
function what(check: MandateCheck, text: Text, locale: Locale) {
  const value = number(check.value, locale);
  if (check.key === 'price') return text.mandate.price(value);
  if (check.key === 'forecast_share') return text.mandate.share(value);
  if (check.key === 'forecast_binding') return text.mandate.binding(value);
  if (check.key === 'term') return text.mandate.term(value);
  return `${check.label} ${value}`;
}

/** Stand je Grenze als Text (Regel: Status immer als Text) */
function state(check: MandateCheck, text: Text, locale: Locale) {
  if (check.status === 'inside') return text.mandate.inside;
  if (check.status === 'not_regulated') return text.mandate.notRegulated;
  const distance = number(check.distance ?? 0, locale);
  return text.mandate.outside(
    check.unit === 'months'
      ? text.mandate.months(distance)
      : check.unit === 'years'
        ? text.mandate.years(distance)
        : text.mandate.points(distance),
  );
}

function Line({
  title,
  detail,
  status,
  tone,
}: {
  title: string;
  detail: string | null;
  status: string;
  tone: 'success' | 'warning' | 'neutral';
}) {
  return (
    <li className="flex flex-col gap-1 border-line-soft border-t pt-3 first:border-t-0 first:pt-0 shell:flex-row shell:items-start shell:gap-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{title}</p>
        {detail && <p className="text-muted-foreground text-sm">{detail}</p>}
      </div>
      <Badge variant={tone} className="self-start">
        {status}
      </Badge>
    </li>
  );
}

/**
 * Mandat-Prüfung der jüngsten Fassung (DL-01 Ablauf 2, K5-d.1, Vorlage K5-Deal-Mappe „Mandat für
 * Rheintal · geprüft 08:41 · nur für euch“): je Grenze, was die Fassung verlangt, die Grenze und der
 * Stand; „nie ohne <Lead>“ als eine Zeile. Nur beim Käufer, als private Fläche.
 */
export function DealMandateNote({
  mandate,
  supplier,
  text,
  locale,
}: {
  mandate: DealMandate;
  supplier: string;
  text: Text;
  locale: Locale;
}) {
  const time = new Intl.DateTimeFormat(localeTags[locale], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(new Date(mandate.checkedAt));
  const lead = mandate.lead ?? '';
  return (
    <PrivateNote
      title={text.mandate.title(supplier, time)}
      chip={text.mandate.chip}
      label={text.mandate.label}
    >
      {mandate.version === null ? (
        <p>{text.mandate.none}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-sm">
            {text.mandate.version(mandate.version, mandate.offerVersion)}
          </p>
          <ul className="flex flex-col gap-3">
            {mandate.checks.map((check) => (
              <Line
                key={`${check.key}-${check.value}`}
                title={what(check, text, locale)}
                detail={
                  check.limit
                    ? check.status === 'outside'
                      ? text.mandate.limit(check.limit)
                      : check.limit
                    : null
                }
                status={state(check, text, locale)}
                tone={
                  check.status === 'outside'
                    ? 'warning'
                    : check.status === 'inside'
                      ? 'success'
                      : 'neutral'
                }
              />
            ))}
            {mandate.demands.map((demand) => (
              <Line
                key={demand.key}
                title={demand.text}
                detail={null}
                status={text.mandate.demanded(lead)}
                tone="warning"
              />
            ))}
            {mandate.untouched.length > 0 && (
              <Line
                title={mandate.untouched.map((entry) => entry.text).join(', ')}
                detail={null}
                status={text.mandate.untouched}
                tone="success"
              />
            )}
          </ul>
          {mandate.outside && lead && <p className="text-sm">{text.mandate.onlyLead(lead)}</p>}
        </div>
      )}
    </PrivateNote>
  );
}
