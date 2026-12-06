import { displayNameOf } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';
import { LockIcon, SearchXIcon } from 'lucide-react';
import { AkteHead } from '@/components/ui/akte-head';
import { BrandMark } from '@/components/ui/brand-mark';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { dayMonth, viewOf } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { ApiError, customerAkteHeadQueryOptions, dealListQueryOptions } from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { customerPage } from './customer-akte';
import { CustomerCounterpartView } from './customer-akte-counterpart';
import { customerAkteMessages } from './customer-akte-messages';
import { CustomerPrivateView } from './customer-akte-private';
import { CustomerSharedView } from './customer-akte-shared';
import { InquirySection } from './inquiry-page';

/**
 * Akte eines Kunden auf der Seite des Lieferanten (LP-01, K5-b.2, nach den Vorlagen L5-Akte und
 * L5-Akte-Privat): Kopf mit „euer Kunde“, Typ (sofern geteilt), Produktlinie, Ansprechpartner und
 * Termin; darunter die drei Sichten statt der sechs Reiter (T5-06). Gemeinsam zeigt dieselbe Akte
 * wie beim Kunden, gespiegelt; Nur für dich die eigene Seite; Von <Kunde>, was der Kunde aktiv
 * geteilt hat. Farben nach Perspektive: eigene Seite Tinte, Kunde Petrol.
 */
export function CustomerAktePage({ relationshipId }: { relationshipId: string }) {
  const text = useMessages(customerAkteMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const search = useSearch({ from: '/_app/kunden/$id/' });
  const view = viewOf(search);
  const head = useQuery({
    ...customerAkteHeadQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  const deals = useQuery({
    ...dealListQueryOptions(accessToken, `/kunden/${relationshipId}`),
    enabled: accessToken !== '',
  });
  const name = head.data ? displayNameOf(head.data.name).name : '';
  useDocumentTitle(name || text.back);

  if (head.error instanceof ApiError && head.error.status === 404) {
    return (
      <EmptyState
        size="lg"
        icon={<SearchXIcon aria-hidden />}
        title={text.states.notFoundTitle}
        description={text.states.notFoundText}
        action={routerLink({
          href: '/kunden',
          className: buttonVariants({ variant: 'secondary' }),
          children: text.back,
        })}
      />
    );
  }
  if (head.isError) return <ErrorState title={text.states.failed} />;
  if (!head.data) return <LoadingState label={text.states.loading} />;

  const data = head.data;
  const meeting = data.nextMeeting
    ? text.meta.next(data.nextMeeting.type, dayMonth(data.nextMeeting.startsAt, locale))
    : data.lastMeeting
      ? text.meta.last(data.lastMeeting.type, dayMonth(data.lastMeeting.startsAt, locale))
      : null;
  const meta = [
    text.meta.customer,
    data.relationshipType
      ? text.meta.type(data.relationshipType.name, dayMonth(data.relationshipType.sharedAt, locale))
      : null,
    data.productLine,
    data.contact ? text.meta.contact(data.contact.name) : null,
    meeting,
  ]
    .filter(Boolean)
    .join(' · ');
  const base = customerPage(relationshipId);

  return (
    <div className="flex flex-col gap-5.5">
      <AkteHead
        back={{ label: text.back, href: '/kunden' }}
        name={name}
        meta={meta}
        metaShort={[text.meta.customer, data.relationshipType?.name].filter(Boolean).join(' · ')}
        actionsLabel={text.actions.label}
        // Deal vorschlagen kommt mit K5-c, Schreiben mit dem Agenten des Lieferanten (K5-e)
        actions={[
          // DL-01 (K5-c.2): Deal vorschlagen, wer bei euch Bindendes senden darf (E-K5-3)
          ...(deals.data?.canPropose
            ? [
                {
                  key: 'deal',
                  label: text.actions.deal,
                  href: customerPage(relationshipId, '/deals/neu'),
                },
              ]
            : []),
          {
            key: 'termine',
            label: text.actions.meetings,
            href: customerPage(relationshipId, '/umsetzung/termine'),
          },
        ]}
        views={{
          label: text.views.label,
          active: view,
          items: [
            {
              key: 'gemeinsam',
              label: text.views.shared,
              href: base,
              icon: <BrandMark className="h-3.5 w-5" />,
            },
            {
              key: 'privat',
              label: text.views.private,
              shortLabel: text.views.privateShort,
              href: `${base}?sicht=privat`,
              icon: <LockIcon aria-hidden className="size-3.5 shrink-0" />,
            },
            {
              key: 'geteilt',
              label: text.views.counterpart(name),
              shortLabel: name,
              href: `${base}?sicht=geteilt`,
              icon: <span aria-hidden className="size-2 shrink-0 rounded-full bg-petrol" />,
            },
          ],
        }}
        renderLink={routerLink}
      />
      {/* VG-01 (K8-e.3): Anfragen des Kunden, je Akte nur die eigene */}
      <InquirySection relationshipId={relationshipId} customer={name} />
      {view === 'gemeinsam' ? (
        <CustomerSharedView relationshipId={relationshipId} head={data} name={name} />
      ) : view === 'privat' ? (
        <CustomerPrivateView relationshipId={relationshipId} name={name} />
      ) : (
        <CustomerCounterpartView relationshipId={relationshipId} name={name} />
      )}
    </div>
  );
}
