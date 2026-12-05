import type { StrategyFolder, StrategyReleaseDecision } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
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
import { releaseStrategy, strategyFolderQueryOptions } from '@/lib/api';
import { appNow } from '@/lib/clock';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { strategyMessages } from './strategy-messages';
import { Changes, ValueSummary } from './strategy-page';

// ST-01 (K6-c.2, E-K6-2, T6-ST1), nach Vorlage K6-Freigabe: Mappe „Strategie freigeben“ für den
// Lead. Beschluss festhalten (Gremium, Datum, Uhrzeit), Kernaussage aus den bestätigten Teilen, Wert
// mit Rechenweg, Änderungen seit der letzten Vorlage, Unterschriften, was danach passiert, Vorschau
// der Mandat-Vorschläge, Leitplanke. Bindend nur mit Token im Hintergrund.
//
// Bewusste Abweichungen: Unterschriften sind die Bestätigungen der Teile (wer, wann); die
// Mandat-Vorschläge entstehen mit MV-01 (K6-d), die Mappe zeigt ihre Vorschau aus Teil 4.

type Text = (typeof strategyMessages)['de'];

function weekdayDay(date: string, locale: Locale) {
  const at = new Date(`${date}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    timeZone: 'Europe/Berlin',
  })
    .format(at)
    .replace('.', '');
  return `${weekday} ${dayMonth(at.toISOString(), locale)}`;
}

/** Datum und Uhrzeit nach der Demo-Uhr, für die Vorbelegung des Beschlusses */
function nowParts() {
  const at = appNow();
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
  const time = new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);
  return { date, time };
}

/** Lokale Zeit in Berlin als ISO-Zeitpunkt (Winterzeit +01:00 genügt für den Beschluss) */
const berlinIso = (date: string, time: string) =>
  new Date(`${date}T${time}:00+01:00`).toISOString();

export function StrategyFolderPage({ versionId }: { versionId: string }) {
  const text = useMessages(strategyMessages);
  const folderText = text.folder;
  const { locale } = useLocale();
  const accessToken = useToken();
  const queryClient = useQueryClient();
  const options = strategyFolderQueryOptions(accessToken, versionId);
  const query = useQuery({ ...options, enabled: accessToken !== '' });
  const initial = nowParts();
  const [board, setBoard] = useState(folderText.boardDefault);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [note, setNote] = useState('');
  const [conditions, setConditions] = useState('');
  const [resubmitOn, setResubmitOn] = useState('');
  const [message, setMessage] = useState<{ text: string; tone?: 'warning' } | null>(null);
  const folder = query.data;
  const title = folder ? folderText.title(folder.view.group.name) : text.titleLoading;
  useDocumentTitle(title);
  const decide = useMutation({
    mutationFn: (decision: StrategyReleaseDecision) =>
      releaseStrategy(accessToken, versionId, {
        decision,
        board: board.trim(),
        decidedAt: berlinIso(date, time),
        ...(note.trim() ? { note: note.trim() } : {}),
        ...(decision === 'auflagen'
          ? {
              conditions: conditions
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean),
            }
          : {}),
        ...(decision === 'wiedervorlage' && resubmitOn ? { resubmitOn } : {}),
      }),
    onSuccess: (next, decision) => {
      queryClient.setQueryData(options.queryKey, next);
      void queryClient.invalidateQueries({ queryKey: ['warengruppen'] });
      setMessage({ text: folderText.done[decision] });
    },
    onError: () => setMessage({ text: folderText.failed, tone: 'warning' }),
  });

  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.titleLoading} />
        <ErrorState title={text.failed} />
      </div>
    );
  }
  if (!folder) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.titleLoading} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  const { view } = folder;
  const version = view.version;
  if (!version) return <ErrorState title={text.failed} />;
  const group = view.group;
  const mandates = view.parts.flatMap((part) =>
    part.items.filter((item) => item.kind === 'mandat' && item.state !== 'verworfen'),
  );
  const back = (
    <BackLink
      label={group.name}
      href={`/warengruppen/${group.id}/strategie`}
      renderLink={routerLink}
    />
  );
  const where = folderText.where(
    folder.decision?.board ?? null,
    version.releasePlannedOn ? weekdayDay(version.releasePlannedOn, locale) : null,
    version.version,
    folder.presenter,
  );
  const disabled = decide.isPending || !board.trim() || !date || !time;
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
          <Decision
            folder={folder}
            text={text}
            locale={locale}
            mandates={mandates.length}
            pending={decide.isPending}
            onRelease={() => decide.mutate('freigegeben')}
          />
          {folder.canRelease && folder.allConfirmed && (
            <SectionCard label={folderText.decision}>
              <div className="grid gap-4 sm:grid-cols-3">
                <FormField label={folderText.board}>
                  {(field) => (
                    <Input
                      {...field}
                      value={board}
                      onChange={(event) => setBoard(event.target.value)}
                    />
                  )}
                </FormField>
                <FormField label={folderText.date}>
                  {(field) => (
                    <Input
                      {...field}
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                    />
                  )}
                </FormField>
                <FormField label={folderText.time}>
                  {(field) => (
                    <Input
                      {...field}
                      type="time"
                      value={time}
                      onChange={(event) => setTime(event.target.value)}
                    />
                  )}
                </FormField>
              </div>
              <FormField label={folderText.note}>
                {(field) => (
                  <Textarea
                    {...field}
                    rows={2}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                )}
              </FormField>
              <FormField label={folderText.conditions}>
                {(field) => (
                  <Textarea
                    {...field}
                    rows={2}
                    value={conditions}
                    onChange={(event) => setConditions(event.target.value)}
                  />
                )}
              </FormField>
              <div className="flex flex-wrap items-end gap-3">
                <Button
                  variant="secondary"
                  disabled={disabled || !conditions.trim()}
                  onClick={() => decide.mutate('auflagen')}
                >
                  {folderText.conditionsAction}
                </Button>
                <FormField label={folderText.resubmitOn}>
                  {(field) => (
                    <Input
                      {...field}
                      type="date"
                      value={resubmitOn}
                      onChange={(event) => setResubmitOn(event.target.value)}
                    />
                  )}
                </FormField>
                <Button
                  variant="secondary"
                  disabled={disabled || !resubmitOn}
                  onClick={() => decide.mutate('wiedervorlage')}
                >
                  {folderText.resubmitAction}
                </Button>
              </div>
            </SectionCard>
          )}
          <Core folder={folder} text={text} />
          <ValueSummary view={view} text={text} locale={locale} />
          <Changes
            base={`/warengruppen/${group.id}/strategie`}
            view={view}
            text={text}
            version={version.version}
          />
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={folderText.signoffs}>
            {view.parts
              .filter((part) => part.confirmedBy && part.confirmedAt)
              .map((part) => (
                <Row
                  key={part.id}
                  lead={<Monogram name={part.confirmedBy ?? ''} />}
                  title={part.confirmedBy ?? ''}
                  detail={folderText.confirmedPart(
                    text.partHeading(part.part, text.parts[part.part - 1] ?? ''),
                    dayMonth(part.confirmedAt ?? '', locale),
                  )}
                  value={<Badge variant="success">✓</Badge>}
                />
              ))}
          </RowGroup>
          <RowGroup label={folderText.after}>
            {[
              folderText.afterRows.release,
              folderText.afterRows.mandates(mandates.length),
              folderText.afterRows.plans,
              folderText.afterRows.review(null),
            ].map(([rowTitle, detail]) => (
              <Row key={rowTitle} title={rowTitle ?? ''} detail={detail} />
            ))}
          </RowGroup>
          {mandates.length > 0 && (
            <RowGroup label={folderText.mandates}>
              {mandates.map((item) => (
                <Row
                  key={item.id}
                  lead={<Monogram name={item.body.title} />}
                  title={item.body.title}
                  detail={item.body.detail}
                  wrap
                />
              ))}
            </RowGroup>
          )}
          <SectionCard label={folderText.guardrail}>
            <div className="flex flex-col gap-2">
              <Badge variant="neutral">{folderText.guardrailChip}</Badge>
              <p className="text-sm">{folderText.guardrailText}</p>
            </div>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}

function Decision({
  folder,
  text,
  locale,
  mandates,
  pending,
  onRelease,
}: {
  folder: StrategyFolder;
  text: Text;
  locale: Locale;
  mandates: number;
  pending: boolean;
  onRelease: () => void;
}) {
  const folderText = text.folder;
  const version = folder.view.version;
  if (!version) return null;
  if (folder.decision) {
    const { decision } = folder;
    const lines = [
      decision.status === 'wiedervorlage' && decision.resubmitOn
        ? folderText.resubmit(weekdayDay(decision.resubmitOn, locale))
        : decision.releasedAt
          ? folderText.released(dayMonth(decision.releasedAt, locale), decision.board)
          : null,
      decision.conditions.length > 0
        ? folderText.withConditions(decision.conditions.join('; '))
        : null,
      decision.note,
    ].filter(Boolean);
    return (
      <SectionCard label={folderText.decision}>
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </SectionCard>
    );
  }
  if (!folder.allConfirmed) {
    return (
      <NextCard
        kicker={folderText.kicker}
        title={folderText.notReady}
        action={{
          label: folderText.toStrategy,
          href: `/warengruppen/${folder.view.group.id}/strategie`,
        }}
        renderLink={routerLink}
      />
    );
  }
  if (!folder.canRelease) {
    return <StatusLine message={folderText.onlyLead(folder.lead?.name ?? '')} tone="warning" />;
  }
  return (
    <NextCard
      kicker={folderText.kicker}
      title={folderText.title2(version.version)}
      text={folderText.text(mandates)}
      action={{ label: folderText.release, onClick: onRelease, loading: pending }}
    />
  );
}

/** Kernaussage aus den bestätigten Teilen: Heute, Ziel, Weg (ohne neue Inhalte) */
function Core({ folder, text }: { folder: StrategyFolder; text: Text }) {
  const folderText = text.folder;
  const items = folder.view.parts
    .flatMap((part) => part.items)
    .filter((item) => item.state !== 'verworfen');
  const today = items
    .filter((item) => item.kind === 'lage' && item.body.section === 'lieferanten')
    .slice(0, 2)
    .map((item) => item.body.title);
  const goals = items
    .filter((item) => item.kind === 'ziel' && !item.body.deferredReason)
    .slice(0, 3)
    .map((item) =>
      [item.body.title, [item.body.ist, item.body.next, item.body.soll].filter(Boolean).join(' → ')]
        .filter(Boolean)
        .join(' '),
    );
  const way = folder.view.value.lines
    .filter((line) => line.counted)
    .slice(0, 3)
    .map((line) => line.title);
  const rows = [
    [folderText.today, today.join('; ')],
    [folderText.goal, goals.join('; ')],
    [folderText.way, way.join('; ')],
  ].filter(([, value]) => value);
  if (rows.length === 0) return null;
  return (
    <RowGroup label={folderText.core}>
      {rows.map(([label, value]) => (
        <Row key={label} title={label ?? ''} detail={value} wrap />
      ))}
    </RowGroup>
  );
}
