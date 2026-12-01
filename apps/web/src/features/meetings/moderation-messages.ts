import { defineMessages } from '@/lib/i18n';

// PR-01 (K3-e.2, E-K3-28, Vorlage J-Moderation): Texte der Moderatoransicht und des Folienfensters

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const de = {
  loading: 'Präsentation wird geladen …',
  failed: 'Die Präsentation konnte nicht geladen werden.',
  retry: 'Erneut versuchen',
  sub: (type: string) => `${type} · Präsentationsmodus · Moderatoransicht`,
  running: (minutes: number) => `läuft seit ${minutes} Min.`,
  notStarted: 'noch nicht begonnen',
  behind: (minutes: number) => `${minutes} Min. hinter Plan`,
  ahead: (minutes: number) => `${minutes} Min. vor Plan`,
  onPlan: 'im Plan',
  transcriptOn: 'Transkript: an',
  transcriptOff: 'Transkript: aus',
  shareHint: 'In Teams nur das Fenster „Reziproq · Folien“ teilen',
  openWindow: 'Folienfenster öffnen',
  windowOpen: 'Folienfenster offen',
  windowBlocked: 'Der Browser hat das Fenster blockiert. Bitte Pop-ups für Reziproq erlauben.',
  end: 'Beenden',
  endQuestion: 'Was endet?',
  endMeeting: 'Termin beendet',
  endPresentation: 'Nur die Präsentation',
  endCancel: 'Weiter präsentieren',
  endFailed: 'Der Termin ließ sich nicht beenden. Bitte versuch es noch einmal.',
  agenda: 'Agenda',
  agendaDetail: (start: string | null, minutes: number | null, points: number) =>
    [start, minutes ? `${minutes} Min.` : null, points > 0 ? `${points} festgehalten` : null]
      .filter(Boolean)
      .join(' · '),
  left: (left: number, of: number) => `${left} Min. von ${of} übrig`,
  done: 'vorbei',
  onScreen: 'Auf dem geteilten Bildschirm',
  where: (online: boolean, location: string | null, people: number) =>
    [online ? 'Online' : location, `${people} ${plural(people, 'Teilnehmer', 'Teilnehmende')}`]
      .filter(Boolean)
      .join(' · '),
  noDeck: 'Noch kein geteiltes Deck',
  noDeckText: (supplier: string) =>
    `Auf dem geteilten Bildschirm steht nur, was mit ${supplier} geteilt ist. Teile das Deck vorher unter Vorbereiten › Deck.`,
  toDeck: 'Zum Deck',
  previous: (position: number) => `Folie ${position}`,
  next: (position: number) => `Folie ${position}`,
  previousLabel: (position: number) => `Zurück zu Folie ${position}`,
  nextLabel: (position: number) => `Weiter zu Folie ${position}`,
  slideOf: (position: number, count: number) => `Folie ${position} von ${count}`,
  upNext: 'Als Nächstes',
  last: 'letzte Folie',
  privateTitle: 'Nur auf deinem Bildschirm · aus der Vorbereitung',
  goal: (position: number) => `Ziel ${position}`,
  reachedWhen: (text: string) => `Erreicht, wenn ${text}.`,
  status: (counts: { zusage: number; entscheidung: number; frage: number; aenderung: number }) => {
    const parts = [
      counts.entscheidung > 0 &&
        `${counts.entscheidung} ${plural(counts.entscheidung, 'Entscheidung', 'Entscheidungen')}`,
      counts.zusage > 0 && `${counts.zusage} ${plural(counts.zusage, 'Zusage', 'Zusagen')}`,
      counts.frage > 0 &&
        `${counts.frage} ${plural(counts.frage, 'offene Frage', 'offene Fragen')}`,
      counts.aenderung > 0 &&
        `${counts.aenderung} ${plural(counts.aenderung, 'Änderung', 'Änderungen')}`,
    ].filter(Boolean);
    return parts.length > 0
      ? `Stand: ${parts.join(', ')} festgehalten`
      : 'Stand: noch nichts festgehalten';
  },
  noGoal: 'Zu diesem Punkt gibt es kein Ziel aus der Vorbereitung.',
  answer: (text: string) => `Antwort: ${text}`,
  asked: 'gefragt',
  recent: 'Zuletzt festgehalten',
  sofar: 'Bisher im Termin',
  counts: {
    zusage: 'Zusagen',
    entscheidung: 'Entscheidungen',
    frage: 'Offene Fragen',
    aenderung: 'Änderungen an Zusagen',
  },
  windowTitle: 'Reziproq · Folien',
  waiting: 'Folie 1 · die Moderatoransicht blättert',
  windowNoDeck: 'Noch kein geteiltes Deck',
  ended: 'Präsentation beendet',
};

