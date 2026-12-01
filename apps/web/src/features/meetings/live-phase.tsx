import type {
  LiveCapture,
  MeetingPoint,
  NewMeetingPoint,
  PointKind,
  PointPerson,
} from '@reziproq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { CapturedPoint } from '@/components/ui/captured-point';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { NativeSelect } from '@/components/ui/native-select';
import { NextCard } from '@/components/ui/next-card';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SectionCard } from '@/components/ui/section-card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusLine } from '@/components/ui/status-line';
import { StepRing } from '@/components/ui/step-ring';
import { Textarea } from '@/components/ui/textarea';
import { useToken } from '@/features/ratings/use-rating';
import {
  ApiError,
  capturePoint,
  consentQueryOptions,
  liveCaptureQueryOptions,
  moderationQueryOptions,
  recordConsent,
  removePoint,
} from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useLocale, useMessages } from '@/lib/i18n';
import { liveMessages } from './live-messages';
import { useStartPresentation } from './presentation-channel';

// PR-01 (K3-e.1, E-K3-27): Phase Im Termin, nach Regeln (die Vorlage J-Moderation ist die
// Moderatoransicht im Vollbild, sie kommt mit K3-e.2). Links Festhalten mit den Knöpfen Zusage,
// Entscheidung, Offene Frage und Änderung (kein Knopf „Maßnahme“, T3-10) und das Festgehaltene;
// rechts die Agenda mit dem Punkt, der laut Uhr dran ist, und „Bisher im Termin“. Mehrere Personen
// halten zugleich fest; die Ansicht lädt alle 15 Sekunden neu.

const zone = 'Europe/Berlin';
const kinds: PointKind[] = ['zusage', 'entscheidung', 'frage', 'aenderung'];
const personKey = (person: PointPerson) => `${person.side}:${person.name}`;

export function LivePhase({
  relationshipId,
  meetingId,
  supplier,
}: {
  relationshipId: string;
  meetingId: string;
  supplier: string;
}) {
  const text = useMessages(liveMessages);
  const token = useToken();
  const query = useQuery({
    ...liveCaptureQueryOptions(token, relationshipId, meetingId),
    enabled: token !== '',
    refetchInterval: 15_000,
  });
  if (query.isError) {
    return (
      <ErrorState
        title={text.failed}
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {text.retry}
          </Button>
        }
      />
    );
  }
  if (!query.data) return <LoadingState label={text.loading} />;
  return (
    <LiveView
      live={query.data}
      relationshipId={relationshipId}
      meetingId={meetingId}
      supplier={supplier}
    />
  );
}

function useClock() {
  const { locale } = useLocale();
  const tag = locale === 'de' ? 'de-DE' : 'en-GB';
  const time = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', timeZone: zone });
  const month = new Intl.DateTimeFormat(tag, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const day = new Intl.DateTimeFormat(tag, {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    timeZone: zone,
  });
  return {
    time: (iso: string) => time.format(new Date(iso)),
    month: (iso: string) => month.format(new Date(`${iso}T00:00:00Z`)),
    start: (iso: string) =>
      `${day.format(new Date(iso)).replace('.,', ',')} ${time.format(new Date(iso))}`,
  };
}

function LiveView({
  live,
  relationshipId,
  meetingId,
  supplier,
}: {
  live: LiveCapture;
  relationshipId: string;
  meetingId: string;
  supplier: string;
}) {
  const text = useMessages(liveMessages);
  const clock = useClock();
  const startPresentation = useStartPresentation();
  const [message, setMessage] = useState<string | null>(null);
  const currentIndex = live.agenda.findIndex((item) => item.id === live.currentAgendaItemId);
  return (
    <div className="flex flex-col gap-5.5" data-slot="live-phase">
      {message && <StatusLine message={message} onHidden={() => setMessage(null)} />}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {live.started && (
            <NextCard
              kicker={text.nextKicker}
              title={text.nextTitle}
              text={text.nextText(supplier)}
              action={{ label: text.present, onClick: () => startPresentation(meetingId) }}
            />
          )}
          {!live.started ? (
            <EmptyState
              title={text.notYet}
              description={text.notYetText(clock.start(live.startsAt))}
            />
          ) : (
            live.canCapture && (
              <CaptureForm
                live={live}
                relationshipId={relationshipId}
                meetingId={meetingId}
                supplier={supplier}
                onSaved={setMessage}
              />
            )
          )}
          <PointList
            live={live}
            relationshipId={relationshipId}
            meetingId={meetingId}
            supplier={supplier}
            onSaved={setMessage}
          />
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.agenda}>
            {live.agenda.map((item, index) => {
              const state =
                currentIndex === -1
                  ? 'open'
                  : index < currentIndex
                    ? 'done'
                    : index === currentIndex
                      ? 'current'
                      : 'open';
              return (
                <Row
                  key={item.id}
                  lead={
                    <StepRing
                      state={state}
                      number={item.position}
                      doneLabel={text.done}
                      size="sm"
                    />
                  }
                  title={item.title}
                  detail={text.agendaPoint(item.start, item.minutes, item.points)}
                  {...(state === 'current'
                    ? { value: text.now, valueTone: 'accent' as const }
                    : {})}
                  wrap
                />
              );
            })}
          </RowGroup>
          {live.transcript && (
            <ConsentCard
              relationshipId={relationshipId}
              meetingId={meetingId}
              supplier={supplier}
            />
          )}
          <RowGroup
            label={text.sofar}
            intro={
              <p className="px-1 text-detail text-muted-foreground">
                {live.transcript ? text.transcriptOn : text.transcriptOff}
              </p>
            }
          >
            {kinds.map((kind) => (
              <Row
                key={kind}
                title={text.counts[kind]}
                value={<span className="tabular-nums">{live.counts[kind]}</span>}
              />
            ))}
          </RowGroup>
        </aside>
      </div>
    </div>
  );
}

