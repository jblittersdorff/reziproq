import type { SourcingFolder, SourcingOption } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowFigures, RowGroup } from '@/components/ui/row-group';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { awardSourcing, sourcingAwardToken, sourcingFolderQueryOptions } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { sourcingMessages } from './sourcing-messages';
import { millions } from './sourcing-page';

// VG-01 (K8-d.3), nach Vorlage K8-Vergabe-Mappe: Mappe „<Familie> vergeben“ für den Lead mit der
// Empfehlung, den Optionen aus der Wert-Engine (EBIT im Jahr, Abstand zu Soll, Regeln, Konflikte
// mit Hypothesen), dem Rechenweg je Lieferant und dem, was folgt. Vergeben nur der Lead mit Token
// (E-K8-3); danach Zuschläge und Absagen als Entwürfe für den Commodity Manager (E-K8-20).
// Bewusst abweichend: Reziproq legt keine Eckdaten als PDF bei (Vertrag bleibt aus, G-4).

type Text = (typeof sourcingMessages)['de'];

const number = (value: number, locale: Locale, digits = 0) =>
  new Intl.NumberFormat(localeTags[locale], {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
const kilo = (cents: number, locale: Locale) => {
  const value = Math.round(cents / 100_000);
  return locale === 'de'
    ? `${value < 0 ? '−' : ''}${number(Math.abs(value), locale)} T€`
    : `${value < 0 ? '−' : ''}€${number(Math.abs(value), locale)}k`;
};
const fullDate = (date: string, locale: Locale) =>
  new Intl.DateTimeFormat(localeTags[locale], {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  }).format(new Date(`${date}T12:00:00.000Z`));
const monthYear = (date: string, locale: Locale) =>
  new Intl.DateTimeFormat(localeTags[locale], {
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  }).format(new Date(`${date}T12:00:00.000Z`));
/** „Rheintal 2,0 · Saar 1,2 · Weser 0,4 Mio. €“ ohne Rechtsform */
const short = (name: string) => name.split(' ')[0] ?? name;
function allocationText(option: SourcingOption, locale: Locale) {
  const parts = option.allocation.map(
    (entry) => `${short(entry.name)} ${number(entry.volumeCents / 100_000_000, locale, 1)}`,
  );
  return `${parts.join(' · ')} ${locale === 'de' ? 'Mio. €' : 'm€'}`;
}

function OptionRows({
  folder,
  text,
  locale,
}: {
  folder: SourcingFolder;
  text: Text;
  locale: Locale;
}) {
  return (
    <>
      {folder.options.map((option) => (
        <Row
          key={option.key}
          title={`${option.key} · ${option.title}`}
          detail={[
            allocationText(option, locale),
            option.violated.length > 0
              ? option.violated.map((entry) => entry.text).join(', ')
              : option.against.length > 0
                ? option.against.map((entry) => entry.text).join(', ')
                : text.allRulesKept,
          ].join(' · ')}
          wrap
          value={
            <span className="flex flex-col items-end gap-1.5 text-right">
              <RowFigures
                items={[
                  { value: kilo(option.ebitYearCents, locale), label: text.ebitYear },
                  {
                    value: `${number(option.gapToShouldPercent, locale, 1)} %`,
                    label: text.overShould,
                  },
                ]}
              />
              {folder.decision?.option === option.key && (
                <Badge variant="success">{text.chips.chosen}</Badge>
              )}
              {option.recommended && !folder.decision && (
                <Badge variant="shared">{text.chips.recommended}</Badge>
              )}
              {option.violated.length > 0 && <Badge variant="warning">{text.chips.violated}</Badge>}
              {option.violated.length === 0 &&
                option.against.map((entry) => (
                  <Badge key={entry.hypothesis} variant="neutral">
                    {text.chips.against(entry.hypothesis)}
                  </Badge>
                ))}
            </span>
          }
        />
      ))}
    </>
  );
}

export function SourcingFolderPage({ eventId }: { eventId: string }) {
  const text = useMessages(sourcingMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const client = useQueryClient();
  const query = useQuery({
    ...sourcingFolderQueryOptions(accessToken, eventId),
    enabled: accessToken !== '',
  });
  const [message, setMessage] = useState<string | null>(null);
  const folder = query.data;
  useDocumentTitle(folder?.title ?? text.folderLoading);
  const award = useMutation({
    mutationFn: async (option: string) => {
      const { confirm } = await sourcingAwardToken(accessToken, eventId);
      return awardSourcing(accessToken, eventId, { option, token: confirm });
    },
    onSuccess: (next) => {
      client.setQueryData(sourcingFolderQueryOptions(accessToken, eventId).queryKey, next);
    },
    onError: () => setMessage(text.awardFailed),
  });
  const back = <BackLink label={text.back} href="/heute" renderLink={routerLink} />;
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.folderFailed} back={back} />
        <ErrorState title={text.folderFailed} />
      </div>
    );
  }
  if (!folder) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.folderLoading} back={back} />
        <LoadingState label={text.folderLoading} />
      </div>
    );
  }
  const recommended = folder.options.find((option) => option.recommended) ?? null;
  const shown =
    folder.options.find((option) => option.key === folder.decision?.option) ?? recommended;
  const follows = folder.follows;
  const awards = follows?.notices.filter((notice) => notice.kind === 'zuschlag') ?? [];
  const rejections = follows?.notices.filter((notice) => notice.kind === 'absage') ?? [];
  const startYear = folder.event.startsOn.slice(0, 4);
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={folder.title}
        where={text.folderWhere(folder.lead?.name ?? null, folder.event.title, folder.event.owner)}
        back={back}
      />
      {message && <StatusLine message={message} tone="warning" onHidden={() => setMessage(null)} />}
      {folder.decision ? (
        <StatusLine
          message={text.awarded(
            folder.decision.option,
            folder.decision.by,
            dayMonth(folder.decision.at, locale),
          )}
        />
      ) : (
        recommended &&
        folder.canDecide && (
          <NextCard
            kicker={text.recommendKicker}
            title={text.recommendTitle(
              recommended.key,
              recommended.allocation
                .map((entry) => `${entry.name} ${millions(entry.volumeCents, locale)}`)
                .join(', '),
            )}
            text={text.recommendText(
              kilo(recommended.ebitYearCents, locale),
              number(recommended.ebitPercent, locale, 1),
              monthYear(folder.event.startsOn, locale),
              kilo(recommended.startYearCents, locale),
              folder.hypothesis?.code ?? null,
            )}
            action={{
              label: text.award(recommended.key),
              onClick: () => award.mutate(recommended.key),
              loading: award.isPending,
            }}
            secondary={routerLink({
              href: folder.event.href,
              className: buttonVariants({
                variant: 'dark',
                size: 'lg',
                className: 'w-full shell:w-auto',
              }),
              children: text.seeOffers,
            })}
          />
        )
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          <SoWhat
            heading={text.summaryHeading}
            sources={text.folderSources(folder.offers)}
            statement={text.folderStatement(
              folder.offers,
              shown?.key ?? null,
              shown ? number(shown.gapToShouldPercent, locale, 1) : null,
            )}
          />
          <RowGroup label={text.options}>
            <OptionRows folder={folder} text={text} locale={locale} />
          </RowGroup>
          {shown && (
            <RowGroup label={`${text.calculation} · ${shown.key}`}>
              {shown.allocation.map((entry) => (
                <Row
                  key={entry.relationshipId}
                  lead={<Monogram name={entry.name} />}
                  title={entry.name}
                  detail={text.calcDetail(
                    millions(entry.volumeCents, locale),
                    number(entry.savingsPercent, locale, 1),
                  )}
                  value={<span className="tabular-nums">{kilo(entry.ebitCents, locale)}</span>}
                />
              ))}
              <Row
                title={text.total}
                detail={text.totalDetail(
                  fullDate(folder.event.startsOn, locale),
                  startYear,
                  kilo(shown.startYearCents, locale),
                )}
                wrap
                value={
                  <span className="font-semibold tabular-nums">
                    {kilo(shown.ebitYearCents, locale)}
                  </span>
                }
              />
            </RowGroup>
          )}
          {shown && follows && (
            <RowGroup label={text.follows(shown.key)}>
              {awards.length > 0 && (
                <Row
                  title={text.followAwards(awards.map((notice) => notice.name).join(', '))}
                  detail={text.followAwardsDetail(folder.event.owner)}
                  wrap
                  value={
                    <Badge variant="neutral">
                      {text.followStates[awards[0]?.state ?? 'geplant']}
                    </Badge>
                  }
                />
              )}
              {rejections.map((notice) => (
                <Row
                  key={notice.relationshipId}
                  title={text.followRejection(notice.name)}
                  detail={notice.text}
                  wrap
                  value={<Badge variant="neutral">{text.followStates[notice.state]}</Badge>}
                />
              ))}
              <Row
                title={text.followInitiative(follows.initiative.title)}
                detail={text.followInitiativeDetail(
                  kilo(follows.initiative.ebitYearCents, locale),
                  follows.initiative.unit,
                  fullDate(follows.initiative.baselineOn, locale),
                )}
                wrap
                value={
                  <Badge variant={folder.decision ? 'success' : 'neutral'}>
                    {folder.decision ? text.followStates.bestaetigt : text.followStates.geplant}
                  </Badge>
                }
              />
              {follows.hypothesis && (
                <Row
                  title={text.followHypothesis(follows.hypothesis.code)}
                  wrap
                  {...(folder.hypothesis
                    ? { href: folder.hypothesis.href, renderLink: routerLink }
                    : {})}
                  value={
                    <Badge
                      variant={follows.hypothesis.state === 'bestaetigt' ? 'success' : 'neutral'}
                    >
                      {text.followStates[follows.hypothesis.state]}
                    </Badge>
                  }
                />
              )}
            </RowGroup>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.nextSteps}>
            <Row title={text.stepOffers} wrap />
            <Row title={text.stepYou} wrap />
            <Row title={text.stepNotices(folder.event.owner)} wrap />
            <Row title={text.stepContract} wrap />
          </RowGroup>
          {folder.mandatory.length > 0 && (
            <RowGroup label={text.checkpoints}>
              {folder.mandatory.map((entry) => (
                <Row key={entry} title={entry} detail={text.checkpointDetail} wrap />
              ))}
            </RowGroup>
          )}
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            {text.folderPrivate}
          </PrivateNote>
        </aside>
      </div>
    </div>
  );
}
