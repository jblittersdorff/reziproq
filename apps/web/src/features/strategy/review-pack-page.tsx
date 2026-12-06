import type { ReviewPackView } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AiDraft } from '@/components/ui/ai-draft';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusLine } from '@/components/ui/status-line';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { recordReviewPack, reviewPackQueryOptions, sendReviewPack } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { reviewPackMessages } from './review-pack-messages';

// RV-01 (K8-f), nach Vorlage K8-Review: Mappe „Review <Warengruppe> <Quartal> vorbereiten“ für den
// Lead: Als Nächstes mit der Frist zum Senden, Entwurf von Reziproq mit Quellen, Wert-Pipeline nur
// EBIT, Zur Entscheidung (nur Abweichungen ohne Entscheidung), Zur Kenntnis, Hypothesen, Ziele mit
// Abweichungen; rechts die nächste Version als Entwurf, Empfänger und „Was Reziproq nicht
// entscheidet“. Bewusst abweichend: kein PDF und kein „Morgen erinnern“; die Vorlage geht als Link.

type Text = (typeof reviewPackMessages)['de'];

const weekday = (date: string, locale: Locale) => {
  const value = new Date(`${date}T12:00:00.000Z`);
  const name = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    timeZone: 'Europe/Berlin',
  })
    .format(value)
    .replace('.', '');
  return `${name} ${dayMonth(value.toISOString(), locale)}`;
};
const kilo = (cents: number, locale: Locale) =>
  new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 0 }).format(
    Math.round(cents / 100_000),
  );

function Decisions({
  view,
  text,
  choices,
  onChoose,
}: {
  view: ReviewPackView;
  text: Text;
  choices: Record<string, string>;
  onChoose: (key: string, option: string) => void;
}) {
  const items = view.content.decisions;
  return (
    <RowGroup label={text.decisions(items.length)}>
      {items.length === 0 ? (
        <Row title={text.noDecisions} wrap />
      ) : (
        items.map((item) => (
          <Row
            key={item.key}
            {...(item.supplier ? { lead: <Monogram name={item.supplier} /> } : {})}
            title={item.title}
            detail={
              view.canRecord ? (
                <span className="mt-2 flex flex-col gap-2">
                  <span>
                    {item.options
                      .map((option) => text.optionText(option.key, option.text))
                      .join(' · ')}
                  </span>
                  <SegmentedControl
                    label={text.recordLabel(item.title)}
                    value={choices[item.key] ?? ''}
                    options={item.options.map((option) => ({
                      value: option.key,
                      label: option.key,
                    }))}
                    onChange={(option) => onChoose(item.key, option)}
                  />
                </span>
              ) : (
                item.options.map((option) => text.optionText(option.key, option.text)).join(' · ')
              )
            }
            wrap
            value={
              <Badge variant={item.chosen ? 'success' : 'warning'}>
                {item.chosen ? text.chosen(item.chosen) : text.decisionChip}
              </Badge>
            }
          />
        ))
      )}
    </RowGroup>
  );
}

