import {
  type MandateCaps,
  type MandateLimit,
  type MandateTaskKey,
  type MandateVersion,
  type MandateView,
  workerLevels,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { BackLink } from '@/components/ui/back-link';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusLine } from '@/components/ui/status-line';
import { dayMonth } from '@/features/akte/akte-view';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { changeMandate, confirmMandate, deriveMandate, mandateQueryOptions } from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { mandateMessages } from './mandate-messages';

// MD-01 (K2-g.2, E-K2-51 bis E-K2-54), nach Vorlage K2-Mandat: Mandat je Beziehung, nur für den
// Käufer. Links Als Nächstes (bestätigen oder ableiten), Ziel und Grenzen als private Fläche „<Lieferant>
// sieht es nie“, „Was Reziproq hier selbst tut“ mit Stufen je Aufgabe (höchstens Mein Agent); rechts
// Herkunft und was ein Mandat bewirkt. Bestätigen und Ändern holen den Token im Hintergrund (T2-MD1).
//
// Bewusste Abweichungen: Der Titel nennt den Namen der Beziehung wie die Akte („Rheintal
// Elektronik“), nicht die Kurzform. Feedback und Einladen stehen zusätzlich unter den Aufgaben, weil
// ihre Stufe das Mandat ebenfalls senkt (E-K2-54). Anpassen öffnet die Felder in der Seite (keine
// Überlagerung, E-K0-01); ein Entwurf von Reziproq ist als „Entwurf von Reziproq vom …“ benannt.

type Text = (typeof mandateMessages)['de'];

const sameCaps = (a: MandateCaps, b: MandateCaps) =>
  JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

export function MandatePage({ relationshipId }: { relationshipId: string }) {
  const text = useMessages(mandateMessages);
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const query = useQuery({
    ...mandateQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  const name = query.data?.supplier;
  useDocumentTitle(name ? text.title(name) : text.loading);
  const back = (
    <BackLink
      label={name ?? text.title('')}
      href={`/beziehungen/${relationshipId}`}
      renderLink={routerLink}
    />
  );
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.failed} back={back} />
        <ErrorState title={text.failed} />
      </div>
    );
  }
  if (!query.data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  const shown = query.data.draft ?? query.data.current;
  return <Mandate key={shown?.id ?? 'leer'} view={query.data} back={back} />;
}

