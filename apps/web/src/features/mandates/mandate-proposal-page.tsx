import type { MandatePointKey, MandateProposalView } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SectionCard } from '@/components/ui/section-card';
import { StatusLine } from '@/components/ui/status-line';
import { Textarea } from '@/components/ui/textarea';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { decideMandateProposal, mandateProposalQueryOptions } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { mandateProposalMessages } from './mandate-proposal-messages';

// MV-01 (K6-d.2, E-K6-15), nach Vorlage K6-Mandat: Mappe „Mandat <Lieferant> an die Strategie
// anpassen“ für die zuständige Person. Je Punkt heute, Vorschlag mit Grund und Status; Übernehmen,
// einzeln prüfen oder ablehnen mit Grund, bindend mit Token im Hintergrund. Die Stufen ändert ein
// Vorschlag nie; der Lieferant sieht Mandate nie.

type Text = (typeof mandateProposalMessages)['de'];

function when(iso: string, locale: Locale) {
  const at = new Date(iso);
  const weekday = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    timeZone: 'Europe/Berlin',
  })
    .format(at)
    .replace('.', '');
  const time = new Intl.DateTimeFormat(localeTags[locale], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(at);
  return `${weekday} ${dayMonth(iso, locale)}, ${time}`;
}

export function MandateProposalPage({ id }: { id: string }) {
  const text = useMessages(mandateProposalMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const queryClient = useQueryClient();
  const options = mandateProposalQueryOptions(accessToken, id);
  const query = useQuery({ ...options, enabled: accessToken !== '' });
  const [single, setSingle] = useState(false);
  const [accepted, setAccepted] = useState<Set<MandatePointKey>>(new Set());
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<{ text: string; tone?: 'warning' } | null>(null);
  const view = query.data;
  const title = view ? text.title(view.supplier) : text.loading;
  useDocumentTitle(title);
  const decide = useMutation({
    mutationFn: (body: {
      decision: 'uebernehmen' | 'teilweise' | 'ablehnen';
      accepted?: MandatePointKey[];
      reason?: string;
    }) => decideMandateProposal(accessToken, id, body),
    onSuccess: (next) => {
      queryClient.setQueryData(options.queryKey, next);
      void queryClient.invalidateQueries({ queryKey: ['beziehungen'] });
      setMessage({ text: text.done[next.state] });
    },
    onError: () => setMessage({ text: text.failed, tone: 'warning' }),
  });

  const back = <BackLink label={text.back} href="/heute" renderLink={routerLink} />;
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.failed} back={back} />
        <ErrorState title={text.failed} />
      </div>
    );
  }
  if (!view) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  const changed = view.points.filter((point) => point.status !== 'bleibt');
  const kept = view.points.filter((point) => point.status === 'bleibt' && point.reason);
  const where = [
    text.from(view.strategy.group, view.strategy.year, view.strategy.version),
    view.strategy.releasedAt ? text.released(when(view.strategy.releasedAt, locale)) : null,
    text.onlyYou,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={title} where={where} back={back} />
      {message && (
        <StatusLine
          message={message.text}
          {...(message.tone ? { tone: message.tone } : {})}
          onHidden={() => setMessage(null)}
        />
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {view.state !== 'offen' ? (
            <SectionCard label={text.decisionLabel}>
              <p>
                {text.states[view.state]}
                {view.decidedBy ? ` · ${view.decidedBy}` : ''}
                {view.decidedAt ? ` · ${dayMonth(view.decidedAt, locale)}` : ''}
              </p>
              {view.declineReason && <p className="text-muted-foreground">{view.declineReason}</p>}
            </SectionCard>
          ) : view.canDecide ? (
            <NextCard
              kicker={text.next.kicker}
              title={text.next.title(
                changed.length,
                kept.map((point) => text.points[point.key]),
              )}
              text={text.next.text}
              action={{
                label: text.next.accept,
                onClick: () => decide.mutate({ decision: 'uebernehmen' }),
                loading: decide.isPending && !single,
              }}
              secondary={
                <Button
                  variant="dark"
                  size="lg"
                  className="w-full shell:w-auto"
                  onClick={() => setSingle((value) => !value)}
                >
                  {text.next.single}
                </Button>
              }
            />
          ) : (
            <StatusLine message={text.onlyOwner(view.owner.name)} tone="warning" />
          )}
          <RowGroup label={text.pointsLabel(changed.length, view.points.length)}>
            {view.points.map((point) => (
              <Row
                key={point.key}
                title={text.points[point.key]}
                detail={[
                  text.today(point.today ?? text.notRegulated),
                  point.proposal ? text.proposal(point.proposal) : null,
                  point.reason,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                value={<StatusChip point={point} text={text} />}
                {...(single && view.canDecide && point.status !== 'bleibt'
                  ? {
                      control: (
                        <Checkbox
                          aria-label={text.acceptPoint(text.points[point.key])}
                          checked={accepted.has(point.key)}
                          onCheckedChange={(checked) =>
                            setAccepted((current) => {
                              const next = new Set(current);
                              if (checked === true) next.add(point.key);
                              else next.delete(point.key);
                              return next;
                            })
                          }
                        />
                      ),
                    }
                  : {})}
                wrap
              />
            ))}
          </RowGroup>
          {single && view.canDecide && (
            <SectionCard label={text.singleLabel}>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={accepted.size === 0 || decide.isPending}
                  onClick={() => decide.mutate({ decision: 'teilweise', accepted: [...accepted] })}
                >
                  {text.acceptSelected(accepted.size)}
                </Button>
              </div>
              <FormField label={text.reason}>
                {(field) => (
                  <Textarea
                    {...field}
                    rows={2}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                )}
              </FormField>
              <Button
                variant="secondary"
                className="self-start"
                disabled={reason.trim().length < 3 || decide.isPending}
                onClick={() => decide.mutate({ decision: 'ablehnen', reason: reason.trim() })}
              >
                {text.decline}
              </Button>
            </SectionCard>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.sources}>
            <Row
              href={`/mappe/strategie/${view.strategy.versionId}`}
              renderLink={routerLink}
              title={text.strategy(view.strategy.group, view.strategy.year, view.strategy.version)}
              detail={
                view.strategy.releasedAt
                  ? text.releasedBy(
                      dayMonth(view.strategy.releasedAt, locale),
                      view.strategy.releasedBy,
                    )
                  : undefined
              }
            />
            <Row
              href={`/beziehungen/${view.relationshipId}/mandat`}
              renderLink={routerLink}
              title={text.mandate(view.supplier)}
              detail={
                view.mandate?.confirmedAt
                  ? text.mandateConfirmed(
                      view.mandate.version,
                      dayMonth(view.mandate.confirmedAt, locale),
                    )
                  : text.noMandate
              }
            />
          </RowGroup>
          <RowGroup label={text.staysLabel}>
            <Row title={text.deals} detail={text.dealsDetail} wrap />
            <Row title={view.supplier} detail={text.neverSees} wrap />
          </RowGroup>
          {view.others.length > 0 && (
            <RowGroup label={text.others(view.others.length)}>
              {view.others.map((other) => (
                <Row
                  key={other.id}
                  lead={<Monogram name={other.supplier} />}
                  title={other.supplier}
                  detail={text.with(other.owner)}
                  value={<Badge variant="neutral">{text.states[other.state]}</Badge>}
                />
              ))}
            </RowGroup>
          )}
          <SectionCard label={text.guardrail}>
            <div className="flex flex-col gap-2">
              <Badge variant="neutral">{text.never}</Badge>
              <p className="text-sm">{text.guardrailText(view.lead)}</p>
            </div>
          </SectionCard>
          {routerLink({
            href: `/warengruppen/${view.strategy.groupId}/strategie`,
            className: buttonVariants({ variant: 'secondary', className: 'self-start' }),
            children: text.toStrategy,
          })}
        </aside>
      </div>
    </div>
  );
}

function StatusChip({ point, text }: { point: MandateProposalView['points'][number]; text: Text }) {
  if (point.decision === 'uebernommen')
    return <Badge variant="success">{text.decisions.uebernommen}</Badge>;
  if (point.decision === 'abgelehnt')
    return <Badge variant="neutral">{text.decisions.abgelehnt}</Badge>;
  return (
    <Badge variant={point.status === 'bleibt' ? 'neutral' : 'shared'}>
      {text.statuses[point.status]}
    </Badge>
  );
}
