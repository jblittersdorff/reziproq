import { defineMessages } from '@/lib/i18n';

// PR-01 (K3-e.1): Texte der Phase Im Termin (Festhalten)

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const de = {
  loading: 'Festgehaltenes wird geladen …',
  failed: 'Das Festgehaltene konnte nicht geladen werden.',
  retry: 'Erneut versuchen',
  notYet: 'Festhalten geht ab Beginn des Termins',
  notYetText: (start: string) =>
    `Ab ${start} hältst du hier Zusagen, Entscheidungen und offene Fragen fest.`,
  nextKicker: 'Als Nächstes · Im Termin',
  nextTitle: 'Präsentation starten und festhalten',
  nextText: (supplier: string) =>
    `Agenda, Folien und Festhalten in einer Ansicht. In Teams teilst du nur das Fenster „Reziproq · Folien“; Ziele und Antwortvorschläge sieht ${supplier} nicht.`,
  present: 'Präsentation starten',
  capture: 'Festhalten',
  forPoint: (position: number) => `zu Punkt ${position}`,
  kindLabel: 'Art des Punkts',
  kinds: {
    zusage: 'Zusage',
    entscheidung: 'Entscheidung',
    frage: 'Offene Frage',
    aenderung: 'Änderung',
  },
  textLabel: {
    zusage: 'Neue Zusage',
    entscheidung: 'Was ist entschieden',
    frage: 'Was ist offen',
    aenderung: 'Was sich ändert',
  },
  pointLabel: 'Agendapunkt',
  noPoint: 'ohne Punkt',
  whoLabel: { zusage: 'Wer', entscheidung: 'Wer entschied', frage: 'An wen', aenderung: 'Wer' },
  withLabel: 'Mit (andere Seite)',
  nobody: 'niemand Bestimmtes',
  nobodyWith: 'nur eine Seite',
  dueLabel: 'Bis',
  commitmentLabel: 'Bestehende Zusage',
  chooseCommitment: 'Zusage wählen',
  changeLabel: 'Neuer Stand',
  changeKept: 'erledigt',
  changeDue: 'neues Datum',
  newDueLabel: 'Neues Datum',
  noteToggle: 'Private Notiz',
  noteLabel: 'Notiz, nur für euch',
  internalLabel: 'Intern, nicht ins Protokoll',
  submit: 'Festhalten',
  footnote: (supplier: string) =>
    `Alles Festgehaltene wird nach dem Termin ein Protokoll-Entwurf. Nichts geht ohne Prüfung an ${supplier}.`,
  missing: {
    text: 'Bitte schreib, was festgehalten wird.',
    who: 'Bitte wähle, wer zusagt.',
    due: 'Bitte wähle eine Frist.',
    commitment: 'Bitte wähle die Zusage, die sich ändert.',
  },
  saved: (kind: string) => `${kind} festgehalten.`,
  removed: 'Zurückgenommen.',
  saveFailed: 'Das hat nicht geklappt. Bitte versuch es noch einmal.',
  errors: {
    person_unbekannt: 'Diese Person gehört nicht zum Termin oder zur Beziehung.',
    frist_ausserhalb: 'Die Frist muss nach dem Termin liegen, höchstens ein Jahr danach.',
    termin_noch_nicht: 'Der Termin hat noch nicht begonnen.',
    zusage_unbekannt: 'Diese Zusage ist nicht mehr offen.',
  } as Record<string, string>,
  listLabel: (count: number) => `Festgehalten · ${count}`,
  listEmpty: 'Noch nichts festgehalten.',
  draft: 'Entwurf',
  sides: { buyer: 'eure Seite', supplier: (supplier: string) => supplier, both: 'beide Seiten' },
  due: (date: string) => `bis ${date}`,
  dueFrom: (month: string) => `ab ${month}`,
  point: (position: number) => `Punkt ${position}`,
  question: (name: string) => `an ${name}`,
  change: (title: string) => `zur Zusage „${title}“`,
  changeTo: { kept: 'erledigt', due: (date: string) => `neues Datum ${date}` },
  internal: 'intern',
  undo: 'Zurücknehmen',
  undoLabel: (text: string) => `„${text}“ zurücknehmen`,
  agenda: 'Agenda',
  agendaPoint: (start: string | null, minutes: number | null, points: number) =>
    [start, minutes ? `${minutes} Min.` : null, points > 0 ? `${points} festgehalten` : null]
      .filter(Boolean)
      .join(' · '),
  now: 'jetzt dran',
  done: 'vorbei',
  sofar: 'Bisher im Termin',
  counts: {
    zusage: 'Zusagen',
    entscheidung: 'Entscheidungen',
    frage: 'Offene Fragen',
    aenderung: 'Änderungen an Zusagen',
  },
  transcriptOn: 'Transkript an: Danach ergänzt Reziproq, was niemand festgehalten hat.',
  transcriptOff: 'Ohne Transkript: Das Protokoll entsteht aus dem Festgehaltenen.',
  groups: { buyer: 'Eure Seite', supplier: (supplier: string) => supplier },
  notInMeeting: 'nicht im Termin',
  consentHeading: 'Zustimmung zum Transkript',
  consentAll: (total: number) => `Alle ${total} haben zugestimmt.`,
  consentMissing: (missing: number, total: number) =>
    `${total - missing} von ${total} haben zugestimmt. Ohne Zustimmung aller holt Reziproq kein Transkript.`,
  consentDone: 'Transkript möglich',
  consentSources: (invitation: number, meeting: number) =>
    [
      invitation > 0 ? `${invitation} mit der Einladung` : null,
      meeting > 0 ? `${meeting} im Termin` : null,
    ]
      .filter(Boolean)
      .join(', '),
  consentSave: 'Zustimmung eintragen',
};

