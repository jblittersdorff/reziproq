import type { CustomerArea, CustomerWorkspace } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, Outlet } from '@tanstack/react-router';
import {
  BadgeCheckIcon,
  CalendarDaysIcon,
  EyeOffIcon,
  GaugeIcon,
  HandHeartIcon,
  HandshakeIcon,
  InboxIcon,
  ListChecksIcon,
  ListOrderedIcon,
  MessagesSquareIcon,
  ScaleIcon,
  SearchXIcon,
  TargetIcon,
} from 'lucide-react';
import { useAuth } from 'react-oidc-context';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Tile, TileIcon, TileText, TileTitle } from '@/components/ui/tile';
import { VisibilityBadge } from '@/components/ui/visibility-badge';
import { CommentsSection } from '@/features/comments/comments-section';
import { SharedView } from '@/features/playbook/rule-set-pages';
import { PageHeader } from '@/features/shell/page-header';
import { PagePath } from '@/features/shell/page-path';
import { ApiError, customerRuleSetQueryOptions, customerWorkspaceQueryOptions } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { customerPath } from './customer-areas';

export function useCustomerWorkspace(relationshipId: string) {
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  return useQuery({
    ...customerWorkspaceQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
}

/**
 * Rahmen der Seiten eines Kunden für die Lieferantenseite (LIF-02): Hier liegen Lade-, Fehler- und
 * Nicht-gefunden-Zustand für alle Seiten unter /kunden/<id>. LP-01 (K5-b.2, T5-06): Die lokale
 * Leiste mit den sechs Reitern entfällt; die Akte unter /kunden/<id> hat drei Sichten und führt zu
 * den Seiten darunter, bis ihre Pakete sie ersetzen.
 */
export function CustomerWorkspaceLayout({ relationshipId }: { relationshipId: string }) {
  const t = useT();
  const text = t.customers;
  const query = useCustomerWorkspace(relationshipId);
  const root = { label: text.title, href: '/kunden' };

  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    const title = notFound ? text.notFoundTitle : text.detailFailed;
    return (
      <>
        <PagePath trail={[root]} current={title} />
        {notFound ? (
          <EmptyState
            size="lg"
            icon={<SearchXIcon aria-hidden />}
            title={text.notFoundTitle}
            description={text.notFoundDescription}
          />
        ) : (
          <>
            <PageHeader title={text.title} />
            <ErrorState title={text.detailFailed} />
          </>
        )}
      </>
    );
  }
  if (!query.data) {
    return (
      <>
        <PageHeader title={text.title} />
        <LoadingState label={text.detailLoading} />
      </>
    );
  }
  return <Outlet />;
}

/** Pfad über den Seiten des Kunden: Kunden › Name › Bereich. */
function CustomerPath({ workspace, area }: { workspace: CustomerWorkspace; area?: CustomerArea }) {
  const text = useT().customers;
  return (
    <PagePath
      trail={[
        { label: text.title, href: '/kunden' },
        ...(area ? [{ label: workspace.name, href: customerPath(workspace.relationshipId) }] : []),
      ]}
      current={area ? text.areas[area] : workspace.name}
    />
  );
}

/** Ein Bereich beim Kunden; leer erklärt er, was der Kunde noch teilen wird. */
export function CustomerAreaPage({
  relationshipId,
  area,
}: {
  relationshipId: string;
  area: CustomerArea;
}) {
  const t = useT();
  const text = t.customers;
  const query = useCustomerWorkspace(relationshipId);
  if (!query.data) return null;
  const workspace = query.data;
  const own = area === 'own';
  if (area === 'execution') {
    return (
      <>
        <CustomerPath workspace={workspace} area={area} />
        <PageHeader title={text.areas[area]} purpose={text.areaPurpose[area]} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Tile asChild interactive className="flex flex-col gap-3">
            <Link to="/kunden/$id/umsetzung/termine" params={{ id: relationshipId }}>
              <TileIcon>
                <CalendarDaysIcon aria-hidden />
              </TileIcon>
              <TileTitle>{text.meetingsTitle}</TileTitle>
              <TileText>{text.meetingsHint}</TileText>
            </Link>
          </Tile>
          <Tile asChild interactive className="flex flex-col gap-3">
            <Link to="/kunden/$id/umsetzung/massnahmen" params={{ id: relationshipId }}>
              <TileIcon>
                <ListChecksIcon aria-hidden />
              </TileIcon>
              <TileTitle>{t.actions.title}</TileTitle>
              <TileText>{t.actions.purpose}</TileText>
            </Link>
          </Tile>
        </div>
      </>
    );
  }
  if (area === 'plan') {
    return (
      <>
        <CustomerPath workspace={workspace} area={area} />
        <PageHeader title={text.areas[area]} purpose={text.areaPurpose[area]} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Tile asChild interactive className="flex flex-col gap-3">
            <Link to="/kunden/$id/plan/vorbereitung" params={{ id: relationshipId }}>
              <TileIcon>
                <HandshakeIcon aria-hidden />
              </TileIcon>
              <TileTitle>{t.jbp.title}</TileTitle>
              <TileText>{t.jbp.purpose}</TileText>
            </Link>
          </Tile>
          <Tile asChild interactive className="flex flex-col gap-3">
            <Link to="/kunden/$id/plan/themen" params={{ id: relationshipId }}>
              <TileIcon>
                <ListOrderedIcon aria-hidden />
              </TileIcon>
              <TileTitle>{t.jbp.topics.title}</TileTitle>
              <TileText>{t.jbp.topics.purpose}</TileText>
            </Link>
          </Tile>
          <Tile asChild interactive className="flex flex-col gap-3">
            <Link to="/kunden/$id/plan/initiativen" params={{ id: relationshipId }}>
              <TileIcon>
                <TargetIcon aria-hidden />
              </TileIcon>
              <TileTitle>{t.jbp.initiatives.title}</TileTitle>
              <TileText>{t.jbp.initiatives.purpose}</TileText>
            </Link>
          </Tile>
          <Tile asChild interactive className="flex flex-col gap-3">
            <Link to="/kunden/$id/plan/zusagen" params={{ id: relationshipId }}>
              <TileIcon>
                <HandHeartIcon aria-hidden />
              </TileIcon>
              <TileTitle>{t.jbp.commitments.title}</TileTitle>
              <TileText>{t.jbp.commitments.purpose}</TileText>
            </Link>
          </Tile>
          <Tile asChild interactive className="flex flex-col gap-3">
            <Link to="/kunden/$id/plan/freigabe" params={{ id: relationshipId }}>
              <TileIcon>
                <BadgeCheckIcon aria-hidden />
              </TileIcon>
              <TileTitle>{t.jbp.approval.title}</TileTitle>
              <TileText>{t.jbp.approval.purpose}</TileText>
            </Link>
          </Tile>
          <Tile asChild interactive className="flex flex-col gap-3">
            <Link to="/kunden/$id/plan/scorecard" params={{ id: relationshipId }}>
              <TileIcon>
                <GaugeIcon aria-hidden />
              </TileIcon>
              <TileTitle>{t.jbp.scorecard.title}</TileTitle>
              <TileText>{t.jbp.scorecard.purpose}</TileText>
            </Link>
          </Tile>
        </div>
      </>
    );
  }
  if (area === 'relationship') {
    return (
      <>
        <CustomerPath workspace={workspace} area={area} />
        <PageHeader title={text.areas[area]} purpose={text.areaPurpose[area]} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Tile asChild interactive className="flex flex-col gap-3">
            <Link to="/kunden/$id/beziehung/spielregeln" params={{ id: relationshipId }}>
              <TileIcon>
                <ScaleIcon aria-hidden />
              </TileIcon>
              <TileTitle>{text.rulesTitle}</TileTitle>
              <TileText>{text.rulesHint}</TileText>
            </Link>
          </Tile>
          <Tile asChild interactive className="flex flex-col gap-3">
            <Link to="/kunden/$id/beziehung/feedback" params={{ id: relationshipId }}>
              <TileIcon>
                <MessagesSquareIcon aria-hidden />
              </TileIcon>
              <TileTitle>{t.feedback.title}</TileTitle>
              <TileText>{t.feedback.emptyHint}</TileText>
            </Link>
          </Tile>
        </div>
      </>
    );
  }
  return (
    <>
      <CustomerPath workspace={workspace} area={area} />
      <PageHeader title={text.areas[area]} purpose={text.areaPurpose[area]} />
      <EmptyState
        size="lg"
        icon={own ? <EyeOffIcon aria-hidden /> : <InboxIcon aria-hidden />}
        title={own ? text.ownLaterTitle : text.sharedLaterTitle}
        description={own ? text.ownLater : text.sharedLater(workspace.name)}
      />
    </>
  );
}

/** Beziehung › Spielregeln beim Kunden (SEG-10): der geteilte Stand, gekennzeichnet „Geteilt am …“. */
export function CustomerRulesPage({ relationshipId }: { relationshipId: string }) {
  const text = useT().customers;
  const format = useFormat();
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const workspace = useCustomerWorkspace(relationshipId);
  const query = useQuery({
    ...customerRuleSetQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  if (!workspace.data) return null;
  const name = workspace.data.name;
  const target = query.data?.target;
  return (
    <>
      <PagePath
        trail={[
          { label: text.title, href: '/kunden' },
          { label: name, href: customerPath(relationshipId) },
        ]}
        current={text.rulesTitle}
      />
      <PageHeader
        title={text.rulesTitle}
        purpose={text.rulesPurpose}
        badge={
          target && (
            <VisibilityBadge
              visibility="shared"
              label={text.sharedOn(format.date(target.sharedAt))}
            />
          )
        }
      />
      {query.isError ? (
        <ErrorState title={text.rulesFailed} />
      ) : !query.data ? (
        <LoadingState label={text.rulesLoading} />
      ) : !target ? (
        <EmptyState
          size="lg"
          icon={<InboxIcon aria-hidden />}
          title={text.rulesEmptyTitle}
          description={text.rulesEmpty(name)}
        />
      ) : (
        <>
          <SharedView
            typeName={target.typeName}
            typeDescription={target.typeDescription}
            items={query.data.items}
          />
          {query.data.ruleSetId && (
            <CommentsSection
              place={{ side: 'supplier', relationshipId }}
              objectType="rule_set"
              objectId={query.data.ruleSetId}
            />
          )}
        </>
      )}
    </>
  );
}
