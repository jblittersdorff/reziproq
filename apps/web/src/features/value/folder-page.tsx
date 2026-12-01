import type { ValueFolder, ValueFolderAttention } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { LockIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { NextStep } from '@/components/ui/next-step';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat, type SoWhatPoint } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { StepRing } from '@/components/ui/step-ring';
import { Textarea } from '@/components/ui/textarea';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import {
  ApiError,
  confirmValueFolder,
  deferValueFolder,
  releaseValueFolder,
  valueFolderQueryOptions,
} from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useMessages, useT } from '@/lib/i18n';
import { useKilo } from './results-page';
import { valueMessages } from './value-messages';

// WK-01 (K4-c.3), nach Vorlage W-Pruefung: Mappe „Wirkung freigeben“. Jede Zahl kommt aus der Engine;
// Reziproq formuliert nur die Sätze, aus den Zahlen und ohne Modell (G-6). Abweichungen von der
// Vorlage: Option B heißt „Zurückstellen“ wie in WK-01 (E-K4-13); das Controlling sieht in derselben
// Mappe „Bestätigen“ mit „Initiative ist realisiert (R5)“ (E-K4-14, E-K4-15).

type Text = (typeof valueMessages)['de'];

export function ValueFolderPage({ id }: { id: string }) {
  const text = useMessages(valueMessages);
  const accessToken = useToken();
  const client = useQueryClient();
  const navigate = useNavigate();
  const query = useQuery({
    ...valueFolderQueryOptions(accessToken, id),
    enabled: accessToken !== '',
  });
  useDocumentTitle(query.data ? text.folderTitle(query.data) : text.folderTitleBare);
  // K4-c.5 (E-K4-18): über die Anfrage geöffnet, gilt danach die Adresse der Buchung des ersten Monats
  const canonical = query.data?.id;
  useEffect(() => {
    if (!canonical || canonical === id) return;
    client.setQueryData(['wert', 'mappe', canonical], query.data);
    void navigate({ to: '/mappe/$art/$id', params: { art: 'wert', id: canonical }, replace: true });
  }, [canonical, id, client, navigate, query.data]);
  if (query.isError) {
    const denied = query.error instanceof ApiError && query.error.status === 403;
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.folderTitleBare} />
        {denied ? (
          <EmptyState
            size="lg"
            icon={<LockIcon aria-hidden />}
            title={text.folderDeniedTitle}
            description={text.folderDenied}
          />
        ) : (
          <ErrorState title={text.folderFailed} />
        )}
      </div>
    );
  }
  if (!query.data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.folderTitleBare} />
        <LoadingState label={text.folderLoading} />
      </div>
    );
  }
  return <Folder data={query.data} text={text} />;
}

