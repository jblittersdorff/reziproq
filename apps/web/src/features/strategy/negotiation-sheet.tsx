import {
  type NegotiationArgument,
  type NegotiationFrame,
  type NegotiationView,
  negotiationArgumentKeys,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { CheckboxGroup, FormActions, FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { NativeSelect } from '@/components/ui/native-select';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { negotiationAction, negotiationQueryOptions, saveNegotiationFrame } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { negotiationMessages } from './negotiation-messages';
import { millions, signed } from './sourcing-page';

// VG-01 (K8-e.2), nach Vorlage K8-Verhandlung: Blatt „Verhandlung der Agenten“ mit einem Bieter:
// Stand, Verlauf mit Kennzeichnung (auf beiden Seiten gleich), Rahmen (privat), „Was kein Agent je
// sagt“; Rahmen freigeben mit Token, nächste Runde freigeben, Rahmen ändern (Z-b: im Blatt, hält
// die Agenten an, bis der geänderte Rahmen mit Token frei ist), stoppen.

type Text = (typeof negotiationMessages)['de'];

const when = (iso: string | null, locale: Locale) => {
  if (!iso) return null;
  const time = new Intl.DateTimeFormat(localeTags[locale], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(new Date(iso));
  return `${dayMonth(iso, locale)}, ${time}`;
};
const decimal = (value: number, locale: Locale) =>
  new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 1 }).format(value);

function Summary({ view, text, locale }: { view: NegotiationView; text: Text; locale: Locale }) {
  const current = view.current;
  const statement =
    !current || view.completed === 0
      ? text.statementDraft(view.supplier)
      : text.statement(
          view.completed,
          signed(current.percent, locale).replace('±', ''),
          current.volumeCents ? millions(current.volumeCents, locale) : null,
          current.program ? (view.frame.program?.offer ?? null) : null,
          decimal(view.frame.targetGapPercent, locale),
          view.status === 'ziel',
          view.supplier,
          decimal(current.gapToShouldPercent, locale),
        );
  return (
    <SoWhat
      heading={text.summaryHeading}
      sources={text.sources(view.supplier)}
      statement={statement}
    />
  );
}

/** VG-01 „Rahmen ändern“ im Blatt: Ziel, Argumente, Mengenzusage, Runden; Gegenleistung bleibt */
function FrameForm({
  frame,
  text,
  busy,
  onSave,
  onCancel,
}: {
  frame: NegotiationFrame;
  text: Text;
  busy: boolean;
  onSave: (frame: NegotiationFrame) => void;
  onCancel: () => void;
}) {
  const [target, setTarget] = useState(String(frame.targetGapPercent).replace('.', ','));
  const [chosen, setChosen] = useState<NegotiationArgument[]>(frame.arguments);
  const [volume, setVolume] = useState(
    String(frame.volumeLimitCents / 100_000_000).replace('.', ','),
  );
  const [rounds, setRounds] = useState(frame.maxRounds);
  const [invalid, setInvalid] = useState(false);
  const number = (value: string) => Number(value.trim().replace(',', '.'));
  const save = () => {
    const targetGapPercent = number(target);
    const millionsValue = number(volume);
    if (
      !Number.isFinite(targetGapPercent) ||
      targetGapPercent < 0 ||
      targetGapPercent > 50 ||
      chosen.length === 0 ||
      !Number.isFinite(millionsValue) ||
      millionsValue < 0
    ) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onSave({
      ...frame,
      targetGapPercent,
      arguments: negotiationArgumentKeys.filter((key) => chosen.includes(key)),
      volumeLimitCents: Math.round(millionsValue * 100_000_000),
      maxRounds: rounds,
    });
  };
  return (
    <form
      aria-label={text.editHeading}
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <p className="text-muted-foreground text-sm">{text.editNote}</p>
      <FormField label={text.fieldTarget} error={invalid ? text.frameInvalid : undefined}>
        {(field) => (
          <Input
            {...field}
            inputMode="decimal"
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        )}
      </FormField>
      <CheckboxGroup
        legend={text.fieldArguments}
        options={negotiationArgumentKeys.map((key) => ({
          value: key,
          label: text.argumentNames[key],
        }))}
        value={chosen}
        onChange={setChosen}
      />
      <FormField label={text.fieldVolume}>
        {(field) => (
          <Input
            {...field}
            inputMode="decimal"
            value={volume}
            onChange={(event) => setVolume(event.target.value)}
          />
        )}
      </FormField>
      <FormField label={text.fieldRounds}>
        {(field) => (
          <NativeSelect
            {...field}
            value={rounds}
            onChange={(event) => setRounds(Number(event.target.value))}
          >
            {[1, 2, 3].map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <FormActions>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {text.cancelEdit}
        </Button>
        <Button type="submit" loading={busy}>
          {text.saveFrame}
        </Button>
      </FormActions>
    </form>
  );
}

export function NegotiationSheet({
  groupId,
  eventId,
  relationshipId,
  onClose,
}: {
  groupId: string;
  eventId: string;
  relationshipId: string;
  onClose: () => void;
}) {
  const text = useMessages(negotiationMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const client = useQueryClient();
  const options = negotiationQueryOptions(accessToken, groupId, eventId, relationshipId);
  const query = useQuery({ ...options, enabled: accessToken !== '' });
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);
  const saveFrame = useMutation({
    mutationFn: (frame: NegotiationFrame) =>
      saveNegotiationFrame(accessToken, groupId, eventId, relationshipId, frame),
    onSuccess: (next) => {
      client.setQueryData(options.queryKey, next);
      setEditing(false);
      setSaved(true);
    },
    onError: () => setMessage(text.frameSaveFailed),
  });
  const act = useMutation({
    mutationFn: (action: 'freigeben' | 'weiter' | 'stoppen') =>
      negotiationAction(accessToken, groupId, eventId, relationshipId, action),
    onSuccess: (next) => {
      client.setQueryData(options.queryKey, next);
      void client.invalidateQueries({ queryKey: ['warengruppen', groupId, 'vergaben', eventId] });
    },
    onError: () => setMessage(text.actionFailed),
  });
  const view = query.data;
  return (
    <Sheet
      open
      onClose={onClose}
      closeLabel={text.close}
      title={view ? text.title(view.supplier) : text.loading}
      {...(view ? { subtitle: text.subtitle(view.completed, view.maxRounds, view.supplier) } : {})}
    >
      {query.isError ? (
        <ErrorState title={text.failed} />
      ) : !view ? (
        <LoadingState label={text.loading} />
      ) : (
        <div className="flex flex-col gap-5">
          {message && (
            <StatusLine message={message} tone="warning" onHidden={() => setMessage(null)} />
          )}
          {saved && <StatusLine message={text.frameSaved} onHidden={() => setSaved(false)} />}
          <Summary view={view} text={text} locale={locale} />
          {view.confirmed && <StatusLine message={text.confirmed(view.supplier)} />}
          <RowGroup label={text.history}>
            {view.rounds.length === 0 ? (
              <Row title={text.noRounds} wrap />
            ) : (
              view.rounds.map((round) => (
                <Row
                  key={round.id}
                  title={round.text}
                  detail={[
                    text.roundTitle(round.round, when(round.sentAt, locale)),
                    text.by(round.authorOrg, round.authorKind !== 'reziproq'),
                  ].join(' · ')}
                  wrap
                  value={<Badge variant="shared">{text.reziproqChip}</Badge>}
                />
              ))
            )}
          </RowGroup>
          <PrivateNote
            title={
              view.released
                ? text.frameReleased(view.released.by, dayMonth(view.released.at, locale))
                : text.frameDraft
            }
            chip={text.private}
          >
            {editing ? (
              <FrameForm
                frame={view.frame}
                text={text}
                busy={saveFrame.isPending}
                onSave={(frame) => saveFrame.mutate(frame)}
                onCancel={() => setEditing(false)}
              />
            ) : (
              <dl className="flex flex-col gap-2 text-sm">
                <div>
                  <dt className="font-semibold">{text.target}</dt>
                  <dd>{text.targetText(decimal(view.frame.targetGapPercent, locale))}</dd>
                </div>
                <div>
                  <dt className="font-semibold">{text.arguments}</dt>
                  <dd>
                    {text.argumentsText(
                      view.frame.arguments.map((key) => text.argumentNames[key]).join(', '),
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold">{text.limits}</dt>
                  <dd>
                    {text.limitsText(
                      millions(view.frame.volumeLimitCents, locale),
                      view.frame.maxRounds,
                    )}
                  </dd>
                </div>
                {view.frame.program && (
                  <div>
                    <dt className="font-semibold">{text.program}</dt>
                    <dd>{text.programText(view.frame.program.offer, view.frame.program.goal)}</dd>
                  </div>
                )}
              </dl>
            )}
          </PrivateNote>
          <RowGroup label={text.never}>
            {text.neverItems(view.supplier).map(([title, detail]) => (
              <Row
                key={title}
                title={title}
                detail={detail}
                wrap
                value={<Badge variant="neutral">{text.neverChip}</Badge>}
              />
            ))}
          </RowGroup>
          {(view.canRelease || view.canContinue || view.canStop || view.canEditFrame) && (
            <div className="flex flex-wrap gap-3">
              {view.canRelease && (
                <Button onClick={() => act.mutate('freigeben')} loading={act.isPending}>
                  {text.release}
                </Button>
              )}
              {view.canContinue && (
                <Button onClick={() => act.mutate('weiter')} loading={act.isPending}>
                  {text.continue(view.completed + 1)}
                </Button>
              )}
              {view.canEditFrame && !editing && (
                <Button variant="secondary" onClick={() => setEditing(true)}>
                  {text.editFrame}
                </Button>
              )}
              {view.canStop && (
                <Button
                  variant="secondary"
                  onClick={() => act.mutate('stoppen')}
                  loading={act.isPending}
                >
                  {text.stop}
                </Button>
              )}
            </div>
          )}
          <p className="text-muted-foreground text-sm">
            {[
              view.canStop ? text.stopNote : null,
              view.agent === true
                ? text.agentAllowed(view.supplier)
                : view.agent === false
                  ? text.agentHuman(view.supplier)
                  : null,
              text.statuses[view.status] ? `${text.statuses[view.status]}.` : null,
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        </div>
      )}
    </Sheet>
  );
}
