import type { ShareFolder, ShareOptionView } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet } from '@/components/ui/sheet';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { decideShares, shareFolderQueryOptions, shareToken } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { shareMessages } from './share-messages';

// SZ-01 (K8-c.2), nach Vorlage K8-Anteile: Mappe „Anteile anpassen“ für den Lead. Anlass, Bedarf,
// Regeln; Optionen A bis C mit Versorgung, Einzelquelle und EBIT nebeneinander (nie verrechnet,
// T8-SZ1); Empfehlung; was folgt; entscheiden nur mit Token (T8-05). Blatt „Szenarien“ nach Vorlage
// K8-Szenarien. Bewusst abweichend: Die Regler des Blatts wählen einen der gerechneten Wege, statt
// beliebige Stellungen zu rechnen (E-K8-14).

type Text = (typeof shareMessages)['de'];

const number = (value: number, locale: Locale, digits = 0) =>
  new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: digits }).format(value);
const kilo = (cents: number, locale: Locale) => {
  const value = Math.round(cents / 100_000);
  return locale === 'de'
    ? `${value < 0 ? '−' : ''}${number(Math.abs(value), locale)} T€`
    : `${value < 0 ? '−' : ''}€${number(Math.abs(value), locale)}k`;
};
const millions = (cents: number, locale: Locale) =>
  locale === 'de'
    ? `${number(cents / 100_000_000, locale, 1)} Mio. €`
    : `€${number(cents / 100_000_000, locale, 1)}m`;

/** Kosten als Betrag ohne Vorzeichen, z. B. „19 T€ EBIT im Jahr“ (Vorlage K8-Anteile) */
function costText(option: ShareOptionView, text: Text, locale: Locale) {
  if (option.ebit.annualCents !== 0) {
    return text.ebitAnnual(kilo(Math.abs(option.ebit.annualCents), locale));
  }
  if (option.ebit.oneTimeCents !== 0) {
    return text.ebitOnce(kilo(Math.abs(option.ebit.oneTimeCents), locale));
  }
  return text.ebitNone;
}

function ebitText(option: ShareOptionView, text: Text, locale: Locale) {
  if (option.ebit.annualCents !== 0) return text.ebitAnnual(kilo(option.ebit.annualCents, locale));
  if (option.ebit.oneTimeCents !== 0) return text.ebitOnce(kilo(option.ebit.oneTimeCents, locale));
  return text.ebitNone;
}

function OptionRows({ folder, text, locale }: { folder: ShareFolder; text: Text; locale: Locale }) {
  return (
    <>
      {folder.options.map((option) => (
        <Row
          key={option.key}
          title={text.optionTitle(option.key, option.title)}
          detail={`${option.detail} · ${text.metrics(
            number(option.supply, locale),
            folder.year,
            number(option.singleSource, locale),
            ebitText(option, text, locale),
          )}`}
          wrap
          value={
            <span className="flex flex-col items-end gap-1">
              {folder.decision?.option === option.key && (
                <Badge variant="success">{text.chips.chosen}</Badge>
              )}
              {option.recommended && !folder.decision && (
                <Badge variant="shared">{text.chips.recommended}</Badge>
              )}
              {option.violated.length > 0 && <Badge variant="warning">{text.chips.violated}</Badge>}
              {option.certainty !== 'hoch' && (
                <Badge variant="neutral">
                  {text.chips.certainty(text.certainties[option.certainty])}
                </Badge>
              )}
            </span>
          }
        />
      ))}
    </>
  );
}

