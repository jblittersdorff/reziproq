import type { FeedbackObject, FeedbackOutcome, SurveyDimension } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { BrandMark } from '@/components/ui/brand-mark';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Mirror } from '@/components/ui/mirror';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SectionCard } from '@/components/ui/section-card';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { PdfButton } from '@/features/print/pdf-button';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { shortDate } from '@/features/start/next-action';
import {
  closeSurveyWave,
  feedbackObjectQueryOptions,
  snoozeTopic,
  summarizeFreeTexts,
} from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { feedbackObjectMessages } from './feedback-object-messages';

// AK-01 (K2-f.1, T2-13, T2-I29), nach Vorlage K2-Feedback: Feedback als Objekt der Beziehung.
// Links Als Nächstes (die eigene Antwort fehlt), Zusammengefasst mit dem Spiegel je Frage des Themas
// mit der größten Lücke, Daraus geworden, Freitext nur zusammengefasst; rechts Rücklauf mit Schwelle,
// frühere Wellen, Eingeladene (privat) und die nächste Welle.
//
// Bewusste Abweichungen von der Vorlage: „Alle Themen der Welle“ steht zusätzlich links, weil das
// Inventar das Ergebnis je Thema und Frage verlangt (T2-I29); ein Thema öffnet seinen Spiegel. Die
// Erinnerung an Rheintal („erinnert am 25.11. erneut“) gibt es nicht; der Tag der Aufdeckung ist der
// Tag nach der Frist (So 29.11. statt Mo 30.11.), wie app_survey_reveal ihn rechnet. „Nächste Welle“
// startet bis K2-f.2 den bisherigen Ablauf, statt eine vorbereitete Welle zu zeigen.

type Text = (typeof feedbackObjectMessages)['de'];
type Shown = NonNullable<FeedbackObject['shown']>;
type Current = NonNullable<FeedbackObject['current']>;

/** Adresse der Seite mit gezeigter Welle und gezeigtem Thema */
const pageHref = (relationshipId: string, welle?: string, thema?: string) => {
  const params = new URLSearchParams();
  if (welle) params.set('welle', welle);
  if (thema) params.set('thema', thema);
  const search = params.size > 0 ? `?${params.toString()}` : '';
  return `/beziehungen/${relationshipId}/feedback${search}`;
};

function useNumber() {
  const { locale } = useLocale();
  return (value: number | null) =>
    value === null
      ? '–'
      : new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(value);
}

/** Breite des Balkens auf der Skala 1 bis 5 */
const scalePercent = (value: number | null) =>
  value === null ? null : Math.round((value / 5) * 100);

export function FeedbackObjectPage({
  relationshipId,
  welle,
  thema,
}: {
  relationshipId: string;
  welle?: string | undefined;
  thema?: SurveyDimension | undefined;
}) {
  const text = useMessages(feedbackObjectMessages);
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const query = useQuery({
    ...feedbackObjectQueryOptions(accessToken, relationshipId, {
      ...(welle ? { welle } : {}),
      ...(thema ? { thema } : {}),
    }),
    enabled: accessToken !== '',
  });
  const name = query.data?.relationship.name;
  useDocumentTitle(name ? text.title(name) : text.loading);
  const back = (
    <BackLink
      label={name ?? text.title('')}
      href={`/beziehungen/${relationshipId}`}
      renderLink={routerLink}
    />
  );
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.error} back={back} />
        <ErrorState title={text.error} />
      </div>
    );
  }
  if (!query.data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  return <Feedback data={query.data} back={back} />;
}

