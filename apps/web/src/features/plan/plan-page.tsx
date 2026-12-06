import type { PlanPage as PlanData } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { AiDraft } from '@/components/ui/ai-draft';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { NextStep } from '@/components/ui/next-step';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { StatusLine } from '@/components/ui/status-line';
import { StepRing } from '@/components/ui/step-ring';
import { Textarea } from '@/components/ui/textarea';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { planPageQueryOptions, releaseJbpInternal, returnJbpInternal, submitJbp } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useLocale, useMessages } from '@/lib/i18n';
import { planMessages } from './plan-messages';

// GP-01 (K4-e.3), nach Vorlage P-Freigabe: Seite des Gemeinsamen Plans. Abweichung von der Vorlage:
// kein Kopf der Akte, sondern Zurück-Link und eigener Titel (E-K0-25, E-K2-7). Freigabe nach E-K4-27:
// SRO gibt zur Freigabe an den Sponsor, der Sponsor gibt intern frei (Token) oder zurück, danach der
// Lieferant. Werte der Initiativen stehen im Wertkonto, nie hier.

export function PlanPage({ relationshipId }: { relationshipId: string }) {
  const text = useMessages(planMessages);
  const accessToken = useToken();
  const query = useQuery({
    ...planPageQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  useDocumentTitle(text.title(query.data?.year ?? null));
  if (query.isError || !query.data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.title(null)} />
        {query.isError ? (
          <ErrorState
            title={text.failed}
            action={
              <Button variant="secondary" onClick={() => query.refetch()}>
                {text.retry}
              </Button>
            }
          />
        ) : (
          <LoadingState label={text.loading} />
        )}
      </div>
    );
  }
  return <Plan data={query.data} />;
}

/** Kurzdatum in Berlin: „12.01.2026“ oder ohne Jahr „04.12.“ */
function useDay() {
  const { locale } = useLocale();
  return (iso: string, withYear = true) =>
    new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      ...(withYear ? { year: 'numeric' as const } : {}),
      timeZone: 'Europe/Berlin',
    }).format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso));
}

