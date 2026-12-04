import { type AkteCounterpart, type AkteCounterpartItem, meetingHref } from '@reziproq/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Monogram } from '@/components/ui/monogram';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat, type SoWhatPoint } from '@/components/ui/so-what';
import { invitationMessages } from '@/features/invitations/invitation-messages';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { NextActionCard } from '@/features/start/next-action';
import {
  akteCounterpartQueryOptions,
  invitationsQueryOptions,
  nextActionQueryOptions,
  prepareInvitation,
  teamQueryOptions,
} from '@/lib/api';
import { appNow } from '@/lib/clock';
import { useFormat } from '@/lib/format';
import { useLocale, useMessages, useT } from '@/lib/i18n';
import { excerpt, invitationSummary, kindCounts, waitingItems } from './akte-counterpart';
import { akteCounterpartMessages } from './akte-counterpart-messages';
import { sheetHref } from './akte-sheet';
import { dayMonth, measureText, monthOf, oldPage } from './akte-view';

type Text = (typeof akteCounterpartMessages)['de'];

/**
 * Sicht Von <Gegenüber> (AK-01, K2-c.4, Vorlage K2-Akte-Geteilt): was das Gegenüber aktiv geteilt
 * hat (E-K0-31) als weiße Gruppe mit Petrol-Kante, dazu Das Wichtigste aus belegten Zahlen. Rechts,
 * was das Gegenüber von euch sieht und nie sieht, seine Pflichten aus den Spielregeln und wer von
 * ihm in Reziproq ist.
 */
