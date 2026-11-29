import type { CallPoints, NextAction } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';
import { AiDraft } from '@/components/ui/ai-draft';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { dueTitle } from '@/features/start/due-title';
import { NextActionCard } from '@/features/start/next-action';
import { callPointsQueryOptions } from '@/lib/api';
import { useMessages, useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { AkteSheet, sheetHref } from './akte-sheet';
import { type AkteViewKey, viewOf } from './akte-view';
import { callMessages } from './call-messages';

/** „Doch eine Mail“: Blatt Schreiben mit der Person als Empfänger (K2-d.6b) */
export function callMailHref(relationshipId: string, view: AkteViewKey, email: string): string {
  const base = sheetHref(relationshipId, 'schreiben', view);
  return `${base}${base.includes('?') ? '&' : '?'}an=${encodeURIComponent(email)}`;
}

/**
 * K2-d.7b (E-K2-16, AK-01): „Als Nächstes“ der Akte. Schlägt Reziproq ein Gespräch vor, folgt die
 * Karte der Vorlage L-Ueberblick: Kurzzeile „Gespräch statt Mail“, der Grund, „Gesprächspunkte“
 * und als Zweitknopf „Doch eine Mail“. Sonst die Karte wie auf Start.
 */
export function AkteNextCard({
  next,
  relationshipId,
  view,
}: {
  next: NextAction | null | undefined;
  relationshipId: string;
  view: AkteViewKey;
}) {
  if (next?.item.kind !== 'call') return <NextActionCard next={next} />;
  return <CallNextCard next={next} relationshipId={relationshipId} view={view} />;
}

function CallNextCard({
  next,
  relationshipId,
  view,
}: {
  next: NextAction;
  relationshipId: string;
  view: AkteViewKey;
}) {
  const t = useT();
  const text = useMessages(callMessages);
  const accessToken = useToken();
  const commitmentId = next.item.id;
  const points = useQuery({
    ...callPointsQueryOptions(accessToken, relationshipId, commitmentId),
    enabled: accessToken !== '',
  });
  const data = points.data?.open ? points.data : null;
  return (
    <NextCard
      kicker={text.kicker}
      title={dueTitle(t, next.item)}
      text={data ? `${data.why.sentence} ${text.ready(data.points.length)}` : undefined}
      action={{
        label: text.points,
        href: sheetHref(relationshipId, `gespraech/${commitmentId}`, view),
      }}
      secondary={
        data?.person.email
          ? routerLink({
              href: callMailHref(relationshipId, view, data.person.email),
              className: cn(buttonVariants({ variant: 'dark' }), 'no-underline'),
              children: text.mail,
            })
          : undefined
      }
      renderLink={routerLink}
    />
  );
}

/**
 * Blatt „Gesprächspunkte“ über der Akte (K2-d.7b), ohne Bildvorlage nach den Regeln der
 * Designsprache: Titel nennt die Aufgabe, Grund, drei Punkte als Entwurf von Reziproq mit Quellen,
 * die Person als Kreis, „Doch eine Mail“ als Zweitknopf. Grund und Punkte sind privat.
 */
export function CallSheet({
  relationshipId,
  commitmentId,
}: {
  relationshipId: string;
  commitmentId: string;
}) {
  const text = useMessages(callMessages);
  const accessToken = useToken();
  const view = viewOf(useSearch({ from: '/_app/beziehungen/$id' }));
  const query = useQuery({
    ...callPointsQueryOptions(accessToken, relationshipId, commitmentId),
    enabled: accessToken !== '',
  });
  const data = query.data;
  return (
    <AkteSheet
      relationshipId={relationshipId}
      title={data ? text.title(data.person.name) : text.points}
      subtitle={data ? text.subtitle(data.commitment.title, data.relationship.name) : undefined}
    >
      {query.isError ? (
        <ErrorState
          title={text.failed}
          action={
            <Button variant="secondary" onClick={() => query.refetch()}>
              {text.retry}
            </Button>
          }
        />
      ) : !data ? (
        <LoadingState label={text.loading} />
      ) : !data.open ? (
        <EmptyState title={text.closed} description={data.why.sentence} />
      ) : (
        <CallPointsView data={data} relationshipId={relationshipId} view={view} />
      )}
    </AkteSheet>
  );
}

function CallPointsView({
  data,
  relationshipId,
  view,
}: {
  data: CallPoints;
  relationshipId: string;
  view: AkteViewKey;
}) {
  const text = useMessages(callMessages);
  const sources = [
    ...new Map(
      data.points.flatMap((point) => point.sources).map((source) => [source.key, source]),
    ).values(),
  ];
  const { person } = data;
  return (
    <div className="flex flex-col gap-5">
      <RowGroup label={text.why}>
        <p className="text-pretty px-3.5 py-3 text-base leading-relaxed">{data.why.sentence}</p>
      </RowGroup>
      <AiDraft
        heading={text.draft(data.points.length)}
        sourcesLabel={text.sources}
        sources={sources}
        className="gap-4 p-5"
      >
        <ol className="flex list-decimal flex-col gap-3 pl-5 text-base">
          {data.points.map((point) => (
            <li key={point.key} className="text-pretty">
              {point.text}
            </li>
          ))}
        </ol>
      </AiDraft>
      <RowGroup label={text.who}>
        <Row
          lead={<Monogram name={person.name} tone="petrol" />}
          title={person.name}
          detail={[person.function, person.email ?? text.noAddress].filter(Boolean).join(' · ')}
          wrap
        />
      </RowGroup>
      {person.email && (
        <div className="flex flex-col gap-2">
          <div>
            {routerLink({
              href: callMailHref(relationshipId, view, person.email),
              className: cn(buttonVariants({ variant: 'secondary' }), 'no-underline'),
              children: text.mail,
            })}
          </div>
          <p className="text-muted-foreground text-sm">{text.mailHint}</p>
        </div>
      )}
      <PrivateNote title={text.privateTitle} chip={text.privateChip}>
        {text.privateText(data.relationship.name)}
      </PrivateNote>
    </div>
  );
}