function Plan({ data }: { data: PlanData }) {
  const text = useMessages(planMessages);
  const accessToken = useToken();
  const client = useQueryClient();
  const format = useFormat();
  const day = useDay();
  const reasonId = useId();
  const [message, setMessage] = useState<string | null>(null);
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState('');
  const { approval, supplier, relationshipId } = data;
  const base = `/suppliers/${relationshipId}` as const;
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['beziehungen', relationshipId, 'plan'] }),
      client.invalidateQueries({ queryKey: ['heute'] }),
    ]);
  const submit = useMutation({
    mutationFn: () => submitJbp(accessToken, base),
    onSuccess: async () => {
      setMessage(text.submitted);
      await refresh();
    },
  });
  const release = useMutation({
    mutationFn: () => releaseJbpInternal(accessToken, relationshipId, approval.token),
    onSuccess: async () => {
      setMessage(text.released);
      await refresh();
    },
  });
  const giveBack = useMutation({
    mutationFn: () => returnJbpInternal(accessToken, relationshipId, reason.trim()),
    onSuccess: async () => {
      setReturning(false);
      setMessage(text.returned);
      await refresh();
    },
  });
  const back = (
    <BackLink label={supplier} href={`/beziehungen/${relationshipId}`} renderLink={routerLink} />
  );
  if (!data.hasPlan) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.title(null)} back={back} />
        <EmptyState title={text.empty} description={text.emptyText} />
      </div>
    );
  }
  const draftDay = data.draft?.meeting ? day(data.draft.meeting.startsAt, false) : null;
  const by = data.draft?.byReziproq ? text.byReziproq(draftDay) : null;
  const where =
    approval.step === 'approved' && data.valid
      ? text.validLine(data.valid.version, day(data.valid.approvedAt))
      : approval.step === 'sponsor' && approval.sponsorName
        ? text.sponsorLine(data.version, approval.sponsorName)
        : approval.step === 'supplier'
          ? text.supplierLine(data.version, data.supplierContact ?? supplier)
          : text.draftLine(data.version, by);
  const news = data.changes.filter((change) => change.kind === 'neu');
  const open = data.initiatives.filter(
    (entry) => entry.status === 'planned' || entry.status === 'running',
  );
  const finished = data.initiatives.filter(
    (entry) => entry.status === 'done' || entry.status === 'stopped',
  );
  const stepState = (done: boolean, current: boolean) =>
    done ? ('done' as const) : current ? ('current' as const) : ('open' as const);
  const kpis = data.scorecard?.kpis ?? [];
  const kpiText = (kpi: (typeof kpis)[number]) =>
    `${kpi.name} ${format.number(Number(kpi.target))}\u00a0${kpi.unit}`;
  const failed = submit.isError || release.isError || giveBack.isError;
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={text.title(data.year)} where={where} back={back} />
      {message && <StatusLine message={message} onHidden={() => setMessage(null)} />}
      {failed && <StatusLine tone="warning" message={text.actionFailed} />}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {approval.step === 'draft' && approval.canSubmit && (
            <NextStep
              eyebrow={text.kickerFor(approval.sponsorName, data.supplierContact)}
              title={
                data.draft?.byReziproq
                  ? text.submitTitleReziproq(data.year, data.version)
                  : text.submitTitle(data.version)
              }
              text={text.submitText(
                news.map((change) => change.title),
                data.version,
              )}
              action={
                <Button
                  variant="mint"
                  size="hero"
                  loading={submit.isPending}
                  onClick={() => submit.mutate()}
                >
                  {text.submitTo(approval.sponsorName)}
                </Button>
              }
              secondary={
                data.changes.length > 0 ? (
                  <Button variant="dark" size="lg" asChild>
                    <a href="#aenderungen">{text.showChanges}</a>
                  </Button>
                ) : undefined
              }
            />
          )}
          {approval.step === 'sponsor' && approval.canRelease && (
            <NextStep
              eyebrow={text.releaseKicker}
              title={text.releaseTitle(data.version)}
              text={text.releaseText(supplier, data.supplierContact)}
              action={
                <Button
                  variant="mint"
                  size="hero"
                  loading={release.isPending}
                  onClick={() => release.mutate()}
                >
                  {text.release}
                </Button>
              }
              secondary={
                <Button variant="dark" size="lg" onClick={() => setReturning(true)}>
                  {text.returnAction}
                </Button>
              }
            />
          )}
          {approval.step === 'sponsor' && !approval.canRelease && approval.sponsorName && (
            <RowGroup>
              <Row
                title={text.waitingSponsor(
                  approval.sponsorName,
                  approval.requestedAt ? day(approval.requestedAt, false) : null,
                )}
                wrap
              />
            </RowGroup>
          )}
          {approval.step === 'supplier' && (
            <RowGroup>
              <Row title={text.waitingSupplier(supplier, data.supplierContact)} wrap />
            </RowGroup>
          )}
          {returning && (
            <section
              aria-label={text.returnAction}
              className="flex flex-col gap-3 rounded-lg bg-card p-5"
            >
              <label htmlFor={reasonId} className="flex flex-col gap-2 font-semibold">
                {text.returnReason}
                <Textarea
                  id={reasonId}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  maxLength={2000}
                  rows={3}
                />
              </label>
              <div className="flex flex-wrap gap-3">
                <Button
                  disabled={reason.trim().length === 0}
                  loading={giveBack.isPending}
                  onClick={() => giveBack.mutate()}
                >
                  {text.returnSend}
                </Button>
                <Button variant="outline" onClick={() => setReturning(false)}>
                  {text.cancel}
                </Button>
              </div>
            </section>
          )}
          {data.changes.length > 0 && (
            <div id="aenderungen" className="scroll-mt-6">
              <AiDraft
                heading={text.changesHeading(data.draft?.byReziproq ? draftDay : null)}
                sourcesLabel={text.changesSources.join(' · ')}
                sources={text.changesSources.map((label) => ({ key: label, label }))}
              >
                <p className="font-display font-semibold text-lg tracking-section">
                  {text.changesStatement(
                    news.length,
                    data.changes.filter((change) => change.kind === 'strenger').length,
                    data.changes.filter((change) => change.kind === 'entfaellt').length,
                  )}
                </p>
                <RowGroup>
                  {data.changes.map((change) => (
                    <Row
                      key={`${change.kind}:${change.title}`}
                      lead={
                        <Badge variant={change.kind === 'entfaellt' ? 'neutral' : 'success'}>
                          {text.changeKinds[change.kind]}
                        </Badge>
                      }
                      title={change.title}
                      detail={change.source.label}
                      wrap
                    />
                  ))}
                </RowGroup>
              </AiDraft>
            </div>
          )}
          <RowGroup label={text.initiativesLabel(data.year, open.length)}>
            {open.map((entry) => (
              <Row
                key={entry.id}
                href={`/beziehungen/${relationshipId}/initiativen/${entry.id}`}
                renderLink={routerLink}
                title={entry.title}
                detail={[
                  entry.buyerName,
                  entry.supplierName,
                  entry.next
                    ? text.initiativeNext(entry.next.title, day(entry.next.dueOn, false))
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                value={
                  <Badge variant={entry.isNew ? 'success' : 'neutral'}>
                    {entry.isNew ? text.initiativeNew : text.initiativeChips[entry.status]}
                  </Badge>
                }
                wrap
              />
            ))}
            {finished.length > 0 && (
              <Row
                title={text.doneTitle(finished.map((entry) => entry.title))}
                value={<Badge>{text.initiativeChips.done}</Badge>}
                wrap
              />
            )}
          </RowGroup>
          <RowGroup label={text.topicsLabel}>
            {data.topics.length === 0 ? (
              <Row title={text.noTopics} />
            ) : (
              data.topics.map((topic) => (
                <Row
                  key={topic.id}
                  title={topic.title}
                  detail={
                    // Vorlage P-Freigabe: geparkte Themen nennen nur die Version, seit der sie
                    // ruhen; den Grund zeigt „Themen sammeln und parken“ (ohne Version der Grund)
                    topic.status === 'parked'
                      ? topic.parkedInVersion !== null
                        ? text.topicParkedSince(topic.parkedInVersion)
                        : topic.parkReason
                      : [
                          topic.side === 'supplier'
                            ? text.topicFrom(supplier, topic.byName)
                            : text.topicOwn(topic.byName),
                          text.topicNext,
                        ].join(' · ')
                  }
                  value={
                    <Badge>{topic.status === 'parked' ? text.topicParked : text.topicLater}</Badge>
                  }
                  wrap
                />
              ))
            )}
          </RowGroup>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.releaseLabel}>
            <Row
              lead={
                <StepRing state="done" number={1} doneLabel={text.stepDraft(draftDay)} size="sm" />
              }
              title={text.stepDraft(draftDay)}
              detail={text.stepDraftDetail}
              wrap
            />
            <Row
              lead={
                <StepRing
                  state="done"
                  number={2}
                  doneLabel={text.stepVersion(data.version, data.draft?.byReziproq ?? false)}
                  size="sm"
                />
              }
              title={text.stepVersion(data.version, data.draft?.byReziproq ?? false)}
              {...(data.draft?.at || approval.step === 'draft'
                ? {
                    detail: text.stepVersionDetail(
                      data.draft?.at ? format.dateTime(data.draft.at) : null,
                    ),
                  }
                : {})}
              wrap
            />
            <Row
              lead={
                <StepRing
                  state={stepState(
                    approval.step === 'supplier' || approval.step === 'approved',
                    approval.step === 'sponsor',
                  )}
                  number={3}
                  doneLabel={text.stepInternal}
                  size="sm"
                />
              }
              title={text.stepInternal}
              detail={text.stepInternalDetail(
                approval.step === 'approved'
                  ? (data.valid?.buyerName ?? approval.sponsorName)
                  : approval.sponsorName,
                approval.step === 'approved' && data.valid?.buyerAt
                  ? day(data.valid.buyerAt)
                  : null,
              )}
              wrap
            />
            <Row
              lead={
                <StepRing
                  state={stepState(approval.step === 'approved', approval.step === 'supplier')}
                  number={4}
                  doneLabel={text.stepSupplier(supplier)}
                  size="sm"
                />
              }
              title={text.stepSupplier(supplier)}
              detail={text.stepSupplierDetail(
                approval.step === 'approved'
                  ? (data.valid?.supplierName ?? data.supplierContact)
                  : data.supplierContact,
                approval.step === 'approved' && data.valid ? day(data.valid.approvedAt) : null,
              )}
              wrap
            />
            <Row
              lead={
                <StepRing
                  state={stepState(approval.step === 'approved', false)}
                  number={5}
                  doneLabel={text.stepValid}
                  size="sm"
                />
              }
              title={text.stepValid}
              detail={text.stepValidDetail(
                data.version,
                approval.step === 'approved' && data.valid ? day(data.valid.approvedAt) : null,
              )}
              wrap
            />
          </RowGroup>
          {kpis.length > 0 && (
            <RowGroup label={text.scorecardLabel}>
              <Row
                href={`/beziehungen/${relationshipId}#scorecard`}
                renderLink={routerLink}
                title={text.scorecardTitle(kpis.length)}
                detail={text.scorecardDetail(kpis.slice(0, 3).map(kpiText), kpis.length - 3)}
                wrap
              />
            </RowGroup>
          )}
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            <p className="text-base">{text.privateText(supplier)}</p>
          </PrivateNote>
          <RowGroup>
            <Row
              href={`/beziehungen/${relationshipId}/wert`}
              renderLink={routerLink}
              title={text.toAccount}
            />
          </RowGroup>
          {/* GP-01 Regel 2: Die vorige Version bleibt lesbar. Liegt eine neue Version vor, nennt die
              Zeile die geltende wie die Vorlage; gilt der Plan, steht das schon unter dem Titel. */}
          {data.valid && (
            <RowGroup>
              <Row
                href={`/lieferanten/${relationshipId}/plan/versionen`}
                renderLink={routerLink}
                {...(approval.step === 'approved'
                  ? { title: text.versionsTitle, detail: text.versionsDetail }
                  : {
                      title: text.validTitle(data.valid.version),
                      detail: text.validDetail(day(data.valid.approvedAt)),
                    })}
                wrap
              />
            </RowGroup>
          )}
          {/* E-K4-30, bewusste Abweichung von P-Freigabe (die Vorlage zeigt nur): Bis der Plan selbst
              bearbeitet, führt „Im Plan arbeiten“ zu den Seiten dafür unter /lieferanten/<id>/plan. */}
          {data.canEdit && (
            <RowGroup label={text.workLabel}>
              <Row
                href={`/lieferanten/${relationshipId}/plan/themen`}
                renderLink={routerLink}
                title={text.workTopics}
              />
              <Row
                href={`/lieferanten/${relationshipId}/plan/initiativen/neu`}
                renderLink={routerLink}
                title={text.workInitiative}
              />
              <Row
                href={`/lieferanten/${relationshipId}/plan/freigabe`}
                renderLink={routerLink}
                title={text.workVersions}
              />
            </RowGroup>
          )}
        </aside>
      </div>
    </div>
  );
}
