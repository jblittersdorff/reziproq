import {
  type CustomerCard,
  displayNameOf,
  minSearchLength,
  type SearchHit,
} from '@reziproq/shared';
import { useQueries, useQuery } from '@tanstack/react-query';
import { BuildingIcon } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SearchInput } from '@/components/ui/search-input';
import { SoWhat } from '@/components/ui/so-what';
import { dayMonth } from '@/features/akte/akte-view';
import { useMe } from '@/features/auth/use-me';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { PageHeader } from '@/features/shell/page-header';
import { customerListQueryOptions, searchQueryOptions } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useLocale, useMessages } from '@/lib/i18n';
import { customerPage } from './customer-akte';
import { customerListMessages } from './customer-list-messages';

type Text = (typeof customerListMessages)['de'];

/**
 * Kunden beim Lieferanten (LP-01, K5-b.3a, nach Vorlage L5-Kunden): Frag in den Akten, je Kunde
 * eine Zeile mit geteiltem Typ, eigenem Umsatz und eigener Einordnung (A-, B-, C-Kunde, bleibt beim
 * Lieferanten) und ob der Plan wartet; rechts die Regel „Getrennte Akten“. „Einladung annehmen“
 * kommt mit K5-b.5, offene Deals mit K5-c.
 */
export function CustomersPage() {
  const text = useMessages(customerListMessages);
  const accessToken = useToken();
  const me = useMe();
  const query = useQuery({
    ...customerListQueryOptions(accessToken),
    enabled: accessToken !== '',
  });
  const own = displayNameOf(me.data?.organization?.name ?? '').name;
  const customers = query.data?.customers ?? [];

  return (
    <div className="flex flex-col gap-5.5">
      <PageHeader
        size="list"
        title={text.title}
        {...(query.data ? { purpose: text.sub(own, customers.length) } : {})}
      />
      {query.isError ? (
        <ErrorState title={text.states.failed} />
      ) : !query.data ? (
        <LoadingState label={text.states.loading} />
      ) : customers.length === 0 ? (
        <EmptyState
          size="lg"
          icon={<BuildingIcon aria-hidden />}
          title={text.states.emptyTitle}
          description={text.states.emptyText}
        />
      ) : (
        <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="flex min-w-0 flex-col gap-5.5">
            <Ask customers={customers} text={text} />
            <Customers customers={customers} text={text} />
          </div>
          <aside className="flex min-w-0 flex-col gap-5.5">
            <RowGroup label={text.rule.label}>
              <Row
                title={text.rule.title}
                detail={text.rule.text}
                value={<Badge variant="neutral">{text.rule.chip}</Badge>}
                wrap
              />
            </RowGroup>
          </aside>
        </div>
      )}
    </div>
  );
}

/** Deine Kunden: je Akte eine Zeile, die eigene Einordnung als Chip */
function Customers({ customers, text }: { customers: CustomerCard[]; text: Text }) {
  const format = useFormat();
  const { locale } = useLocale();
  return (
    <div className="flex flex-col gap-2">
      <RowGroup label={text.list.label(customers.length)}>
        {customers.map((customer) => {
          const name = displayNameOf(customer.name).name;
          const detail = [
            customer.relationshipType ?? text.list.typeNone,
            customer.revenue && customer.revenueYear
              ? text.list.revenue(
                  format.money(customer.revenue, { compact: true, fractionDigits: 1 }),
                  customer.revenueYear,
                )
              : null,
            customer.planWaiting ? text.list.planWaiting : null,
            customer.nextMeeting
              ? text.list.nextMeeting(dayMonth(`${customer.nextMeeting}T12:00:00Z`, locale))
              : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <Row
              key={customer.relationshipId}
              href={customerPage(customer.relationshipId)}
              lead={<Monogram name={name} tone="petrol" />}
              title={name}
              detail={detail}
              value={
                customer.rating ? (
                  <Badge variant="neutral">{text.list.rating(customer.rating)}</Badge>
                ) : undefined
              }
              wrap
              renderLink={routerLink}
            />
          );
        })}
      </RowGroup>
      <p className="px-1 text-muted-foreground text-sm">{text.list.hint}</p>
    </div>
  );
}

/**
 * Frag in den Akten (LP-01, T5-14, T5-15): Die Suche läuft je Kunde in dessen Kontext; Treffer
 * stehen mit ihrer Akte. Findet sie nichts, sagt Reziproq, warum: Was ein Kunde nur für sich führt,
 * kann Reziproq nicht sehen (Kurzfall „Privat bleibt privat“, DM-01).
 */
function Ask({ customers, text }: { customers: CustomerCard[]; text: Text }) {
  const accessToken = useToken();
  const [draft, setDraft] = useState('');
  const [asked, setAsked] = useState('');
  const results = useQueries({
    queries: customers.map((customer) => ({
      ...searchQueryOptions(accessToken, asked, customer.relationshipId),
      enabled: accessToken !== '' && asked.length >= minSearchLength,
    })),
  });
  const done = asked !== '' && results.every((result) => result.isSuccess || result.isError);
  const failed = results.some((result) => result.isError);
  const hits = results.flatMap((result, index) => {
    const customer = customers[index];
    if (!result.data || !customer) return [];
    const name = displayNameOf(customer.name).name;
    return [...result.data.initiatives, ...result.data.actions, ...result.data.suppliers].map(
      (hit: SearchHit) => ({ ...hit, customer: name }),
    );
  });
  const tooShort = draft.trim().length > 0 && draft.trim().length < minSearchLength;
  return (
    <section aria-label={text.ask.label} className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim().length >= minSearchLength) setAsked(draft.trim());
        }}
      >
        <SearchInput
          aria-label={text.ask.label}
          placeholder={text.ask.placeholder}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button type="submit" variant="secondary" disabled={draft.trim().length < minSearchLength}>
          {text.ask.submit}
        </Button>
      </form>
      {tooShort && (
        <p className="px-1 text-muted-foreground text-sm">{text.ask.tooShort(minSearchLength)}</p>
      )}
      {done &&
        (failed ? (
          <ErrorState title={text.ask.failed} />
        ) : (
          <SoWhat
            heading={text.ask.heading}
            statement={hits.length > 0 ? text.ask.hits(hits.length) : text.ask.none(asked)}
            sources={[text.ask.sources]}
            renderLink={routerLink}
          >
            {hits.length === 0 ? (
              <p>{text.ask.noneText}</p>
            ) : (
              <RowGroup tone="shared">
                {hits.map((hit) => (
                  <Row
                    key={`${hit.customer}-${hit.id}`}
                    href={hit.href}
                    title={hit.title}
                    detail={[hit.customer, hit.detail].filter(Boolean).join(' · ')}
                    wrap
                    renderLink={routerLink}
                  />
                ))}
              </RowGroup>
            )}
          </SoWhat>
        ))}
    </section>
  );
}
