import type { Deal, DealVariantRow } from '@reziproq/shared';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet } from '@/components/ui/sheet';
import { type Locale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { dealVariantsMessages } from './deal-variants-messages';

type Valuation = NonNullable<Deal['valuation']>;
type Text = (typeof dealVariantsMessages)['de'];

/** Nachlass wie in der Vorlage: „1,5 %“, „2,0 %“ */
const percent = (value: number, locale: Locale) =>
  `${new Intl.NumberFormat(localeTags[locale], {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  }).format(value)} %`;

/** Betrag in T€, mit Vorzeichen „+“ oder „−“ */
function kilo(cents: number, locale: Locale, plus = false) {
  const value = Math.round(cents / 100_000);
  const text = `${new Intl.NumberFormat(localeTags[locale]).format(Math.abs(value))} T€`;
  if (value < 0) return `−${text}`;
  return plus && value > 0 ? `+${text}` : text;
}

/** Spanne „≈ +5 bis 35 T€“ oder „≈ −8 bis +22 T€“ */
function range(low: number, high: number, locale: Locale) {
  const from = kilo(low, locale, true).replace(' T€', '');
  return `≈ ${from} ${locale === 'de' ? 'bis' : 'to'} ${kilo(high, locale, low < 0)}`;
}

const keyOf = (variant: DealVariantRow) =>
  `${variant.discountPercent}-${variant.bindingMonths ?? 0}-${variant.preview ? 'v' : 'o'}`;

function variantTitle(
  variant: DealVariantRow,
  text: Text,
  material: string | null,
  locale: Locale,
) {
  return [
    percent(variant.discountPercent, locale),
    variant.bindingMonths !== null ? text.months(variant.bindingMonths) : null,
    variant.preview ? text.previewShort(material) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Blatt „Varianten rechnen“ (DL-01, K5-d.4, Vorlage K5-Szenarien): Schalter je Bedingung, die
 * Wert-Engine rechnet die gewählte Variante, Reziproq erklärt in einem Satz; darunter der Rechenweg
 * und alle Varianten mit Mandat-Stand und „im Plus / kann ins Minus / meist im Minus“ für das
 * Gegenüber. Nur beim Käufer; das Blatt ist keine Seite (G-8). Die Probeverhandlung mit dem
 * Simulator kommt mit K5-g.
 */
export function DealVariantsSheet({
  open,
  onClose,
  valuation,
  supplier,
  lead,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  valuation: Valuation;
  supplier: string;
  lead: string | null;
  locale: Locale;
}) {
  const text = useMessages(dealVariantsMessages);
  const variants = valuation.variants;
  const recommended = variants.find((variant) => variant.recommended) ?? variants[0];
  const [chosenKey, setChosenKey] = useState(recommended ? keyOf(recommended) : '');
  const chosen = variants.find((variant) => keyOf(variant) === chosenKey) ?? recommended;
  const material = valuation.previewLabel;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={text.title}
      subtitle={text.subtitle(supplier)}
      closeLabel={text.close}
    >
      {!chosen || !recommended || !valuation.inputs ? (
        <p>{text.noValue}</p>
      ) : (
        <Content
          text={text}
          valuation={valuation}
          variants={variants}
          chosen={chosen}
          recommended={recommended}
          material={material}
          supplier={supplier}
          lead={lead}
          locale={locale}
          onChoose={(next) => setChosenKey(keyOf(next))}
        />
      )}
    </Sheet>
  );
}

function Content({
  text,
  valuation,
  variants,
  chosen,
  recommended,
  material,
  supplier,
  lead,
  locale,
  onChoose,
}: {
  text: Text;
  valuation: Valuation;
  variants: DealVariantRow[];
  chosen: DealVariantRow;
  recommended: DealVariantRow;
  material: string | null;
  supplier: string;
  lead: string | null;
  locale: Locale;
  onChoose: (variant: DealVariantRow) => void;
}) {
  const discounts = [...new Set(variants.map((variant) => variant.discountPercent))];
  const bindings = [
    ...new Set(
      variants
        .map((variant) => variant.bindingMonths)
        .filter((months): months is number => months !== null),
    ),
  ];
  const pick = (
    change: Partial<Pick<DealVariantRow, 'discountPercent' | 'bindingMonths' | 'preview'>>,
  ) => {
    const next = variants.find(
      (variant) =>
        variant.discountPercent === (change.discountPercent ?? chosen.discountPercent) &&
        variant.bindingMonths === (change.bindingMonths ?? chosen.bindingMonths) &&
        variant.preview === (change.preview ?? chosen.preview),
    );
    if (next) onChoose(next);
  };
  const delta = chosen.ownCentsPerYear - recommended.ownCentsPerYear;
  const trend = text.trendSentence[chosen.counterpart.trend] ?? '';
  const sentence =
    chosen === recommended
      ? text.same(supplier)
      : delta > 0
        ? text.more(kilo(delta, locale), supplier, trend)
        : delta < 0
          ? text.less(kilo(-delta, locale), supplier, trend)
          : text.equal(supplier, trend);
  const inputs = valuation.inputs;
  const shown = [
    ...variants.filter((variant) => variant.proposal),
    ...variants.filter(
      (variant) =>
        !variant.proposal &&
        variant.bindingMonths === recommended.bindingMonths &&
        variant.preview === recommended.preview,
    ),
  ];
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        {/* Vorlage K5-Szenarien: sichtbare Überschrift je Schalter; die Legende bleibt für Screenreader */}
        <p aria-hidden className="font-medium text-sm">
          {text.discount}
        </p>
        <SegmentedControl
          label={text.discount}
          value={String(chosen.discountPercent)}
          options={discounts.map((value) => ({
            value: String(value),
            label: percent(value, locale),
          }))}
          onChange={(value) => pick({ discountPercent: Number(value) })}
        />
        <p aria-hidden className="font-medium text-sm">
          {text.binding}
        </p>
        <SegmentedControl
          label={text.binding}
          value={String(chosen.bindingMonths ?? '')}
          options={bindings.map((value) => ({ value: String(value), label: text.months(value) }))}
          onChange={(value) => pick({ bindingMonths: Number(value) })}
        />
        <p aria-hidden className="font-medium text-sm">
          {text.preview(material)}
        </p>
        <SegmentedControl
          label={text.preview(material)}
          value={chosen.preview ? 'on' : 'off'}
          options={[
            { value: 'on', label: text.previewOn(6) },
            { value: 'off', label: text.previewOff },
          ]}
          onChange={(value) => pick({ preview: value === 'on' })}
        />
      </div>
      <section
        aria-label={text.computed}
        className="flex flex-col gap-3 rounded-lg bg-card p-5 shadow-inset-line"
      >
        <h3 className="font-semibold text-base">{text.computed}</h3>
        <p>
          {sentence}
          {chosen.outside && lead ? ` ${text.outsideSentence(lead)}` : ''}
        </p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
          <dd className="font-display font-semibold text-ink text-xl">
            {kilo(chosen.ownCentsPerYear, locale, true)}
          </dd>
          <dd className="font-display font-semibold text-ink text-xl">
            {range(chosen.counterpart.lowCents, chosen.counterpart.highCents, locale)}
          </dd>
          <dt className="text-muted-foreground text-sm">
            {[
              text.ownLabel,
              chosen.ownCentsFirstYear !== null &&
              chosen.ownCentsFirstYear !== chosen.ownCentsPerYear
                ? text.firstYear(kilo(chosen.ownCentsFirstYear, locale))
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </dt>
          <dt className="text-muted-foreground text-sm">{text.theirLabel(supplier)}</dt>
        </dl>
        {inputs && (
          <dl className="flex flex-col gap-2 border-line-soft border-t pt-3 text-sm">
            <div className="flex justify-between gap-3">
              <dt>
                {text.volume(supplier)}
                <span className="block text-muted-foreground">{text.volumeDetail}</span>
              </dt>
              <dd className="font-medium">
                {new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 1 }).format(
                  inputs.volumeCents / 100_000_000,
                )}{' '}
                Mio. €
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>{text.times}</dt>
              <dd className="font-medium">{percent(chosen.discountPercent, locale)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>
                {text.saving(supplier, text.months(chosen.bindingMonths ?? 0))}
                <span className="block text-muted-foreground">
                  {text.savingFrom[valuation.basis]?.(
                    kilo(inputs.supplierCostLowCents, locale).replace(' T€', ''),
                    kilo(inputs.supplierCostHighCents, locale),
                  )}
                </span>
              </dt>
              <dd className="font-medium">
                {range(chosen.savingLowCents, chosen.savingHighCents, locale)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>
                {text.net(supplier)}
                <span className="block text-muted-foreground">{text.netDetail}</span>
              </dt>
              <dd className="font-medium">
                {range(chosen.counterpart.lowCents, chosen.counterpart.highCents, locale)}
              </dd>
            </div>
          </dl>
        )}
      </section>
      <section aria-label={text.all} className="flex flex-col gap-3">
        <h3 className="font-semibold text-base">{text.all}</h3>
        <ul className="flex flex-col gap-3">
          {shown.map((variant) => (
            <li
              key={keyOf(variant)}
              className="flex flex-col gap-1 rounded-lg bg-card p-4 shadow-inset-line shell:flex-row shell:items-start shell:gap-4"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink">
                  {variantTitle(variant, text, material, locale)}
                </p>
                <p className="text-muted-foreground text-sm">
                  {[
                    variant.proposal ? text.proposal(supplier) : null,
                    variant.recommended ? text.recommendation : null,
                    variant.outside ? text.outside : text.inside,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="flex flex-col items-start gap-1 text-sm shell:items-end">
                <span className="font-semibold text-ink">
                  {kilo(variant.ownCentsPerYear, locale, true)}
                </span>
                <span>
                  {range(variant.counterpart.lowCents, variant.counterpart.highCents, locale)}
                </span>
                <Badge
                  variant={
                    variant.counterpart.trend === 'plus'
                      ? 'success'
                      : variant.counterpart.trend === 'kann_minus'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  {text.trend[variant.counterpart.trend]}
                </Badge>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