export function ReviewPackPage({ id }: { id: string }) {
  const text = useMessages(reviewPackMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const client = useQueryClient();
  const options = reviewPackQueryOptions(accessToken, id);
  const query = useQuery({ ...options, enabled: accessToken !== '' });
  const [message, setMessage] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const view = query.data;
  useDocumentTitle(view ? text.title(view.content.title) : text.loading);
  const send = useMutation({
    mutationFn: () => sendReviewPack(accessToken, id),
    onSuccess: (next) => client.setQueryData(options.queryKey, next),
    onError: () => setMessage(text.sendFailed),
  });
  const record = useMutation({
    mutationFn: () =>
      recordReviewPack(accessToken, id, {
        decisions: Object.entries(choices).map(([key, option]) => ({ key, option, note: null })),
      }),
    onSuccess: (next) => client.setQueryData(options.queryKey, next),
    onError: () => setMessage(text.recordFailed),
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
  if (!view) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  const content = view.content;
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={text.title(content.title)}
        where={text.where(
          view.lead?.name ?? null,
          content.board,
          weekday(content.reviewOn, locale),
          weekday(view.draftAt.slice(0, 10), locale),
        )}
        back={back}
      />
      {message && <StatusLine message={message} tone="warning" onHidden={() => setMessage(null)} />}
      {view.canSend ? (
        <NextCard
          kicker={text.nextKicker(weekday(content.sendBy, locale))}
          title={text.nextTitle(content.decisions.length, content.notes.length)}
          text={text.nextText}
          action={{ label: text.send, onClick: () => send.mutate(), loading: send.isPending }}
        />
      ) : view.recorded ? (
        <StatusLine message={text.recorded(view.recorded.by, dayMonth(view.recorded.at, locale))} />
      ) : (
        view.sent && (
          <StatusLine message={text.sent(view.sent.by, dayMonth(view.sent.at, locale))} />
        )
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          <AiDraft
            heading={text.draftHeading}
            sourcesLabel={text.sources}
            sources={content.sources.map((source) => ({ key: source, label: source }))}
          >
            <p className="text-pretty font-display font-semibold text-lg">{content.statement}</p>
          </AiDraft>
          {content.pipeline.length > 0 && (
            <RowGroup label={text.pipeline}>
              {content.pipeline.map((stage) => (
                <Row
                  key={stage.stage}
                  title={text.stages[stage.stage]}
                  {...(stage.note ? { detail: stage.note } : {})}
                  wrap
                  value={
                    <span className="font-semibold tabular-nums">
                      {text.range(kilo(stage.lowCents, locale), kilo(stage.highCents, locale))}
                    </span>
                  }
                />
              ))}
            </RowGroup>
          )}
          <Decisions
            view={view}
            text={text}
            choices={choices}
            onChoose={(key, option) => setChoices((current) => ({ ...current, [key]: option }))}
          />
          {view.canRecord && content.decisions.length > 0 && (
            <Button
              className="self-start"
              disabled={content.decisions.some((item) => !choices[item.key])}
              loading={record.isPending}
              onClick={() => record.mutate()}
            >
              {text.record}
            </Button>
          )}
          {content.notes.length > 0 && (
            <RowGroup label={text.notes(content.notes.length)}>
              {content.notes.map((note) => (
                <Row
                  key={note.key}
                  {...(note.supplier ? { lead: <Monogram name={note.supplier} /> } : {})}
                  {...(note.href ? { href: note.href, renderLink: routerLink } : {})}
                  title={note.title}
                  detail={note.detail}
                  wrap
                  value={<Badge variant="success">{text.noteChip}</Badge>}
                />
              ))}
            </RowGroup>
          )}
          <RowGroup label={text.hypotheses(content.hypotheses.length)}>
            {content.hypotheses.map((hypothesis) => (
              <Row
                key={hypothesis.code}
                href={hypothesis.href}
                renderLink={routerLink}
                title={`${hypothesis.code} · ${hypothesis.claim}`}
                detail={`${hypothesis.detail} · ${text.certainty(text.certainties[hypothesis.certainty])}`}
                wrap
                value={
                  <Badge
                    variant={
                      hypothesis.state === 'bestaetigt'
                        ? 'success'
                        : hypothesis.state === 'gefaehrdet'
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {text.states[hypothesis.state] ?? hypothesis.state}
                  </Badge>
                }
              />
            ))}
          </RowGroup>
          <RowGroup label={text.goals(content.goals.deviations.length + content.goals.others)}>
            {content.goals.deviations.map((goal) => (
              <Row
                key={goal.title}
                title={goal.title}
                detail={goal.detail}
                wrap
                value={<Badge variant="warning">{text.states[goal.state] ?? goal.state}</Badge>}
              />
            ))}
            {content.goals.others > 0 && <Row title={text.othersInPlan(content.goals.others)} />}
          </RowGroup>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          {content.nextVersion && (
            <RowGroup
              label={text.version(content.nextVersion.version, content.nextVersion.changes.length)}
            >
              {content.nextVersion.changes.map((change) => (
                <Row
                  key={`${change.title}-${change.detail}`}
                  title={change.title}
                  detail={change.detail}
                  wrap
                  value={<Badge variant="neutral">{text.draftChip}</Badge>}
                />
              ))}
              <Row href={content.nextVersion.href} renderLink={routerLink} title={text.openDraft} />
            </RowGroup>
          )}
          <RowGroup label={text.recipients}>
            <Row title={content.board ?? text.noBoard} detail={text.recipientsDetail} wrap />
          </RowGroup>
          <RowGroup>
            <Row
              title={text.ruleTitle}
              detail={text.ruleText}
              wrap
              value={<Badge variant="neutral">{text.rule}</Badge>}
            />
          </RowGroup>
        </aside>
      </div>
    </div>
  );
}
