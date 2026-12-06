import {
  type SourcingList,
  type SourcingStep,
  type SourcingView,
  sourcingSteps,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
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
import { Steps } from '@/components/ui/steps';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import {
  sendSourcingInvites,
  sendSourcingNotices,
  sourcingListQueryOptions,
  sourcingOwnerToken,
  sourcingQueryOptions,
} from '@/lib/api';
import { appNow } from '@/lib/clock';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { negotiationMessages } from './negotiation-messages';
import { NegotiationSheet } from './negotiation-sheet';
import { sourcingMessages } from './sourcing-messages';

// VG-01 (K8-d.2), nach Vorlage K8-Vergabe: Seite Vergabe mit Ablauf, Als Nächstes, Angeboten
// gegen heute und gegen Soll, Anfragen je Akte, Shortlist, Hypothese dahinter, „Getrennt je
// Bieter“ und „Nur für euch“. Senden (Anfragen, Zuschläge und Absagen) nur die verantwortliche
// Person mit Token. Bewusst abweichend: Die Frist der Anfragen setzt Reziproq auf 13 Tage; ändern
// lässt sie sich noch nicht. Die Rückfragen je Akte folgen mit der Lieferantenseite (K8-e).

type Text = (typeof sourcingMessages)['de'];

const number = (value: number, locale: Locale, digits = 0) =>
  new Intl.NumberFormat(localeTags[locale], {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
export const millions = (cents: number, locale: Locale) =>
  locale === 'de'
    ? `${number(cents / 100_000_000, locale, 1)} Mio. €`
    : `€${number(cents / 100_000_000, locale, 1)}m`;
/** „−2,1 %“ und „+1,8 %“ mit echtem Minuszeichen */
export const signed = (value: number, locale: Locale) =>
  `${value > 0 ? '+' : value < 0 ? '−' : '±'}${number(Math.abs(value), locale, 1)} %`;
const fullDate = (date: string, locale: Locale) =>
  new Intl.DateTimeFormat(localeTags[locale], {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  }).format(new Date(`${date}T12:00:00.000Z`));

const stepIndex: Record<SourcingView['state'], number> = {
  vorbereiten: 0,
  anfragen: 1,
  angebote: 2,
  verhandeln: 3,
  // Nach der Vergabe sind alle fünf Schritte erledigt
  vergeben: 5,
  abgeschlossen: 5,
};

function stepState(step: SourcingStep, state: SourcingView['state']) {
  const index = sourcingSteps.indexOf(step);
  const current = stepIndex[state];
  return index < current ? 'done' : index === current ? 'current' : 'open';
}

/** Zwei Wochen ab heute, ohne Wochenende am Ende (Vorlage: Anfrage 20.01., Frist 02.02.) */
function defaultDue() {
  const due = new Date(appNow().getTime() + 13 * 86_400_000);
  return due.toISOString().slice(0, 10);
}

function summaryOf(view: SourcingView, text: Text, locale: Locale) {
  const below = view.offers.filter((offer) => offer.vsShouldPercent < 0);
  const above = [...view.offers]
    .filter((offer) => offer.vsShouldPercent > 0)
    .sort((a, b) => b.vsShouldPercent - a.vsShouldPercent)[0];
  return [
    text.summaryCount(view.offers.length),
    ...below.map((offer) =>
      text.summaryBelow(offer.name, offer.reserved ? millions(offer.capacityCents, locale) : null),
    ),
    above ? text.summaryAbove(above.name, number(above.vsShouldPercent, locale, 1)) : null,
  ]
    .filter(Boolean)
    .join(' ');
}

/** „Bestand · Soll-Typ hoch und mittel“ statt der Gründe je Lieferant */
function groupReason(group: string, reasons: string[]) {
  const parts = [...new Set(reasons.map((reason) => reason.replace(/^[^·]*·\s*/, '')))];
  const typed = parts.every((part) => part.startsWith('Soll-Typ '));
  return [
    group,
    typed && parts.length > 1
      ? `Soll-Typ ${parts.map((part) => part.slice('Soll-Typ '.length)).join(' und ')}`
      : parts.join(' · '),
  ].join(' · ');
}

function OfferRows({
  view,
  text,
  locale,
  negotiationHref,
}: {
  view: SourcingView;
  text: Text;
  locale: Locale;
  negotiationHref: (relationshipId: string) => string;
}) {
  const talk = useMessages(negotiationMessages);
  if (view.offers.length === 0) return <Row title={text.noOffers} wrap />;
  return (
    <>
      {view.offers.map((offer) => (
        <Row
          key={offer.relationshipId}
          lead={<Monogram name={offer.name} />}
          title={offer.name}
          detail={text.offerDetail(
            dayMonth(`${offer.receivedOn}T12:00:00.000Z`, locale),
            millions(offer.capacityCents, locale),
            offer.reserved,
            offer.negotiation && offer.negotiation.completed > 0
              ? [
                  ...offer.conditions,
                  talk.offerNegotiation(offer.negotiation.completed, offer.negotiation.max),
                ]
              : offer.conditions,
          )}
          {...(offer.negotiation
            ? { href: negotiationHref(offer.relationshipId), renderLink: routerLink }
            : {})}
          wrap
          value={
            <RowFigures
              items={[
                { value: signed(offer.vsTodayPercent, locale), label: text.vsToday },
                { value: signed(offer.vsShouldPercent, locale), label: text.vsShould },
              ]}
            />
          }
        />
      ))}
    </>
  );
}

export function SourcingPage({
  groupId,
  eventId,
  negotiation,
}: {
  groupId: string;
  eventId: string;
  /** K8-e.2: offenes Blatt „Verhandlung der Agenten“ für diese Beziehung */
  negotiation?: string | undefined;
}) {
  const text = useMessages(sourcingMessages);
  const talk = useMessages(negotiationMessages);
  const navigate = useNavigate();
  const openNegotiation = (relationshipId: string | null) =>
    void navigate({
      to: '/warengruppen/$id/vergaben/$vid',
      params: { id: groupId, vid: eventId },
      search: relationshipId ? { verhandlung: relationshipId } : {},
    });
  const { locale } = useLocale();
  const accessToken = useToken();
  const client = useQueryClient();
  const query = useQuery({
    ...sourcingQueryOptions(accessToken, groupId, eventId),
    enabled: accessToken !== '',
  });
  const [message, setMessage] = useState<string | null>(null);
  const view = query.data;
  useDocumentTitle(view ? text.documentTitle(view.title) : text.loading);
  const due = defaultDue();
  const update = (next: SourcingView) => {
    client.setQueryData(sourcingQueryOptions(accessToken, groupId, eventId).queryKey, next);
    void client.invalidateQueries({ queryKey: ['warengruppen', groupId, 'vergaben'] });
  };
  const send = useMutation({
    mutationFn: async () => {
      const { confirm } = await sourcingOwnerToken(accessToken, groupId, eventId, 'anfragen');
      return sendSourcingInvites(accessToken, groupId, eventId, { token: confirm, dueOn: due });
    },
    onSuccess: update,
    onError: () => setMessage(text.sendFailed),
  });
  const notices = useMutation({
    mutationFn: async () => {
      const { confirm } = await sourcingOwnerToken(accessToken, groupId, eventId, 'mitteilungen');
      return sendSourcingNotices(accessToken, groupId, eventId, { token: confirm });
    },
    onSuccess: update,
    onError: () => setMessage(text.sendFailed),
  });
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.failed} />
        <ErrorState title={text.failed} />
      </div>
    );
  }
  if (!view) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  const asked = view.invites.entries.length;
  const sentAt = view.invites.sentAt;
  // K8-e: eine offene Verhandlung vor allen anderen; ein Rahmen als Entwurf bei der Person der Vergabe
  const talking = view.offers.find(
    (offer) =>
      offer.negotiation && ['laeuft', 'pause', 'wartet'].includes(offer.negotiation.status),
  );
  const framed = view.offers.find((offer) => offer.negotiation?.status === 'entwurf');
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={view.title}
        where={text.where(
          view.group.name,
          millions(view.volumeCents, locale),
          fullDate(view.startsOn, locale),
          view.owner?.name ?? null,
        )}
        back={
          <BackLink
            label={view.group.name}
            href={`/warengruppen/${view.group.id}`}
            renderLink={routerLink}
          />
        }
      />
      <Steps
        variant="inline"
        label={text.stepsLabel}
        doneLabel={text.done}
        items={sourcingSteps.map((step, index) => ({
          key: step,
          title: `${index + 1} · ${text.steps[step]}`,
          state: stepState(step, view.state),
        }))}
      />
      {message && <StatusLine message={message} tone="warning" onHidden={() => setMessage(null)} />}
      {view.canSend ? (
        <NextCard
          kicker={text.nextDraft}
          title={text.sendTitle(asked)}
          text={text.sendText(fullDate(due, locale))}
          action={{ label: text.send, onClick: () => send.mutate(), loading: send.isPending }}
        />
      ) : view.canSendNotices ? (
        <NextCard
          kicker={text.noticesKicker}
          title={text.noticesTitle}
          text={text.noticesText}
          action={{
            label: text.sendNotices,
            onClick: () => notices.mutate(),
            loading: notices.isPending,
          }}
        />
      ) : view.award ? (
        <StatusLine
          message={text.awarded(view.award.option, view.award.by, dayMonth(view.award.at, locale))}
        />
      ) : talking?.negotiation ? (
        <NextCard
          kicker={talk.nextRunningKicker}
          title={talk.nextRunningTitle(
            talking.name,
            talking.negotiation.completed,
            talking.negotiation.max,
          )}
          text={talk.nextRunningText(talking.name)}
          action={{
            label: talk.seeNegotiation,
            onClick: () => openNegotiation(talking.relationshipId),
          }}
          {...(view.folderHref
            ? {
                secondary: routerLink({
                  href: view.folderHref,
                  className: buttonVariants({
                    variant: 'dark',
                    size: 'lg',
                    className: 'w-full shell:w-auto',
                  }),
                  children: talk.prepareAward,
                }),
              }
            : {})}
        />
      ) : framed ? (
        <NextCard
          kicker={talk.nextFrameKicker}
          title={talk.nextFrameTitle(framed.name)}
          text={talk.nextFrameText(framed.name)}
          action={{ label: talk.seeFrame, onClick: () => openNegotiation(framed.relationshipId) }}
        />
      ) : view.folderHref ? (
        <NextCard
          kicker={text.next}
          title={text.readyTitle}
          text={text.readyText}
          action={{ label: text.openFolder, href: view.folderHref }}
        />
      ) : (
        view.invites.state === 'gesendet' &&
        view.invites.dueOn && (
          <StatusLine
            message={`${text.waitTitle(fullDate(view.invites.dueOn, locale))}. ${text.waitText(view.offers.length, asked)}`}
          />
        )
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {view.offers.length > 0 && (
            <SoWhat
              heading={text.summaryHeading}
              sources={text.summarySources(view.offers.length)}
              statement={summaryOf(view, text, locale)}
            />
          )}
          <div className="flex flex-col gap-2">
            <RowGroup label={text.offers}>
              <OfferRows
                view={view}
                text={text}
                locale={locale}
                negotiationHref={(relationshipId) =>
                  `/warengruppen/${groupId}/vergaben/${eventId}?verhandlung=${relationshipId}`
                }
              />
            </RowGroup>
            {view.criteria.length > 0 && (
              <p className="px-1 text-muted-foreground text-sm">
                {text.criteria(
                  view.criteria
                    .map((criterion) => `${criterion.label} ${criterion.weight} %`)
                    .join(', '),
                  view.mandatory.join(', '),
                )}
              </p>
            )}
          </div>
          {view.notices.length > 0 && (
            <RowGroup label={text.notices}>
              {view.notices.map((notice) => (
                <Row
                  key={notice.relationshipId}
                  lead={<Monogram name={notice.name} />}
                  title={`${text.outcomes[notice.kind]} · ${notice.name}`}
                  detail={notice.text}
                  wrap
                  value={
                    <Badge variant={notice.state === 'gesendet' ? 'success' : 'neutral'}>
                      {text.noticeStates[notice.state]}
                    </Badge>
                  }
                />
              ))}
            </RowGroup>
          )}
          <RowGroup label={text.invites}>
            <Row
              title={
                view.invites.state === 'gesendet'
                  ? text.invitesSent(asked)
                  : text.invitesDraft(asked)
              }
              detail={
                view.invites.state === 'gesendet' && sentAt
                  ? text.invitesSentDetail(
                      dayMonth(sentAt, locale),
                      view.invites.sentBy,
                      view.invites.dueOn ? fullDate(view.invites.dueOn, locale) : null,
                    )
                  : text.invitesDraftDetail
              }
              wrap
              value={<Badge variant="shared">{text.withReziproq}</Badge>}
            />
            {view.invites.entries.map((entry) => (
              <Row
                key={entry.id}
                lead={<Monogram name={entry.name} />}
                title={entry.name}
                value={
                  <Badge variant="neutral">
                    {entry.outcome ? text.outcomes[entry.outcome] : text.inviteStates[entry.state]}
                  </Badge>
                }
              />
            ))}
          </RowGroup>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.shortlist}>
            {(['bestand', 'ausbau', 'nicht'] as const).map((group) => {
              const entries = view.shortlist.filter((entry) => entry.group === group);
              if (entries.length === 0) return null;
              return (
                <Row
                  key={group}
                  title={entries.map((entry) => entry.name).join(', ')}
                  detail={groupReason(
                    text.groups[group],
                    entries.map((entry) => entry.reason),
                  )}
                  wrap
                  {...(group === 'nicht'
                    ? { value: <Badge variant="neutral">{text.notAsked}</Badge> }
                    : {})}
                />
              );
            })}
          </RowGroup>
          {view.hypothesis && (
            <RowGroup label={text.hypothesis}>
              <Row
                href={view.hypothesis.href}
                renderLink={routerLink}
                title={`${view.hypothesis.code} · ${view.hypothesis.claim}`}
                detail={text.certainty(text.certainties[view.hypothesis.certainty])}
                wrap
                value={
                  <Badge variant={view.hypothesis.state === 'bestaetigt' ? 'success' : 'neutral'}>
                    {text.hypothesisStates[view.hypothesis.state] ?? view.hypothesis.state}
                  </Badge>
                }
              />
            </RowGroup>
          )}
          <RowGroup>
            <Row
              title={text.separateTitle}
              detail={text.separateText}
              wrap
              value={<Badge variant="neutral">{text.rule}</Badge>}
            />
          </RowGroup>
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            {text.privateText}
          </PrivateNote>
        </aside>
      </div>
      {negotiation && (
        <NegotiationSheet
          groupId={groupId}
          eventId={eventId}
          relationshipId={negotiation}
          onClose={() => openNegotiation(null)}
        />
      )}
    </div>
  );
}

/** Abschnitt „Vergaben“ an der Warengruppe (Vorlage K8-Warengruppe); ohne Vergabe nichts */
export function SourcingSection({ groupId }: { groupId: string }) {
  const text = useMessages(sourcingMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const query = useQuery({
    ...sourcingListQueryOptions(accessToken, groupId),
    enabled: accessToken !== '',
  });
  const events: SourcingList['events'] = query.data?.events ?? [];
  if (events.length === 0) return null;
  const open = events.filter(
    (event) => event.state !== 'vergeben' && event.state !== 'abgeschlossen',
  ).length;
  return (
    <RowGroup label={text.section(open)}>
      {events.map((event) => (
        <Row
          key={event.id}
          href={event.href}
          renderLink={routerLink}
          title={event.title}
          detail={text.sectionDetail(
            millions(event.volumeCents, locale),
            text.sectionStates[event.state],
            event.owner,
          )}
          wrap
          value={<Badge variant="neutral">{text.sectionChips[event.state]}</Badge>}
        />
      ))}
    </RowGroup>
  );
}
