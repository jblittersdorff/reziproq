import {
  displayNameOf,
  type RuleChange,
  type RuleSetResponse,
  type RuleSetShareState,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { StatusLine } from '@/components/ui/status-line';
import { CommentsSection } from '@/features/comments/comments-section';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import {
  akteHeadQueryOptions,
  requestRuleSetReview,
  ruleSetQueryOptions,
  shareRuleSet,
} from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useLocale, useMessages, useT } from '@/lib/i18n';
import { AkteSheet } from './akte-sheet';
import { akteSheetMessages } from './akte-sheet-messages';
import { oldPage } from './akte-view';

type Item = NonNullable<RuleSetResponse['current']>['items'][number];

/**
 * Blatt Spielregeln (AK-01, K2-c.5; nach Regeln, es gibt keine Vorlage): Rechte und Pflichten des
 * Lieferanten und die Formate der aktuellen Fassung (PLB-01, PLB-03), dazu, was geteilt ist (SEG-10).
 * K2-f.3 (E-K2-43 bis E-K2-46, T2-I27): Eine freigegebene, ungeteilte Version teilt Als Nächstes „Mit
 * <Lieferant> teilen“ (Token im Hintergrund); „So sieht <Lieferant> es“ nennt Typ, Beschreibung und
 * was sich ändert. Liegt die Version als Entwurf in Kurz prüfen, führt das Blatt dorthin. Kommentare
 * des Lieferanten stehen unter „Vorschläge von <Lieferant>“. Bearbeiten und der Vorschlag aus dem
 * Segment bleiben Abläufe auf den bisherigen Seiten (E-K2-45).
 */
export function RulesSheet({ relationshipId }: { relationshipId: string }) {
  const t = useT();
  const all = useMessages(akteSheetMessages);
  const text = all.rules;
  const format = useFormat();
  const { locale } = useLocale();
  const accessToken = useToken();
  const enabled = accessToken !== '';
  const head = useQuery({ ...akteHeadQueryOptions(accessToken, relationshipId), enabled });
  const query = useQuery({ ...ruleSetQueryOptions(accessToken, relationshipId), enabled });
  const name = head.data ? displayNameOf(head.data.name).name : '';
  const data = query.data;
  const current = data?.current ?? null;
  const shared = data?.shared ?? null;
  const unshared = current !== null && (shared === null || shared.version !== current.version);
  const base = oldPage(relationshipId, '/beziehung/spielregeln');
  const subtitle = current
    ? text.subtitle(
        shared?.typeName ?? current.target.typeName,
        current.version,
        !unshared && shared
          ? text.sharedOn(format.date(shared.sharedAt))
          : shared
            ? text.unshared
            : text.draft,
      )
    : undefined;
  const share = data?.share ?? null;
  // Die Bestätigung bleibt, auch wenn der Abschnitt nach dem Teilen entfällt
  const [done, setDone] = useState<string | null>(null);
  const items = (kind: Item['kind']) => (current?.items ?? []).filter((item) => item.kind === kind);
  const cadence = (item: Item) =>
    [
      item.cadence ? t.touchpoints.cadences[item.cadence] : null,
      item.level ? t.touchpoints.levels[item.level] : null,
    ]
      .filter(Boolean)
      .join(' · ');
  const row = (item: Item, detail: string) => (
    <Row
      key={item.id}
      title={item.title[locale]}
      detail={[detail, item.description[locale]].filter(Boolean).join(' · ')}
      value={
        item.group ? <Badge variant="neutral">{t.playbook.groups[item.group]}</Badge> : undefined
      }
      wrap
    />
  );

  return (
    <AkteSheet relationshipId={relationshipId} title={text.title} subtitle={subtitle}>
      {query.isError ? (
        <ErrorState title={all.failed} />
      ) : !data ? (
        <LoadingState label={all.loading} />
      ) : !current ? (
        <RowGroup>
          <Row
            href={`${base}/vorschlag`}
            title={text.none}
            detail={text.noneText}
            wrap
            renderLink={routerLink}
          />
        </RowGroup>
      ) : (
        <div className="flex flex-col gap-5.5">
          {done && <StatusLine message={done} onHidden={() => setDone(null)} />}
          {share ? (
            <ShareSection
              onShared={setDone}
              relationshipId={relationshipId}
              name={name}
              share={share}
              version={current.version}
            />
          ) : (
            shared && <p className="text-base text-pretty">{shared.typeDescription}</p>
          )}
          {data.targetChanged && data.target && (
            <RowGroup>
              <Row
                href={`${base}/vorschlag`}
                title={text.targetChanged(data.target.typeName)}
                detail={text.targetChangedText}
                wrap
                renderLink={routerLink}
              />
            </RowGroup>
          )}
          {items('right').length > 0 && (
            <RowGroup id="rechte" label={text.rights(name)}>
              {items('right').map((item) => row(item, ''))}
            </RowGroup>
          )}
          {items('obligation').length > 0 && (
            <RowGroup id="pflichten" label={text.duties(name)}>
              {items('obligation').map((item) => row(item, cadence(item) || text.ongoing))}
            </RowGroup>
          )}
          {items('format').length > 0 && (
            <RowGroup id="formate" label={text.formats}>
              {items('format').map((item) => row(item, cadence(item)))}
            </RowGroup>
          )}
          {data.proposals.length > 0 && (
            <RowGroup id="vorschlaege" label={text.proposals(name)} tone="counterpart">
              {data.proposals.map((proposal) => (
                <Row
                  key={proposal.id}
                  lead={<Monogram name={proposal.authorName} size="sm" tone="petrol" />}
                  title={proposal.body}
                  detail={[
                    proposal.authorName,
                    text.proposalDetail(format.date(proposal.createdAt), proposal.version),
                  ].join(' · ')}
                  wrap
                />
              ))}
            </RowGroup>
          )}
          {/* Abgewählte Katalogeinträge mit interner Begründung (PLB-03), nur für die eigene Seite */}
          {current.removed.length > 0 && (
            <PrivateNote title={text.removed} chip={text.private}>
              <ul className="flex flex-col gap-1.5">
                {current.removed.map((entry) => (
                  <li key={entry.item.catalogItemId}>
                    <b className="font-semibold">{entry.item.title[locale]}</b>
                    {` · ${entry.reason}`}
                  </li>
                ))}
              </ul>
            </PrivateNote>
          )}
          {/* QS-02: Kommentare beider Seiten zur aktuellen Version; antworten auf Vorschläge */}
          <CommentsSection
            place={{ side: 'buyer', relationshipId }}
            objectType="rule_set"
            objectId={current.id}
          />
          {/* E-K2-45: Bearbeiten bleibt ein Ablauf; Freigeben geht über Kurz prüfen, Teilen hier */}
          {data.canManage &&
            routerLink({
              href: `${base}/bearbeiten`,
              className: buttonVariants({ variant: 'secondary', className: 'self-start' }),
              children: text.edit,
            })}
        </div>
      )}
    </AkteSheet>
  );
}

