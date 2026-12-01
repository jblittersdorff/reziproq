import {
  type AgendaRelease,
  agendaMinutes,
  agendaText,
  type BriefContent,
  type BriefPart,
  type BriefValue,
  briefContentSchemas,
  type ContributionStatus,
  type AiDraft as Draft,
  type MeetingBrief,
  withStartTimes,
} from '@reziproq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { AiDraft, type DraftSource } from '@/components/ui/ai-draft';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { Mirror } from '@/components/ui/mirror';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PrivateNote } from '@/components/ui/private-note';
import { ReleaseDialog } from '@/components/ui/release-dialog';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SectionCard } from '@/components/ui/section-card';
import { StatusLine } from '@/components/ui/status-line';
import { useMe } from '@/features/auth/use-me';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import {
  agendaRelease,
  agentsQueryOptions,
  briefQueryOptions,
  decideBrief,
  editBriefAgenda,
  releaseAgenda,
  sendBriefQuestion,
  startAgent,
} from '@/lib/api';
import { useLocale, useMessages, useT } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { DeckRow } from './deck-page';
import { MeetingDocuments } from './meeting-documents';
import { prepareMessages } from './prepare-messages';

// TE-01 (K3-b.2, E-K3-12 bis E-K3-14, Vorlage Termin-Briefing): Phase Vorbereiten. Links Als
// Nächstes, Das Wichtigste, Ziele (privat) und die Agenda; rechts was intern zu klären ist, was der
// Lieferant fragen wird, Offen bis zum Termin, Teilnehmende, Danach im Termin und woraus das
// Briefing entsteht. Offene Entwürfe tragen den Mint-Rand mit Quellen (Designsprache Regel 7).
// Bewusst abweichend von der Vorlage: Spiegel und Stand der Beiträge sowie das Deck fehlen bis
// K3-c und K3-d (E-K3-14); „Agenda freigeben“ und „Morgen erinnern“ kommen mit K3-c (E-K3-13).

type Entry = MeetingBrief['parts'][BriefPart];

/** Offener Entwurf, sonst übernommener Stand eines Teils, geprüft */
function partOf<P extends BriefPart>(brief: MeetingBrief, part: P) {
  const entry = brief.parts[part] as Entry;
  const shown = (entry.draft ?? entry.accepted) as (Draft & { data: unknown }) | null;
  if (!shown) return null;
  const parsed = briefContentSchemas[part].safeParse(shown.data);
  return parsed.success ? { draft: shown, data: parsed.data as BriefContent[P] } : null;
}

const sourcesOf = (draft: Draft): DraftSource[] => {
  const seen = new Map<string, DraftSource>();
  for (const claim of draft.claims ?? []) {
    for (const source of claim.sources) {
      const key = `${source.objectType}-${source.objectId}-${source.title}`;
      if (!seen.has(key)) seen.set(key, { key, label: source.title });
    }
  }
  return [...seen.values()].slice(0, 6);
};

const zone = 'Europe/Berlin';

/** Chip je Stand eines Beitrags (BE-01): liegt vor grün, offen gelb, automatisch Mint */
const statusTone = {
  automatisch: 'shared',
  liegt_vor: 'success',
  offen: 'warning',
  angefragt: 'warning',
  fehlt: 'danger',
} as const satisfies Record<ContributionStatus, string>;

/** „18.11.“ zu 2026-11-18 */
const shortDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

function useDates() {
  const { locale } = useLocale();
  const tag = locale === 'de' ? 'de-DE' : 'en-GB';
  const weekday = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: zone });
  const dayMonth = new Intl.DateTimeFormat(tag, {
    day: '2-digit',
    month: '2-digit',
    timeZone: zone,
  });
  const time = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', timeZone: zone });
  // de-DE schreibt „27.11.“ schon mit Punkt
  const short = (iso: string) => dayMonth.format(new Date(iso));
  return {
    /** „Fr 27.11.“ */
    due: (iso: string) => `${weekday.format(new Date(iso)).replace('.', '')} ${short(iso)}`,
    /** „20.11., 14:05“ */
    stamp: (iso: string) => `${short(iso)}, ${time.format(new Date(iso))}`,
    /** „27.11.“ */
    short,
  };
}