function Feedback({ data, back }: { data: FeedbackObject; back: React.ReactNode }) {
  const text = useMessages(feedbackObjectMessages);
  const { locale } = useLocale();
  const { current, shown } = data;
  const name = data.relationship.name;
  const relationshipId = data.relationship.id;
  const where = [
    shown ? text.revealed(text.waveName(shown.kind, shown.createdAt)) : null,
    current
      ? text.running(
          text.waveName(current.kind, current.createdAt),
          shortDate(locale, current.dueDate),
        )
      : null,
  ].filter(Boolean);
  if (!current && !shown && data.earlier.length === 0) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.title(name)} where={text.none} back={back} />
        <EmptyState
          title={text.empty.title(name)}
          description={text.empty.text}
          {...(data.start
            ? {
                action: routerLink({
                  href: data.start,
                  className: buttonVariants(),
                  children: text.nextWave.start,
                }),
              }
            : {})}
        />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={text.title(name)} where={where.join(' · ') || text.none} back={back} />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {current?.mine && <AnswerNext current={current} text={text} />}
          {shown ? (
            <>
              <Result shown={shown} name={name} text={text} />
              <Outcomes shown={shown} name={name} text={text} />
              <FreeText shown={shown} name={name} relationshipId={relationshipId} text={text} />
              <Themes shown={shown} name={name} relationshipId={relationshipId} text={text} />
            </>
          ) : (
            <SectionCard label={text.noResult.title}>
              <p className="text-base text-muted-strong">
                {text.noResult.text(current?.threshold ?? 3)}
              </p>
            </SectionCard>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          {current && (
            <Turnout current={current} name={name} relationshipId={relationshipId} text={text} />
          )}
          {data.earlier.length > 0 && (
            <RowGroup label={text.earlier.heading}>
              {data.earlier.map((wave) => {
                const isShown = wave.id === shown?.id;
                const href =
                  wave.state === 'revealed' && !isShown
                    ? pageHref(relationshipId, wave.id)
                    : undefined;
                return (
                  <Row
                    key={wave.id}
                    {...(href ? { href } : {})}
                    title={text.waveName(wave.kind, wave.createdAt)}
                    detail={
                      wave.state === 'revealed'
                        ? text.earlier.revealed(wave.responses.buyer, wave.responses.supplier)
                        : text.earlier.hidden(wave.responses.buyer, wave.responses.supplier)
                    }
                    {...(isShown
                      ? { value: <Badge variant="shared">{text.earlier.shown}</Badge> }
                      : {})}
                    wrap
                    renderLink={routerLink}
                  />
                );
              })}
            </RowGroup>
          )}
          {data.invited && (
            <PrivateNote
              title={text.invited.title(data.invited.count)}
              chip={text.invited.chip}
              label={text.invited.title(data.invited.count)}
            >
              {text.invited.text(
                data.invited.names,
                data.invited.count - data.invited.names.length,
              )}
            </PrivateNote>
          )}
          {data.start && (
            <RowGroup label={text.nextWave.heading}>
              <Row
                href={data.start}
                title={text.nextWave.start}
                detail={text.nextWave.startDetail}
                wrap
                renderLink={routerLink}
              />
            </RowGroup>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Als Nächstes: die eigene Antwort fehlt; „Morgen erinnern“ stellt das Thema in Heute zurück */
function AnswerNext({ current, text }: { current: Current; text: Text }) {
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const client = useQueryClient();
  const mine = current.mine;
  const snooze = useMutation({
    mutationFn: (id: string) => snoozeTopic(accessToken, id),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['heute'] }),
  });
  if (!mine) return null;
  const missing = current.turnout.buyer.invited - current.turnout.buyer.completed;
  return (
    <NextCard
      kicker={text.next.kicker(text.waveName(current.kind, current.createdAt))}
      title={text.next.title}
      text={text.next.text(missing, current.threshold)}
      action={{ label: text.next.action, href: mine.href }}
      {...(mine.focusId
        ? {
            secondary: snooze.isSuccess ? (
              <span role="status" className="text-base text-on-dark-muted">
                {text.next.snoozed}
              </span>
            ) : (
              <Button
                variant="dark"
                size="lg"
                className="w-full shell:w-auto"
                loading={snooze.isPending}
                onClick={() => mine.focusId && snooze.mutate(mine.focusId)}
              >
                {text.next.snooze}
              </Button>
            ),
          }
        : {})}
      renderLink={routerLink}
    />
  );
}

/** Zusammengefasst von Reziproq: Aussage zum gezeigten Thema und Spiegel je Frage */
function Result({ shown, name, text }: { shown: Shown; name: string; text: Text }) {
  const { locale } = useLocale();
  const number = useNumber();
  const top = shown.dimensions.find((entry) => entry.dimension === shown.dimension);
  const widest = shown.questions[0];
  const label = (entry: { labelDe: string; labelEn: string }) =>
    locale === 'de' ? entry.labelDe : entry.labelEn;
  const statement =
    top && top.delta !== null && shown.dimension
      ? [
          text.summary.statement(
            name,
            shown.dimension,
            number(top.buyer),
            number(top.supplier),
            top.delta,
          ),
          widest && widest.delta !== null && Math.abs(widest.delta) >= 0.2
            ? text.summary.widest(
                label(widest),
                number(widest.buyer),
                name,
                number(widest.supplier),
              )
            : null,
        ]
          .filter(Boolean)
          .join(' ')
      : text.summary.noGap;
  return (
    <SoWhat
      heading={text.summary.heading}
      sources={[
        text.waveName(shown.kind, shown.createdAt),
        text.summary.responses(shown.responses.buyer, shown.responses.supplier),
      ]}
      statement={statement}
      source={text.summary.scale(name)}
      action={
        <PdfButton path={shown.pdf} fileName="Feedback-Ergebnis.pdf" label={text.summary.pdf} />
      }
    >
      <div className="flex flex-col gap-4 pt-1">
        {shown.questions.map((question) => (
          <div key={question.key} className="flex flex-col gap-1.5">
            <p className="text-base text-ink">{label(question)}</p>
            <Mirror
              label={text.summary.mirror(
                label(question),
                number(question.buyer),
                name,
                number(question.supplier),
              )}
              own={{
                percent: scalePercent(question.buyer),
                value: number(question.buyer),
                text: text.summary.own,
              }}
              counterpart={{
                percent: scalePercent(question.supplier),
                value: number(question.supplier),
                text: name,
              }}
            />
          </div>
        ))}
      </div>
    </SoWhat>
  );
}

function outcomeTone(outcome: FeedbackOutcome): 'success' | 'warning' | 'neutral' | 'danger' {
  if (outcome.kind === 'topic') return outcome.status === 'parked' ? 'neutral' : 'success';
  if (outcome.status === 'kept' || outcome.status === 'done') return 'success';
  if (outcome.status === 'missed') return 'danger';
  return 'neutral';
}

/** Daraus geworden: Geteiltes in Mint, Eigenes nur für die eigene Seite (privat) */
function Outcomes({ shown, name, text }: { shown: Shown; name: string; text: Text }) {
  const { locale } = useLocale();
  const row = (outcome: FeedbackOutcome) => {
    const title =
      outcome.kind === 'topic'
        ? text.outcomes.topic(outcome.title)
        : outcome.kind === 'task'
          ? text.outcomes.task(outcome.title)
          : text.outcomes.commitment(outcome.title);
    const side =
      outcome.visibility === 'internal'
        ? text.outcomes.onlyYou
        : outcome.side === 'buyer'
          ? text.outcomes.ownSide
          : name;
    const detail =
      outcome.kind === 'topic'
        ? text.outcomes.topicBy(outcome.side === 'buyer' ? text.outcomes.you : name)
        : [
            side,
            outcome.ownerName,
            outcome.dueDate ? text.outcomes.due(shortDate(locale, outcome.dueDate)) : null,
          ]
            .filter(Boolean)
            .join(' · ');
    return (
      <Row
        key={outcome.id}
        {...(outcome.href ? { href: outcome.href } : {})}
        lead={
          <Monogram
            name={outcome.ownerName}
            size="sm"
            tone={outcome.side === 'buyer' ? 'ink' : 'petrol'}
          />
        }
        title={title}
        detail={detail}
        value={
          <Badge variant={outcomeTone(outcome)}>
            {text.outcomes.statuses[outcome.status] ?? outcome.status}
          </Badge>
        }
        wrap
        renderLink={routerLink}
      />
    );
  };
  const shared = shown.outcomes.filter((entry) => entry.visibility === 'shared');
  const own = shown.outcomes.filter((entry) => entry.visibility === 'internal');
  const dimension = shown.dimension ? text.dimensions[shown.dimension] : '';
  return (
    <>
      <RowGroup label={text.outcomes.heading} tone="shared">
        {shared.length === 0 && own.length === 0 && <Row title={text.outcomes.empty} wrap />}
        {shared.map(row)}
        {/* Bis Reziproq Zusagen aus einer Lücke selbst entwirft (E-K2-37), der bisherige Weg */}
        {shown.newCommitment && (
          <Row
            href={shown.newCommitment}
            title={text.outcomes.create}
            detail={text.outcomes.createDetail(dimension)}
            wrap
            renderLink={routerLink}
          />
        )}
      </RowGroup>
      {own.length > 0 && (
        <PrivateNote title={text.outcomes.onlyYou} chip={text.invited.chip}>
          <RowGroup>{own.map(row)}</RowGroup>
        </PrivateNote>
      )}
    </>
  );
}

/** Freitext des Gegenübers: nur zusammengefasst, nie wörtlich (T2-13, PUL-08) */
function FreeText({
  shown,
  name,
  relationshipId,
  text,
}: {
  shown: Shown;
  name: string;
  relationshipId: string;
  text: Text;
}) {
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const client = useQueryClient();
  const summarize = useMutation({
    mutationFn: () => summarizeFreeTexts(accessToken, 'buyer', relationshipId, shown.id),
    onSuccess: () =>
      void client.invalidateQueries({ queryKey: ['beziehungen', relationshipId, 'feedback'] }),
  });
  const { freeText } = shown;
  const by = (
    <p className="flex items-center gap-2 px-1 font-semibold text-petrol-dark text-sm">
      <BrandMark />
      {text.freeText.by}
    </p>
  );
  return (
    <div className="flex flex-col gap-2">
      <RowGroup label={text.freeText.heading(name)} intro={freeText.themes.length > 0 ? by : null}>
        {freeText.themes.length > 0 ? (
          freeText.themes.map((theme) => (
            <Row
              key={theme.text}
              lead={
                <Badge
                  variant={
                    theme.tone === 'good'
                      ? 'success'
                      : theme.tone === 'issue'
                        ? 'warning'
                        : 'neutral'
                  }
                  className="w-19.5 justify-center"
                >
                  {text.freeText.tones[theme.tone ?? 'none']}
                </Badge>
              }
              title={theme.text}
              wrap
            />
          ))
        ) : freeText.withText === 0 ? (
          <Row title={text.freeText.none(name)} wrap />
        ) : freeText.draft ? (
          <Row
            href={freeText.draft}
            title={text.freeText.draft}
            detail={text.freeText.draftDetail}
            value={<Badge variant="shared">{text.freeText.by}</Badge>}
            wrap
            renderLink={routerLink}
          />
        ) : freeText.canSummarize ? (
          <Row
            title={text.freeText.notYet}
            detail={text.freeText.summarizeDetail}
            control={
              <Button
                variant="secondary"
                loading={summarize.isPending}
                onClick={() => summarize.mutate()}
              >
                {text.freeText.summarize}
              </Button>
            }
          />
        ) : (
          <Row title={text.freeText.notYet} wrap />
        )}
      </RowGroup>
      {summarize.isError && <StatusLine message={text.freeText.summarizeFailed} tone="warning" />}
      {freeText.withText > 0 && (
        <p className="px-1 text-muted-foreground text-sm">
          {text.freeText.foot(freeText.withText, shown.responses.supplier)}
        </p>
      )}
    </div>
  );
}

/** Alle Themen der Welle nach der Lücke; ein Thema zeigt seine Fragen im Spiegel (T2-I29) */
function Themes({
  shown,
  name,
  relationshipId,
  text,
}: {
  shown: Shown;
  name: string;
  relationshipId: string;
  text: Text;
}) {
  const number = useNumber();
  return (
    <RowGroup label={text.themes.heading}>
      {shown.dimensions.map((entry) => {
        const isShown = entry.dimension === shown.dimension;
        const gap = entry.delta === null ? null : Math.abs(entry.delta);
        return (
          <Row
            key={entry.dimension}
            {...(isShown ? {} : { href: pageHref(relationshipId, shown.id, entry.dimension) })}
            title={text.dimensions[entry.dimension]}
            detail={text.themes.detail(number(entry.buyer), name, number(entry.supplier))}
            value={
              isShown ? (
                <Badge variant="shared">{text.themes.shown}</Badge>
              ) : gap === null ? undefined : (
                <Badge variant={gap >= 0.5 ? 'warning' : 'neutral'}>
                  {text.themes.gap(number(gap))}
                </Badge>
              )
            }
            wrap
            renderLink={routerLink}
          />
        );
      })}
    </RowGroup>
  );
}

/** Rücklauf der laufenden Welle mit Schwelle; SRO oder Admin laden ein, ändern die Frist, schließen */
function Turnout({
  current,
  name,
  relationshipId,
  text,
}: {
  current: Current;
  name: string;
  relationshipId: string;
  text: Text;
}) {
  const { locale } = useLocale();
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const client = useQueryClient();
  const [failed, setFailed] = useState(false);
  const close = useMutation({
    mutationFn: () => closeSurveyWave(accessToken, 'buyer', relationshipId, current.id),
    onMutate: () => setFailed(false),
    onError: () => setFailed(true),
    onSuccess: () =>
      void client.invalidateQueries({ queryKey: ['beziehungen', relationshipId, 'feedback'] }),
  });
  const { buyer, supplier } = current.turnout;
  const share = (side: { invited: number; completed: number }) =>
    side.invited > 0 ? Math.round((side.completed / side.invited) * 100) : 0;
  const own = text.turnout.of(buyer.completed, buyer.invited);
  const theirs = text.turnout.of(supplier.completed, supplier.invited);
  const { manage } = current;
  return (
    <SectionCard label={text.turnout.heading(text.waveName(current.kind, current.createdAt))}>
      <Mirror
        label={text.turnout.label(own, name, theirs)}
        own={{ percent: share(buyer), value: own, text: text.turnout.own }}
        counterpart={{ percent: share(supplier), value: theirs, text: name }}
      />
      <p className="text-base text-muted-strong leading-relaxed">
        {text.turnout.text(current.threshold, shortDate(locale, current.revealOn))}
      </p>
      {(manage.invite || manage.extend || manage.canClose) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {manage.invite &&
            routerLink({
              href: manage.invite,
              className: buttonVariants({ variant: 'secondary' }),
              children: text.turnout.invite,
            })}
          {manage.extend &&
            routerLink({
              href: manage.extend,
              className: buttonVariants({ variant: 'secondary' }),
              children: text.turnout.extend,
            })}
          {manage.canClose && (
            <ConfirmButton
              variant="default"
              question={text.turnout.closeQuestion}
              confirmLabel={text.turnout.closeConfirm}
              cancelLabel={text.turnout.cancel}
              onConfirm={() => close.mutate()}
            >
              {text.turnout.close}
            </ConfirmButton>
          )}
        </div>
      )}
      {failed && <StatusLine message={text.turnout.closeFailed} tone="warning" />}
    </SectionCard>
  );
}