/**
 * K2-f.3: Teilen-Stand der ungeteilten Version. Bereit: Als Nächstes „Mit <Lieferant> teilen“ (Token
 * im Hintergrund, E-K2-44). Noch Entwurf: der Weg nach Kurz prüfen (E-K2-43). Dazu „So sieht
 * <Lieferant> es“ mit Typ, Beschreibung und was sich ändert.
 */
function ShareSection({
  relationshipId,
  name,
  share,
  version,
  onShared,
}: {
  relationshipId: string;
  name: string;
  share: RuleSetShareState;
  version: number;
  onShared: (message: string) => void;
}) {
  const text = useMessages(akteSheetMessages).rules;
  const t = useT();
  const { locale } = useLocale();
  const accessToken = useToken();
  const client = useQueryClient();
  const navigate = useNavigate();
  const shareNow = useMutation({
    mutationFn: () => shareRuleSet(accessToken, relationshipId),
    onSuccess: async () => {
      onShared(text.shared(name, version));
      // Blatt, Akte dahinter („gelten seit“) und Heute zeigen danach den neuen Stand
      await client.invalidateQueries();
    },
  });
  const review = useMutation({
    mutationFn: () => requestRuleSetReview(accessToken, relationshipId),
    onSuccess: ({ draftId }) =>
      void navigate({ to: '/kurz-pruefen', search: { entwurf: draftId } }),
  });
  const cadence = (value: string | null) =>
    value ? ((t.touchpoints.cadences as Record<string, string>)[value] ?? value) : text.noCadence;
  const changeDetail = (change: RuleChange) =>
    change.cadence
      ? text.cadence(cadence(change.cadence.before), cadence(change.cadence.after))
      : undefined;
  const tone = (change: RuleChange['change']) =>
    change === 'added' ? 'success' : change === 'removed' ? 'warning' : 'neutral';
  return (
    <div className="flex flex-col gap-5.5">
      {share.ready && share.canShare && (
        <NextCard
          kicker={text.shareKicker(version)}
          title={text.shareTitle(name)}
          text={text.shareText(name, version)}
          action={{
            label: text.shareAction(name),
            onClick: () => shareNow.mutate(),
            loading: shareNow.isPending,
          }}
          headingAs="h3"
          renderLink={routerLink}
        />
      )}
      {shareNow.isError && <StatusLine message={text.shareFailed} tone="warning" />}
      {!share.ready && share.review && (
        <RowGroup>
          <Row
            href={share.review}
            title={text.inReview}
            detail={text.inReviewText}
            wrap
            renderLink={routerLink}
          />
        </RowGroup>
      )}
      {!share.ready && share.canRequestReview && (
        <RowGroup>
          <Row
            title={text.requestReviewTitle}
            detail={text.requestReviewText}
            control={
              <Button
                variant="secondary"
                loading={review.isPending}
                onClick={() => review.mutate()}
              >
                {text.requestReview}
              </Button>
            }
          />
        </RowGroup>
      )}
      {review.isError && <StatusLine message={text.requestFailed} tone="warning" />}
      <section
        id="teilen"
        aria-label={text.preview(name)}
        className="flex scroll-mt-6 flex-col gap-2"
      >
        <h3 className="px-1 font-semibold text-muted-foreground text-sm uppercase tracking-label">
          {text.preview(name)}
        </h3>
        <p className="text-base text-pretty">
          <b className="font-semibold text-ink">{share.typeName}</b>
          {share.typeDescription ? ` · ${share.typeDescription}` : ''}
        </p>
        <RowGroup label={text.changes} level={3}>
          {share.changes.length === 0 ? (
            <Row title={text.noChanges} wrap />
          ) : (
            share.changes.map((change) => (
              <Row
                key={`${change.change}-${change.kind}-${change.title.de}`}
                title={`${text.kinds[change.kind]} „${change.title[locale]}“`}
                detail={changeDetail(change)}
                value={<Badge variant={tone(change.change)}>{text.changed[change.change]}</Badge>}
                wrap
              />
            ))
          )}
        </RowGroup>
      </section>
    </div>
  );
}
