import {
  type AkteCommitment,
  type AkteShared,
  type CustomerAkteHead,
  displayNameOf,
  type JbpApprovalView,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateList, type DateListItem } from '@/components/ui/date-list';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { Mirror } from '@/components/ui/mirror';
import { Monogram } from '@/components/ui/monogram';
import { NativeSelect } from '@/components/ui/native-select';
import { NextCard } from '@/components/ui/next-card';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { SoWhat } from '@/components/ui/so-what';
import { dayMonth, isNear, overdueOf } from '@/features/akte/akte-view';
import { useMe } from '@/features/auth/use-me';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { localToday, shortDate, weekdayTime } from '@/features/start/next-action';
import {
  ApiError,
  colleagueInvitationsQueryOptions,
  customerAkteSharedQueryOptions,
  customerListQueryOptions,
  dealListQueryOptions,
  inviteColleague,
  jbpApprovalQueryOptions,
} from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { berlinDay, customerNextStep, customerPage } from './customer-akte';
import { customerAkteMessages } from './customer-akte-messages';

type Text = (typeof customerAkteMessages)['de'];

/**
 * Sicht Gemeinsam beim Lieferanten (Vorlage L5-Akte): links Als Nächstes, Das Wichtigste mit dem
 * Spiegel (links ihr, rechts der Kunde), Offen mit <Kunde>, Zusagen und Termine, Plan und Regeln;
 * rechts, was keine Seite von der anderen sieht, die anderen Kunden als eigene Akten und das Team.
 * Zeilen führen bis zu ihren Paketen auf die bisherigen Seiten unter /kunden/<id> (wie E-K2-12).
 */
