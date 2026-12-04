import type { AkteCounterpart, AkteCounterpartItem } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat, type SoWhatPoint } from '@/components/ui/so-what';
import { excerpt, kindCounts, waitingItems } from '@/features/akte/akte-counterpart';
import { akteCounterpartMessages } from '@/features/akte/akte-counterpart-messages';
import { dayMonth, measureText, monthOf } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { customerAkteCounterpartQueryOptions } from '@/lib/api';
import { appNow } from '@/lib/clock';
import { useLocale, useMessages, useT } from '@/lib/i18n';
import { customerPage } from './customer-akte';
import { customerAkteMessages } from './customer-akte-messages';

type Shared = (typeof akteCounterpartMessages)['de'];
type Text = (typeof customerAkteMessages)['de'];

/**
 * Sicht Von <Kunde> beim Lieferanten (LP-01): was der Kunde aktiv geteilt hat (E-K0-31), weiß mit
 * Petrol-Kante, dazu Das Wichtigste aus belegten Zahlen. Rechts, was der Kunde von euch sieht, was
 * ihr von ihm nie seht, und eure Pflichten aus seinen geteilten Spielregeln. Die Texte der Einträge
 * sind dieselben wie beim Käufer; Ziele sind die bisherigen Seiten unter /kunden/<id>.
 */