function Folder({ data, text }: { data: ValueFolder; text: Text }) {
  const kilo = useKilo();
  const accessToken = useToken();
  const client = useQueryClient();
  // Vorlage W-Pruefung: „24,0 T€“; gesichert heute und danach in ganzen Tausend („412 → 436 T€“)
  const thousands = (cents: number) => kilo(cents, data.currency, 1);
  const whole = (cents: number) => kilo(cents, data.currency);
  const [reason, setReason] = useState('');
  const [deferring, setDeferring] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [realized, setRealized] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const realizedId = useId();
  const reasonId = useId();
  const done = (next: ValueFolder, status: string) => {
    client.setQueryData(['wert', 'mappe', data.id], next);
    void client.invalidateQueries({ queryKey: ['wert'] });
    setMessage(status);
    setReason('');
    setDeferring(false);
    setDeclining(false);
  };
  const release = useMutation({
    mutationFn: () => releaseValueFolder(accessToken, data.id, data.token),
    onSuccess: (next) => done(next, text.releasedStatus(data.controlling)),
  });
  const defer = useMutation({
    mutationFn: () => deferValueFolder(accessToken, data.id, reason),
    onSuccess: (next) => done(next, text.deferredStatus(data.owner)),
  });
  const confirm = useMutation({
    mutationFn: (
      input: { result: 'confirmed'; realized: boolean } | { result: 'declined'; reason: string },
    ) => confirmValueFolder(accessToken, data.id, input),
    onSuccess: (next) =>
      done(next, next.state === 'bestaetigt' ? text.confirmedStatus : text.declinedStatus),
  });
  const failed = release.isError || defer.isError || confirm.isError;
  const from = data.months[0]?.month ?? '';
  const to = data.months.at(-1)?.month ?? '';
  const below = data.attention.find(
    (hint): hint is Extract<ValueFolderAttention, { kind: 'below_plan' }> =>
      hint.kind === 'below_plan',
  );
  const saving = savingOf(data);
  const quarter = text.quarterOrSpan(from, to);
  const ownerFirst = data.owner;
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={text.folderTitle(data)}
        where={text.folderWhere(
          data.relationshipName,
          thousands(data.cents),
          text.valueTypes[data.valueType],
        )}
        back={
          <BackLink
            label={text.backToAccount(data.relationshipName)}
            href={`/beziehungen/${data.relationshipId}/wert`}
            renderLink={routerLink}
          />
        }
      />
      {message && <StatusLine message={message} onHidden={() => setMessage(null)} />}
      {failed && <StatusLine tone="warning" message={text.folderActionFailed} />}
      {data.rejection && (
        <StatusLine
          tone="warning"
          message={text.rejectedLine(data.rejection.byName, data.rejection.reason)}
        />
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {data.can.release && (
            <NextStep
              eyebrow={text.recommendationEyebrow}
              title={text.recommendation(below?.month ?? null)}
              text={text.recommendationText(
                data.rule.templateVersion,
                data.evidence?.text ?? null,
                saving?.since ?? null,
              )}
              action={
                <Button
                  variant="mint"
                  size="hero"
                  loading={release.isPending}
                  onClick={() => release.mutate()}
                >
                  {text.optionRelease}
                </Button>
              }
              secondary={
                <Button variant="dark" size="lg" onClick={() => setDeferring(true)}>
                  {text.optionDefer}
                </Button>
              }
            />
          )}
          {data.can.confirm && (
            <NextStep
              eyebrow={text.confirmEyebrow(data.release?.byName ?? '')}
              title={text.confirmTitle(data.initiativeTitle, quarter, thousands(data.cents))}
              text={
                <span className="flex flex-col gap-3">
                  <span>{text.confirmText}</span>
                  <label htmlFor={realizedId} className="flex items-center gap-2.5">
                    <Checkbox
                      id={realizedId}
                      checked={realized}
                      onCheckedChange={(value) => setRealized(value === true)}
                    />
                    {text.realizedLabel}
                  </label>
                </span>
              }
              action={
                <Button
                  variant="mint"
                  size="hero"
                  loading={confirm.isPending}
                  onClick={() => confirm.mutate({ result: 'confirmed', realized })}
                >
                  {text.confirmAction}
                </Button>
              }
              secondary={
                <Button variant="dark" size="lg" onClick={() => setDeclining(true)}>
                  {text.declineAction}
                </Button>
              }
            />
          )}
          {!data.can.release && !data.can.confirm && (
            <RowGroup>
              <Row title={text.folderState(data)} detail={text.folderStateDetail(data)} wrap />
            </RowGroup>
          )}
          <ValueCircuit data={data} />
          {(data.can.release || deferring) && (
            <RowGroup label={text.optionsLabel}>
              <Row
                title={`A · ${text.optionRelease}`}
                detail={text.optionReleaseDetail(
                  thousands(data.cents),
                  text.valueTypes[data.valueType],
                  data.pnlLine,
                )}
                value={<Badge variant="success">{text.recommended}</Badge>}
                wrap
              />
              <Row
                title={`B · ${text.optionDefer}`}
                detail={text.optionDeferDetail(ownerFirst)}
                wrap
                control={
                  deferring ? undefined : (
                    <Button variant="outline" onClick={() => setDeferring(true)}>
                      {text.optionDefer}
                    </Button>
                  )
                }
              />
              <Row
                title={`C · ${text.optionRule}`}
                detail={text.optionRuleDetail(data.rule.templateVersion)}
                href={`/lieferanten/${data.relationshipId}/wirkung/initiativen/${data.initiativeId}/baseline`}
                renderLink={routerLink}
                wrap
              />
            </RowGroup>
          )}
          {(deferring || declining) && (
            <section
              aria-label={deferring ? text.optionDefer : text.declineAction}
              className="flex flex-col gap-3 rounded-lg bg-card p-5"
            >
              <label htmlFor={reasonId} className="flex flex-col gap-2 font-semibold">
                {deferring ? text.deferReason(ownerFirst) : text.declineReason(data.owner)}
                <Textarea
                  id={reasonId}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  maxLength={1000}
                  rows={3}
                />
              </label>
              <div className="flex flex-wrap gap-3">
                <Button
                  disabled={reason.trim().length === 0}
                  loading={defer.isPending || confirm.isPending}
                  onClick={() =>
                    deferring
                      ? defer.mutate()
                      : confirm.mutate({ result: 'declined', reason: reason.trim() })
                  }
                >
                  {deferring ? text.deferSend : text.declineSend}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setDeferring(false);
                    setDeclining(false);
                  }}
                >
                  {text.cancel}
                </Button>
              </div>
            </section>
          )}
          {data.deferrals.length > 0 && (
            <RowGroup label={text.deferralsLabel}>
              {data.deferrals.map((entry) => (
                <Row
                  key={entry.at}
                  title={entry.reason}
                  detail={text.deferralBy(entry.byName, entry.at)}
                  wrap
                />
              ))}
            </RowGroup>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.nextLabel}>
            <Row
              lead={<StepRing state="done" number={1} doneLabel={text.stepEngine} size="sm" />}
              title={text.stepEngine}
              detail={text.stepEngineDetail(data.computedAt, from, to)}
              wrap
            />
            <Row
              lead={
                <StepRing
                  state={data.state === 'in_pruefung' ? 'current' : 'done'}
                  number={2}
                  doneLabel={text.stepRelease}
                  size="sm"
                />
              }
              title={text.stepRelease}
              detail={
                data.release
                  ? text.stepReleaseDone(data.release.byName, data.release.at)
                  : text.stepReleaseDetail
              }
              wrap
            />
            <Row
              lead={
                <StepRing
                  state={
                    data.state === 'bestaetigt'
                      ? 'done'
                      : data.state === 'freigegeben'
                        ? 'current'
                        : 'open'
                  }
                  number={3}
                  doneLabel={text.stepConfirm}
                  size="sm"
                />
              }
              title={text.stepConfirm}
              detail={
                data.confirmation
                  ? text.stepConfirmDone(data.confirmation.byName, data.confirmation.at)
                  : text.stepConfirmDetail(data.controlling)
              }
              wrap
            />
            <Row
              lead={
                <StepRing
                  state={data.state === 'bestaetigt' ? 'done' : 'open'}
                  number={4}
                  doneLabel={text.stepAccount}
                  size="sm"
                />
              }
              title={text.stepAccount}
              detail={text.stepAccountDetail(
                whole(data.securedNowCents),
                whole(data.securedAfterCents),
              )}
              wrap
            />
          </RowGroup>
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            <p className="text-base">{text.privateText(data.relationshipName)}</p>
          </PrivateNote>
        </aside>
      </div>
    </div>
  );
}