export function PreparePhase({
  relationshipId,
  meetingId,
  supplier,
  transcript,
  more,
}: {
  relationshipId: string;
  meetingId: string;
  supplier: string;
  /** Transkript-Einstellung des Termins (IN-05) unter „Danach im Termin“ */
  transcript: ReactNode;
  /** Termin bearbeiten, Pre-Read und seine Zusammenfassung (QBR-06, QBR-07), unten links */
  more: ReactNode;
}) {
  const t = useT();
  const text = t.meetings.brief;
  const own = useMessages(prepareMessages);
  const dates = useDates();
  const accessToken = useToken();
  const client = useQueryClient();
  const me = useMe();
  const options = briefQueryOptions(accessToken, relationshipId, meetingId);
  const query = useQuery({
    ...options,
    enabled: accessToken !== '',
    refetchInterval: (state) => (state.state.data?.freshness.running ? 3000 : false),
  });
  const agents = useQuery({ ...agentsQueryOptions(accessToken), enabled: accessToken !== '' });
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'success' | 'warning' } | null>(
    null,
  );
  const [release, setRelease] = useState<AgendaRelease | null>(null);
  const [skip, setSkip] = useState<string[]>([]);
  const brief = query.data;
  if (query.isError) {
    // Ohne Briefing bleiben Transkript, Termin bearbeiten und Pre-Read erreichbar
    return (
      <div className="flex flex-col gap-5.5">
        <ErrorState title={text.failed} />
        {transcript}
        {more}
      </div>
    );
  }
  if (!brief) return <LoadingState label={text.loading} />;
  const agent = agents.data?.agents.find((entry) => entry.key === 'meeting_brief');
  const canRun = brief.canDecide && Boolean(agent?.enabled);

  const act = async (key: string, work: () => Promise<MeetingBrief>, note: string) => {
    setBusy(key);
    setMessage(null);
    try {
      client.setQueryData(options.queryKey, await work());
      await client.invalidateQueries({ queryKey: ['termine'] });
      setMessage({ text: note, tone: 'success' });
    } catch {
      setMessage({ text: text.failed, tone: 'warning' });
    } finally {
      setBusy(null);
    }
  };
  const decide = (draft: Draft, decision: 'uebernehmen' | 'verwerfen', note: string) =>
    act(
      `${draft.id}-${decision}`,
      () => decideBrief(accessToken, relationshipId, meetingId, draft.id, decision),
      note,
    );
  const rerun = async () => {
    if (!agent) return;
    setBusy('rerun');
    setMessage(null);
    try {
      await startAgent(accessToken, agent.id, { relationshipId, meetingId, isTest: false });
      await client.invalidateQueries({ queryKey: options.queryKey });
      setMessage({ text: text.running, tone: 'success' });
    } catch {
      setMessage({ text: text.rerunRefused, tone: 'warning' });
    } finally {
      setBusy(null);
    }
  };
  const decision = (draft: Draft, acceptLabel: string, acceptNote: string) =>
    brief.canDecide && draft.status === 'draft' ? (
      <>
        <Button
          size="sm"
          variant="secondary"
          loading={busy === `${draft.id}-uebernehmen`}
          onClick={() => void decide(draft, 'uebernehmen', acceptNote)}
        >
          {acceptLabel}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          loading={busy === `${draft.id}-verwerfen`}
          onClick={() => void decide(draft, 'verwerfen', text.discarded)}
        >
          {text.discard}
        </Button>
      </>
    ) : null;

  // BE-01 (K3-c.2): Dialog „Agenda freigeben“; ohne Adresse oder Konto ist eine Anfrage abgewählt
  const openRelease = async () => {
    setBusy('release');
    setMessage(null);
    try {
      const data = await agendaRelease(accessToken, relationshipId, meetingId);
      setSkip(data.requests.filter((entry) => !entry.reachable).map((entry) => entry.key));
      setRelease(data);
    } catch {
      setMessage({ text: text.failed, tone: 'warning' });
    } finally {
      setBusy(null);
    }
  };
  const confirmRelease = async () => {
    if (!release) return;
    const count = release.requests.filter(
      (entry) => entry.reachable && !skip.includes(entry.key),
    ).length;
    await act(
      'release-confirm',
      () => releaseAgenda(accessToken, relationshipId, meetingId, { token: release.token, skip }),
      own.release.done(count),
    );
    setRelease(null);
  };

  const situation = partOf(brief, 'situation');
  const goals = partOf(brief, 'goals');
  const agenda = partOf(brief, 'agenda');
  const internal = partOf(brief, 'internalQuestions');
  const expected = partOf(brief, 'expectedQuestions');
  const risks = partOf(brief, 'risks');
  const openPoints = partOf(brief, 'openPoints');
  const empty = !situation && !goals && !agenda;
  const ownName = me.data?.organization?.name ?? text.sideYou;
  const goalValue = (objectId: string | null) =>
    objectId ? (brief.values.find((entry) => entry.objectId === objectId) ?? null) : null;
  const valueText = (value: BriefValue | null) => {
    if (!value) return own.noValue;
    const k = (cents: number) =>
      new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(cents / 100_000);
    const kind = own.impactKinds[value.impactType] ?? value.impactType;
    return own.value(
      k(value.lowCents),
      value.highCents !== value.lowCents ? k(value.highCents) : null,
      kind,
    );
  };

  // Ziele: der offene Entwurf, sonst die übernommenen Ziele des Termins (E-K3-12)
  const goalRows =
    goals?.draft.status === 'draft'
      ? goals.data.goals.map((goal, index) => ({
          key: goal.key,
          position: index + 1,
          title: goal.title,
          achievedWhen: goal.reachedWhen,
          value: goalValue(goal.ref.objectType === 'value_opportunity' ? goal.ref.objectId : null),
        }))
      : brief.goals.map((goal) => ({
          key: goal.id,
          position: goal.position,
          title: goal.title,
          achievedWhen: goal.achievedWhen,
          value: goalValue(goal.valueRef),
        }));
  const withValue = goalRows.filter((goal) => goal.value !== null).length;
  const agendaOpen = agenda?.draft.status === 'draft';

  return (
    <div className="flex flex-col gap-5.5" data-slot="prepare-phase">
      {message && (
        <StatusLine message={message.text} tone={message.tone} onHidden={() => setMessage(null)} />
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {empty ? (
            canRun && !brief.freshness.running ? (
              <NextCard
                kicker={own.next.prepareKicker}
                title={own.next.prepareTitle}
                text={brief.leadDays === null ? text.emptyManual : text.emptyLead(brief.leadDays)}
                action={{
                  label: text.prepareNow,
                  onClick: () => void rerun(),
                  loading: busy === 'rerun',
                }}
                renderLink={routerLink}
              />
            ) : (
              <SectionCard label={text.emptyTitle}>
                <p className="text-muted-foreground">
                  {brief.freshness.running
                    ? text.running
                    : brief.leadDays === null
                      ? text.emptyManual
                      : text.emptyLead(brief.leadDays)}
                </p>
              </SectionCard>
            )
          ) : (
            <NextCard
              kicker={
                brief.agendaDue
                  ? own.next.kicker(supplier, dates.due(brief.agendaDue))
                  : own.next.prepareKicker
              }
              title={
                brief.agendaShared
                  ? text.nextQuestions
                  : agendaOpen || !agenda
                    ? own.next.title(supplier)
                    : own.next.acceptedTitle(supplier)
              }
              text={
                brief.agendaShared
                  ? text.nextQuestionsText
                  : agendaOpen || !agenda
                    ? own.next.text(supplier)
                    : own.next.acceptedText(supplier)
              }
              action={
                // BE-01 (K3-c.2, E-K3-13): Hauptaktion ist die Freigabe mit Dialog und Token
                !brief.agendaShared && (agenda || brief.agenda.length > 0) && brief.canDecide
                  ? {
                      label: own.release.action,
                      onClick: () => void openRelease(),
                      loading: busy === 'release',
                    }
                  : brief.agendaShared
                    ? { label: text.nextQuestionsAction, href: '#intern-klaeren' }
                    : { label: own.next.view, href: '#agenda' }
              }
              renderLink={routerLink}
            />
          )}
          {!empty && (
            <Important
              brief={brief}
              supplier={supplier}
              situation={situation}
              risks={risks?.data.risks ?? []}
              goals={goalRows.length}
              withValue={withValue}
              stamp={dates.stamp}
              actions={situation ? decision(situation.draft, text.accept, text.acceptedNote) : null}
            />
          )}
          {goalRows.length > 0 && (
            <PrivateNote title={own.goalsTitle} chip={own.private} label={text.goals}>
              {goals?.draft.status === 'draft' ? (
                <AiDraft
                  heading={own.goalsDraft(dates.stamp(goals.draft.createdAt))}
                  sourcesLabel={text.sources}
                  sources={sourcesOf(goals.draft)}
                  actions={decision(goals.draft, text.acceptGoals, text.acceptedNote)}
                >
                  <GoalList rows={goalRows} valueText={valueText} />
                </AiDraft>
              ) : (
                <GoalList rows={goalRows} valueText={valueText} />
              )}
            </PrivateNote>
          )}
          {(agenda || brief.agenda.length > 0) && (
            <AgendaPart
              brief={brief}
              supplier={supplier}
              ownName={ownName}
              agenda={agenda}
              busy={busy}
              stamp={dates.stamp}
              onDecide={(draft, choice) =>
                void decide(
                  draft,
                  choice,
                  choice === 'uebernehmen' ? text.agendaShared : text.discarded,
                )
              }
              onSave={(items) =>
                act(
                  'agenda-edit',
                  () => editBriefAgenda(accessToken, relationshipId, meetingId, { items }),
                  text.agendaSaved,
                )
              }
              onCopied={(ok) =>
                setMessage({
                  text: ok ? text.copied : text.copyFailed,
                  tone: ok ? 'success' : 'warning',
                })
              }
            />
          )}
          {more}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          {internal && internal.data.questions.length > 0 && (
            <div id="intern-klaeren" className="scroll-mt-6">
              <PrivateNote title={own.internalTitle} chip={own.private} label={own.internalTitle}>
                <RowGroup>
                  {internal.data.questions.map((question) => (
                    <Row
                      key={question.key}
                      title={question.text}
                      detail={[
                        question.occasion,
                        text.to(question.addressee.name),
                        question.answer ? `${text.answer} ${question.answer}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      control={
                        question.actionId ? (
                          <Badge variant="shared">{text.sent}</Badge>
                        ) : brief.canDecide && question.addressee.userId ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={own.sendTo(question.addressee.name)}
                            loading={busy === `send-${question.key}`}
                            onClick={() =>
                              void act(
                                `send-${question.key}`,
                                () =>
                                  sendBriefQuestion(
                                    accessToken,
                                    relationshipId,
                                    meetingId,
                                    question.key,
                                  ),
                                text.sentNote(question.addressee.name),
                              )
                            }
                          >
                            {own.send}
                          </Button>
                        ) : undefined
                      }
                    />
                  ))}
                </RowGroup>
              </PrivateNote>
            </div>
          )}
          {expected && expected.data.questions.length > 0 && (
            <PrivateNote
              title={own.expectedTitle(supplier)}
              chip={own.private}
              label={own.expectedTitle(supplier)}
            >
              <RowGroup>
                {expected.data.questions.map((question) => (
                  <Row
                    key={question.key}
                    title={question.text}
                    detail={own.answer(question.answer)}
                    wrap
                  />
                ))}
              </RowGroup>
            </PrivateNote>
          )}
          {openPoints && openPoints.data.points.length > 0 && (
            <RowGroup label={own.openTitle} tone="shared">
              {openPoints.data.points.map((point) => (
                <Row
                  key={point.key}
                  lead={
                    <Monogram
                      name={point.side === 'buyer' ? ownName : supplier}
                      size="sm"
                      tone={point.side === 'buyer' ? 'ink' : 'petrol'}
                    />
                  }
                  title={point.title}
                  detail={own.openDetail(
                    point.side === 'buyer' ? own.yourSide : supplier,
                    dates.short(point.dueOn),
                  )}
                  value={
                    <Badge variant={point.overdue ? 'danger' : 'neutral'}>
                      {point.overdue ? text.overdue : text.open}
                    </Badge>
                  }
                />
              ))}
            </RowGroup>
          )}
          <RowGroup label={own.participantsTitle}>
            {brief.participants.length === 0 ? (
              <Row title={own.noParticipants} wrap />
            ) : (
              (['buyer', 'supplier'] as const).map((side) => {
                const people = brief.participants.filter((entry) => entry.side === side);
                if (people.length === 0) return null;
                return (
                  <Row
                    key={side}
                    title={own.side(side === 'buyer' ? ownName : supplier, people.length)}
                    detail={people.map((person) => person.name).join(', ')}
                    wrap
                  />
                );
              })
            )}
          </RowGroup>
          {/* K3-d.1: Unterlagen zum Termin, Reziproq ordnet sie einem Punkt zu */}
          <MeetingDocuments relationshipId={relationshipId} meetingId={meetingId} />
          {/* K3-d.3 (DK-01): das Deck zum Termin, nach der Frist von Reziproq gebaut */}
          <DeckRow relationshipId={relationshipId} meetingId={meetingId} />
          {brief.businessUpdates.length > 0 && (
            <RowGroup label={own.afterTitle}>
              {brief.businessUpdates.map((update) => (
                <Row
                  key={update.side}
                  title={update.side === 'buyer' ? own.ownUpdate : own.updateOf(supplier)}
                  detail={update.text}
                />
              ))}
            </RowGroup>
          )}
          {transcript}
          {!empty && (
            <Sources brief={brief} canRun={canRun} busy={busy} onRerun={() => void rerun()} />
          )}
        </aside>
      </div>
      <ReleaseDialog
        open={release !== null}
        onClose={() => setRelease(null)}
        title={own.release.title}
        subtitle={
          release && brief.agendaDue
            ? own.release.subtitle(release.supplier, dates.due(brief.agendaDue))
            : undefined
        }
        closeLabel={own.release.close}
        actions={
          <>
            <Button
              variant="mint"
              loading={busy === 'release-confirm'}
              onClick={() => void confirmRelease()}
            >
              {own.release.confirm}
            </Button>
            <Button variant="secondary" onClick={() => setRelease(null)}>
              {own.release.cancel}
            </Button>
          </>
        }
      >
        {release && (
          <>
            <RowGroup label={own.release.agenda}>
              {release.agenda.map((item) => (
                <Row
                  key={item.position}
                  lead={
                    <span className="w-13.5 font-display font-semibold text-ink text-sm tabular-nums">
                      {item.start}
                    </span>
                  }
                  title={item.minutes ? own.itemTitle(item.title, item.minutes) : item.title}
                  detail={item.leads.length > 0 ? own.leads(item.leads) : undefined}
                  wrap
                />
              ))}
            </RowGroup>
            {release.requests.length > 0 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="px-1 pb-2 font-semibold text-muted-foreground text-sm uppercase tracking-label">
                  {own.release.requests}
                </legend>
                <div className="flex flex-col divide-y divide-row-line overflow-hidden rounded-md bg-card">
                  {release.requests.map((entry) => {
                    const id = `anfrage-${entry.key}`;
                    return (
                      <div key={entry.key} className="flex items-start gap-3 px-3.5 py-3">
                        <Checkbox
                          id={id}
                          className="mt-0.5"
                          checked={entry.reachable && !skip.includes(entry.key)}
                          disabled={!entry.reachable}
                          onCheckedChange={(checked) =>
                            setSkip((current) =>
                              checked === true
                                ? current.filter((key) => key !== entry.key)
                                : [...current, entry.key],
                            )
                          }
                        />
                        <label htmlFor={id} className="flex min-w-0 flex-col gap-0.5">
                          <span className="font-semibold text-ink text-row">
                            {own.release.requestLine(entry.title, entry.person)}
                          </span>
                          <span className="text-detail text-muted-foreground">
                            {[
                              entry.reachable
                                ? entry.side === 'buyer'
                                  ? own.release.internal
                                  : own.release.link
                                : own.release.unreachable,
                              entry.question,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            )}
            <p className="text-muted-foreground text-sm">{own.release.note(release.supplier)}</p>
          </>
        )}
      </ReleaseDialog>
    </div>
  );
}

/** Das Wichtigste: Aussage aus Zielen und Werten, Lage mit Quellen, Bereit, Fehlt und Risiken */
function Important({
  brief,
  supplier,
  situation,
  risks,
  goals,
  withValue,
  stamp,
  actions,
}: {
  brief: MeetingBrief;
  supplier: string;
  situation: { draft: Draft; data: BriefContent['situation'] } | null;
  risks: { key: string; text: string }[];
  goals: number;
  withValue: number;
  stamp: (iso: string) => string;
  actions: ReactNode;
}) {
  const text = useT().meetings.brief;
  const own = useMessages(prepareMessages);
  const ready = [
    brief.ready.planApproved ? own.readyItems.plan : null,
    brief.ready.feedbackRevealed ? own.readyItems.feedback : null,
  ].filter(Boolean);
  const requested = brief.contributions
    .filter((entry) => entry.status === 'offen' || entry.status === 'angefragt')
    .map((entry) => own.requestOf(entry.title, entry.person));
  const { mirror } = brief;
  const percent = (side: { done: number; total: number }) =>
    side.total > 0 ? Math.round((side.done / side.total) * 100) : null;
  const draft = situation?.draft;
  const when = brief.freshness.preparedAt ?? draft?.createdAt ?? null;
  const heading = when
    ? draft?.status === 'accepted'
      ? own.byAccepted(stamp(when))
      : own.by(stamp(when))
    : text.situation;
  const rows: { key: string; chip: ReactNode; text: string }[] = [
    ...(ready.length > 0
      ? [
          {
            key: 'ready',
            chip: <Badge variant="success">{own.ready}</Badge>,
            text: ready.join(', '),
          },
        ]
      : []),
    // BE-01 (K3-c.1): Fehlt sind die offenen Anfragen; ohne sie die Datenlücken der Beziehung
    ...(requested.length > 0
      ? [
          {
            key: 'missing',
            chip: <Badge variant="warning">{own.missing}</Badge>,
            text: brief.agendaShared
              ? requested.join(', ')
              : own.missingRequests(requested.join(', ')),
          },
        ]
      : brief.gaps.length > 0
        ? [
            {
              key: 'missing',
              chip: <Badge variant="warning">{own.missing}</Badge>,
              text: brief.gaps.slice(0, 3).join(' · '),
            },
          ]
        : []),
    ...risks.map((risk) => ({
      key: `risk-${risk.key}`,
      chip: <Badge variant="danger">{own.risk}</Badge>,
      text: risk.text,
    })),
  ];
  return (
    <section aria-label={own.important}>
      <AiDraft
        heading={heading}
        sourcesLabel={text.sources}
        sources={draft ? sourcesOf(draft) : []}
        confirmed={draft?.status === 'accepted'}
        actions={actions}
      >
        <div className="flex flex-col gap-3.5">
          {goals > 0 && (
            <p className="text-balance font-display font-semibold text-ink text-lg tracking-section">
              {own.goalSummary(goals, withValue)}
            </p>
          )}
          {situation && <p className="text-base">{situation.data.sentences.join(' ')}</p>}
          {mirror.buyer.total + mirror.supplier.total > 0 && (
            <Mirror
              own={{
                percent: percent(mirror.buyer),
                value: own.ofTotal(mirror.buyer.done, mirror.buyer.total),
                text: own.mirrorOwn,
              }}
              counterpart={{
                percent: percent(mirror.supplier),
                value: own.ofTotal(mirror.supplier.done, mirror.supplier.total),
                text: own.mirrorCounterpart(supplier),
              }}
              label={own.mirrorLabel(
                own.ofTotal(mirror.buyer.done, mirror.buyer.total),
                own.ofTotal(mirror.supplier.done, mirror.supplier.total),
                supplier,
              )}
            />
          )}
          {rows.length > 0 && (
            <ul className="flex flex-col divide-y divide-row-line overflow-hidden rounded-md border border-line-soft">
              {rows.map((row) => (
                <li key={row.key} className="flex min-h-12 items-center gap-3 px-3.5 py-2">
                  <span className="flex w-19.5 shrink-0 justify-center">{row.chip}</span>
                  <span className="min-w-0 text-pretty font-medium text-base">{row.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </AiDraft>
    </section>
  );
}

function GoalList({
  rows,
  valueText,
}: {
  rows: {
    key: string;
    position: number;
    title: string;
    achievedWhen: string | null;
    value: BriefValue | null;
  }[];
  valueText: (value: BriefValue | null) => string;
}) {
  const own = useMessages(prepareMessages);
  return (
    <RowGroup>
      {rows.map((goal) => (
        <Row
          key={goal.key}
          title={own.goalTitle(goal.position, goal.title)}
          detail={goal.achievedWhen ? own.reachedWhen(goal.achievedWhen) : undefined}
          control={
            <Badge variant={goal.value ? 'shared' : 'neutral'}>{valueText(goal.value)}</Badge>
          }
        />
      ))}
    </RowGroup>
  );
}

type AgendaEdit = { key: string; title: string; minutes: string }[];

/**
 * Agenda mit Zeit, Punkt, Dauer, wer führt und Ziel; offen als Entwurf mit Übernehmen, Bearbeiten
 * (Zeiten rechnet der Code neu) und Verwerfen; übernommen aus dem Termin (E-K3-12).
 */
function AgendaPart({
  brief,
  supplier,
  ownName,
  agenda,
  busy,
  stamp,
  onDecide,
  onSave,
  onCopied,
}: {
  brief: MeetingBrief;
  supplier: string;
  ownName: string;
  agenda: { draft: Draft; data: BriefContent['agenda'] } | null;
  busy: string | null;
  stamp: (iso: string) => string;
  onDecide: (draft: Draft, decision: 'uebernehmen' | 'verwerfen') => void;
  onSave: (
    items: {
      key: string;
      title: string;
      subline: string | null;
      minutes: number;
      leads: string[];
    }[],
  ) => Promise<void>;
  onCopied: (ok: boolean) => void;
}) {
  const text = useT().meetings.brief;
  const own = useMessages(prepareMessages);
  const [editing, setEditing] = useState<AgendaEdit | null>(null);
  const open = agenda?.draft.status === 'draft';
  const goalsDraft = brief.parts.goals.draft ?? brief.parts.goals.accepted;
  const goalKeys = briefContentSchemas.goals.safeParse(goalsDraft?.data).data?.goals ?? [];
  const goalNumber = (key: string | null) => {
    const index = goalKeys.findIndex((goal) => goal.key === key);
    return index >= 0 ? index + 1 : null;
  };
  // Offen: Punkte des Entwurfs; übernommen: Punkte des Termins
  const items =
    open && agenda
      ? (editing
          ? withStartTimes(
              agenda.data.items[0]?.start ?? '00:00',
              editing.map((item) => ({ ...item, minutes: Number(item.minutes) || 0 })),
            )
          : agenda.data.items
        ).map((item) => {
          const original = agenda.data.items.find((entry) => entry.key === item.key);
          return {
            key: item.key,
            position: agenda.data.items.findIndex((entry) => entry.key === item.key) + 1,
            start: item.start,
            minutes: item.minutes,
            title: item.title,
            subline: original?.subline ?? null,
            leads: original?.leads ?? [],
            goal: goalNumber(original?.goalKey ?? null),
          };
        })
      : brief.agenda.map((item) => ({
          key: item.id,
          position: item.position,
          start: item.start,
          minutes: item.minutes ?? 0,
          title: item.title,
          subline: item.detail,
          leads: item.leads.map((lead) => lead.name),
          goal: item.goal,
        }));
  // BE-01 (K3-c.1): Beiträge je Punkt mit Monogramm je Seite und Stand; Fundstelle mit Datum (T3-BE1)
  const contributionsAt = (position: number) =>
    brief.contributions.filter((entry) => entry.agendaPosition === position);
  const foundText = (position: number) =>
    contributionsAt(position).flatMap((entry) =>
      entry.found
        ? [
            entry.side === 'buyer'
              ? own.foundOwn(entry.found.title, shortDate(entry.found.date))
              : own.foundSupplier(supplier, entry.found.title, shortDate(entry.found.date)),
          ]
        : [],
    );
  const chips = (position: number) => {
    const entries = contributionsAt(position);
    if (entries.length === 0) return undefined;
    return (
      <span className="flex flex-wrap justify-end gap-1.5">
        {entries.map((entry) => (
          <span key={entry.id} className="inline-flex items-center gap-1.5">
            <Monogram
              name={entry.side === 'buyer' ? ownName : supplier}
              size="sm"
              tone={entry.side === 'buyer' ? 'ink' : 'petrol'}
            />
            <Badge variant={statusTone[entry.status]}>
              {own.contributionStatus[entry.status](entry.person)}
            </Badge>
          </span>
        ))}
      </span>
    );
  };
  const sum = agendaMinutes(items);
  const label = brief.agendaShared ? own.agendaShared : open ? own.agendaDraft : own.agendaAccepted;
  const copy = async () => {
    if (!agenda) return;
    try {
      await navigator.clipboard.writeText(agendaText(agenda.data.items));
      onCopied(true);
    } catch {
      onCopied(false);
    }
  };
  const rows = (
    <RowGroup
      id="agenda"
      label={label}
      action={
        open && brief.canDecide && !editing && agenda ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              setEditing(
                agenda.data.items.map((item) => ({
                  key: item.key,
                  title: item.title,
                  minutes: String(item.minutes),
                })),
              )
            }
          >
            {text.edit}
          </Button>
        ) : undefined
      }
    >
      {items.map((item, index) =>
        editing ? (
          <div
            key={item.key}
            data-slot="row"
            className="flex flex-wrap items-center gap-3 px-3.5 py-2.5"
          >
            <span className="w-13.5 shrink-0 font-display font-semibold text-ink text-sm tabular-nums">
              {item.start}
            </span>
            <label className="sr-only" htmlFor={`agenda-titel-${item.key}`}>
              {text.itemTitle(index + 1)}
            </label>
            <Input
              id={`agenda-titel-${item.key}`}
              className="min-w-0 grow basis-40"
              value={editing[index]?.title ?? ''}
              maxLength={200}
              onChange={(event) =>
                setEditing(
                  editing.map((entry, at) =>
                    at === index ? { ...entry, title: event.target.value } : entry,
                  ),
                )
              }
            />
            <label className="sr-only" htmlFor={`agenda-dauer-${item.key}`}>
              {text.itemMinutes(index + 1)}
            </label>
            <Input
              id={`agenda-dauer-${item.key}`}
              className="w-24"
              type="number"
              inputMode="numeric"
              min={1}
              max={600}
              value={editing[index]?.minutes ?? ''}
              onChange={(event) =>
                setEditing(
                  editing.map((entry, at) =>
                    at === index ? { ...entry, minutes: event.target.value } : entry,
                  ),
                )
              }
            />
          </div>
        ) : (
          <Row
            key={item.key}
            lead={
              <span className="w-13.5 font-display font-semibold text-ink text-sm tabular-nums">
                {item.start}
              </span>
            }
            title={own.itemTitle(item.title, item.minutes)}
            detail={
              [
                item.leads.length > 0 ? own.leads(item.leads) : null,
                item.goal ? text.goalShort(item.goal) : null,
                item.subline,
                ...foundText(item.position),
              ]
                .filter(Boolean)
                .join(' · ') || undefined
            }
            wrap
            control={chips(item.position)}
          />
        ),
      )}
    </RowGroup>
  );
  const footnote = (
    <div className="flex flex-col gap-1 px-1 text-muted-foreground text-sm">
      {brief.contributions.length > 0 && <p>{own.onePerSide}</p>}
      <p className={cn(sum !== brief.durationMinutes && 'font-semibold text-destructive')}>
        {text.sum(sum, brief.durationMinutes)}
      </p>
      {open && agenda && agenda.data.omitted.length > 0 && (
        <p>
          <span className="font-semibold text-text">{text.omitted}</span>{' '}
          {agenda.data.omitted.map((entry) => `${entry.topic}. ${entry.reason}`).join(' ')}
        </p>
      )}
    </div>
  );
  if (!open || !agenda) {
    return (
      <div className="flex flex-col gap-2">
        {rows}
        {footnote}
      </div>
    );
  }
  return (
    <AiDraft
      heading={own.agendaDraftBy(stamp(agenda.draft.createdAt))}
      sourcesLabel={text.sources}
      sources={sourcesOf(agenda.draft)}
      actions={
        editing ? (
          <>
            <Button
              size="sm"
              variant="secondary"
              loading={busy === 'agenda-edit'}
              disabled={sum !== brief.durationMinutes}
              onClick={() =>
                void onSave(
                  editing.map((entry) => {
                    const original = agenda.data.items.find((item) => item.key === entry.key);
                    return {
                      key: entry.key,
                      title: entry.title.trim() || original?.title || '',
                      subline: original?.subline ?? null,
                      minutes: Number(entry.minutes) || 0,
                      leads: original?.leads ?? [],
                    };
                  }),
                ).then(() => setEditing(null))
              }
            >
              {text.saveAgenda}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
              {text.cancel}
            </Button>
          </>
        ) : (
          <>
            {brief.canDecide && (
              <Button
                size="sm"
                variant="secondary"
                loading={busy === `${agenda.draft.id}-uebernehmen`}
                onClick={() => onDecide(agenda.draft, 'uebernehmen')}
              >
                {text.acceptAgenda}
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => void copy()}>
              {text.toInvitation}
            </Button>
            {brief.canDecide && (
              <Button
                size="sm"
                variant="ghost"
                loading={busy === `${agenda.draft.id}-verwerfen`}
                onClick={() => onDecide(agenda.draft, 'verwerfen')}
              >
                {text.discard}
              </Button>
            )}
          </>
        )
      }
    >
      <div className="flex flex-col gap-2">
        {rows}
        {footnote}
      </div>
    </AiDraft>
  );
}

/** Woraus das Briefing entsteht, wie aktuell es ist und „Neu vorbereiten“ */
function Sources({
  brief,
  canRun,
  busy,
  onRerun,
}: {
  brief: MeetingBrief;
  canRun: boolean;
  busy: string | null;
  onRerun: () => void;
}) {
  const text = useT().meetings.brief;
  const own = useMessages(prepareMessages);
  const dates = useDates();
  const kinds = brief.sourceCounts.filter((entry) => entry.count > 0);
  const state = brief.freshness.running
    ? own.running
    : !brief.freshness.preparedAt
      ? own.notPrepared
      : brief.freshness.unchanged
        ? own.since(dates.stamp(brief.freshness.preparedAt))
        : own.changed;
  return (
    <RowGroup label={own.sourcesTitle(kinds.length)}>
      <Row
        title={kinds.map((entry) => own.sourceKinds[entry.kind] ?? entry.kind).join(', ') || '–'}
        detail={state}
        wrap
        control={
          canRun && !brief.freshness.unchanged ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={brief.freshness.running}
              loading={busy === 'rerun'}
              onClick={onRerun}
            >
              {text.rerun}
            </Button>
          ) : undefined
        }
      />
      {brief.freshness.runId && (
        <Row
          // Warum zum Lauf (K1-e.4): das Laufprotokoll des Briefings
          href={`/warum/${brief.freshness.runId}`}
          title={text.runLog}
          renderLink={routerLink}
        />
      )}
    </RowGroup>
  );
}