export function CustomerCounterpartView({
  relationshipId,
  name,
}: {
  relationshipId: string;
  name: string;
}) {
  const shared = useMessages(akteCounterpartMessages);
  const text = useMessages(customerAkteMessages);
  const accessToken = useToken();
  const query = useQuery({
    ...customerAkteCounterpartQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  if (query.isError) return <ErrorState title={text.states.failed} />;
  const data = query.data;
  if (!data) return <LoadingState label={text.states.loading} />;
  return (
    <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-5.5">
        <Summary data={data} relationshipId={relationshipId} name={name} shared={shared} />
        <Items data={data} relationshipId={relationshipId} name={name} shared={shared} />
      </div>
      <aside className="flex min-w-0 flex-col gap-5.5">
        <RowGroup tone="shared" label={text.counterpart.sees(name)}>
          <Row
            href={customerPage(relationshipId)}
            title={text.counterpart.seesTitle}
            detail={text.counterpart.seesDetail}
            wrap
            renderLink={routerLink}
          />
        </RowGroup>
        <PrivateNote title={text.counterpart.never(name)} chip={text.never.chip}>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {text.counterpart.neverItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </PrivateNote>
        <Duties
          obligations={data.obligations}
          relationshipId={relationshipId}
          name={name}
          text={text}
        />
      </aside>
    </div>
  );
}

/** Das Wichtigste: Arten des Geteilten, was davon auf euch wartet, Zahl eurer Pflichten (G-6) */
function Summary({
  data,
  relationshipId,
  name,
  shared,
}: {
  data: AkteCounterpart;
  relationshipId: string;
  name: string;
  shared: Shared;
}) {
  const summary = shared.summary;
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
          ? shared.items.waitingKpi(
              shared.items.kpi(
                item.name,
                monthOf(item.period, locale),
                measureText(item.value, item.unit, locale),
              ),
            )
          : item.kind === 'topic'
            ? shared.items.waitingTopic(item.title)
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

/** Ziel einer Zeile: bis zu ihren Paketen die bisherigen Seiten des Lieferanten */
function hrefOf(item: AkteCounterpartItem, relationshipId: string): string | undefined {
  switch (item.kind) {
    case 'kpi_value':
      return customerPage(relationshipId, `/plan/scorecard/${item.kpiId}`);
    case 'topic':
    case 'business_update':
      return customerPage(relationshipId, '/plan/themen');
    case 'signature':
      return customerPage(relationshipId, '/plan/scorecard');
    case 'comment':
      return item.objectType === 'meeting'
        ? customerPage(relationshipId, `/umsetzung/termine/${item.objectId}`)
        : item.objectType === 'commitment'
          ? customerPage(relationshipId, `/umsetzung/massnahmen/${item.objectId}`)
          : item.objectType === 'rule_set'
            ? customerPage(relationshipId, '/beziehung/spielregeln')
            : undefined;
  }
}

/** Von <Kunde> geteilt: neueste zuerst, weiß mit Petrol-Kante (Designsprache) */
function Items({
  data,
  relationshipId,
  name,
  shared,
}: {
  data: AkteCounterpart;
  relationshipId: string;
  name: string;
  shared: Shared;
}) {
  const { locale } = useLocale();
  const title = (item: AkteCounterpartItem): string => {
    switch (item.kind) {
      case 'kpi_value':
        return shared.items.kpi(
          item.name,
          monthOf(item.period, locale),
          measureText(item.value, item.unit, locale),
        );
      case 'topic':
        return shared.items.topic(item.title);
      case 'comment':
        return item.context
          ? shared.items.comment(item.context)
          : shared.items.commentOn[item.objectType];
      case 'signature':
        return shared.items.signature(item.planYear);
      case 'business_update':
        return shared.items.update(item.planYear);
      // Kostenspannen gehören dem Lieferanten; „Von <Kunde>“ zeigt sie nie, der Typ kennt sie trotzdem
      case 'cost_range':
        return shared.items.costRange(
          String(Math.round(item.lowCents / 100_000)),
          String(Math.round(item.highCents / 100_000)),
        );
    }
  };
  const chip = (item: AkteCounterpartItem) =>
    item.kind === 'kpi_value' && item.awaitingOwn ? (
      <Badge variant="warning">{shared.items.chips.awaiting}</Badge>
    ) : item.kind === 'topic' ? (
      <Badge variant={item.status === 'merged' ? 'success' : 'neutral'}>
        {shared.items.chips[item.status]}
      </Badge>
    ) : undefined;
  return (
    <div className="flex flex-col gap-2">
      <RowGroup id="geteilt" tone="counterpart" label={shared.items.label(name, data.items.length)}>
        {data.items.length === 0 ? (
          <Row title={shared.items.empty} detail={shared.items.emptyText(name)} wrap />
        ) : (
          data.items.map((item) => {
            const href = hrefOf(item, relationshipId);
            const detail = [
              shared.items.detail(item.personName, dayMonth(item.at, locale, appNow())),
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
      <p className="px-1 text-muted-foreground text-sm">{shared.items.footnote(name)}</p>
    </div>
  );
}

/** Eure Pflichten aus der zuletzt geteilten Fassung der Spielregeln des Kunden (PLB-01, SEG-10) */
function Duties({
  obligations,
  relationshipId,
  name,
  text,
}: {
  obligations: AkteCounterpart['obligations'];
  relationshipId: string;
  name: string;
  text: Text;
}) {
  const t = useT();
  const { locale } = useLocale();
  const href = customerPage(relationshipId, '/beziehung/spielregeln');
  return (
    <RowGroup id="pflichten" label={text.counterpart.duties}>
      {obligations === null ? (
        <Row
          href={href}
          title={text.counterpart.dutiesNone}
          detail={text.counterpart.dutiesNoneText(name)}
          wrap
          renderLink={routerLink}
        />
      ) : (
        <>
          {obligations.items.map((item) => (
            <Row
              key={item.id}
              title={item.title[locale]}
              detail={
                item.cadence ? t.touchpoints.cadences[item.cadence] : text.counterpart.ongoing
              }
              wrap
            />
          ))}
          <Row
            href={href}
            title={text.counterpart.rules(obligations.typeName)}
            detail={text.counterpart.version(
              obligations.version,
              dayMonth(obligations.sharedAt, locale),
            )}
            wrap
            renderLink={routerLink}
          />
        </>
      )}
    </RowGroup>
  );
}
