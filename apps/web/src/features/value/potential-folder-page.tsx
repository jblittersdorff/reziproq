import type { ValuePotentialFolder } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { Mirror } from '@/components/ui/mirror';
import { NextStep } from '@/components/ui/next-step';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { StepRing } from '@/components/ui/step-ring';
import { Textarea } from '@/components/ui/textarea';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { adoptOpportunity, dismissOpportunity, valuePotentialQueryOptions } from '@/lib/api';
import { useMessages } from '@/lib/i18n';
import { potentialSources, usePotentialFormat } from './potential-format';
import { potentialMessages } from './potential-messages';

// WK-01 (K4-d.4, E-K4-23, E-K4-24), nach Vorlage K1-Mappe: Mappe „Wertpotenzial fürs JBP“. Jede Zahl
// kommt aus dem Rechenweg der Wert-Engine (G-6). Abweichungen von der Vorlage: Option B nennt den
// Lieferanten statt einer Person (die Ansprechperson für Preise steht nicht als Feld bereit) und
// kostet die Tage bis zur Frist der Beiträge; die Herleitung nennt ihre Quellen ohne „Ziel
// Leiterplatten 2027“ (Warengruppen kommen nach K5, G-9).

export function PotentialFolderPage({ id }: { id: string }) {
  const text = useMessages(potentialMessages);
  const accessToken = useToken();
  const query = useQuery({
    ...valuePotentialQueryOptions(accessToken, id),
    enabled: accessToken !== '',
  });
  useDocumentTitle(query.data ? text.documentTitle(query.data.potential.title) : text.title);
  const back = <BackLink label={text.back} href="/heute" renderLink={routerLink} />;
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.title} back={back} />
        <ErrorState
          title={text.failed}
          action={
            <Button variant="secondary" onClick={() => query.refetch()}>
              {text.retry}
            </Button>
          }
        />
      </div>
    );
  }
  if (!query.data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.title} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  return <Folder data={query.data} />;
}

/** Wochentag und Datum in Berlin, z. B. „Freitag, 04.12.“ */
export function useMeetingDay() {
  const { locale } = usePotentialFormat('EUR');
  return (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      timeZone: 'Europe/Berlin',
    }).format(new Date(iso));
}