function Mandate({ view, back }: { view: MandateView; back: React.ReactNode }) {
  const text = useMessages(mandateMessages);
  const { locale } = useLocale();
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const client = useQueryClient();
  const shown = view.draft ?? view.current;
  const [caps, setCaps] = useState<MandateCaps>(shown?.caps ?? {});
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const relationshipId = view.relationshipId;
  const name = view.supplier;
  const changed = shown ? !sameCaps(caps, shown.caps) : false;
  const done = async (data: MandateView, note: string) => {
    setMessage(note);
    client.setQueryData(mandateQueryOptions(accessToken, relationshipId).queryKey, data);
    // Heute verliert „Mandat … bestätigen“
    await client.invalidateQueries();
  };
  const confirm = useMutation({
    mutationFn: (draft: MandateVersion) =>
      changed
        ? changeMandate(accessToken, relationshipId, {
            basedOn: draft.id,
            goals: draft.goals,
            limits: draft.limits,
            caps,
          })
        : confirmMandate(accessToken, relationshipId, draft.id),
    onSuccess: (data) => done(data, text.confirmed),
  });
  const save = useMutation({
    mutationFn: (input: { version: MandateVersion; goals?: string[]; limits?: MandateLimit[] }) =>
      changeMandate(accessToken, relationshipId, {
        basedOn: input.version.id,
        goals: input.goals
          ? input.version.goals.map((goal, index) => ({
              ...goal,
              text: input.goals?.[index] ?? goal.text,
            }))
          : input.version.goals,
        limits: input.limits ?? input.version.limits,
        caps,
      }),
    onSuccess: (data) => done(data, text.changed(data.current?.version ?? 1)),
  });
  const derive = useMutation({
    mutationFn: () => deriveMandate(accessToken, relationshipId),
    onSuccess: async () => {
      await client.invalidateQueries({
        queryKey: mandateQueryOptions(accessToken, relationshipId).queryKey,
      });
    },
  });
  const failed = confirm.isError || save.isError || derive.isError;
  const status = view.draft
    ? text.status.draft(dayMonth(view.draft.derivedAt ?? view.draft.createdAt, locale))
    : view.current
      ? text.status.confirmed(
          view.current.version,
          view.current.confirmedBy,
          dayMonth(view.current.confirmedAt ?? view.current.createdAt, locale),
        )
      : null;
  const plan = shown?.sources.find((source) => source.type === 'supplier_plan');
  const rules = shown?.sources.find((source) => source.type === 'rule_set');

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={text.title(name)} where={text.where} back={back} />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {message && <StatusLine message={message} onHidden={() => setMessage(null)} />}
          {failed && <StatusLine message={text.retryFailed} tone="warning" />}
          {view.draft && view.canConfirm && !editing && (
            <NextCard
              kicker={text.next.kicker}
              title={text.next.title}
              text={text.next.text(
                plan ? plan.title.replace(/ · Version \d+$/u, '') : '',
                rules?.title ?? null,
              )}
              action={{
                label: text.next.confirm,
                onClick: () => view.draft && confirm.mutate(view.draft),
                loading: confirm.isPending,
              }}
              secondary={
                <Button variant="dark" size="lg" onClick={() => setEditing(true)}>
                  {text.next.adjust}
                </Button>
              }
              renderLink={routerLink}
            />
          )}
          {!shown && (
            <EmptyState
              title={text.empty.title}
              description={view.required ? text.empty.required : text.empty.optional}
              {...(view.canConfirm
                ? {
                    action: (
                      <Button loading={derive.isPending} onClick={() => derive.mutate()}>
                        {text.next.derive}
                      </Button>
                    ),
                  }
                : {})}
            />
          )}
          {shown && status && (
            <p className="text-muted-foreground text-sm">
              {status} · {view.required ? text.status.required : text.status.optional}
            </p>
          )}
          {shown &&
            (editing ? (
              <EditLimits
                version={shown}
                text={text}
                pending={save.isPending}
                onCancel={() => setEditing(false)}
                onSave={(goals, limits) => save.mutate({ version: shown, goals, limits })}
              />
            ) : (
              <Limits version={shown} name={name} text={text} />
            ))}
          {shown && (
            <Tasks
              view={view}
              caps={caps}
              text={text}
              onChange={(key, level) => {
                const next = { ...caps };
                const own = view.tasks.find((task) => task.key === key)?.own;
                if (level === own) delete next[key];
                else next[key] = level;
                setCaps(next);
              }}
            />
          )}
          {shown && changed && (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-muted-strong text-sm">
                {view.draft ? text.tasks.pending : text.tasks.pendingCurrent}
              </span>
              {!view.draft && view.current && (
                <Button
                  variant="secondary"
                  loading={save.isPending}
                  onClick={() => view.current && save.mutate({ version: view.current })}
                >
                  {text.tasks.save}
                </Button>
              )}
            </div>
          )}
          {shown && <p className="px-1 text-muted-foreground text-sm">{text.tasks.note}</p>}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          {shown && (
            <RowGroup label={text.sources.heading}>
              {shown.sources.map((source) => (
                <Row
                  key={source.key}
                  href={
                    source.type === 'supplier_plan'
                      ? `/beziehungen/${relationshipId}?sicht=privat#plan`
                      : source.type === 'rule_set'
                        ? `/beziehungen/${relationshipId}/spielregeln`
                        : source.type === 'strategy' && source.id
                          ? `/mappe/strategie/${source.id}`
                          : '/mein-agent'
                  }
                  title={source.title}
                  {...(source.detail ? { detail: source.detail } : {})}
                  wrap
                  renderLink={routerLink}
                />
              ))}
            </RowGroup>
          )}
          <RowGroup label={text.effects.heading}>
            <Row title={text.effects.deal} wrap />
            <Row title={text.effects.reply} wrap />
          </RowGroup>
          {!view.canConfirm && (
            <p className="px-1 text-muted-foreground text-sm">{text.readOnly(view.lead)}</p>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Ziel und Grenzen als private Fläche (Vorlage K2-Mandat), Grenzen nach ihrer Überschrift */
function Limits({ version, name, text }: { version: MandateVersion; name: string; text: Text }) {
  const groups = new Map<string, string[]>();
  for (const limit of version.limits) {
    groups.set(limit.label, [...(groups.get(limit.label) ?? []), limit.text]);
  }
  return (
    <PrivateNote title={text.limits.heading} chip={text.limits.never(name)}>
      <RowGroup>
        {version.goals.length > 0 && (
          <Row
            title={text.limits.goal}
            detail={version.goals.map((goal) => goal.text).join(' · ')}
            wrap
          />
        )}
        {[...groups.entries()].map(([label, texts]) => (
          <Row key={label} title={label} detail={texts.join(' · ')} wrap />
        ))}
        {version.limits.length === 0 && <Row title={text.limits.none} wrap />}
      </RowGroup>
    </PrivateNote>
  );
}

/** „Was Reziproq hier selbst tut“: je Aufgabe ein Schalter, höchstens die Stufe aus Mein Agent */
function Tasks({
  view,
  caps,
  text,
  onChange,
}: {
  view: MandateView;
  caps: MandateCaps;
  text: Text;
  onChange: (key: MandateTaskKey, level: (typeof workerLevels)[number]) => void;
}) {
  return (
    <RowGroup label={text.tasks.heading}>
      {view.tasks.map((task) => {
        const names = text.tasks.names[task.key];
        const cap = caps[task.key];
        const detail = [
          names.does(view.supplier),
          !task.own ? text.tasks.off : cap ? null : text.tasks.asAgent,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <Row
            key={task.key}
            title={names.name}
            detail={detail}
            {...(task.own
              ? {
                  control: (
                    <SegmentedControl
                      label={text.tasks.switchLabel(names.name)}
                      value={cap ?? task.own}
                      disabled={!view.canConfirm}
                      options={workerLevels.map((level) => ({
                        value: level,
                        label: text.tasks.levels[level],
                        ...(task.choices.includes(level) ? {} : { disabled: true }),
                      }))}
                      onChange={(level) => onChange(task.key, level)}
                    />
                  ),
                }
              : // Ohne Schalter bricht die Unterzeile um, statt auf dem Telefon gekürzt zu werden
                { wrap: true })}
          />
        );
      })}
    </RowGroup>
  );
}

const parse = (value: string) => Number(value.replace('−', '-').replace(',', '.'));
const show = (value: number | null) =>
  value === null ? '' : String(value).replace('-', '−').replace('.', ',');

/** Anpassen in der Seite: Ziele als Text, Grenzen mit Text und Werten */
function EditLimits({
  version,
  text,
  pending,
  onCancel,
  onSave,
}: {
  version: MandateVersion;
  text: Text;
  pending: boolean;
  onCancel: () => void;
  onSave: (goals: string[], limits: MandateLimit[]) => void;
}) {
  const [goals, setGoals] = useState(version.goals.map((goal) => goal.text));
  const [limits, setLimits] = useState(
    version.limits.map((limit) => ({ ...limit, from: show(limit.min), to: show(limit.max) })),
  );
  const [invalid, setInvalid] = useState(false);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const next: MandateLimit[] = [];
    for (const { from, to, ...limit } of limits) {
      const min = limit.kind === 'range' ? parse(from) : null;
      const max = limit.kind === 'never_without' ? null : parse(to);
      if (
        (min !== null && Number.isNaN(min)) ||
        (max !== null && Number.isNaN(max)) ||
        (min !== null && max !== null && min > max) ||
        !limit.text.trim()
      ) {
        setInvalid(true);
        return;
      }
      next.push({ ...limit, min, max, text: limit.text.trim() });
    }
    if (goals.some((goal) => !goal.trim())) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onSave(
      goals.map((goal) => goal.trim()),
      next,
    );
  };
  const update = (index: number, patch: Partial<(typeof limits)[number]>) =>
    setLimits(limits.map((entry, at) => (at === index ? { ...entry, ...patch } : entry)));
  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={text.edit.heading}
      className="flex flex-col gap-4 rounded-lg bg-card p-5"
    >
      <h2 className="font-semibold text-lg text-ink">{text.edit.heading}</h2>
      {goals.map((goal, index) => (
        <FormField key={version.goals[index]?.key ?? index} label={text.edit.goal(index + 1)}>
          {(field) => (
            <Input
              {...field}
              value={goal}
              maxLength={300}
              onChange={(event) =>
                setGoals(goals.map((entry, at) => (at === index ? event.target.value : entry)))
              }
            />
          )}
        </FormField>
      ))}
      {limits.map((limit, index) => (
        <div key={limit.key} className="flex flex-col gap-2.5 border-line-soft border-t pt-3.5">
          <FormField label={text.edit.text(limit.label)}>
            {(field) => (
              <Input
                {...field}
                value={limit.text}
                maxLength={300}
                onChange={(event) => update(index, { text: event.target.value })}
              />
            )}
          </FormField>
          {limit.kind !== 'never_without' && (
            <div className="flex flex-wrap gap-2.5">
              {limit.kind === 'range' && (
                <FormField label={text.edit.from(limit.label)} className="w-40">
                  {(field) => (
                    <Input
                      {...field}
                      inputMode="decimal"
                      value={limit.from}
                      onChange={(event) => update(index, { from: event.target.value })}
                    />
                  )}
                </FormField>
              )}
              <FormField
                label={
                  limit.kind === 'range' ? text.edit.to(limit.label) : text.edit.max(limit.label)
                }
                className="w-40"
              >
                {(field) => (
                  <Input
                    {...field}
                    inputMode="decimal"
                    value={limit.to}
                    onChange={(event) => update(index, { to: event.target.value })}
                  />
                )}
              </FormField>
              {limit.unit && (
                <span className="self-end pb-3 text-muted-strong">
                  {text.edit.units[limit.unit]}
                </span>
              )}
            </div>
          )}
        </div>
      ))}
      {invalid && (
        <p role="alert" className="text-destructive text-sm">
          {text.edit.invalid}
        </p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" loading={pending}>
          {text.edit.save}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {text.edit.cancel}
        </Button>
      </div>
    </form>
  );
}