export const liveMessages = defineMessages({
  de,
  en: {
    loading: 'Loading what was captured …',
    failed: 'What was captured could not be loaded.',
    retry: 'Try again',
    notYet: 'Capturing starts when the meeting begins',
    notYetText: (start: string) =>
      `From ${start} you capture commitments, decisions and open questions here.`,
    nextKicker: 'Up next · In the meeting',
    nextTitle: 'Start the presentation and capture',
    nextText: (supplier: string) =>
      `Agenda, slides and capturing in one view. In Teams you share only the window “Reziproq · Slides”; ${supplier} does not see goals and suggested answers.`,
    present: 'Start presentation',
    capture: 'Capture',
    forPoint: (position: number) => `for item ${position}`,
    kindLabel: 'Kind of point',
    kinds: {
      zusage: 'Commitment',
      entscheidung: 'Decision',
      frage: 'Open question',
      aenderung: 'Change',
    },
    textLabel: {
      zusage: 'New commitment',
      entscheidung: 'What was decided',
      frage: 'What is open',
      aenderung: 'What changes',
    },
    pointLabel: 'Agenda item',
    noPoint: 'no item',
    whoLabel: {
      zusage: 'Who',
      entscheidung: 'Who decided',
      frage: 'Addressed to',
      aenderung: 'Who',
    },
    withLabel: 'With (other side)',
    nobody: 'nobody in particular',
    nobodyWith: 'one side only',
    dueLabel: 'Due',
    commitmentLabel: 'Existing commitment',
    chooseCommitment: 'Choose commitment',
    changeLabel: 'New state',
    changeKept: 'done',
    changeDue: 'new date',
    newDueLabel: 'New date',
    noteToggle: 'Private note',
    noteLabel: 'Note, only for you',
    internalLabel: 'Internal, not in the minutes',
    submit: 'Capture',
    footnote: (supplier: string) =>
      `Everything captured becomes draft minutes after the meeting. Nothing goes to ${supplier} without review.`,
    missing: {
      text: 'Please write what is being captured.',
      who: 'Please choose who commits.',
      due: 'Please choose a due date.',
      commitment: 'Please choose the commitment that changes.',
    },
    saved: (kind: string) => `${kind} captured.`,
    removed: 'Withdrawn.',
    saveFailed: 'That did not work. Please try again.',
    errors: {
      person_unbekannt: 'This person is not part of the meeting or the relationship.',
      frist_ausserhalb: 'The due date must be after the meeting, at most one year later.',
      termin_noch_nicht: 'The meeting has not started yet.',
      zusage_unbekannt: 'This commitment is no longer open.',
    } as Record<string, string>,
    listLabel: (count: number) => `Captured · ${count}`,
    listEmpty: 'Nothing captured yet.',
    draft: 'Draft',
    sides: { buyer: 'your side', supplier: (supplier: string) => supplier, both: 'both sides' },
    due: (date: string) => `due ${date}`,
    dueFrom: (month: string) => `from ${month}`,
    point: (position: number) => `Item ${position}`,
    question: (name: string) => `to ${name}`,
    change: (title: string) => `on commitment “${title}”`,
    changeTo: { kept: 'done', due: (date: string) => `new date ${date}` },
    internal: 'internal',
    undo: 'Withdraw',
    undoLabel: (text: string) => `Withdraw “${text}”`,
    agenda: 'Agenda',
    agendaPoint: (start: string | null, minutes: number | null, points: number) =>
      [start, minutes ? `${minutes} min` : null, points > 0 ? `${points} captured` : null]
        .filter(Boolean)
        .join(' · '),
    now: 'now',
    done: 'over',
    sofar: 'So far in the meeting',
    counts: {
      zusage: 'Commitments',
      entscheidung: 'Decisions',
      frage: 'Open questions',
      aenderung: 'Changes to commitments',
    },
    transcriptOn: 'Transcript on: afterwards Reziproq adds what nobody captured.',
    transcriptOff: 'No transcript: the minutes come from what was captured.',
    groups: { buyer: 'Your side', supplier: (supplier: string) => supplier },
    notInMeeting: 'not in the meeting',
    consentHeading: 'Consent to the transcript',
    consentAll: (total: number) => `All ${total} have agreed.`,
    consentMissing: (missing: number, total: number) =>
      `${total - missing} of ${total} have agreed. Without everyone's consent Reziproq fetches no transcript.`,
    consentDone: 'Transcript possible',
    consentSources: (invitation: number, meeting: number) =>
      [
        invitation > 0 ? `${invitation} with the invitation` : null,
        meeting > 0 ? `${meeting} in the meeting` : null,
      ]
        .filter(Boolean)
        .join(', '),
    consentSave: 'Record consent',
  } satisfies typeof de,
});

export { plural };