function Folder({ data }: { data: ValuePotentialFolder }) {
  const text = useMessages(potentialMessages);
  const accessToken = useToken();
  const client = useQueryClient();
  const format = usePotentialFormat(data.potential.currency);
  const meetingDay = useMeetingDay();
  const reasonId = useId();
  const [adjusting, setAdjusting] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const { potential, supplier } = data;
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['wert', 'potenziale', potential.id] }),
      client.invalidateQueries({ queryKey: ['heute'] }),
      client.invalidateQueries({ queryKey: ['suppliers', data.relationshipId, 'wertpotenziale'] }),
      client.invalidateQueries({ queryKey: ['wert'] }),
    ]);
  };
  const adopt = useMutation({
    mutationFn: (topic: { title: string; description: string }) =>
      adoptOpportunity(accessToken, data.relationshipId, potential.id, topic),
    onSuccess: async () => {
      setAdjusting(false);
      setMessage(text.adopted);
      await refresh();
    },
  });
  const dismiss = useMutation({
    mutationFn: () =>
      dismissOpportunity(accessToken, data.relationshipId, potential.id, reason.trim()),
    onSuccess: async () => {
      setDismissing(false);
      await refresh();
    },
  });
  const open = potential.status === 'new';
  const decide = open && data.canDecide;
  const buyer = format.amount(potential.buyer.low, potential.buyer.high);
  const estimate = potential.supplier
    ? format.amount(potential.supplier.low, potential.supplier.high)
    : null;
  const step = (key: string) => potential.steps.find((entry) => entry.key === key);
  const concession = step('price_concession');
  const rush = step('rush_orders');
  const volume = step('annual_volume_cents');
  const concessionText = concession ? format.rate(concession.low) : null;
  const meeting = data.meeting ? meetingDay(data.meeting.startsAt) : null;
  const contributions = data.meeting?.contributionsDue ?? null;
  // Kalendertage von heute bis zur Frist der Beiträge (Berlin); vorbei: keine Angabe
  const daysLeft = contributions
    ? Math.round((Date.parse(format.isoDay(contributions)) - Date.parse(data.today)) / 86_400_000)
    : null;
  const evidence = [
    rush ? text.evidenceRush(format.number(rush.low)) : null,
    volume ? text.evidenceVolume(format.big(Number(volume.low))) : null,
    concessionText ? text.evidenceConcession(concessionText) : null,
    data.rate ? text.evidenceRate : null,
  ].filter((entry): entry is string => entry !== null);
  const share =
    potential.supplier && potential.buyer.high > 0
      ? Math.min(100, Math.round((potential.supplier.high / potential.buyer.high) * 100))
      : null;
  const decidedAt = potential.status === 'new' ? null : text.stepDecided;
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={text.title}
        where={text.where([supplier, data.materialGroup, meeting ? text.meetingOn(meeting) : null])}
        back={<BackLink label={text.back} href="/heute" renderLink={routerLink} />}
      />
      {message && <StatusLine message={message} onHidden={() => setMessage(null)} />}
      {(adopt.isError || dismiss.isError) && (
        <StatusLine tone="warning" message={text.actionFailed} />
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {decide ? (
            <NextStep
              eyebrow={text.kicker}
              title={estimate ? text.recommendationAsk(supplier) : text.recommendation}
              text={
                concessionText && rush
                  ? text.recommendationForecast(concessionText, buyer, supplier)
                  : text.recommendationText(potential.title, buyer, supplier)
              }
              action={
                <Button
                  variant="mint"
                  size="hero"
                  aria-label={text.adoptLabel(potential.title)}
                  loading={adopt.isPending && !adjusting}
                  onClick={() => adopt.mutate(data.proposal)}
                >
                  {text.adopt}
                </Button>
              }
              secondary={
                <Button variant="dark" size="lg" onClick={() => setAdjusting(true)}>
                  {text.adjust}
                </Button>
              }
            />
          ) : (
            <RowGroup>
              <Row
                title={
                  potential.status === 'adopted'
                    ? text.stateAdopted(data.topic?.title ?? potential.title)
                    : potential.status === 'dismissed'
                      ? text.stateDismissed
                      : open
                        ? text.stateReadOnly
                        : text.stateOther
                }
                detail={
                  potential.status === 'adopted'
                    ? text.stateAdoptedDetail(supplier)
                    : potential.status === 'dismissed'
                      ? text.stateDismissedDetail
                      : open
                        ? text.stateReadOnlyDetail
                        : text.stateOtherDetail
                }
                wrap
              />
            </RowGroup>
          )}
          <SoWhat
            heading={text.summaryHeading}
            sources={text.summarySources}
            statement={data.statement ?? text.statementFallback}
            source={estimate ? text.mirrorNote(supplier) : undefined}
          >
            <Mirror
              label={text.mirrorLabel(buyer, supplier, estimate ?? '–')}
              own={{ percent: 100, text: text.mirrorOwn, value: `+${buyer} EBIT` }}
              counterpart={{
                percent: share,
                text: text.mirrorCounterpart(supplier),
                value: estimate ? `+${estimate}` : '–',
              }}
            />
          </SoWhat>
          {decide && (
            <RowGroup label={text.optionsLabel}>
              <Row
                title={text.optionA}
                detail={text.optionADetail(buyer, supplier, estimate ?? '–')}
                value={<Badge variant="success">{text.recommended}</Badge>}
                wrap
              />
              <Row
                title={text.optionB(supplier)}
                detail={text.optionBDetail(contributions ? format.dayMonth(contributions) : null)}
                {...(daysLeft && daysLeft > 0
                  ? { value: text.optionBCost(daysLeft), valueTone: 'muted' as const }
                  : {})}
                wrap
              />
              <Row
                title={text.optionC}
                detail={text.optionCDetail}
                wrap
                control={
                  dismissing ? undefined : (
                    <Button variant="outline" onClick={() => setDismissing(true)}>
                      {text.dismiss}
                    </Button>
                  )
                }
              />
            </RowGroup>
          )}
          {dismissing && (
            <section
              aria-label={text.dismiss}
              className="flex flex-col gap-3 rounded-lg bg-card p-5"
            >
              <label htmlFor={reasonId} className="flex flex-col gap-2 font-semibold">
                {text.dismissReason}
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
                  loading={dismiss.isPending}
                  onClick={() => dismiss.mutate()}
                >
                  {text.dismissSend}
                </Button>
                <Button variant="outline" onClick={() => setDismissing(false)}>
                  {text.cancel}
                </Button>
              </div>
            </section>
          )}
          <RowGroup label={text.evidenceLabel}>
            <Row
              href={`/warum/${potential.id}`}
              title={text.evidence(potentialSources(data).length)}
              detail={evidence.join(', ')}
              renderLink={routerLink}
              wrap
            />
          </RowGroup>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.nextLabel}>
            <Row
              lead={<StepRing state="done" number={1} doneLabel={text.stepFound} size="sm" />}
              title={text.stepFound}
              detail={text.stepFoundDetail(format.dateTime(data.run?.at ?? potential.createdAt))}
              wrap
            />
            <Row
              lead={
                <StepRing
                  state={open ? 'current' : 'done'}
                  number={2}
                  doneLabel={text.stepDecide}
                  size="sm"
                />
              }
              title={text.stepDecide}
              detail={decidedAt ?? text.stepDecideToday}
              wrap
            />
            <Row
              lead={
                <StepRing
                  state={potential.status === 'adopted' ? 'done' : 'open'}
                  number={3}
                  doneLabel={text.stepTopic}
                  size="sm"
                />
              }
              title={text.stepTopic}
              detail={text.stepTopicDetail(supplier)}
              wrap
            />
            <Row
              lead={<StepRing state="open" number={4} doneLabel={text.stepMeetingNext} size="sm" />}
              title={meeting ? text.stepMeeting(meeting) : text.stepMeetingNext}
              detail={text.stepMeetingDetail}
              wrap
            />
          </RowGroup>
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            <p className="text-base">{text.privateText(supplier)}</p>
          </PrivateNote>
        </aside>
      </div>
      {adjusting && (
        <AdjustSheet
          data={data}
          pending={adopt.isPending}
          onClose={() => setAdjusting(false)}
          onSave={(topic) => adopt.mutate(topic)}
        />
      )}
    </div>
  );
}

