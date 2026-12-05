import type { CategoryCost, ShouldCostView } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { MeterBar } from '@/components/ui/meter-bar';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SectionCard } from '@/components/ui/section-card';
import { Sheet } from '@/components/ui/sheet';
import { SoWhat } from '@/components/ui/so-what';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { shouldCostQueryOptions } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { costMessages } from './cost-messages';

// WZ-01 (K8-b.2): Abschnitt „Abstand zu den Soll-Kosten“ an der Warengruppe (Vorlage K8-Warengruppe)
// und Blatt „Soll-Kosten“ (Vorlage K8-Soll-Kosten). Bewusst ohne Farbe für die größte Abweichung:
// der Balken bleibt Petrol, der Abstand steht als Text daneben (Status immer als Text).

type Text = (typeof costMessages)['de'];

const percent = (value: number, locale: Locale, signed = true) => {
  const formatted = new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 0 }).format(
    Math.abs(value),
  );
  return signed ? `${value < 0 ? '−' : '+'}${formatted}` : formatted;
};

export function CostSection({ groupId, cost }: { groupId: string; cost: CategoryCost }) {
  const text = useMessages(costMessages);
  const { locale } = useLocale();
  const family = cost.families[0];
  if (!family || family.gaps.length === 0) return null;
  const top = Math.max(...family.gaps.map((gap) => Math.abs(gap.gapPercent)), 1);
  return (
    <SectionCard label={text.section}>
      <div className="flex flex-col gap-3">
        {family.gaps.map((gap) => (
          <div key={gap.relationshipId} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-row">{gap.supplier}</span>
              <span className="font-semibold text-row">
                {text.gap(percent(gap.gapPercent, locale))}
              </span>
            </div>
            <MeterBar
              value={(Math.abs(gap.gapPercent) / top) * 100}
              label={text.barsLabel(gap.supplier, percent(gap.gapPercent, locale, false))}
            />
          </div>
        ))}
        <p className="text-muted-foreground text-sm">
          {text.sectionNote(
            family.name,
            family.weightedGapPercent === null
              ? null
              : percent(family.weightedGapPercent, locale, false),
          )}
        </p>
        {routerLink({
          href: `/warengruppen/${groupId}?soll=${family.key}`,
          className: buttonVariants({ variant: 'secondary', size: 'sm', className: 'self-start' }),
          children: text.open,
        })}
      </div>
    </SectionCard>
  );
}

function SheetBody({ view, text, locale }: { view: ShouldCostView; text: Text; locale: Locale }) {
  const first = view.gaps[0];
  const drivers = first?.drivers.filter((driver) => driver.driver) ?? [];
  const top = Math.max(...view.gaps.map((gap) => Math.abs(gap.gapPercent)), 1);
  const number = (value: number) =>
    new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 1 }).format(value);
  // Abweichung je Block in ganzen Prozent wie der Abstand
  const whole = (value: number) =>
    new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 0 }).format(value);
  return (
    <div className="flex flex-col gap-5.5">
      <SoWhat
        heading={text.heading}
        sources={[...new Set(view.blocks.flatMap((block) => block.sources))]}
        statement={
          first
            ? text.statement(
                first.supplier,
                percent(first.gapPercent, locale, false),
                drivers.length > 0 ? drivers.map((driver) => driver.name).join(text.and) : null,
                view.weightedGapPercent === null
                  ? null
                  : percent(view.weightedGapPercent, locale, false),
              )
            : text.barsNote
        }
        source={[
          text.barsNote,
          view.phasedOut.length > 0 ? text.phasedOut(view.phasedOut.join(', ')) : null,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="flex flex-col gap-3">
          {view.gaps.map((gap) => (
            <div key={gap.relationshipId} className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-row">{gap.supplier}</span>
                <span className="font-semibold text-row">
                  {text.gap(percent(gap.gapPercent, locale))}
                </span>
              </div>
              <MeterBar
                value={(Math.abs(gap.gapPercent) / top) * 100}
                label={text.barsLabel(gap.supplier, percent(gap.gapPercent, locale, false))}
              />
            </div>
          ))}
        </div>
      </SoWhat>
      <RowGroup label={text.build(view.unit)}>
        {view.blocks.map((block) => (
          <Row
            key={block.key}
            title={text.blocks[block.key]}
            detail={`${block.sources.join(', ')} · ${text.certainty(text.certainties[block.certainty])}`}
            value={`${block.percent} %`}
            wrap
          />
        ))}
      </RowGroup>
      {first && (
        <RowGroup label={text.drivers(first.supplier)}>
          {/* Treiber zuerst, danach was im Rahmen liegt (Vorlage K8-Soll-Kosten) */}
          {[...first.drivers]
            .sort((a, b) => Number(b.driver) - Number(a.driver))
            .map((driver) => (
              <Row
                key={driver.key}
                title={driver.name}
                detail={
                  driver.kind === 'ausschuss'
                    ? text.scrap(number(driver.actual ?? 0), number(driver.expected ?? 0))
                    : driver.driver
                      ? text.blockDeviation(whole(driver.deviationPercent))
                      : text.inFrame
                }
                wrap
                {...(driver.driver
                  ? { value: <Badge variant="warning">{text.driverChip}</Badge> }
                  : {})}
              />
            ))}
        </RowGroup>
      )}
      <RowGroup label={text.basis}>
        {view.basis.map((line, index) => (
          <Row
            key={line.label}
            title={line.label}
            detail={
              index === 0
                ? text.basisLines.teile(
                    new Intl.NumberFormat(localeTags[locale]).format(view.family.partsTotal),
                  )
                : index === 1
                  ? text.basisLines.prozess(line.detail)
                  : text.basisLines.preise
            }
            value={text.certainty(text.certainties[line.certainty])}
            wrap
          />
        ))}
        {view.skipped.length > 0 && <Row title={text.skipped(view.skipped.join(', '))} wrap />}
      </RowGroup>
      <PrivateNote title={text.ruleTitle} chip={text.ruleChip}>
        {text.rule}
      </PrivateNote>
    </div>
  );
}

/** Blatt „Soll-Kosten“ über der Warengruppe (`?soll=<Familie>`) */
export function ShouldCostSheet({
  groupId,
  family,
  onClose,
}: {
  groupId: string;
  family: string | null;
  onClose: () => void;
}) {
  const text = useMessages(costMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const query = useQuery({
    ...shouldCostQueryOptions(accessToken, groupId, family ?? ''),
    enabled: accessToken !== '' && family !== null,
  });
  const view = query.data;
  return (
    <Sheet
      open={family !== null}
      onClose={onClose}
      closeLabel={text.close}
      title={view ? text.title(view.family.name) : text.loading}
      {...(view
        ? {
            subtitle: text.subtitle(
              view.family.description,
              new Intl.NumberFormat(localeTags[locale]).format(view.family.parts),
              new Intl.NumberFormat(localeTags[locale]).format(view.family.partsTotal),
              dayMonth(view.builtAt, locale),
            ),
          }
        : {})}
    >
      {query.isError ? (
        <ErrorState title={text.failed} />
      ) : !view ? (
        <LoadingState label={text.loading} />
      ) : (
        <SheetBody view={view} text={text} locale={locale} />
      )}
    </Sheet>
  );
}
