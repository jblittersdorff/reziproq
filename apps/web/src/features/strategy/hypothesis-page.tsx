import {
  type AssumptionView,
  assumptionObservationSchema,
  type HypothesisView,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateCircle } from '@/components/ui/date-circle';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { decideCertainty, hypothesisQueryOptions } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { hypothesisMessages } from './hypothesis-messages';
import { effectText, type HypothesisText, stateTone } from './steering-section';

// WT-01 (K8-a.3), nach Vorlage K8-Hypothese: Behauptung, Wirkung, „kippt, wenn“; Annahmen mit Stand,
// Quelle und Frist; Verlauf der Sicherheit; was daran hängt; woher Reziproq es weiß; „Nur für euch“.
// Bewusst abweichend: „Als Nächstes“ erscheint nur für den Vorschlag zum Anheben bei der
// verantwortlichen Person (T8-WT1); die Mappe „Anteile anpassen“ und „Szenarien rechnen“ kommen mit
// K8-c.

const evidenceSchema = z.object({
  source: z.string(),
  reason: z.string(),
  observed: assumptionObservationSchema.nullable(),
  mail: z.object({ subject: z.string(), from: z.string(), sentOn: z.string() }).optional(),
});

const germanDay = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** „Mo 18.01., 06:00“ */
function when(iso: string, locale: Locale) {
  const date = new Date(iso);
  const weekday = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    timeZone: 'Europe/Berlin',
  })
    .format(date)
    .replace('.', '');
  const time = new Intl.DateTimeFormat(localeTags[locale], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(date);
  return `${weekday} ${dayMonth(iso, locale)}, ${time}`;
}

function evidenceOf(entry: AssumptionView) {
  return evidenceSchema.safeParse(entry.evidence).data ?? null;
}

/** Was Reziproq zur Annahme gesehen hat, in einer Zeile */
function observedText(entry: AssumptionView, text: HypothesisText, locale: Locale) {
  const evidence = evidenceOf(entry);
  const observed = evidence?.observed;
  const parts: string[] = [];
  if (evidence?.mail) {
    parts.push(text.mailFrom(evidence.mail.from, germanDay(evidence.mail.sentOn)));
  }
  if (observed?.kind === 'termin') parts.push(`${observed.title} ${germanDay(observed.on)}`);
  if (observed?.kind === 'kennzahl') {
    parts.push(
      `${new Intl.NumberFormat(localeTags[locale]).format(observed.value)}${entry.rule.unit ? ` ${entry.rule.unit}` : ''}${observed.count ? ` · ${observed.count}` : ''}`,
    );
  }
  if (observed?.kind === 'zusage') parts.push(observed.title);
  parts.push(entry.rule.label);
  parts.push(text.due(germanDay(entry.dueOn)));
  if (entry.checkedAt && entry.state === 'verletzt') {
    parts.push(text.detected(when(entry.checkedAt, locale)));
  }
  if (!entry.checkedAt) parts.push(text.notChecked);
  return parts.join(' · ');
}

function Proposal({
  view,
  groupId,
  text,
}: {
  view: HypothesisView;
  groupId: string;
  text: HypothesisText;
}) {
  const accessToken = useToken();
  const client = useQueryClient();
  const [status, setStatus] = useState<string | null>(null);
  const decide = useMutation({
    mutationFn: (decision: 'bestaetigen' | 'verwerfen') =>
      decideCertainty(accessToken, groupId, view.code, {
        changeId: view.proposal?.id ?? '',
        decision,
      }),
    onSuccess: (next, decision) => {
      client.setQueryData(['warengruppen', groupId, 'hypothesen', view.code], next);
      void client.invalidateQueries({ queryKey: ['warengruppen', groupId, 'steuerung'] });
      setStatus(decision === 'bestaetigen' ? text.confirmed : text.rejected);
    },
    onError: () => setStatus(text.decideFailed),
  });
  const proposal = view.proposal;
  if (status) return <StatusLine message={status} onHidden={() => setStatus(null)} />;
  if (!proposal || !view.canConfirm) return null;
  return (
    <NextCard
      kicker={text.proposalEyebrow}
      title={text.proposalTitle(
        text.certainties[proposal.from ?? view.certainty],
        text.certainties[proposal.to],
      )}
      text={text.proposalText}
      action={{
        label: text.confirm,
        onClick: () => decide.mutate('bestaetigen'),
        loading: decide.isPending,
      }}
      secondary={
        <Button
          variant="dark"
          size="lg"
          className="w-full shell:w-auto"
          disabled={decide.isPending}
          onClick={() => decide.mutate('verwerfen')}
        >
          {text.reject}
        </Button>
      }
    />
  );
}