/** „Anpassen“ als Blatt (E-K0-01): Titel und Text, die der Lieferant sieht, ohne Zahl */
function AdjustSheet({
  data,
  pending,
  onClose,
  onSave,
}: {
  data: ValuePotentialFolder;
  pending: boolean;
  onClose: () => void;
  onSave: (topic: { title: string; description: string }) => void;
}) {
  const text = useMessages(potentialMessages);
  const [title, setTitle] = useState(data.proposal.title);
  const [description, setDescription] = useState(data.proposal.description);
  const [invalid, setInvalid] = useState(false);
  return (
    <Sheet
      open
      onClose={onClose}
      title={text.adjustTitle}
      subtitle={text.adjustSubtitle(data.supplier)}
      closeLabel={text.cancel}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (title.trim() === '') {
            setInvalid(true);
            return;
          }
          onSave({ title: title.trim(), description: description.trim() });
        }}
      >
        <FormField label={text.topicTitle} {...(invalid ? { error: text.topicInvalid } : {})}>
          {(field) => (
            <Input
              {...field}
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </FormField>
        <FormField label={text.topicText(data.supplier)}>
          {(field) => (
            <Textarea
              {...field}
              value={description}
              maxLength={2000}
              rows={5}
              onChange={(event) => setDescription(event.target.value)}
            />
          )}
        </FormField>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={pending}>
            {text.adopt}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            {text.cancel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