/**
 * Festhalten: Art, Punkt, Text, Wer und Frist; private Notiz auf Wunsch. `focusPoint` ist der Punkt,
 * der gerade dran ist (in der Moderatoransicht der Punkt der Folie); wechselt er, folgt die Auswahl.
 */
export function CaptureForm({
  live,
  relationshipId,
  meetingId,
  supplier,
  onSaved,
  focusPoint,
}: {
  live: LiveCapture;
  relationshipId: string;
  meetingId: string;
  supplier: string;
  onSaved: (message: string) => void;
  focusPoint?: string | null;
}) {
  const text = useMessages(liveMessages);
  const token = useToken();
  const client = useQueryClient();
  const [kind, setKind] = useState<PointKind>('zusage');
  const start = focusPoint === undefined ? live.currentAgendaItemId : focusPoint;
  const [point, setPoint] = useState<string>(start ?? '');
  useEffect(() => {
    if (focusPoint !== undefined) setPoint(focusPoint ?? '');
  }, [focusPoint]);
  const [body, setBody] = useState('');
  const [who, setWho] = useState('');
  const [partner, setPartner] = useState('');
  const [dueOn, setDueOn] = useState('');
  const [target, setTarget] = useState('');
  const [change, setChange] = useState<'kept' | 'due'>('kept');
  const [newDue, setNewDue] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const [internal, setInternal] = useState(false);
  const [error, setError] = useState<{ field: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const positionOf = (id: string) => live.agenda.find((item) => item.id === id)?.position;
  const shownPoint = positionOf(point);
  const person = live.people.find((entry) => personKey(entry) === who);
  const others = live.people.filter((entry) => person && entry.side !== person.side);
  const groups = (['buyer', 'supplier'] as const).map((side) => ({
    side,
    label: side === 'buyer' ? text.groups.buyer : text.groups.supplier(supplier),
    people: live.people.filter((entry) => entry.side === side),
  }));
  const day = live.startsAt.slice(0, 10);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!body.trim()) return setError({ field: 'text', text: text.missing.text });
    if (kind === 'zusage' && !person) return setError({ field: 'who', text: text.missing.who });
    if (kind === 'zusage' && !dueOn) return setError({ field: 'due', text: text.missing.due });
    if (kind === 'aenderung' && (!target || (change === 'due' && !newDue))) {
      return setError({ field: 'target', text: text.missing.commitment });
    }
    const people = [person, live.people.find((entry) => personKey(entry) === partner)]
      .filter((entry): entry is (typeof live.people)[number] => entry !== undefined)
      .map(({ name, side }) => ({ name, side }));
    const input: NewMeetingPoint = {
      kind,
      text: body.trim(),
      agendaItemId: point || null,
      people: kind === 'aenderung' ? [] : kind === 'zusage' ? people : people.slice(0, 1),
      dueOn: kind === 'zusage' ? dueOn : null,
      targetCommitmentId: kind === 'aenderung' ? target : null,
      change:
        kind === 'aenderung' ? (change === 'kept' ? { status: 'kept' } : { dueOn: newDue }) : null,
      note: note.trim() || null,
      internal,
    };
    setBusy(true);
    try {
      const next = await capturePoint(token, relationshipId, meetingId, input);
      client.setQueryData(liveCaptureQueryOptions(token, relationshipId, meetingId).queryKey, next);
      // K3-e.2: Die Moderatoransicht zeigt Stand und Zuletzt festgehalten aus ihrer eigenen Abfrage
      void client.invalidateQueries({
        queryKey: moderationQueryOptions(token, relationshipId, meetingId).queryKey,
      });
      setBody('');
      setNote('');
      setNoteOpen(false);
      setInternal(false);
      setPartner('');
      setWho('');
      setDueOn('');
      setTarget('');
      setNewDue('');
      onSaved(text.saved(text.kinds[kind]));
    } catch (failure) {
      const code = failure instanceof ApiError ? (failure.body as { code?: string })?.code : null;
      setError({ field: 'form', text: (code && text.errors[code]) || text.saveFailed });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard label={text.capture}>
      <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)} noValidate>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            label={text.kindLabel}
            value={kind}
            options={kinds.map((value) => ({ value, label: text.kinds[value] }))}
            // Auf Telefonbreite zwei mal zwei statt einer umbrechenden Pille
            className="grid w-full grid-cols-2 rounded-lg sm:inline-flex sm:w-auto sm:rounded-full"
            onChange={(value) => {
              setKind(value);
              setError(null);
            }}
          />
          {shownPoint !== undefined && (
            <span className="text-detail text-muted-foreground">{text.forPoint(shownPoint)}</span>
          )}
        </div>
        {kind === 'aenderung' && (
          <FormField
            label={text.commitmentLabel}
            error={error?.field === 'target' ? error.text : undefined}
          >
            {(field) => (
              <NativeSelect {...field} value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">{text.chooseCommitment}</option>
                {live.openCommitments.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.title} · {entry.ownerName}
                  </option>
                ))}
              </NativeSelect>
            )}
          </FormField>
        )}
        <FormField
          label={text.textLabel[kind]}
          error={error?.field === 'text' ? error.text : undefined}
        >
          {(field) => (
            <Input
              {...field}
              value={body}
              maxLength={500}
              onChange={(event) => setBody(event.target.value)}
            />
          )}
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          {kind !== 'aenderung' && (
            <FormField
              label={text.whoLabel[kind]}
              error={error?.field === 'who' ? error.text : undefined}
            >
              {(field) => (
                <NativeSelect
                  {...field}
                  value={who}
                  onChange={(event) => {
                    setWho(event.target.value);
                    setPartner('');
                  }}
                >
                  <option value="">{text.nobody}</option>
                  {groups.map((group) => (
                    <optgroup key={group.side} label={group.label}>
                      {group.people.map((entry) => (
                        <option key={personKey(entry)} value={personKey(entry)}>
                          {entry.participant ? entry.name : `${entry.name} (${text.notInMeeting})`}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </NativeSelect>
              )}
            </FormField>
          )}
          {kind === 'zusage' && (
            <FormField
              label={text.dueLabel}
              error={error?.field === 'due' ? error.text : undefined}
            >
              {(field) => (
                <Input
                  {...field}
                  type="date"
                  min={day}
                  value={dueOn}
                  onChange={(event) => setDueOn(event.target.value)}
                />
              )}
            </FormField>
          )}
          {kind === 'zusage' && person && (
            <FormField label={text.withLabel}>
              {(field) => (
                <NativeSelect
                  {...field}
                  value={partner}
                  onChange={(event) => setPartner(event.target.value)}
                >
                  <option value="">{text.nobodyWith}</option>
                  {others.map((entry) => (
                    <option key={personKey(entry)} value={personKey(entry)}>
                      {entry.participant ? entry.name : `${entry.name} (${text.notInMeeting})`}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </FormField>
          )}
          {kind === 'aenderung' && (
            <div className="flex flex-col gap-2">
              <SegmentedControl
                label={text.changeLabel}
                value={change}
                options={[
                  { value: 'kept', label: text.changeKept },
                  { value: 'due', label: text.changeDue },
                ]}
                onChange={setChange}
              />
            </div>
          )}
          {kind === 'aenderung' && change === 'due' && (
            <FormField label={text.newDueLabel}>
              {(field) => (
                <Input
                  {...field}
                  type="date"
                  min={day}
                  value={newDue}
                  onChange={(event) => setNewDue(event.target.value)}
                />
              )}
            </FormField>
          )}
          <FormField label={text.pointLabel}>
            {(field) => (
              <NativeSelect {...field} value={point} onChange={(e) => setPoint(e.target.value)}>
                <option value="">{text.noPoint}</option>
                {live.agenda.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.position} · {item.title}
                  </option>
                ))}
              </NativeSelect>
            )}
          </FormField>
        </div>
        {noteOpen ? (
          <FormField label={text.noteLabel}>
            {(field) => (
              <Textarea
                {...field}
                rows={2}
                maxLength={2000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className="border-dashed bg-line-soft"
              />
            )}
          </FormField>
        ) : null}
        <div className="flex items-center gap-3 text-base">
          <Checkbox
            id="punkt-intern"
            checked={internal}
            onCheckedChange={(value) => setInternal(value === true)}
          />
          <label htmlFor="punkt-intern">{text.internalLabel}</label>
        </div>
        {error?.field === 'form' && <StatusLine message={error.text} tone="warning" />}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={busy}>
            {text.submit}
          </Button>
          {!noteOpen && (
            <Button type="button" variant="secondary" onClick={() => setNoteOpen(true)}>
              {text.noteToggle}
            </Button>
          )}
        </div>
        <p className="text-detail text-muted-foreground">{text.footnote(supplier)}</p>
      </form>
    </SectionCard>
  );
}

/** Das Festgehaltene nach der Zeit, Zusagen als Entwurf; zurücknehmen bis zum Teilen */
function PointList({
  live,
  relationshipId,
  meetingId,
  supplier,
  onSaved,
}: {
  live: LiveCapture;
  relationshipId: string;
  meetingId: string;
  supplier: string;
  onSaved: (message: string) => void;
}) {
  const text = useMessages(liveMessages);
  const token = useToken();
  const client = useQueryClient();
  const describe = usePointText(supplier);
  const [busy, setBusy] = useState<string | null>(null);
  const undo = async (point: MeetingPoint) => {
    setBusy(point.id);
    try {
      const next = await removePoint(token, relationshipId, meetingId, point.id);
      client.setQueryData(liveCaptureQueryOptions(token, relationshipId, meetingId).queryKey, next);
      // K3-e.2: Die Moderatoransicht zeigt Stand und Zuletzt festgehalten aus ihrer eigenen Abfrage
      void client.invalidateQueries({
        queryKey: moderationQueryOptions(token, relationshipId, meetingId).queryKey,
      });
      onSaved(text.removed);
    } catch {
      onSaved(text.saveFailed);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="flex flex-col gap-2" aria-labelledby="festgehalten">
      <h2
        id="festgehalten"
        className="px-1 font-semibold text-muted-foreground text-sm uppercase tracking-label"
      >
        {text.listLabel(live.points.length)}
      </h2>
      {live.points.length === 0 ? (
        <p className="px-1 text-muted-foreground">{text.listEmpty}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {[...live.points].reverse().map((point) => (
            <li key={point.id}>
              <CapturedPoint
                kind={describe.kind(point)}
                tone={point.kind === 'frage' ? 'question' : 'default'}
                title={point.text}
                detail={describe.detail(point)}
                note={point.note}
                noteLabel={text.noteLabel}
                action={
                  live.canCapture && (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={text.undoLabel(point.text)}
                      loading={busy === point.id}
                      onClick={() => void undo(point)}
                    >
                      {text.undo}
                    </Button>
                  )
                }
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Art und Zeile eines Punkts: „Zusage · Entwurf“, „Rheintal · Tom Weber · bis 12.12.2026 · …“ */
export function usePointText(supplier: string) {
  const text = useMessages(liveMessages);
  const format = useFormat();
  const clock = useClock();
  const sideText = (side: MeetingPoint['side']) =>
    side === 'buyer'
      ? text.sides.buyer
      : side === 'supplier'
        ? text.sides.supplier(supplier)
        : side === 'both'
          ? text.sides.both
          : null;
  return {
    kind: (point: MeetingPoint) =>
      point.kind === 'zusage' ? `${text.kinds.zusage} · ${text.draft}` : text.kinds[point.kind],
    detail: (point: MeetingPoint) => {
      const names = point.people.map((person) => person.name).join(' mit ');
      const due =
        point.dueOn &&
        (point.dueFrom
          ? text.dueFrom(clock.month(point.dueOn))
          : text.due(format.date(point.dueOn)));
      const parts =
        point.kind === 'zusage'
          ? [sideText(point.side), names, due]
          : point.kind === 'entscheidung'
            ? [names || null, sideText(point.side)]
            : point.kind === 'frage'
              ? [point.people[0] ? text.question(point.people[0].name) : null]
              : [
                  point.target ? text.change(point.target.title) : null,
                  point.change
                    ? 'status' in point.change
                      ? text.changeTo.kept
                      : text.changeTo.due(format.date(point.change.dueOn))
                    : null,
                ];
      return [
        ...parts,
        point.agendaPosition ? text.point(point.agendaPosition) : null,
        clock.time(point.capturedAt),
        point.internal ? text.internal : null,
      ]
        .filter(Boolean)
        .join(' · ');
    },
  };
}

/**
 * E-K3-31 (K3-e.3b): Zustimmung zum Transkript je Person. Mit der Einladung oder hier zu Beginn
 * nachgetragen; fehlt eine Person, holt Reziproq kein Transkript (T3-PR1).
 */
function ConsentCard({
  relationshipId,
  meetingId,
  supplier,
}: {
  relationshipId: string;
  meetingId: string;
  supplier: string;
}) {
  const text = useMessages(liveMessages);
  const token = useToken();
  const client = useQueryClient();
  const query = useQuery({
    ...consentQueryOptions(token, relationshipId, meetingId),
    enabled: token !== '',
  });
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const consent = query.data;
  if (!consent) return null;
  const missing = consent.people.filter((person) => person.consent === null);
  const key = (person: { name: string; side: string }) => `${person.side}:${person.name}`;
  const save = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const next = await recordConsent(
        token,
        relationshipId,
        meetingId,
        missing
          .filter((person) => chosen.includes(key(person)))
          .map(({ name, side }) => ({ name, side })),
      );
      client.setQueryData(consentQueryOptions(token, relationshipId, meetingId).queryKey, next);
      setChosen([]);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <RowGroup
      label={text.consentHeading}
      intro={
        <p className="px-1 text-detail text-muted-foreground">
          {missing.length === 0
            ? text.consentAll(consent.people.length)
            : text.consentMissing(missing.length, consent.people.length)}
        </p>
      }
    >
      {missing.length === 0 ? (
        <Row
          title={text.consentDone}
          detail={text.consentSources(
            consent.people.filter((person) => person.consent?.source === 'einladung').length,
            consent.people.filter((person) => person.consent?.source === 'termin').length,
          )}
          wrap
        />
      ) : (
        <div className="flex flex-col gap-3 px-3.5 py-3">
          {missing.map((person) => {
            const id = `zustimmung-${key(person)}`;
            return (
              <div key={id} className="flex items-center gap-3 text-base">
                <Checkbox
                  id={id}
                  checked={chosen.includes(key(person))}
                  disabled={!consent.canRecord}
                  onCheckedChange={(value) =>
                    setChosen((was) =>
                      value === true
                        ? [...was, key(person)]
                        : was.filter((entry) => entry !== key(person)),
                    )
                  }
                />
                <label htmlFor={id}>
                  {person.name} · {person.side === 'buyer' ? text.groups.buyer : supplier}
                </label>
              </div>
            );
          })}
          {consent.canRecord && (
            <Button
              variant="secondary"
              className="self-start"
              loading={busy}
              disabled={chosen.length === 0}
              onClick={() => void save()}
            >
              {text.consentSave}
            </Button>
          )}
          {failed && <StatusLine message={text.saveFailed} tone="warning" />}
        </div>
      )}
    </RowGroup>
  );
}