const savingOf = (data: ValueFolder) =>
  data.attention.find(
    (hint): hint is Extract<ValueFolderAttention, { kind: 'saving_drops' }> =>
      hint.kind === 'saving_drops',
  );

/**
 * WK-01 (K4-c.4): Aussage der Engine mit Regel, Nachweis und Achtung, darunter der Rechenweg je
 * Monat. Dieselbe Darstellung in der Mappe und auf der Linkseite des Controllings (/b/<Token>).
 */
export function ValueCircuit({ data }: { data: ValueFolder }) {
  const text = useMessages(valueMessages);
  const t = useT();
  const format = useFormat();
  const kilo = useKilo();
  const euro = (cents: number) =>
    format.money({ amountCents: cents, currency: data.currency }, { wholeUnits: true });
  const unit = (cents: number) => format.money({ amountCents: cents, currency: data.currency });
  const saving = savingOf(data);
  const from = data.months[0]?.month ?? '';
  const to = data.months.at(-1)?.month ?? '';
  const ruleText = t.impact.leverRules[data.lever] ?? '';
  const baseline =
    data.lever === 'price' && data.rule.baseline.price_old
      ? text.baselinePrice(unit(Number(data.rule.baseline.price_old)))
      : null;
  const points: SoWhatPoint[] = [
    {
      key: 'regel',
      status: text.pointRule,
      tone: 'neutral',
      text: [ruleText, baseline, data.rule.frozenAt ? text.frozen(data.rule.frozenAt) : null]
        .filter(Boolean)
        .join(', '),
    },
    ...(data.evidence
      ? [
          {
            key: 'nachweis',
            status: text.pointEvidence,
            tone: 'success' as const,
            text: text.evidenceLine(data.evidence.text, data.evidence.byName, data.evidence.at),
          },
        ]
      : []),
    ...(saving
      ? [
          {
            key: 'achtung',
            status: text.pointAttention,
            tone: 'warning' as const,
            text: text.savingDrops(unit(saving.fromCents), unit(saving.toCents)),
          },
        ]
      : []),
  ];
  return (
    <>
      <SoWhat
        heading={text.engineHeading}
        sources={text.engineSources}
        statement={text.engineStatement(
          data.initiativeTitle,
          text.quarterOrSpan(from, to),
          kilo(data.cents, data.currency, 1),
          data.planDeviationPct,
        )}
        points={points}
      />
      <RowGroup label={text.circuitLabel}>
        {data.months.map((month) => (
          <Row
            key={month.month}
            title={text.monthName(month.month)}
            detail={[
              data.lever === 'price' && month.inputs.price_new && month.inputs.quantity
                ? text.priceTimes(
                    unit(Number(month.inputs.price_new)),
                    format.number(Number(month.inputs.quantity)),
                  )
                : null,
              month.planCents === null ? null : text.plan(euro(month.planCents)),
            ]
              .filter(Boolean)
              .join(' · ')}
            value={euro(month.cents)}
            valueTone="strong"
            wrap
          />
        ))}
        <Row
          title={text.sum}
          {...(data.planCents === null ? {} : { detail: text.plan(euro(data.planCents)) })}
          value={euro(data.cents)}
          valueTone="strong"
        />
      </RowGroup>
      <p className="px-1 text-muted-foreground text-sm">{text.circuitNote}</p>
    </>
  );
}