export const moderationMessages = defineMessages({
  de,
  en: {
    loading: 'Loading the presentation …',
    failed: 'The presentation could not be loaded.',
    retry: 'Try again',
    sub: (type: string) => `${type} · presentation mode · presenter view`,
    running: (minutes: number) => `running for ${minutes} min`,
    notStarted: 'not started yet',
    behind: (minutes: number) => `${minutes} min behind plan`,
    ahead: (minutes: number) => `${minutes} min ahead of plan`,
    onPlan: 'on plan',
    transcriptOn: 'Transcript: on',
    transcriptOff: 'Transcript: off',
    shareHint: 'In Teams share only the window “Reziproq · Slides”',
    openWindow: 'Open slides window',
    windowOpen: 'Slides window open',
    windowBlocked: 'The browser blocked the window. Please allow pop-ups for Reziproq.',
    end: 'End',
    endQuestion: 'What ends?',
    endMeeting: 'Meeting ended',
    endPresentation: 'Only the presentation',
    endCancel: 'Keep presenting',
    endFailed: 'The meeting could not be ended. Please try again.',
    agenda: 'Agenda',
    agendaDetail: (start: string | null, minutes: number | null, points: number) =>
      [start, minutes ? `${minutes} min` : null, points > 0 ? `${points} captured` : null]
        .filter(Boolean)
        .join(' · '),
    left: (left: number, of: number) => `${left} of ${of} min left`,
    done: 'over',
    onScreen: 'On the shared screen',
    where: (online: boolean, location: string | null, people: number) =>
      [online ? 'Online' : location, `${people} ${plural(people, 'participant', 'participants')}`]
        .filter(Boolean)
        .join(' · '),
    noDeck: 'No shared deck yet',
    noDeckText: (supplier: string) =>
      `The shared screen only shows what is shared with ${supplier}. Share the deck first under Prepare › Deck.`,
    toDeck: 'Go to deck',
    previous: (position: number) => `Slide ${position}`,
    next: (position: number) => `Slide ${position}`,
    previousLabel: (position: number) => `Back to slide ${position}`,
    nextLabel: (position: number) => `On to slide ${position}`,
    slideOf: (position: number, count: number) => `Slide ${position} of ${count}`,
    upNext: 'Up next',
    last: 'last slide',
    privateTitle: 'Only on your screen · from the preparation',
    goal: (position: number) => `Goal ${position}`,
    reachedWhen: (text: string) => `Reached when ${text}.`,
    status: (counts: {
      zusage: number;
      entscheidung: number;
      frage: number;
      aenderung: number;
    }) => {
      const parts = [
        counts.entscheidung > 0 &&
          `${counts.entscheidung} ${plural(counts.entscheidung, 'decision', 'decisions')}`,
        counts.zusage > 0 &&
          `${counts.zusage} ${plural(counts.zusage, 'commitment', 'commitments')}`,
        counts.frage > 0 &&
          `${counts.frage} ${plural(counts.frage, 'open question', 'open questions')}`,
        counts.aenderung > 0 &&
          `${counts.aenderung} ${plural(counts.aenderung, 'change', 'changes')}`,
      ].filter(Boolean);
      return parts.length > 0
        ? `State: ${parts.join(', ')} captured`
        : 'State: nothing captured yet';
    },
    noGoal: 'There is no goal from the preparation for this item.',
    answer: (text: string) => `Answer: ${text}`,
    asked: 'asked',
    recent: 'Captured last',
    sofar: 'So far in the meeting',
    counts: {
      zusage: 'Commitments',
      entscheidung: 'Decisions',
      frage: 'Open questions',
      aenderung: 'Changes to commitments',
    },
    windowTitle: 'Reziproq · Slides',
    waiting: 'Slide 1 · the presenter view turns the pages',
    windowNoDeck: 'No shared deck yet',
    ended: 'Presentation ended',
  } satisfies typeof de,
});