export function CounterpartView({
  relationshipId,
  name,
}: {
  relationshipId: string;
  name: string;
}) {
  const text = useMessages(akteCounterpartMessages);
  const accessToken = useToken();
  const enabled = accessToken !== '';
  const next = useQuery({ ...nextActionQueryOptions(accessToken, relationshipId), enabled });
  const query = useQuery({ ...akteCounterpartQueryOptions(accessToken, relationshipId), enabled });
  return (
    // Vorlage K2-Akte-Geteilt: Arbeit links, Kontext rechts in einer schmalen Spalte (wie Gemeinsam)
    <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-5.5">
        <NextActionCard next={next.data?.next} />
        {query.data && <Summary data={query.data} relationshipId={relationshipId} name={name} />}
        <Items query={query} relationshipId={relationshipId} name={name} text={text} />
      </div>
      <aside className="flex min-w-0 flex-col gap-5.5">
        <RowGroup tone="shared" label={text.sees.label(name)}>
          <Row
            href={`/beziehungen/${relationshipId}`}
            title={text.sees.title}
            detail={text.sees.detail}
            wrap
            renderLink={routerLink}
          />
        </RowGroup>
        <PrivateNote
          label={text.never.title(name)}
          title={text.never.title(name)}
          chip={text.never.chip}
        >
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {text.never.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </PrivateNote>
        <Duties
          obligations={query.data?.obligations}
          failed={query.isError}
          relationshipId={relationshipId}
          name={name}
          text={text}
        />
        <People relationshipId={relationshipId} name={name} text={text} />
      </aside>
    </div>
  );
}

/** Das Wichtigste: Arten des Geteilten, was davon wartet, Zahl der Pflichten (G-6) */
function Summary({
  data,
  relationshipId,
  name,
}: {
  data: AkteCounterpart;
  relationshipId: string;
  name: string;
}) {
  const text = useMessages(akteCounterpartMessages);
  const summary = text.summary;
  const { locale } = useLocale();
  const counts = kindCounts(data.items);
  const waiting = waitingItems(data.items);
  const latest = data.items[0];
  const statement = [
    latest
      ? summary.shared(
          name,
          counts.map((entry) => summary.kinds[entry.kind](entry.count)),
          dayMonth(latest.at, locale),
        )
      : summary.nothing(name),
    waiting.length > 0 ? summary.waiting(waiting.length) : null,
    data.obligations && data.obligations.items.length > 0
      ? summary.duties(name, data.obligations.items.length, data.obligations.typeName)
      : null,
  ]
    .filter(Boolean)
    .join(' ');
  const points: SoWhatPoint[] = waiting.slice(0, 3).map((item) => {
    const href = hrefOf(item, relationshipId);
    return {
      key: item.id,
      status: item.kind === 'topic' ? summary.proposed : summary.awaiting,
      tone: 'warning',
      text:
        item.kind === 'kpi_value'
          ? text.items.waitingKpi(
              text.items.kpi(
                item.name,
                monthOf(item.period, locale),
                measureText(item.value, item.unit, locale),
              ),
            )
          : item.kind === 'topic'
            ? text.items.waitingTopic(item.title)
            : '',
      ...(href ? { href } : {}),
    };
  });
  return (
    <section aria-label={summary.label}>
      <SoWhat
        heading={summary.heading}
        statement={statement}
        sources={[summary.sources.shared, data.obligations ? summary.sources.rules : null].filter(
          (source): source is string => source !== null,
        )}
        points={points}
        renderLink={routerLink}
      />
    </section>
  );
}

/** Ziel einer Zeile: bis zu ihren Paketen die bisherigen Seiten (E-K2-12) */
function hrefOf(item: AkteCounterpartItem, relationshipId: string): string | undefined {
  switch (item.kind) {
    case 'kpi_value':
      return sheetHref(relationshipId, `kennzahlen/${item.kpiId}`, 'geteilt');
    case 'topic':
    case 'business_update':
      return oldPage(relationshipId, '/plan/themen');
    case 'signature':
      return oldPage(relationshipId, '/plan/scorecard');
    // K5-e.1: die Spanne steht am Deal, zu dem sie geteilt wurde
    case 'cost_range':
      return item.dealId ? `/beziehungen/${relationshipId}/deals/${item.dealId}` : undefined;
    case 'comment':
      return item.objectType === 'meeting'
        ? meetingHref(item.objectId)
        : item.objectType === 'commitment'
          ? oldPage(relationshipId, `/umsetzung/massnahmen/${item.objectId}`)
          : item.objectType === 'rule_set'
            ? sheetHref(relationshipId, 'spielregeln', 'geteilt')
            : undefined;
  }
}

/** Von <Gegenüber> geteilt: neueste zuerst, weiß mit Petrol-Kante (Designsprache) */
function Items({
  query,
  relationshipId,
  name,
  text,
}: {
  query: { data?: AkteCounterpart | undefined; isError: boolean };
  relationshipId: string;
  name: string;
  text: Text;
}) {
  const { locale } = useLocale();
  const items = query.data?.items ?? [];
  const title = (item: AkteCounterpartItem): string => {
    switch (item.kind) {
      case 'kpi_value':
        return text.items.kpi(
          item.name,
          monthOf(item.period, locale),
          measureText(item.value, item.unit, locale),
        );
      case 'topic':
        return text.items.topic(item.title);
      case 'comment':
        return item.context
          ? text.items.comment(item.context)
          : text.items.commentOn[item.objectType];
      case 'signature':
        return text.items.signature(item.planYear);
      case 'business_update':
        return text.items.update(item.planYear);
      case 'cost_range':
        return text.items.costRange(
          String(Math.round(item.lowCents / 100_000)),
          String(Math.round(item.highCents / 100_000)),
        );
    }
  };
  const chip = (item: AkteCounterpartItem) =>
    item.kind === 'kpi_value' && item.awaitingOwn ? (
      <Badge variant="warning">{text.items.chips.awaiting}</Badge>
    ) : item.kind === 'topic' ? (
      <Badge variant={item.status === 'merged' ? 'success' : 'neutral'}>
        {text.items.chips[item.status]}
      </Badge>
    ) : undefined;
  return (
    <div className="flex flex-col gap-2">
      <RowGroup id="geteilt" tone="counterpart" label={text.items.label(name, items.length)}>
        {query.isError ? (
          <Row title={text.failed} />
        ) : !query.data ? (
          <Row title={text.loading} />
        ) : items.length === 0 ? (
          <Row title={text.items.empty} detail={text.items.emptyText(name)} wrap />
        ) : (
          items.map((item) => {
            const href = hrefOf(item, relationshipId);
            const detail = [
              text.items.detail(item.personName, dayMonth(item.at, locale, appNow())),
              item.kind === 'comment'
                ? `„${excerpt(item.body)}“`
                : item.kind === 'business_update'
                  ? excerpt(item.text)
                  : null,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <Row
                key={item.id}
                {...(href ? { href } : {})}
                lead={<Monogram name={item.personName ?? name} tone="petrol" />}
                title={title(item)}
                detail={detail}
                value={chip(item)}
                wrap
                renderLink={routerLink}
              />
            );
          })
        )}
      </RowGroup>
      {query.data && (
        <p className="px-1 text-muted-foreground text-sm">{text.items.footnote(name)}</p>
      )}
    </div>
  );
}

/** Pflichten des Lieferanten aus der zuletzt geteilten Fassung der Spielregeln (PLB-01, SEG-10) */
function Duties({
  obligations,
  failed,
  relationshipId,
  name,
  text,
}: {
  obligations: AkteCounterpart['obligations'] | undefined;
  failed: boolean;
  relationshipId: string;
  name: string;
  text: Text;
}) {
  const t = useT();
  const format = useFormat();
  const { locale } = useLocale();
  const href = sheetHref(relationshipId, 'spielregeln', 'geteilt');
  return (
    <RowGroup id="pflichten" label={text.duties.label(name)}>
      {failed ? (
        <Row title={text.failed} />
      ) : obligations === undefined ? (
        <Row title={text.loading} />
      ) : obligations === null ? (
        <Row
          href={href}
          title={text.duties.none}
          detail={text.duties.noneText(name)}
          wrap
          renderLink={routerLink}
        />
      ) : (
        <>
          {obligations.items.map((item) => (
            <Row
              key={item.id}
              title={item.title[locale]}
              detail={item.cadence ? t.touchpoints.cadences[item.cadence] : text.duties.ongoing}
              wrap
            />
          ))}
          <Row
            href={href}
            title={text.duties.rules(obligations.typeName)}
            detail={text.duties.version(obligations.version, format.date(obligations.sharedAt))}
            wrap
            renderLink={routerLink}
          />
        </>
      )}
    </RowGroup>
  );
}

/** <Gegenüber> in Reziproq: geteilte Mitglieder, Einladungen, Ansprechpartner ohne Einladung */
function People({
  relationshipId,
  name,
  text,
}: {
  relationshipId: string;
  name: string;
  text: Text;
}) {
  return (
    <RowGroup id="team" label={text.people.label(name)}>
      <CounterpartPeopleRows relationshipId={relationshipId} name={name} />
    </RowGroup>
  );
}

/**
 * Zeilen „<Gegenüber> in Reziproq“ aus Team und Einladungen, auch im Blatt Profil (K2-c.5): geteilte
 * Mitglieder „aktiv“, offene und abgelaufene Einladungen (mit „Reziproq erinnert heute“ am Tag vor dem
 * Ablauf, E-K2-50), bereitliegende Einladungen und Ansprechpartner ohne Einladung. In der Akte stehen
 * diese als eine Zeile mit dem Entwurf (Vorlage K2-Akte-Geteilt); im Profil-Blatt (`detailed`) je
 * Person, mit „Einladen“ oder dem Entwurf (Vorlage K2-Profil, E-K2-47).
 */
export function CounterpartPeopleRows({
  relationshipId,
  name,
  detailed = false,
}: {
  relationshipId: string;
  name: string;
  detailed?: boolean;
}) {
  const t = useT();
  const base = useMessages(akteCounterpartMessages);
  const text = useMessages(invitationMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const enabled = accessToken !== '';
  const navigate = useNavigate();
  const team = useQuery({ ...teamQueryOptions(accessToken, relationshipId), enabled });
  const invitations = useQuery({
    ...invitationsQueryOptions(accessToken, relationshipId),
    enabled,
  });
  const [failed, setFailed] = useState(false);
  const prepare = useMutation({
    mutationFn: (contactId: string) => prepareInvitation(accessToken, relationshipId, contactId),
    onSuccess: ({ draftId }) =>
      void navigate({ to: '/kurz-pruefen', search: { entwurf: draftId } }),
    onError: () => setFailed(true),
  });
  const profile = sheetHref(relationshipId, 'profil', 'gemeinsam', 'team');
  const members = team.data?.counterpart ?? [];
  const list = invitations.data;
  const open = (list?.invitations ?? []).filter(
    (entry) => entry.status === 'open' || entry.status === 'expired',
  );
  const ready = list?.ready ?? [];
  const date = (iso: string) => dayMonth(iso, locale);
  const key = (value: string) => value.trim().toLocaleLowerCase('de');
  const inTeam = new Set(members.map((member) => key(member.name)));
  const contacts = (list?.suggestions ?? []).filter(
    (entry) => !inTeam.has(key(entry.name)) && entry.draft?.state !== 'ready',
  );
  const summary = invitationSummary(list?.suggestions ?? [], members);
  const loaded = team.data !== undefined || team.isError;
  if (!loaded) return <Row title={base.loading} />;
  if (team.isError) return <Row title={base.failed} />;
  if (members.length === 0 && open.length === 0 && ready.length === 0 && contacts.length === 0) {
    return (
      <Row
        {...(detailed ? {} : { href: profile })}
        title={text.none(name)}
        detail={text.noneText}
        wrap
        renderLink={routerLink}
      />
    );
  }
  const link = detailed ? {} : { href: profile, renderLink: routerLink };
  return (
    <>
      {members.map((member) => (
        <Row
          key={member.name}
          lead={<Monogram name={member.name} tone="petrol" />}
          title={member.name}
          detail={text.roleAt(t.team.supplierRoles[member.teamRole] ?? member.teamRole, name)}
          value={<Badge variant="success">{text.active}</Badge>}
          wrap
        />
      ))}
      {open.map((entry) => (
        <Row
          key={entry.id}
          {...link}
          lead={<Monogram name={entry.name ?? entry.email} tone="petrol" />}
          title={entry.name ?? entry.email}
          detail={
            entry.status === 'open'
              ? [text.expires(date(entry.expiresAt)), entry.remindsToday ? text.remindsToday : null]
                  .filter(Boolean)
                  .join(' · ')
              : text.expiredOn(date(entry.expiresAt))
          }
          value={
            <Badge variant={entry.status === 'open' ? 'warning' : 'neutral'}>
              {entry.status === 'open' ? text.invited : text.expired}
            </Badge>
          }
          wrap
        />
      ))}
      {ready.map((entry) => (
        <Row
          key={entry.draftId}
          {...link}
          lead={<Monogram name={entry.name} tone="petrol" />}
          title={entry.name}
          detail={text.readyRow(text.roles[entry.teamRole])}
          value={<Badge variant="shared">{text.ready}</Badge>}
          wrap
        />
      ))}
      {detailed ? (
        contacts.map((contact) =>
          contact.draft ? (
            <Row
              key={contact.id}
              {...(contact.draft.review
                ? { href: contact.draft.review, renderLink: routerLink }
                : {})}
              lead={<Monogram name={contact.name} tone="petrol" />}
              title={text.inviteTitle(contact.name)}
              detail={`${text.draftBy(contact.draft.owner)} · ${text.seesAfter}`}
              value={<Badge variant="shared">{text.draft}</Badge>}
              wrap
            />
          ) : (
            <Row
              key={contact.id}
              lead={<Monogram name={contact.name} tone="petrol" />}
              title={contact.name}
              detail={[contact.function, text.notInvited].filter(Boolean).join(' · ')}
              {...(list?.canInvite
                ? {
                    control: (
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={text.inviteLabel(contact.name)}
                        loading={prepare.isPending && prepare.variables === contact.id}
                        onClick={() => {
                          setFailed(false);
                          prepare.mutate(contact.id);
                        }}
                      >
                        {text.invite}
                      </Button>
                    ),
                  }
                : {})}
              wrap
            />
          ),
        )
      ) : summary.names.length > 0 ? (
        <Row
          href={summary.draft?.review ?? profile}
          renderLink={routerLink}
          title={base.people.uninvited(summary.names, summary.more)}
          detail={[
            text.notInvited,
            summary.draft ? text.draftFor(summary.draft.name) : text.inviteInProfile,
          ].join(' · ')}
          {...(summary.draft ? { value: <Badge variant="shared">{text.draft}</Badge> } : {})}
          wrap
        />
      ) : null}
      {failed && <Row title={text.inviteFailed} wrap />}
    </>
  );
}
