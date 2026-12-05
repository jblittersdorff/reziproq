import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { DateCircle } from '@/components/ui/date-circle';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Row, RowGroup } from '@/components/ui/row-group';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { calendarChannelDayQueryOptions } from '@/lib/api';
import { appNow } from '@/lib/clock';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { CalendarBriefing } from './calendar-briefing';
import { calendarMessages } from './calendar-messages';

// KA-01 Kalender (K7-c, DM-01 Drehbuch K7 Schritt 3), nach Vorlage K7-Kalender: Ohne Verbindung zu
// einem Kalender zeigt die Regie den Kanal als Vorschau im Browser: der Tag mit den nächsten
// Terminen, rechts der geöffnete Termin mit dem Abschnitt „Briefing von Reziproq“ wie im Add-in.
// Fremde Programme ohne fremde Marken (KA-01); bewusst ohne die Leiste der App, wie die Vorlage.

const time = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(localeTags[locale], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(new Date(iso));

/** „Do 03.12., 18:05“ */
function now(locale: Locale) {
  const at = appNow();
  const parts = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('weekday').replace('.', '')} ${part('day')}.${part('month')}., ${part('hour')}:${part('minute')}`;
}

export function CalendarPreviewPage() {
  const text = useMessages(calendarMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  useDocumentTitle(text.calendar);
  const day = useQuery({
    ...calendarChannelDayQueryOptions(accessToken),
    enabled: accessToken !== '',
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const meetings = day.data?.meetings ?? [];
  const current =
    meetings.find((meeting) => meeting.id === chosen) ??
    meetings.find((meeting) => meeting.briefing) ??
    meetings[0] ??
    null;
  const date = day.data?.date ?? null;
  const longDay = date
    ? new Intl.DateTimeFormat(localeTags[locale], {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }).format(new Date(`${date}T12:00:00Z`))
    : '';
  return (
    <main className="flex min-h-svh flex-col gap-3.5 bg-line-soft p-4 shell:p-6">
      <BackLink label={text.back} href="/demo" renderLink={routerLink} />
      <h1 className="font-normal text-muted-strong text-sm">{text.preview(now(locale))}</h1>
      {day.isError ? (
        <ErrorState title={text.failed} />
      ) : !day.data ? (
        <LoadingState label={text.loading} />
      ) : !current || !date ? (
        <EmptyState title={text.calendar} description={text.empty} />
      ) : (
        <section
          aria-label={text.calendar}
          className="flex flex-1 flex-col overflow-hidden rounded-lg bg-card shadow-card wide:flex-row"
        >
          <div className="flex flex-col gap-3 border-line border-b p-5 wide:w-96 wide:flex-none wide:border-r wide:border-b-0">
            <div className="flex items-center gap-3">
              <DateCircle date={date} locale={localeTags[locale]} />
              <div>
                <p className="font-semibold">{longDay}</p>
                <p className="text-muted-foreground text-sm">{text.meetings(meetings.length)}</p>
              </div>
            </div>
            <RowGroup>
              {meetings.map((meeting) => (
                <Row
                  key={meeting.id}
                  title={meeting.title}
                  detail={[
                    text.duration(time(meeting.startsAt, locale), meeting.durationMinutes),
                    meeting.briefing ? text.withBriefing : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  href={`#termin-${meeting.id}`}
                  current={meeting.id === current.id}
                  // Wählt den Termin in der Vorschau; die Seite wechselt nicht
                  renderLink={({ className, children, ...rest }) => (
                    <button
                      type="button"
                      className={`${className} w-full text-left`}
                      aria-current={rest['aria-current']}
                      onClick={() => setChosen(meeting.id)}
                    >
                      {children}
                    </button>
                  )}
                  wrap
                />
              ))}
            </RowGroup>
          </div>
          <div className="min-w-0 flex-1 p-5 shell:p-6.5">
            <CalendarBriefing key={current.id} meetingId={current.id} renderLink={routerLink} />
          </div>
        </section>
      )}
    </main>
  );
}
