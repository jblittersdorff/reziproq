import {
  type MeetingObject,
  type MeetingPhase,
  meetingHref,
  meetingPhases,
} from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { BackLink } from '@/components/ui/back-link';
import { Button } from '@/components/ui/button';
import { DateCircle } from '@/components/ui/date-circle';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PageTitle } from '@/components/ui/page-title';
import { PhaseSwitch } from '@/components/ui/phase-switch';
import { CommentsSection } from '@/features/comments/comments-section';
import { useAsk } from '@/features/prompt/ask-context';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { meetingObjectQueryOptions } from '@/lib/api';
import { useLocale, useMessages, useT } from '@/lib/i18n';
import { meetingObjectMessages } from './meeting-object-messages';
import { MeetingPhaseContent } from './meeting-pages';
import { useStartPresentation } from './presentation-channel';

// TE-01 (K3-a.2, E-K3-9, Vorlage Termin-Briefing): der Termin als Objekt mit eigenem Kopf (E-K0-25):
// ‹ Beziehung, Datumskreis, Titel, graue Zeile, Frag zum Termin und der Phasen-Umschalter. Die Phase
// rechnet der Server mit der Uhr des Mandanten; `?phase=` zeigt eine andere. Darunter steht je Phase
// der bisherige Inhalt; Vorbereiten nach Vorlage kommt mit K3-b.
// K3-e.2 (E-K3-28): „Präsentation starten“ öffnet das Folienfenster und die Moderatoransicht.

const zone = 'Europe/Berlin';

function useWhen() {
  const { locale } = useLocale();
  const tag = locale === 'de' ? 'de-DE' : 'en-GB';
  const weekday = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: zone });
  const day = new Intl.DateTimeFormat(tag, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: zone,
  });
  const time = new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit', timeZone: zone });
  return {
    day: (value: Date) => `${weekday.format(value).replace('.', '')} ${day.format(value)}`,
    time: (value: Date) => time.format(value),
    /** Tag in Berlin als JJJJ-MM-TT für den Datumskreis */
    iso: (value: Date) =>
      new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: zone,
      }).format(value),
  };
}

export function MeetingObjectPage({
  meetingId,
  phase,
}: {
  meetingId: string;
  /** Phase aus der Adresse; ohne die Phase nach der Uhr */
  phase?: MeetingPhase | undefined;
}) {
  const text = useMessages(meetingObjectMessages);
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const query = useQuery({
    ...meetingObjectQueryOptions(accessToken, meetingId),
    enabled: accessToken !== '',
  });
  const meeting = query.data;
  useDocumentTitle(meeting?.title ?? text.loading);
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle
          title={text.failed}
          back={<BackLink label={text.back} href="/beziehungen" renderLink={routerLink} />}
        />
        <ErrorState title={text.failed} />
      </div>
    );
  }
  if (!meeting) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  return <MeetingObjectView meeting={meeting} shown={phase ?? meeting.phase} />;
}

function MeetingObjectView({ meeting, shown }: { meeting: MeetingObject; shown: MeetingPhase }) {
  const t = useT();
  const text = useMessages(meetingObjectMessages);
  const { locale } = useLocale();
  const when = useWhen();
  const ask = useAsk();
  const startPresentation = useStartPresentation();
  // K3-e.3: nach „Termin beendet“ die tatsächlichen Zeiten (Vorlage Termin-Ergebnisse)
  const start = new Date(meeting.heldFrom ?? meeting.startsAt);
  const end = meeting.heldUntil
    ? new Date(meeting.heldUntil)
    : new Date(new Date(meeting.startsAt).getTime() + meeting.durationMinutes * 60_000);
  const sub = [
    text.when(when.day(start), when.time(start), when.time(end)),
    meeting.location ?? (meeting.online ? text.online : null),
    meeting.participants > 0 ? text.participants(meeting.participants) : null,
    text.type(t.meetings.types[meeting.type]),
    meeting.source === 'reziproq' ? null : text.sources[meeting.source],
  ]
    .filter(Boolean)
    .join(' · ');
  const place = { side: 'buyer' as const, relationshipId: meeting.relationshipId };
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        back={
          <BackLink
            label={meeting.supplier}
            href={`/beziehungen/${meeting.relationshipId}`}
            renderLink={routerLink}
          />
        }
        lead={<DateCircle date={when.iso(start)} locale={locale} next />}
        title={meeting.title}
        where={sub}
        aside={
          <div className="flex flex-wrap gap-2.5">
            <Button variant="secondary" onClick={() => ask({ supplier: meeting.relationshipId })}>
              {text.ask}
            </Button>
            <Button variant="secondary" onClick={() => startPresentation(meeting.id)}>
              {text.present}
            </Button>
          </div>
        }
      />
      <PhaseSwitch
        label={text.phasesLabel}
        items={meetingPhases.map((key) => ({
          key,
          label: text.phases[key],
          href: meetingHref(meeting.id, key),
        }))}
        shown={shown}
        current={meeting.phase}
        currentLabel={text.now}
        renderLink={routerLink}
      />
      <MeetingPhaseContent key={shown} place={place} meetingId={meeting.id} phase={shown} />
      <CommentsSection place={place} objectType="meeting" objectId={meeting.id} />
    </div>
  );
}
