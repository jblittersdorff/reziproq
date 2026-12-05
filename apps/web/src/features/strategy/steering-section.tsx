import {
  type CategorySteering,
  type GoalWatchRow,
  type HypothesisEffect,
  type HypothesisRow,
  roundedThousands,
  type StrategyValueBasis,
} from '@reziproq/shared';
import { Badge } from '@/components/ui/badge';
import { NextCard } from '@/components/ui/next-card';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat } from '@/components/ui/so-what';
import { routerLink } from '@/features/shell/navigation';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { hypothesisMessages } from './hypothesis-messages';

// WT-01 (K8-a.3, Vorlage K8-Warengruppe): Warengruppe nach der Freigabe. Wert-Pipeline je Wertart
// (nur EBIT gezeigt, die anderen als eigene Zeile, nie addiert, T8-03), Hypothesen der Strategie mit
// Sicherheit und Stand, Ziele mit Wächter. Bewusst ohne Soll-Kosten, Vergaben und Review: sie
// kommen mit K8-b, K8-d und K8-f.

export type HypothesisText = (typeof hypothesisMessages)['de'];

const number = (value: number, locale: Locale, digits = 0) =>
  new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: digits }).format(value);

/** Spanne in T€: Potenzial auf 10 T€ wie die Freigabe, sonst auf 1 T€ (E-K8-10) */
export function kiloRange(
  range: { lowCents: number; highCents: number },
  text: HypothesisText,
  locale: Locale,
  step: 1 | 10 = 1,
) {
  const of = (cents: number) =>
    step === 10 ? roundedThousands(cents) : Math.round(cents / 100_000);
  return text.range(number(of(range.lowCents), locale), number(of(range.highCents), locale));
}

export function basisText(basis: StrategyValueBasis, text: HypothesisText, locale: Locale) {
  if (basis.kind === 'volume') {
    return text.basisVolume(
      text.mio(number(basis.volumeCents / 100_000_000, locale, 1)),
      number(basis.lowPercent, locale, 2),
      number(basis.highPercent, locale, 2),
    );
  }
  if (basis.kind === 'share') {
    return text.basisShare(
      kiloRange({ lowCents: basis.amountCents, highCents: basis.amountCents }, text, locale),
      number(basis.sharePercent, locale, 2),
    );
  }
  return basis.source;
}

/** Wirkung in einer Zeile: „0,9 Mio. € × 3 bis 7 % = 27 bis 63 T€ EBIT“ oder „Versorgung: …“ */
export function effectText(effect: HypothesisEffect, text: HypothesisText, locale: Locale) {
  if ('text' in effect) return text.effectLine(text.valueTypes[effect.kind], effect.text);
  const value = `${kiloRange(effect, text, locale)} ${text.valueTypes[effect.kind]}`;
  return effect.basis && effect.basis.kind !== 'range'
    ? `${basisText(effect.basis, text, locale)} = ${value}`
    : value;
}

export const stateTone = (state: string) =>
  state === 'gefaehrdet' || state === 'verletzt'
    ? ('warning' as const)
    : state === 'im_plan' || state === 'bestaetigt'
      ? ('success' as const)
      : ('neutral' as const);

function hypothesisDetail(row: HypothesisRow, text: HypothesisText, locale: Locale) {
  const value = row.effects[0] ? effectText(row.effects[0], text, locale) : null;
  const assumptions =
    row.critical && row.critical.state !== 'im_plan'
      ? text.critical(
          row.critical.code,
          row.critical.text,
          text.assumptionStates[row.critical.state],
        )
      : row.assumptions.total > 0 && row.assumptions.inPlan === row.assumptions.total
        ? text.allInPlan(row.assumptions.total)
        : null;
  return [value, assumptions].filter(Boolean).join(' · ');
}

const value = (input: number | null, locale: Locale) =>
  input === null ? null : number(input, locale, 1);

