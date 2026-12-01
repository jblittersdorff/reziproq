import type { MeetingObject, MeetingPhase } from '@reziproq/shared';
import { defineMessages } from '@/lib/i18n';

// TE-01 (K3-a.2, Vorlage Termin-Briefing): Texte des Kopfs der Seite /termine/<id>.

type Source = Exclude<MeetingObject['source'], 'reziproq'>;

export const meetingObjectMessages = defineMessages({
  de: {
    loading: 'Termin wird geladen',
    failed: 'Der Termin konnte nicht geladen werden.',
    back: 'Beziehungen',
    when: (day: string, from: string, to: string) => `${day}, ${from} bis ${to}`,
    online: 'Online',
    participants: (count: number) => (count === 1 ? '1 Person' : `${count} Teilnehmende`),
    type: (label: string) => `Termintyp ${label}`,
    sources: {
      outlook_addin: 'aus Outlook über das Add-in',
      calendar_sync: 'aus dem Kalender',
      inbound_mail: 'aus einer weitergeleiteten Mail',
    } satisfies Record<Source, string>,
    ask: 'Frag zum Termin',
    present: 'Präsentation starten',
    phasesLabel: 'Phase des Termins',
    now: 'jetzt',
    phases: {
      vorbereiten: 'Vorbereiten',
      im_termin: 'Im Termin',
      danach: 'Danach',
    } satisfies Record<MeetingPhase, string>,
    resultsLater: 'Ergebnisse erfasst Reziproq ab Beginn des Termins.',
  },
  en: {
    loading: 'Loading meeting',
    failed: 'The meeting could not be loaded.',
    back: 'Relationships',
    when: (day: string, from: string, to: string) => `${day}, ${from} to ${to}`,
    online: 'Online',
    participants: (count: number) => (count === 1 ? '1 participant' : `${count} participants`),
    type: (label: string) => `Meeting type ${label}`,
    sources: {
      outlook_addin: 'from Outlook via the add-in',
      calendar_sync: 'from the calendar',
      inbound_mail: 'from a forwarded email',
    } satisfies Record<Source, string>,
    ask: 'Ask about this meeting',
    present: 'Start presentation',
    phasesLabel: 'Meeting phase',
    now: 'now',
    phases: {
      vorbereiten: 'Prepare',
      im_termin: 'In the meeting',
      danach: 'Afterwards',
    } satisfies Record<MeetingPhase, string>,
    resultsLater: 'Reziproq captures results once the meeting has started.',
  },
});
