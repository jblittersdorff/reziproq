import { displayNameOf, type SupplierFocusItem } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { DateList, type DateListItem } from '@/components/ui/date-list';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat } from '@/components/ui/so-what';
import { dayMonth } from '@/features/akte/akte-view';
import { useMe } from '@/features/auth/use-me';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { PageHeader, useDocumentTitle } from '@/features/shell/page-header';
import { dayTime } from '@/features/start/greeting';
import { shortDate } from '@/features/start/next-action';
import {
  ApiError,
  confirmCommitments,
  customerListQueryOptions,
  supplierTodayQueryOptions,
} from '@/lib/api';
import { appNow } from '@/lib/clock';
import { type Locale, useLocale, useMessages, useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { berlinDay, customerPage } from './customer-akte';
import { supplierTodayMessages } from './supplier-today-messages';

type Text = (typeof supplierTodayMessages)['de'];

/**
 * Heute beim Lieferanten (LP-01, K5-b.3b, nach Vorlage L5-Heute): genau eine Karte „Als Nächstes“,
 * Das Wichtigste, der übrige Fokus, Diese Woche und rechts die Kunden mit „Zwischen den Akten fließt
 * nichts“ (T5-05). Zusagen des Kunden bestätigt die Karte selbst, bindend mit Token (T5-01). Kurz
 * prüfen und Erledigt im Hintergrund kommen mit dem Agenten des Lieferanten (K5-e).
 */
export function SupplierTodayPage() {
  const text = useMessages(supplierTodayMessages);
  useDocumentTitle(text.title);
  const t = useT();
  const { locale } = useLocale();
  const me = useMe();
  const accessToken = useToken();
  const enabled = accessToken !== '';
  const query = useQuery({ ...supplierTodayQueryOptions(accessToken), enabled });
  const customers = useQuery({ ...customerListQueryOptions(accessToken), enabled });
  const greeting = {
    morning: t.start.greetingMorning,
    day: t.start.greetingDay,
    evening: t.start.greetingEvening,
  }[dayTime(appNow())];
  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(appNow());
  const where = text.where(
    date,
    me.data ? greeting(me.data.firstName) : t.start.greetingWithoutName,
  );

  return (
    <div className="flex flex-col gap-5.5">
      <PageHeader size="list" title={text.title} purpose={where} />
      {query.isError ? (
        <ErrorState title={text.states.failed} />
      ) : !query.data ? (
        <LoadingState label={text.states.loading} />
      ) : (
        <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="flex min-w-0 flex-col gap-5.5">
            {query.data.focus[0] && (
              <Next item={query.data.focus[0]} total={query.data.focus.length} text={text} />
            )}
            <section aria-label={text.summary.label}>
              <SoWhat
                heading={text.summary.heading}
                statement={
                  query.data.focus.length === 0
                    ? text.summary.none
                    : text.summary.some(query.data.focus.length)
                }
                sources={[text.summary.sources]}
                renderLink={routerLink}
              />
            </section>
            {query.data.focus.length > 1 && (
              <RowGroup tone="shared" label={text.focus(query.data.focus.length - 1)}>
                {query.data.focus.slice(1).map((item) => (
                  <FocusRow key={keyOf(item)} item={item} text={text} locale={locale} />
                ))}
              </RowGroup>
            )}
            <RowGroup label={text.week.label}>
              <div className="px-3.5 py-3">
                {query.data.week.length > 0 ? (
                  <DateList
                    items={query.data.week.map(
                      (entry): DateListItem => ({
                        key: entry.id,
                        date: entry.date,
                        title: entry.title,
                        sub:
                          entry.kind === 'meeting'
                            ? text.week.meeting(entry.customer)
                            : entry.side === 'supplier'
                              ? text.week.own(entry.customer)
                              : text.week.theirs(entry.customer),
                        href:
                          entry.kind === 'meeting'
                            ? customerPage(entry.relationshipId, `/umsetzung/termine/${entry.id}`)
                            : customerPage(
                                entry.relationshipId,
                                `/umsetzung/massnahmen/${entry.id}`,
                              ),
                      }),
                    )}
                    locale={locale}
                    label={text.week.label}
                    renderLink={routerLink}
                  />
                ) : (
                  <p className="text-muted-foreground text-sm">{text.week.empty}</p>
                )}
              </div>
            </RowGroup>
          </div>
          <aside className="flex min-w-0 flex-col gap-5.5">
            {customers.data && (
              <RowGroup label={text.customers.label(customers.data.customers.length)}>
                {customers.data.customers.map((customer) => {
                  const name = displayNameOf(customer.name).name;
                  return (
                    <Row
                      key={customer.relationshipId}
                      href={customerPage(customer.relationshipId)}
                      lead={<Monogram name={name} tone="petrol" />}
                      title={name}
                      detail={[
                        customer.relationshipType ?? text.customers.typeNone,
                        customer.planWaiting ? text.customers.planWaiting : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      wrap
                      renderLink={routerLink}
                    />
                  );
                })}
              </RowGroup>
            )}
            <p className="px-1 text-muted-foreground text-sm">{text.customers.footnote}</p>
          </aside>
        </div>
      )}
    </div>
  );
}

const keyOf = (item: SupplierFocusItem) =>
  item.kind === 'feedback'
    ? `feedback-${item.participantId}`
    : `${item.kind}-${item.relationshipId}-${
        item.kind === 'overdue' ? item.commitmentId : item.kind === 'meeting' ? item.meetingId : ''
      }`;

/** Ziel eines Fokus-Themas auf den bisherigen Seiten unter der Akte */
function hrefOf(item: SupplierFocusItem): string {
  switch (item.kind) {
    case 'confirm':
      return `${customerPage(item.relationshipId)}#zusagen`;
    case 'plan':
      return customerPage(item.relationshipId, '/plan/freigabe');
    case 'scorecard':
      return customerPage(item.relationshipId, '/plan/scorecard/unterschreiben');
    case 'overdue':
      return customerPage(item.relationshipId, `/umsetzung/massnahmen/${item.commitmentId}`);
    case 'meeting':
      return customerPage(item.relationshipId, `/umsetzung/termine/${item.meetingId}`);
    case 'feedback':
      return item.href;
  }
}

function titleOf(item: SupplierFocusItem, text: Text, locale: Locale): string {
  switch (item.kind) {
    case 'confirm':
      return item.commitments.length === 1 && item.commitments[0]
        ? text.confirm.one(item.commitments[0].title)
        : text.confirm.many(item.commitments.length, item.customer);
    case 'plan':
      return text.plan.title(item.year, item.version);
    case 'scorecard':
      return text.scorecard.title(item.year);
    case 'overdue':
      return text.overdue.title(item.title);
    case 'meeting':
      return text.meeting.title(item.title, shortDate(locale, berlinDay(item.startsAt)));
    case 'feedback':
      return text.feedback.title(item.customer);
  }
}

/** Als Nächstes: das erste Fokus-Thema; Bestätigen wirkt in der Karte selbst */
function Next({ item, total, text }: { item: SupplierFocusItem; total: number; text: Text }) {
  const { locale } = useLocale();
  const accessToken = useToken();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const confirm = useMutation({
    mutationFn: () => {
      if (item.kind !== 'confirm') throw new Error('Kein Bestätigen');
      return confirmCommitments(accessToken, item.relationshipId, {
        ids: item.commitments.map((entry) => entry.id),
        token: item.token,
      });
    },
    onSuccess: async ({ confirmed }) => {
      setMessage(text.confirm.done(confirmed));
      await queryClient.invalidateQueries({ queryKey: ['heute', 'lieferant'] });
      if (item.kind === 'confirm') {
        await queryClient.invalidateQueries({ queryKey: ['kunden', item.relationshipId] });
      }
    },
    onError: async (error) => {
      const changed = error instanceof ApiError && error.status === 409;
      setMessage(changed ? text.confirm.changed : text.confirm.failed);
      if (changed) await queryClient.invalidateQueries({ queryKey: ['heute', 'lieferant'] });
    },
  });
  const kicker = text.kicker(1, total, item.customer);
  const card =
    item.kind === 'confirm' ? (
      <NextCard
        kicker={kicker}
        title={titleOf(item, text, locale)}
        text={text.confirm.text(item.customer)}
        action={{
          label: text.confirm.action,
          onClick: () => confirm.mutate(),
          loading: confirm.isPending,
        }}
        secondary={routerLink({
          href: hrefOf(item),
          className: cn(buttonVariants({ variant: 'dark' }), 'min-h-13 no-underline'),
          children: text.confirm.look,
        })}
        renderLink={routerLink}
      />
    ) : (
      <NextCard
        kicker={kicker}
        title={titleOf(item, text, locale)}
        text={
          item.kind === 'plan'
            ? text.plan.text(item.customer)
            : item.kind === 'scorecard'
              ? text.scorecard.text(item.customer)
              : item.kind === 'overdue'
                ? text.overdue.text(dayMonth(`${item.dueOn}T12:00:00Z`, locale))
                : item.kind === 'feedback'
                  ? text.feedback.text(
                      item.dueDate ? dayMonth(`${item.dueDate}T12:00:00Z`, locale) : null,
                    )
                  : text.meeting.text
        }
        action={{
          label:
            item.kind === 'plan'
              ? text.plan.action
              : item.kind === 'scorecard'
                ? text.scorecard.action
                : item.kind === 'overdue'
                  ? text.overdue.action
                  : item.kind === 'feedback'
                    ? text.feedback.action
                    : text.meeting.action,
          href: hrefOf(item),
        }}
        renderLink={routerLink}
      />
    );
  return (
    <div className="flex flex-col gap-2">
      {card}
      {message && (
        <p role="status" className="px-1 text-sm">
          {message}
        </p>
      )}
    </div>
  );
}

/** Ein weiteres Fokus-Thema als Zeile mit Art als Chip */
function FocusRow({ item, text, locale }: { item: SupplierFocusItem; text: Text; locale: Locale }) {
  const chip =
    item.kind === 'confirm'
      ? text.confirm.chip
      : item.kind === 'plan'
        ? text.plan.chip
        : item.kind === 'scorecard'
          ? text.scorecard.chip
          : item.kind === 'overdue'
            ? text.overdue.chip
            : item.kind === 'feedback'
              ? text.feedback.chip
              : text.meeting.chip;
  return (
    <Row
      href={hrefOf(item)}
      lead={<Monogram name={item.customer} tone="petrol" />}
      title={titleOf(item, text, locale)}
      detail={item.customer}
      value={<Badge variant={item.kind === 'overdue' ? 'danger' : 'warning'}>{chip}</Badge>}
      wrap
      renderLink={routerLink}
    />
  );
}