function goalDetail(goal: GoalWatchRow, year: number, text: HypothesisText, locale: Locale) {
  const unit = goal.metric?.includes('%') || goal.metric === 'Umsatzanteil' ? ' %' : '';
  const line = text.goalLine(
    goal.dimension ? (text.dimensions[goal.dimension] ?? goal.dimension) : null,
    goal.accumulates ? null : value(goal.start, locale),
    goal.actual === null ? null : `${value(goal.actual, locale)}${unit}`,
    goal.metric,
    goal.target === null ? null : `${value(goal.target, locale)}${unit}`,
    year,
  );
  return goal.actual === null ? `${line} · ${text.goalNoData}` : line;
}

export function SteeringSection({
  groupId,
  steering,
}: {
  groupId: string;
  steering: CategorySteering;
}) {
  const text = useMessages(hypothesisMessages);
  const { locale } = useLocale();
  const version = steering.version;
  if (!version) return null;
  const ebit = steering.pipeline.find((row) => row.valueType === 'ebit');
  const others = steering.pipeline.filter((row) => row.valueType !== 'ebit');
  const atRisk = steering.hypotheses.filter((row) => row.state === 'gefaehrdet');
  const first = atRisk[0];
  const href = (code: string) => `/warengruppen/${groupId}/hypothesen/${code}`;
  return (
    <>
      {first && (
        <NextCard
          kicker={text.nextEyebrow}
          title={text.nextTitle(first.code, first.claim)}
          text={
            first.critical
              ? text.critical(
                  first.critical.code,
                  first.critical.text,
                  text.assumptionStates[first.critical.state],
                )
              : undefined
          }
          action={{ label: text.nextOpen, href: href(first.code) }}
          renderLink={routerLink}
        />
      )}
      <SoWhat
        heading={text.summaryHeading}
        statement={text.statement(
          ebit
            ? kiloRange(ebit.decided, text, locale)
            : kiloRange({ lowCents: 0, highCents: 0 }, text, locale),
          steering.hypotheses.length,
          atRisk.length,
        )}
        source={text.pipelineNote(version.year)}
      >
        {ebit && (
          <RowGroup>
            {(['potential', 'decided', 'implemented', 'secured'] as const).map((stage, index) => (
              <Row
                key={stage}
                title={`${index + 1} · ${text.pipeline[stage]}`}
                detail={
                  stage === 'potential'
                    ? text.pipelineDetail.potential(version.version)
                    : text.pipelineDetail[stage]
                }
                value={kiloRange(ebit[stage], text, locale, stage === 'potential' ? 10 : 1)}
                valueTone={stage === 'decided' ? 'strong' : 'muted'}
              />
            ))}
            {others.map((row) => (
              <Row
                key={row.valueType}
                title={text.otherType(
                  text.valueTypes[row.valueType],
                  kiloRange(row.potential, text, locale),
                )}
              />
            ))}
          </RowGroup>
        )}
      </SoWhat>
      <div className="flex flex-col gap-2">
        <RowGroup label={text.hypotheses(steering.hypotheses.length)}>
          {steering.hypotheses.map((row) => (
            <Row
              key={row.id}
              href={href(row.code)}
              renderLink={routerLink}
              title={text.hypothesisTitle(row.code, row.claim)}
              detail={hypothesisDetail(row, text, locale)}
              wrap
              value={
                <span className="flex flex-col items-end gap-1">
                  <span>{text.certainty(text.certainties[row.certainty])}</span>
                  <Badge variant={stateTone(row.state)}>{text.states[row.state]}</Badge>
                </span>
              }
            />
          ))}
        </RowGroup>
        <p className="px-1 text-muted-foreground text-sm">{text.hypothesesNote}</p>
      </div>
      {steering.goals.length > 0 && (
        <RowGroup label={text.goals(steering.goals.length)}>
          {steering.goals.map((goal) => (
            <Row
              key={goal.itemId}
              title={goal.title}
              detail={goalDetail(goal, version.year, text, locale)}
              wrap
              value={<Badge variant={stateTone(goal.state)}>{text.goalStates[goal.state]}</Badge>}
            />
          ))}
        </RowGroup>
      )}
    </>
  );
}