export function CustomerSharedView({
  relationshipId,
  head,
  name,
}: {
  relationshipId: string;
  head: CustomerAkteHead;
  name: string;
}) {
  const text = useMessages(customerAkteMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const enabled = accessToken !== '';
  const me = useMe();
  const query = useQuery({
    ...customerAkteSharedQueryOptions(accessToken, relationshipId),
    enabled,
  });
  const approval = useQuery({
    ...jbpApprovalQueryOptions(accessToken, `/kunden/${relationshipId}`),
    enabled,
  });
  const customers = useQuery({ ...customerListQueryOptions(accessToken), enabled });
  if (query.isError) return <ErrorState title={text.states.failed} />;
  const akte = query.data;
  if (!akte) return <LoadingState label={text.states.loading} />;
  const ownName = displayNameOf(me.data?.organization?.name ?? '').name;
  const today = localToday();
  const next = customerNextStep({
    relationshipId,
    akte,
    head,
    approval: approval.data,
    today,
  });
  const others = (customers.data?.customers ?? []).filter(
    (entry) => entry.relationshipId !== relationshipId,
  );

  return (
    // Vorlage L5-Akte: Arbeit links, Kontext rechts in einer schmalen Spalte (wie beim Käufer)
    <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-5.5">
        {next && <Next next={next} name={name} text={text} locale={locale} />}
        <Summary akte={akte} name={name} text={text} />
        <Open
          akte={akte}
          approval={approval.data}
          relationshipId={relationshipId}
          name={name}
          ownName={ownName}
          text={text}
        />
        <Commitments
          akte={akte}
          relationshipId={relationshipId}
          name={name}
          ownName={ownName}
          today={today}
          text={text}
          locale={locale}
        />
        <Agenda
          akte={akte}
          relationshipId={relationshipId}
          name={name}
          text={text}
          locale={locale}
        />
        <p className="px-1 text-muted-foreground text-sm">{text.footnote(name)}</p>
      </div>
      <aside className="flex min-w-0 flex-col gap-5.5">
        <RowGroup label={text.never.own(name)}>
          <Row
            title={text.never.ownTitle}
            detail={text.never.ownDetail}
            value={<Badge variant="neutral">{text.never.chip}</Badge>}
            wrap
          />
        </RowGroup>
        {/* Vorlage L5-Akte: beide Gruppen schlicht; die Petrol-Kante hieße „von <Kunde> geteilt“ */}
        <RowGroup label={text.never.theirs(name)}>
          <Row
            title={text.never.theirsTitle(name)}
            detail={text.never.theirsDetail}
            value={<Badge variant="neutral">{text.never.chip}</Badge>}
            wrap
          />
        </RowGroup>
        {others.length > 0 && (
          <RowGroup label={text.others.label}>
            {others.map((entry) => {
              const other = displayNameOf(entry.name).name;
              return (
                <Row
                  key={entry.relationshipId}
                  href={customerPage(entry.relationshipId)}
                  lead={<Monogram name={other} tone="petrol" />}
                  title={other}
                  detail={text.others.detail}
                  wrap
                  renderLink={routerLink}
                />
              );
            })}
          </RowGroup>
        )}
        <Team
          akte={akte}
          relationshipId={relationshipId}
          name={name}
          ownName={ownName}
          text={text}
        />
      </aside>
    </div>
  );
}

/** Als Nächstes (T5-07): genau eine Hauptaktion, je nach Zeitpunkt */
function Next({
  next,
  name,
  text,
  locale,
}: {
  next: NonNullable<ReturnType<typeof customerNextStep>>;
  name: string;
  text: Text;
  locale: Locale;
}) {
  if (next.kind === 'plan') {
    return (
      <NextCard
        kicker={text.next.planKicker(name)}
        title={text.next.plan(next.year, next.version)}
        text={text.next.planText}
        action={{ label: text.next.planAction, href: next.href }}
        renderLink={routerLink}
      />
    );
  }
  if (next.kind === 'scorecard') {
    return (
      <NextCard
        kicker={text.next.kicker}
        title={text.next.scorecard(next.year)}
        text={text.next.scorecardText(name)}
        action={{ label: text.next.scorecardAction, href: next.href }}
        renderLink={routerLink}
      />
    );
  }
  return (
    <NextCard
      kicker={text.next.kicker}
      title={text.next.meeting(next.title, shortDate(locale, berlinDay(next.startsAt)))}
      text={text.next.meetingText}
      action={{ label: text.next.meetingAction, href: next.href }}
      renderLink={routerLink}
    />
  );
}

/** Das Wichtigste mit Spiegel der Zusagequoten (ZQ-01): links ihr, rechts der Kunde (G-6) */
function Summary({ akte, name, text }: { akte: AkteShared; name: string; text: Text }) {
  const { own, counterpart } = akte.quota;
  const ownOverdue = overdueOf(akte.commitments, 'supplier');
  const awaitingOwn = akte.commitments.filter((entry) => entry.state === 'awaiting_own');
  const statement = [
    own.due === 0 && counterpart.due === 0
      ? text.summary.none(akte.year)
      : text.summary.quota(name, counterpart.kept, counterpart.due, own.kept, own.due),
    ownOverdue.length > 0 ? text.summary.ownOverdue(ownOverdue.length) : null,
    awaitingOwn.length > 0 ? text.summary.awaitingOwn(awaitingOwn.length) : null,
  ]
    .filter(Boolean)
    .join(' ');
  const percent = (value: number | null) => (value === null ? text.mirror.none : `${value} %`);
  const sources = [
    text.summary.sources.commitments,
    akte.scorecard ? text.summary.sources.scorecard : null,
  ].filter((source): source is string => source !== null);
  return (
    <section aria-label={text.summary.label}>
      <SoWhat
        heading={text.summary.heading}
        statement={statement}
        sources={sources}
        renderLink={routerLink}
      >
        <Mirror
          className="pt-1"
          label={text.mirror.label(
            akte.year,
            percent(own.percent),
            name,
            percent(counterpart.percent),
          )}
          own={{ percent: own.percent, text: text.mirror.own(own.kept, own.due) }}
          counterpart={{
            percent: counterpart.percent,
            text: text.mirror.counterpart(name, counterpart.kept, counterpart.due),
          }}
          caption={text.mirror.caption(name)}
        />
      </SoWhat>
    </section>
  );
}

/** Offen mit <Kunde>: was in der Mitte auf die eigene Seite wartet (Freigabe, Unterschrift) */
function Open({
  akte,
  approval,
  relationshipId,
  name,
  ownName,
  text,
}: {
  akte: AkteShared;
  approval: JbpApprovalView | undefined;
  relationshipId: string;
  name: string;
  ownName: string;
  text: Text;
}) {
  const accessToken = useToken();
  const deals = useQuery({
    ...dealListQueryOptions(accessToken, `/kunden/${relationshipId}`),
    enabled: accessToken !== '',
  });
  const planWaiting = approval?.hasPlan === true && approval.step === 'supplier';
  const card = akte.scorecard;
  const signWaiting = card?.signed.counterpart === true && !card.signed.own;
  const openDeals = (deals.data?.deals ?? []).filter((entry) =>
    ['vorgeschlagen', 'beantwortet', 'wartet_auf_zweite_person'].includes(entry.status),
  );
  if (!planWaiting && !signWaiting && openDeals.length === 0) return null;
  return (
    <RowGroup tone="shared" label={text.open.label(name)}>
      {openDeals.map((entry) => (
        <Row
          key={entry.id}
          href={customerPage(relationshipId, `/deals/${entry.id}`)}
          lead={
            <Monogram
              name={entry.proposedBySide === 'supplier' ? ownName : name}
              tone={entry.proposedBySide === 'supplier' ? 'ink' : 'petrol'}
            />
          }
          title={text.open.deal(entry.title)}
          detail={text.open.dealStatus[entry.status] ?? entry.status}
          value={<Badge variant="warning">{text.open.dealChip}</Badge>}
          wrap
          renderLink={routerLink}
        />
      ))}
      {planWaiting && approval && (
        <Row
          href={customerPage(relationshipId, '/plan/freigabe')}
          lead={<Monogram name={name} tone="petrol" />}
          title={text.open.plan(akte.plan?.year ?? null, approval.version)}
          detail={text.open.planWaiting(approval.sponsorName)}
          value={<Badge variant="warning">{text.open.planChip}</Badge>}
          wrap
          renderLink={routerLink}
        />
      )}
      {signWaiting && (
        <Row
          href={customerPage(relationshipId, '/plan/scorecard/unterschreiben')}
          lead={<Monogram name={ownName} tone="ink" />}
          title={text.open.scorecard(akte.plan?.year ?? null)}
          detail={text.open.scorecardWaiting(name)}
          value={<Badge variant="warning">{text.open.scorecardChip}</Badge>}
          wrap
          renderLink={routerLink}
        />
      )}
    </RowGroup>
  );
}

/** Zusagen beider Seiten (ZQ-01) aus Sicht des Lieferanten: „ihr“ links in Tinte, der Kunde in Petrol */
function Commitments({
  akte,
  relationshipId,
  name,
  ownName,
  today,
  text,
  locale,
}: {
  akte: AkteShared;
  relationshipId: string;
  name: string;
  ownName: string;
  today: string;
  text: Text;
  locale: Locale;
}) {
  const plainDate = (date: string) =>
    new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(
      new Date(`${date}T12:00:00Z`),
    );
  const dateText = (date: string) =>
    isNear(date, today) ? shortDate(locale, date) : plainDate(date);
  const sideName = (side: AkteCommitment['side']) =>
    side === 'supplier' ? text.commitments.own : name;
  const chip = (entry: AkteCommitment) =>
    entry.state === 'overdue' ? (
      <Badge variant="danger">{text.commitments.chips.overdue}</Badge>
    ) : entry.state === 'awaiting_counterpart' ? (
      // Auf dem Telefon kurz: Die Seite steht schon in der Unterzeile
      <Badge variant="warning">
        <span className="shell:hidden">{text.commitments.chips.awaitingShort}</span>
        <span className="hidden shell:inline">
          {text.commitments.chips.awaiting_counterpart(name)}
        </span>
      </Badge>
    ) : entry.state === 'awaiting_own' ? (
      <Badge variant="warning">{text.commitments.chips.awaiting_own}</Badge>
    ) : (
      <Badge variant="neutral">{text.commitments.chips.open}</Badge>
    );
  return (
    <div id="zusagen" className="scroll-mt-6">
      <RowGroup tone="shared" label={text.commitments.label(akte.commitments.length)}>
        {akte.commitments.map((entry) => {
          const origin =
            entry.origin === 'plan' && entry.planYear
              ? text.commitments.plan(entry.planYear)
              : entry.origin === 'meeting' && entry.originDate
                ? text.commitments.meeting(plainDate(entry.originDate))
                : null;
          const when =
            entry.measure ??
            (entry.state === 'overdue'
              ? text.commitments.overdue(plainDate(entry.dueOn))
              : text.commitments.due(dateText(entry.dueOn)));
          return (
            <Row
              key={entry.id}
              href={customerPage(relationshipId, `/umsetzung/massnahmen/${entry.id}`)}
              lead={
                entry.side === 'supplier' ? (
                  <Monogram name={ownName} tone="ink" />
                ) : (
                  <Monogram name={name} tone="petrol" />
                )
              }
              title={entry.title}
              detail={[sideName(entry.side), entry.ownerName, when, origin]
                .filter(Boolean)
                .join(' · ')}
              value={chip(entry)}
              wrap
              renderLink={routerLink}
            />
          );
        })}
        {/* Die Liste der Zusagen und Aufgaben mit Filtern bleibt, bis ihr Paket sie ersetzt */}
        <Row
          href={customerPage(relationshipId, '/umsetzung/massnahmen?status=kept&art=zusage')}
          title={
            akte.kept.count > 0
              ? text.commitments.kept(akte.kept.count, akte.year)
              : text.commitments.noneKept
          }
          detail={
            akte.kept.last
              ? text.commitments.lastKept(akte.kept.last.title, sideName(akte.kept.last.side))
              : undefined
          }
          wrap
          renderLink={routerLink}
        />
      </RowGroup>
    </div>
  );
}

/** Termine, Plan und Regeln: die nächsten vier Wochen, Plan, Scorecard, Spielregeln, Feedback */
function Agenda({
  akte,
  relationshipId,
  name,
  text,
  locale,
}: {
  akte: AkteShared;
  relationshipId: string;
  name: string;
  text: Text;
  locale: Locale;
}) {
  const states = {
    open: text.commitments.chips.open,
    overdue: text.commitments.chips.overdue,
    awaiting_counterpart: text.commitments.chips.awaitingShort,
    awaiting_own: text.commitments.chips.awaiting_own,
  };
  const items: DateListItem[] = akte.weeks.map((entry) =>
    entry.kind === 'meeting'
      ? {
          key: entry.id,
          date: berlinDay(entry.startsAt),
          title: entry.title,
          sub: text.agenda.meeting(weekdayTime(locale, entry.startsAt), entry.location),
          href: customerPage(relationshipId, `/umsetzung/termine/${entry.id}`),
        }
      : {
          key: entry.id,
          date: entry.dueOn,
          title: entry.title,
          sub: text.agenda.commitment(
            entry.side === 'supplier' ? text.commitments.own : name,
            states[entry.state],
          ),
          href: customerPage(relationshipId, `/umsetzung/massnahmen/${entry.id}`),
        },
  );
  const card = akte.scorecard;
  const signed = card
    ? card.signed.own && card.signed.counterpart
      ? text.agenda.signedBoth
      : card.signed.counterpart
        ? text.agenda.signedOwnMissing
        : card.signed.own
          ? text.agenda.signedCounterpartMissing(name)
          : text.agenda.signedNone
    : null;
  return (
    <RowGroup tone="shared" label={text.agenda.label}>
      <div className="px-3.5 py-3">
        {items.length > 0 ? (
          <DateList
            items={items}
            locale={locale}
            label={text.agenda.label}
            renderLink={routerLink}
          />
        ) : (
          <p className="text-muted-foreground text-sm">{text.agenda.weeksEmpty}</p>
        )}
      </div>
      <Row
        href={customerPage(relationshipId, '/plan')}
        title={akte.plan ? text.agenda.plan(akte.plan.year) : text.agenda.planNone}
        detail={akte.plan ? text.agenda.planDetail(akte.plan.version) : undefined}
        value={
          akte.plan ? (
            <Badge variant={akte.plan.status === 'approved' ? 'success' : 'warning'}>
              {text.agenda.planStatus[akte.plan.status] ?? akte.plan.status}
            </Badge>
          ) : undefined
        }
        wrap
        renderLink={routerLink}
      />
      {card && signed && (
        <Row
          href={customerPage(relationshipId, '/plan/scorecard')}
          title={text.agenda.scorecard(akte.plan?.year ?? null)}
          detail={text.agenda.scorecardDetail(card.kpis.length, signed)}
          wrap
          renderLink={routerLink}
        />
      )}
      <Row
        href={customerPage(relationshipId, '/beziehung/spielregeln')}
        title={akte.rules ? text.agenda.rules(akte.rules.typeName) : text.agenda.rulesNone}
        detail={
          akte.rules?.since ? text.agenda.rulesSince(dayMonth(akte.rules.since, locale)) : undefined
        }
        wrap
        renderLink={routerLink}
      />
      {akte.feedback.length === 0 ? (
        <Row
          href={customerPage(relationshipId, '/beziehung/feedback')}
          title={text.agenda.feedbackNone}
          renderLink={routerLink}
        />
      ) : (
        akte.feedback.map((wave) => (
          <Row
            key={wave.id}
            href={customerPage(relationshipId, `/beziehung/feedback/${wave.id}`)}
            title={`${text.agenda.wave[wave.kind] ?? wave.kind} · ${
              wave.revealed
                ? text.agenda.waveRevealed
                : wave.closed
                  ? text.agenda.waveClosed(shortDate(locale, wave.dueDate))
                  : text.agenda.waveRunning(shortDate(locale, wave.dueDate))
            }`}
            detail={text.agenda.turnout(
              text.agenda.ofTotal(wave.own.completed, wave.own.invited),
              name,
              text.agenda.ofTotal(wave.counterpart.completed, wave.counterpart.invited),
            )}
            wrap
            renderLink={routerLink}
          />
        ))
      )}
      {/* Nicht in der Vorlage: Die Ergebnisse geteilter Initiativen (PNL-07) hatten einen Reiter */}
      <Row
        href={customerPage(relationshipId, '/wirkung')}
        title={text.agenda.impact}
        detail={text.agenda.impactDetail}
        wrap
        renderLink={routerLink}
      />
    </RowGroup>
  );
}

/** Team in dieser Akte: das eigene Team mit Rollen, vom Kunden die geteilten Personen */
function Team({
  akte,
  relationshipId,
  name,
  ownName,
  text,
}: {
  akte: AkteShared;
  relationshipId: string;
  name: string;
  ownName: string;
  text: Text;
}) {
  const withRole = (member: { name: string; teamRole: string }, roles: Record<string, string>) =>
    roles[member.teamRole] ? `${member.name} (${roles[member.teamRole]})` : member.name;
  const { locale } = useLocale();
  const accessToken = useToken();
  const invitations = useQuery({
    ...colleagueInvitationsQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  const [inviting, setInviting] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  return (
    <>
      {sent && (
        <p role="status" className="px-1 text-sm">
          {text.team.sheet.sent(sent)}
        </p>
      )}
      {inviting && (
        <InviteSheet
          relationshipId={relationshipId}
          name={name}
          text={text}
          onClose={() => setInviting(false)}
          onSent={(email) => {
            setInviting(false);
            setSent(email);
          }}
        />
      )}
      <RowGroup label={text.team.label}>
        <Row
          href={customerPage(relationshipId, '/beziehung/team')}
          lead={<Monogram name={ownName} tone="ink" />}
          title={text.team.own(ownName, akte.team.own.length)}
          detail={akte.team.own.map((member) => withRole(member, text.team.roles)).join(', ')}
          wrap
          renderLink={routerLink}
        />
        {/* K5-b.5 (T5-03): Person einladen als Blatt; offene Einladungen stehen darunter */}
        {(invitations.data?.invitations ?? [])
          .filter((entry) => entry.status !== 'accepted')
          .map((entry) => (
            <Row
              key={entry.id}
              title={entry.email}
              detail={text.team.invited(
                '',
                entry.teamRole ? (text.team.sheet.roles[entry.teamRole] ?? '') : '',
                dayMonth(entry.expiresAt, locale),
              )}
              value={
                <Badge variant={entry.status === 'open' ? 'warning' : 'neutral'}>
                  {entry.status === 'open' ? text.team.invitedChip : text.team.expiredChip}
                </Badge>
              }
              wrap
            />
          ))}
        {invitations.data?.canInvite && (
          <Row
            title={text.team.invite}
            detail={text.team.inviteDetail}
            value={
              <Button variant="secondary" onClick={() => setInviting(true)}>
                {text.team.inviteAction}
              </Button>
            }
            wrap
          />
        )}
        <Row
          lead={<Monogram name={name} tone="petrol" />}
          title={
            akte.team.counterpart.length > 0
              ? text.team.counterpart(name, akte.team.counterpart.length)
              : text.team.counterpartNone(name)
          }
          detail={
            akte.team.counterpart.length > 0
              ? akte.team.counterpart
                  .map((member) => withRole(member, text.team.theirRoles))
                  .join(', ')
              : undefined
          }
          wrap
        />
      </RowGroup>
    </>
  );
}

/** Blatt „Person einladen“ (Vorlage L5-Akte, T5-03): Vorname, Adresse, Rolle in dieser Akte */
function InviteSheet({
  relationshipId,
  name,
  text,
  onClose,
  onSent,
}: {
  relationshipId: string;
  name: string;
  text: Text;
  onClose: () => void;
  onSent: (email: string) => void;
}) {
  const sheet = text.team.sheet;
  const accessToken = useToken();
  const queryClient = useQueryClient();
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'member' | 'sro' | 'sponsor'>('member');
  const [error, setError] = useState<string | null>(null);
  const invite = useMutation({
    mutationFn: () =>
      inviteColleague(accessToken, relationshipId, {
        email: email.trim(),
        firstName: firstName.trim() || null,
        teamRole: role,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(
        colleagueInvitationsQueryOptions(accessToken, relationshipId).queryKey,
        data,
      );
      onSent(email.trim());
    },
    onError: (failure) =>
      setError(
        failure instanceof ApiError && failure.status === 409 ? sheet.duplicate : sheet.failed,
      ),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={sheet.title}
      subtitle={sheet.subtitle(name)}
      closeLabel={sheet.close}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          invite.mutate();
        }}
      >
        <FormField label={sheet.firstName}>
          {(field) => (
            <Input
              {...field}
              value={firstName}
              maxLength={80}
              onChange={(event) => setFirstName(event.target.value)}
            />
          )}
        </FormField>
        <FormField label={sheet.email}>
          {(field) => (
            <Input
              {...field}
              type="email"
              required
              value={email}
              maxLength={254}
              onChange={(event) => setEmail(event.target.value)}
            />
          )}
        </FormField>
        <FormField label={sheet.role} hint={sheet.hint}>
          {(field) => (
            <NativeSelect
              {...field}
              value={role}
              onChange={(event) => setRole(event.target.value as 'member' | 'sro' | 'sponsor')}
            >
              {(['member', 'sro', 'sponsor'] as const).map((option) => (
                <option key={option} value={option}>
                  {sheet.roles[option]}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={invite.isPending} disabled={email.trim() === ''}>
            {sheet.send}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            {sheet.cancel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
