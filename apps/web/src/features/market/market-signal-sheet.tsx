import type { MarketEffect, MarketSignalView } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { Textarea } from '@/components/ui/textarea';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { decideMarketSignal, marketSignalQueryOptions } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { formatKilo, formatMoney, localeTags } from '@/lib/money';
import { marketSignalMessages } from './market-signal-messages';

// MS-01 (K6-e.2, E-K6-16, E-K6-17), nach Vorlage K6-Signal: Blatt „Marktsignal“ über der
// Warengruppe. Satz von Reziproq mit Quellen, Wirkung je Beziehung mit Status, Rechenweg, Vorschläge;
// „Vorschläge übernehmen“ oder „Verwerfen“ mit Grund; Regel „Woher Marktsignale kommen“. Nur der
// Käufer sieht Signale (T6-20); jede Zahl steht im Rechenweg.

type Text = (typeof marketSignalMessages)['de'];

const monthYear = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const monthName = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(localeTags[locale], { month: 'long', timeZone: 'UTC' }).format(
    new Date(`${iso.slice(0, 10)}T12:00:00Z`),
  );
const percent = (value: number, locale: Locale) =>
  new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 1 }).format(value);
const kilo = (cents: number, locale: Locale) =>
  formatKilo({ amountCents: cents, currency: 'EUR' }, locale);
const millions = (cents: number, locale: Locale) =>
  formatMoney({ amountCents: cents, currency: 'EUR' }, locale, { compact: true });
/** Spanne wie in der Vorlage: „15 bis 25 T€“ */
const kiloSpan = (low: number, high: number, text: Text, locale: Locale) => {
  const number = (cents: number) =>
    new Intl.NumberFormat(localeTags[locale]).format(Math.round(cents / 100_000));
  return `${text.span(number(low), number(high))}${locale === 'de' ? '\u00a0T€' : 'k€'}`;
};

/** „Mo 23.11., 06:00“ */
function when(iso: string, locale: Locale) {
  const at = new Date(iso);
  const weekday = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    timeZone: 'Europe/Berlin',
  })
    .format(at)
    .replace('.', '');
  const time = new Intl.DateTimeFormat(localeTags[locale], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(at);
  return `${weekday} ${dayMonth(iso, locale)}, ${time}`;
}

const tones: Record<MarketEffect['status'], 'shared' | 'warning' | 'success'> = {
  klausel: 'shared',
  risiko: 'warning',
  geschuetzt: 'success',
  beobachten: 'warning',
};

function effectDetail(effect: MarketEffect, material: string, text: Text, locale: Locale) {
  if (effect.status === 'klausel' && effect.basePeriod && effect.thresholdPercent !== null) {
    if (!effect.pointCents || effect.pricePercent === null) {
      return text.clauseBelow(
        monthYear(effect.basePeriod),
        percent(effect.thresholdPercent, locale),
      );
    }
    return text.clause(
      effect.note,
      monthYear(effect.basePeriod),
      percent(effect.thresholdPercent, locale),
      effect.startsOn ? monthName(effect.startsOn, locale) : null,
      percent(effect.pricePercent, locale),
      kilo(effect.pointCents, locale),
    );
  }
  if (effect.status === 'risiko') {
    return effect.lowCents !== null && effect.highCents !== null
      ? text.risk(effect.claimQuarter, kiloSpan(effect.lowCents, effect.highCents, text, locale))
      : text.riskOpen;
  }
  if (effect.status === 'geschuetzt' && effect.fixedUntil) {
    return text.fixed(monthYear(effect.fixedUntil));
  }
  return text.watch(effect.note, material);
}

/** Rechenweg je Beziehung mit Zahl (T6-20) */
function Calculation({
  view,
  text,
  locale,
}: {
  view: MarketSignalView;
  text: Text;
  locale: Locale;
}) {
  const rows = view.effects.filter(
    (effect) =>
      (effect.status === 'klausel' || effect.status === 'risiko') &&
      effect.volumeCents !== null &&
      effect.pointCents !== null &&
      effect.pointCents !== 0,
  );
  if (rows.length === 0) return null;
  return (
    <RowGroup label={text.calc} level={3}>
      {rows.map((effect) => {
        const volume = millions(effect.volumeCents ?? 0, locale);
        const share = percent(effect.costSharePercent, locale);
        const change = percent(effect.changePercent, locale);
        return (
          <Row
            key={effect.relationshipId}
            title={effect.supplier}
            detail={
              effect.status === 'klausel'
                ? text.calcClause(
                    volume,
                    share,
                    change,
                    percent(effect.thresholdPercent ?? 0, locale),
                  )
                : text.calcRisk(volume, share, change)
            }
            value={
              effect.status === 'klausel'
                ? text.about(kilo(effect.pointCents ?? 0, locale))
                : text.about(kiloSpan(effect.lowCents ?? 0, effect.highCents ?? 0, text, locale))
            }
            wrap
          />
        );
      })}
    </RowGroup>
  );
}