function ScenarioSheet({
  folder,
  text,
  locale,
  onClose,
}: {
  folder: ShareFolder;
  text: Text;
  locale: Locale;
  onClose: () => void;
}) {
  const initial =
    folder.decision?.option ??
    folder.options.find((option) => option.recommended)?.key ??
    folder.options[0]?.key ??
    'A';
  const [selected, setSelected] = useState(initial);
  const option = folder.options.find((entry) => entry.key === selected) ?? folder.options[0];
  const limit = folder.rules.find((rule) => rule.kind === 'einzelquelle_max')?.value ?? 15;
  return (
    <Sheet
      open
      onClose={onClose}
      closeLabel={text.close}
      title={text.sheetTitle(folder.year)}
      subtitle={text.sheetSubtitle(
        folder.group.name,
        folder.year,
        millions(folder.demandCents, locale),
      )}
    >
      <div className="flex flex-col gap-5">
        <SegmentedControl
          label={text.ways}
          value={selected}
          options={folder.options.map((entry) => ({
            value: entry.key,
            label: `${entry.key} · ${entry.title}`,
          }))}
          onChange={setSelected}
        />
        {option && (
          <SoWhat
            heading={text.computed}
            statement={text.sheetStatement(
              option.key,
              number(option.supply, locale),
              number(option.singleSource, locale),
              number(limit, locale),
            )}
          >
            <RowGroup>
              <Row
                title={text.supplyLabel(folder.year)}
                value={`${number(option.supply, locale)} %`}
              />
              <Row title={text.singleLabel} value={`${number(option.singleSource, locale)} %`} />
              <Row title={text.ebitLabel} value={ebitText(option, text, locale)} />
            </RowGroup>
          </SoWhat>
        )}
        <RowGroup
          label={text.calculator(number(folder.combinations, locale), number(folder.valid, locale))}
        >
          <OptionRows folder={folder} text={text} locale={locale} />
        </RowGroup>
        {folder.stress.length > 0 && (
          <RowGroup
            label={text.stress(
              folder.decision?.option ??
                folder.options.find((entry) => entry.recommended)?.key ??
                '',
            )}
          >
            {folder.stress.map((entry) => (
              <Row
                key={entry.title}
                title={entry.title}
                detail={[
                  text.stressDetail(
                    number(entry.supply, locale),
                    text.ebitAnnual(kilo(entry.ebitAnnualCents, locale)),
                  ),
                  entry.note,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                wrap
                value={
                  <Badge variant={entry.verdict === 'haelt' ? 'success' : 'warning'}>
                    {text.verdicts[entry.verdict]}
                  </Badge>
                }
              />
            ))}
          </RowGroup>
        )}
        <PrivateNote title={text.calculatorRule} chip={text.ruleChip}>
          {text.calculatorRuleText}
        </PrivateNote>
      </div>
    </Sheet>
  );
}

export function ShareFolderPage({ runId }: { runId: string }) {
  const text = useMessages(shareMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const client = useQueryClient();
  const query = useQuery({
    ...shareFolderQueryOptions(accessToken, runId),
    enabled: accessToken !== '',
  });
  const [sheet, setSheet] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const folder = query.data;
  useDocumentTitle(folder ? text.title(folder.group.name, folder.year) : text.loading);
  const recommended = folder?.options.find((option) => option.recommended) ?? null;
  const decide = useMutation({
    mutationFn: async (option: string) => {
      const { confirm } = await shareToken(accessToken, runId);
      return decideShares(accessToken, runId, { option, token: confirm });
    },
    onSuccess: (next) => {
      client.setQueryData(shareFolderQueryOptions(accessToken, runId).queryKey, next);
    },
    onError: () => setMessage(text.decideFailed),
  });
  const back = <BackLink label={text.back} href="/heute" renderLink={routerLink} />;
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.failed} back={back} />
        <ErrorState title={text.failed} />
      </div>
    );
  }
  if (!folder) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  const waiting = folder.options[0];
  const ways = folder.options.filter((option) => option.violated.length === 0).length;
  const limit = folder.rules.find((rule) => rule.kind === 'einzelquelle_max')?.value ?? 15;
  const shownKey = folder.decision?.option ?? recommended?.key ?? null;
  const shown = folder.options.find((option) => option.key === shownKey) ?? null;
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={text.title(folder.group.name, folder.year)}
        where={text.where(
          folder.lead?.name ?? null,
          folder.trigger?.code ?? null,
          dayMonth(folder.runAt, locale),
        )}
        back={back}
      />
      {message && <StatusLine message={message} tone="warning" onHidden={() => setMessage(null)} />}
      {folder.decision ? (
        <StatusLine
          message={text.decided(
            folder.decision.option,
            folder.decision.by,
            dayMonth(folder.decision.at, locale),
          )}
        />
      ) : (
        recommended &&
        folder.canDecide && (
          <NextCard
            kicker={text.nextKicker}
            title={text.nextTitle(recommended.key, recommended.title, recommended.detail)}
            text={text.nextText(
              number(recommended.supply, locale),
              costText(recommended, text, locale),
              number(recommended.singleSource, locale),
              number(limit, locale),
            )}
            action={{
              label: text.decide(recommended.key),
              onClick: () => decide.mutate(recommended.key),
              loading: decide.isPending,
            }}
            secondary={
              <Button
                variant="dark"
                size="lg"
                className="w-full shell:w-auto"
                onClick={() => setSheet(true)}
              >
                {text.scenarios}
              </Button>
            }
          />
        )
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          <SoWhat
            heading={text.summaryHeading}
            sources={text.sources}
            statement={text.statement(
              number(Math.max(0, 100 - (waiting?.supply ?? 100)), locale),
              ways,
              recommended ? recommended.key : null,
            )}
          >
            <RowGroup>
              {folder.trigger && (
                <Row
                  title={text.trigger}
                  detail={text.triggerText(folder.trigger.claim, folder.trigger.assumption)}
                  wrap
                />
              )}
              <Row
                title={text.demand(folder.year)}
                detail={text.demandText(
                  millions(folder.demandCents, locale),
                  folder.confirmedCapacity === null
                    ? null
                    : number(folder.confirmedCapacity, locale),
                )}
                wrap
              />
              <Row
                title={text.rules}
                detail={folder.rules.map((rule) => rule.title).join(' · ')}
                wrap
              />
            </RowGroup>
          </SoWhat>
          <div className="flex flex-col gap-2">
            <RowGroup label={text.options}>
              <OptionRows folder={folder} text={text} locale={locale} />
            </RowGroup>
            <p className="px-1 text-muted-foreground text-sm">
              {[
                text.noScore,
                shown?.ebit.basis
                  ? text.basis(shown.key, shown.ebit.basis, costText(shown, text, locale))
                  : null,
              ]
                .filter(Boolean)
                .join(' ')}
            </p>
          </div>
          {shown && folder.cascade.length > 0 && (
            <RowGroup label={text.follows(shown.key, folder.cascade.length)}>
              {folder.cascade.map((entry) => (
                <Row
                  key={`${entry.kind}-${entry.supplier ?? ''}`}
                  {...(entry.href ? { href: entry.href, renderLink: routerLink } : {})}
                  lead={<Monogram name={entry.supplier ?? folder.group.name} />}
                  title={text.cascadeTitle(
                    text.cascadeKinds[entry.kind],
                    entry.supplier,
                    entry.title,
                  )}
                  detail={[entry.person?.name, folder.decision ? null : text.planned]
                    .filter(Boolean)
                    .join(' · ')}
                  wrap
                  value={
                    <Badge variant={entry.state === 'uebernommen' ? 'success' : 'neutral'}>
                      {entry.state ? text.states[entry.state] : text.draft}
                    </Badge>
                  }
                />
              ))}
            </RowGroup>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.nextSteps}>
            <Row title={text.steps.detected} wrap />
            <Row title={text.steps.you} wrap />
            <Row title={text.steps.drafts} wrap />
            <Row title={text.steps.confirm} wrap />
          </RowGroup>
          {folder.trigger && (
            <RowGroup label={text.evidence}>
              <Row
                title={text.hypothesis(folder.trigger.code)}
                detail={folder.trigger.claim}
                href={folder.trigger.href}
                renderLink={routerLink}
                wrap
              />
            </RowGroup>
          )}
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            {text.privateText}
          </PrivateNote>
        </aside>
      </div>
      {sheet && (
        <ScenarioSheet
          folder={folder}
          text={text}
          locale={locale}
          onClose={() => setSheet(false)}
        />
      )}
    </div>
  );
}