export function HypothesisPage({ groupId, code }: { groupId: string; code: string }) {
  const text = useMessages(hypothesisMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const query = useQuery({
    ...hypothesisQueryOptions(accessToken, groupId, code),
    enabled: accessToken !== '',
  });
  const view = query.data;
  useDocumentTitle(view?.claim ?? text.loading);
  const back = (
    <BackLink
      label={view ? text.back(view.group.name) : text.loading}
      href={`/warengruppen/${groupId}`}
      renderLink={routerLink}
    />
  );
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
  const violated = view.assumptions.filter((entry) => entry.state === 'verletzt').length;
  const last = view.history[0] ?? null;
  const euro = view.effects.some((effect) => !('text' in effect));
  const sources = view.assumptions.flatMap((entry) => {
    const evidence = evidenceOf(entry);
    if (!evidence?.observed && !evidence?.mail) return [];
    return [
      {
        key: entry.id,
        title: evidence.mail
          ? text.mailFrom(evidence.mail.from, germanDay(evidence.mail.sentOn))
          : evidence.source,
        detail: evidence.mail ? evidence.mail.subject : observedText(entry, text, locale),
      },
    ];
  });
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={view.claim}
        where={text.where(
          view.code,
          view.group.name,
          view.version.year,
          view.version.version,
          view.owner?.name ?? null,
        )}
        back={back}
      />
      <Proposal view={view} groupId={groupId} text={text} />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          <SoWhat
            heading={text.summaryHeading}
            statement={text.summary(
              violated,
              view.assumptions.length,
              last?.from ? text.certainties[last.from] : null,
              text.certainties[view.certainty],
            )}
          >
            <RowGroup>
              <Row
                lead={<Badge variant="neutral">{text.claimLabel}</Badge>}
                title={view.claim}
                wrap
              />
              <Row
                lead={<Badge variant="shared">{text.effectLabel}</Badge>}
                title={[
                  ...view.effects.map((effect) => effectText(effect, text, locale)),
                  ...(euro ? [] : [text.noEbit]),
                ].join(' · ')}
                wrap
              />
              {view.breaksIf && (
                <Row
                  lead={<Badge variant="warning">{text.breaksLabel}</Badge>}
                  title={view.breaksIf}
                  wrap
                />
              )}
            </RowGroup>
          </SoWhat>
          <RowGroup label={text.assumptions}>
            {view.assumptions.map((entry) => (
              <Row
                key={entry.id}
                title={text.assumptionTitle(entry.code, entry.text)}
                detail={observedText(entry, text, locale)}
                wrap
                value={
                  <Badge variant={stateTone(entry.state)}>
                    {text.assumptionStates[entry.state]}
                  </Badge>
                }
              />
            ))}
          </RowGroup>
          <RowGroup label={text.history}>
            {view.history.map((change) => (
              <Row
                key={change.id}
                lead={<DateCircle date={change.at} locale={localeTags[locale]} />}
                title={text.change(
                  change.from ? text.certainties[change.from] : null,
                  text.certainties[change.to],
                )}
                detail={[
                  when(change.at, locale),
                  text.reasons[change.reason] ?? change.reason,
                  change.confirmedBy ? text.confirmedBy(change.confirmedBy) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                wrap
              />
            ))}
          </RowGroup>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.linked}>
            {view.goals.map((goal) => (
              <Row
                key={goal.itemId}
                title={text.goalPrefix(goal.title)}
                wrap
                {...(goal.state
                  ? {
                      value: (
                        <Badge variant={stateTone(goal.state)}>{text.goalStates[goal.state]}</Badge>
                      ),
                    }
                  : {})}
              />
            ))}
            {view.items.map((item) => (
              <Row
                key={item.id}
                title={[text.itemKinds[item.kind] ?? item.kind, item.code]
                  .filter(Boolean)
                  .join(' ')}
                detail={item.title}
                wrap
              />
            ))}
          </RowGroup>
          {sources.length > 0 && (
            <RowGroup label={text.sources}>
              {sources.map((source) => (
                <Row key={source.key} title={source.title} detail={source.detail} wrap />
              ))}
            </RowGroup>
          )}
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            {text.privateText}
          </PrivateNote>
        </aside>
      </div>
    </div>
  );
}