export function MarketSignalSheet({
  signalId,
  onClose,
}: {
  signalId: string | null;
  onClose: () => void;
}) {
  const text = useMessages(marketSignalMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const queryClient = useQueryClient();
  const options = marketSignalQueryOptions(accessToken, signalId ?? '');
  const query = useQuery({ ...options, enabled: signalId !== null && accessToken !== '' });
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const decide = useMutation({
    mutationFn: (body: { decision: 'uebernehmen' | 'verwerfen'; reason?: string }) =>
      decideMarketSignal(accessToken, signalId ?? '', body),
    onSuccess: (next, body) => {
      queryClient.setQueryData(options.queryKey, next);
      void queryClient.invalidateQueries({ queryKey: ['warengruppen'] });
      void queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      setDeclining(false);
      setMessage(text.done[body.decision]);
    },
    onError: () => setMessage(text.failed),
  });
  const view = query.data;
  const material = view?.material ?? '';
  const rising = (view?.changePercent ?? 0) >= 0;
  return (
    <Sheet
      open={signalId !== null}
      onClose={onClose}
      title={view?.title ?? text.loading}
      {...(view
        ? {
            subtitle: text.subtitle(
              view.source?.name ?? null,
              when(view.detectedAt, locale),
              view.group.name,
            ),
          }
        : {})}
      closeLabel={text.close}
    >
      {query.isError ? (
        <ErrorState title={text.failed} />
      ) : !view ? (
        <LoadingState label={text.loading} />
      ) : (
        <div className="flex flex-col gap-5.5">
          {view.sentence && (
            <SoWhat
              heading={text.computed}
              statement={view.sentence}
              sources={view.sources.map((source) => source.label)}
            />
          )}
          {view.effects.length > 0 && (
            <RowGroup label={text.perRelationship} level={3}>
              {view.effects.map((effect) => (
                <Row
                  key={effect.relationshipId}
                  lead={<Monogram name={effect.supplier} />}
                  title={effect.supplier}
                  detail={effectDetail(effect, material, text, locale)}
                  value={
                    <Badge variant={tones[effect.status]}>{text.statuses[effect.status]}</Badge>
                  }
                  href={`/beziehungen/${effect.relationshipId}`}
                  renderLink={routerLink}
                  wrap
                />
              ))}
            </RowGroup>
          )}
          <Calculation view={view} text={text} locale={locale} />
          {view.proposals.length > 0 && (
            <RowGroup label={text.proposals(view.proposals.length)} level={3}>
              {view.proposals.map((proposal) => (
                <Row
                  key={`${proposal.kind}-${proposal.relationshipId ?? 'gruppe'}`}
                  title={
                    proposal.kind === 'hinweis'
                      ? text.proposalTitle.hinweis(
                          proposal.supplier ?? '',
                          proposal.basePeriod ? monthYear(proposal.basePeriod) : '',
                        )
                      : proposal.kind === 'teil4'
                        ? text.proposalTitle.teil4(proposal.supplier ?? '', proposal.award)
                        : text.proposalTitle.teil3(proposal.code, material, rising)
                  }
                  detail={
                    proposal.kind === 'hinweis'
                      ? text.proposalDetail.hinweis(proposal.sourceLabel)
                      : proposal.kind === 'teil4'
                        ? text.proposalDetail.teil4
                        : text.proposalDetail.teil3(view.appliedVersion ?? view.openVersion)
                  }
                  value={
                    <Badge variant={proposal.kind === 'hinweis' ? 'neutral' : 'shared'}>
                      {text.chips[proposal.kind]}
                    </Badge>
                  }
                  {...(proposal.kind === 'teil3'
                    ? {
                        href: `/warengruppen/${view.group.id}/strategie?teil=3`,
                        renderLink: routerLink,
                      }
                    : {})}
                  wrap
                />
              ))}
            </RowGroup>
          )}
          {message && <StatusLine message={message} onHidden={() => setMessage(null)} />}
          {view.state === 'uebernommen' && view.decidedAt && (
            <StatusLine
              message={text.accepted(
                view.decidedBy,
                dayMonth(view.decidedAt, locale),
                view.appliedVersion,
              )}
            />
          )}
          {view.state === 'verworfen' && view.decidedAt && (
            <StatusLine
              message={[
                text.declined(view.decidedBy, dayMonth(view.decidedAt, locale)),
                view.declineReason,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          )}
          {view.canDecide ? (
            <div className="flex flex-col gap-3">
              {view.openVersion === null && <StatusLine message={text.noVersion} />}
              <div className="flex flex-wrap gap-2">
                <Button
                  loading={decide.isPending && !declining}
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ decision: 'uebernehmen' })}
                >
                  {text.accept}
                </Button>
                <Button variant="secondary" onClick={() => setDeclining((value) => !value)}>
                  {text.decline}
                </Button>
              </div>
              {declining && (
                <div className="flex flex-col gap-2">
                  <FormField label={text.reason}>
                    {(field) => (
                      <Textarea
                        {...field}
                        rows={2}
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                      />
                    )}
                  </FormField>
                  <Button
                    variant="secondary"
                    className="self-start"
                    disabled={reason.trim().length < 3 || decide.isPending}
                    onClick={() => decide.mutate({ decision: 'verwerfen', reason: reason.trim() })}
                  >
                    {text.declineConfirm}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            view.state === 'neu' &&
            view.proposals.length > 0 && <StatusLine message={text.onlyTeam} />
          )}
          <PrivateNote title={text.rule} chip={text.ruleChip} label={text.rule}>
            <p className="text-pretty">{text.ruleText}</p>
            {view.source && (
              <p className="text-muted-foreground text-sm">
                {text.sourceLine(
                  view.source.name,
                  text.licenses[view.source.license],
                  view.source.schedule,
                  view.source.owner,
                )}
              </p>
            )}
          </PrivateNote>
        </div>
      )}
    </Sheet>
  );
}
