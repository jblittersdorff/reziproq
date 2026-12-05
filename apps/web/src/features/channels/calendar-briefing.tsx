import { useQuery } from '@tanstack/react-query';
import { buttonVariants } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import type { RenderLink } from '@/components/ui/nav-link';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { StatusLine } from '@/components/ui/status-line';
import { dayMonth } from '@/features/akte/akte-view';
import { useMe } from '@/features/auth/use-me';
import { useToken } from '@/features/ratings/use-rating';
import { ApiError, calendarChannelQueryOptions } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { calendarMessages } from './calendar-messages';
import { externalLink } from './mail-side-panel';

// KA-01 Kalender (K7-c), nach Vorlage K7-Kalender: im geöffneten Termin der Abschnitt „Briefing von
// Reziproq“, nur für die eigene Organisation (T7-09): drei Ziele mit Wert, Agenda und Beiträge,
// Briefing öffnen, Präsentation, Im Termin führen, Nach dem Termin; dazu, was der Lieferant sieht.

const part = (iso: string, locale: Locale, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(localeTags[locale], { timeZone: 'Europe/Berlin', ...options }).format(
    new Date(iso),
  );
const time = (iso: string, locale: Locale) =>
  part(iso, locale, { hour: '2-digit', minute: '2-digit' });
/** „Fr 04.12.2026“ */
const fullDate = (iso: string, locale: Locale) =>
  `${part(iso, locale, { weekday: 'short' }).replace('.', '')} ${part(iso, locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })}`;
/** „Do 03.12., 18:00“ */
const stamp = (iso: string, locale: Locale) =>
  `${part(iso, locale, { weekday: 'short' }).replace('.', '')} ${dayMonth(iso, locale)}, ${time(iso, locale)}`;
/** „63 T€“ oder „60 bis 90 T€“ */
const kiloSpan = (low: number, high: number, locale: Locale) => {
  const number = (cents: number) =>
    new Intl.NumberFormat(localeTags[locale]).format(Math.round(cents / 100_000));
  const unit = locale === 'de' ? ' T€' : 'k€';
  return low === high
    ? `${number(low)}${unit}`
    : `${number(low)} ${locale === 'de' ? 'bis' : 'to'} ${number(high)}${unit}`;
};

export function CalendarBriefing({
  meetingId,
  renderLink = externalLink,
}: {
  meetingId: string;
  renderLink?: RenderLink;
}) {
  const text = useMessages(calendarMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const me = useMe();
  const query = useQuery({
    ...calendarChannelQueryOptions(accessToken, meetingId),
    enabled: accessToken !== '',
  });
  const view = query.data;
  if (query.isError) {
    const off = query.error instanceof ApiError && query.error.status === 403;
    return off ? (
      <StatusLine message={text.off} tone="warning" />
    ) : (
      <ErrorState title={text.failed} />
    );
  }
  if (!view) return <LoadingState label={text.loading} />;
  const { meeting, briefing } = view;
  const end = new Date(new Date(meeting.startsAt).getTime() + meeting.durationMinutes * 60_000);
  const org = me.data?.organization?.name ?? '';
  const base = `/termine/${meeting.id}`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-display font-semibold text-section tracking-section">
          {meeting.title}
        </h2>
        <p className="text-muted-foreground text-sm">
          {text.when(
            fullDate(meeting.startsAt, locale),
            time(meeting.startsAt, locale),
            time(end.toISOString(), locale),
            meeting.online,
            meeting.participants,
          )}
        </p>
      </div>
      <PrivateNote
        title={text.briefing(org, briefing?.preparedAt ? stamp(briefing.preparedAt, locale) : null)}
        label={text.withBriefing}
        {...(briefing
          ? {
              statement: text.summary(
                briefing.goals.length,
                briefing.agendaItems,
                briefing.contributions.done,
                briefing.contributions.total,
              ),
            }
          : {})}
      >
        {briefing ? (
          <RowGroup>
            {briefing.goals.map((goal) => (
              <Row
                key={goal.position}
                title={text.goal(goal.position, goal.title)}
                detail={[
                  goal.value
                    ? `${kiloSpan(goal.value.lowCents, goal.value.highCents, locale)} ${text.impact[goal.value.impactType]}`
                    : null,
                  goal.achievedWhen ? text.achieved(goal.achievedWhen) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                wrap
              />
            ))}
          </RowGroup>
        ) : (
          <p className="text-sm">{text.noBriefing}</p>
        )}
      </PrivateNote>
      <div className="flex flex-wrap gap-2">
        {renderLink({
          href: `${base}?phase=vorbereiten`,
          className: buttonVariants({ size: 'sm' }),
          children: text.open,
        })}
        {renderLink({
          href: `${base}/deck`,
          className: buttonVariants({ variant: 'secondary', size: 'sm' }),
          children: text.deck,
        })}
        {renderLink({
          href: `${base}?phase=im_termin`,
          className: buttonVariants({ variant: 'secondary', size: 'sm' }),
          children: text.lead,
        })}
      </div>
      <RowGroup>
        <Row
          title={text.after}
          detail={text.afterText(view.transcript)}
          href={`${base}?phase=danach`}
          renderLink={renderLink}
          wrap
        />
      </RowGroup>
      <RowGroup label={text.sees(meeting.relationship.name)} level={3}>
        <Row title={text.seesText} wrap />
      </RowGroup>
      <p className="text-muted-foreground text-sm">{text.note(meeting.relationship.name)}</p>
    </div>
  );
}
