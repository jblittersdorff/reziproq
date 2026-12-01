import { defineMessages } from '@/lib/i18n';

// PR-01 (K3-e.3b, Vorlage Termin-Ergebnisse): Texte der Phase Danach

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const number = (n: number) =>
  ['keine', 'eine', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn'][n] ??
  String(n);

type Counts = { zusage: number; entscheidung: number; frage: number; aenderung: number };

const de = {
  loading: 'Ergebnisse werden geladen …',
  failed: 'Die Ergebnisse konnten nicht geladen werden.',
  retry: 'Erneut versuchen',
  notYet: 'Danach beginnt, wenn der Termin beendet ist',
  notYetText:
    'In der Moderatoransicht beendest du den Termin; sonst beginnt Danach 15 Minuten nach dem geplanten Ende.',
  nextKicker: (supplier: string) => `Als Nächstes · Protokoll an ${supplier}`,
  nextTitle: (open: number, transcript: boolean) =>
    `${open} ${plural(open, 'Ergänzung', 'Ergänzungen')} ${
      transcript ? 'aus dem Transkript' : 'aus deinen Notizen'
    } prüfen, dann das Protokoll teilen`,
  nextText: (captured: number, open: number, supplier: string, transcript: boolean) =>
    `${captured} ${plural(captured, 'Punkt hast', 'Punkte habt')} ihr im Termin festgehalten. Reziproq hat ${
      transcript ? 'im Transkript' : 'in deinen Notizen'
    } ${number(open)} ${plural(open, 'weiteren', 'weitere')} gefunden, die niemand festgehalten hat. Nach dem Teilen bestätigt ${supplier} die Zusagen, dann stehen sie in der Akte.`,
  review: 'Ergänzungen prüfen',
  showTranscript: 'Transkript ansehen',
  summaryHeading: 'Zusammengefasst von Reziproq',
  sources: {
    captured: 'Festgehalten',
    transcript: 'Transkript',
    notes: 'Notizen',
    briefing: 'Briefing',
  },
  statement: (total: number, counts: Counts) =>
    `${total} ${plural(total, 'Punkt', 'Punkte')}: ${[
      counts.entscheidung > 0 &&
        `${counts.entscheidung} ${plural(counts.entscheidung, 'Entscheidung', 'Entscheidungen')}`,
      counts.zusage > 0 && `${counts.zusage} ${plural(counts.zusage, 'Zusage', 'Zusagen')}`,
      counts.frage > 0 &&
        `${counts.frage} ${plural(counts.frage, 'offene Frage', 'offene Fragen')}`,
      counts.aenderung > 0 &&
        `${counts.aenderung} ${plural(counts.aenderung, 'Änderung an einer Zusage', 'Änderungen an Zusagen')}`,
    ]
      .filter(Boolean)
      .join(', ')}.`,
  carried: (supplier: string, theirs: number, ours: number, both: number) =>
    `${supplier} trägt ${theirs} ${plural(theirs, 'Zusage', 'Zusagen')}, ihr ${ours}${
      both > 0 ? `, ${both === 1 ? 'eine tragen' : `${both} tragen`} beide Seiten gemeinsam` : ''
    }.`,
  mirrorOwn: 'eure Zusagen',
  mirrorTheirs: (supplier: string) => `Zusagen ${supplier}`,
  mirrorLabel: (ours: number, theirs: number, supplier: string) =>
    `${ours} Zusagen eurer Seite, ${theirs} Zusagen von ${supplier}, gemeinsame zählen auf beiden Seiten.`,
  goal: (position: number) => `Ziel ${position}`,
  goalStatus: { reached: 'erreicht', partly: 'teilweise', not_reached: 'nicht erreicht' },
  goalLine: (status: string, reason: string | null) => (reason ? `${status}: ${reason}` : status),
  goalsPrivate: 'Der Abgleich mit euren Zielen ist nur für euch und geht nicht ins Protokoll.',
  noTranscript: {
    zustimmung_fehlt: (names: string) =>
      `Kein Transkript: Zustimmung fehlt (${names}). Das Protokoll entsteht aus dem Festgehaltenen.`,
    betriebsvereinbarung_fehlt:
      'Kein Transkript: Es ist keine Betriebsvereinbarung hinterlegt. Das Protokoll entsteht aus dem Festgehaltenen.',
    other: 'Kein Transkript. Das Protokoll entsteht aus dem Festgehaltenen und deinen Notizen.',
  },
  supplementsHeading: (count: number, transcript: boolean) =>
    `${transcript ? 'Aus dem Transkript ergänzt' : 'Aus deinen Notizen ergänzt'} · ${count} · Entwurf von Reziproq`,
  supplementsSources: 'Quellen',
  sourceTranscript: (day: string) => `Transkript vom ${day}`,
  sourceNotes: 'Deine Notizen',
  kinds: {
    zusage: 'Zusage',
    entscheidung: 'Entscheidung',
    frage: 'Offene Frage',
    aenderung: 'Änderung an einer bestehenden Zusage',
  },
  point: (position: number) => `Punkt ${position}`,
  addressed: (name: string) => `an ${name}`,
  related: (text: string) => `zur Zusage ${text}`,
  changeKept: (title: string) => `${title}: erledigt`,
  changeDue: (title: string, date: string) => `${title}: neues Datum ${date}`,
  wasOpen: (date: string) => `Die Zusage war bis ${date} offen.`,
  quote: (quote: string, by: string | null, at: string | null) =>
    `„${quote}“${by ? ` · ${by}` : ''}${at ? `, ${at}` : ''}`,
  fromNotes: (text: string) => `Aus deinen Notizen: „${text}“`,
  internal: 'intern',
  accept: 'Übernehmen',
  discard: 'Verwerfen',
  acceptLabel: (text: string) => `„${text}“ übernehmen`,
  discardLabel: (text: string) => `„${text}“ verwerfen`,
  accepted: 'Übernommen.',
  discarded: 'Verworfen.',
  decideFailed: 'Das hat nicht geklappt. Bitte versuch es noch einmal.',
  commitments: (count: number, supplier: string) =>
    `Zusagen · ${count} · gehen nach Bestätigung durch ${supplier} in die Akte`,
  decisions: 'Entscheidungen und Fragen',
  sides: { buyer: 'eure Seite', both: 'beide Seiten' },
  due: (date: string) => `bis ${date}`,
  dueFrom: (month: string) => `ab ${month}`,
  ownerOpen: 'verantwortlich offen',
  capturedAt: (time: string) => `festgehalten ${time}`,
  supplementAt: (time: string | null) => (time ? `ergänzt ${time}` : 'ergänzt'),
  captured: 'festgehalten',
  supplemented: 'ergänzt',
  decisionDetail: (who: string | null, side: string | null, time: string, origin: string) =>
    ['Entscheidung', side, who ? `${who}, ${time}` : time, origin].filter(Boolean).join(' · '),
  questionDetail: (to: string | null, time: string, origin: string) =>
    [to ? `Offene Frage an ${to}` : 'Offene Frage', time, origin].join(' · '),
  changeDetail: (time: string, origin: string) => `Änderung an einer Zusage · ${time} · ${origin}`,
  nextHeading: 'So geht es weiter',
  stepDone: 'fertig',
  steps: {
    meeting: 'Termin',
    meetingDetail: (when: string, captured: number) =>
      `${when} · ${captured} ${plural(captured, 'Punkt', 'Punkte')} festgehalten`,
    draft: 'Entwurf des Protokolls',
    draftDetail: (time: string, transcript: boolean, notes: boolean) =>
      `${time} · aus Festgehaltenem${transcript ? ' und Transkript' : ''}${notes ? ' und Notizen' : ''}`,
    draftLater: 'sobald Reziproq das Festgehaltene abgeglichen hat',
    review: 'Du prüfst und teilst',
    reviewDetail: (open: number) =>
      open > 0
        ? `${open} ${plural(open, 'Ergänzung', 'Ergänzungen')}, dann teilen`
        : 'Protokoll teilen',
    confirm: (supplier: string) => `${supplier} bestätigt`,
    confirmDetail: (names: string[]) =>
      names.length > 0 ? `${names.join(', ')} per Link` : 'per Link',
    file: 'Zusagen in der Akte',
    fileDetail: 'die Quote zählt ab Bestätigung',
  },
  protocolHeading: (supplier: string) => `So sieht ${supplier} das Protokoll`,
  protocolTitle: (total: number) => `${total} ${plural(total, 'Punkt', 'Punkte')}`,
  protocolDetail: (counts: Counts, open: number) =>
    `${[
      `${counts.zusage} ${plural(counts.zusage, 'Zusage', 'Zusagen')}`,
      `${counts.entscheidung} ${plural(counts.entscheidung, 'Entscheidung', 'Entscheidungen')}`,
      `${counts.frage} ${plural(counts.frage, 'Frage', 'Fragen')}`,
      counts.aenderung > 0 &&
        `${counts.aenderung} ${plural(counts.aenderung, 'Änderung', 'Änderungen')}`,
    ]
      .filter(Boolean)
      .join(', ')}${open > 0 ? ' · nach Übernahme der Ergänzungen' : ''}`,
  privateHeading: 'Bleibt bei euch',
  privateChip: 'privat',
  privateNotes: (count: number) =>
    `${count} private ${plural(count, 'Notiz', 'Notizen')} an festgehaltenen Punkten`,
  internalPoints: (count: number) => `${count} interne ${plural(count, 'Punkt', 'Punkte')}`,
  goalsCheck: 'Abgleich mit euren Zielen',
  transcriptKept: (date: string) => `Transkript, Rohtext privat bis ${date}`,
  transcriptDeleted: 'Transkript, Rohtext gelöscht',
  quotes: 'Zitate aus dem Transkript',
  links: 'Mehr zum Termin',
  linkMeeting: 'Im Termin',
  linkMeetingDetail: 'Präsentationsmodus mit Festhalten',
  linkDeck: 'Deck',
  deckShared: (version: number, date: string) => `Version ${version}, geteilt am ${date}`,
  deckDraft: (version: number) => `Version ${version}, Entwurf`,
  notesHeading: 'Eigene Notizen',
  notesHint:
    'Reziproq ergänzt daraus, was noch fehlt, mit dem Satz als Fundstelle. Die Notizen bleiben bei euch.',
  notesLabel: 'Notizen zum Termin',
  notesSubmit: 'Notizen auswerten',
  notesDone: (count: number) =>
    count === 0
      ? 'Ausgewertet: nichts Neues gefunden.'
      : `Ausgewertet: ${count} ${plural(count, 'Ergänzung', 'Ergänzungen')} aus deinen Notizen.`,
  notesEmpty: 'Bitte schreib Notizen, die Reziproq auswerten soll.',
  transcriptHeading: 'Transkript',
};

export const afterMessages = defineMessages({
  de,
  en: {
    loading: 'Loading results …',
    failed: 'The results could not be loaded.',
    retry: 'Try again',
    notYet: 'After begins when the meeting has ended',
    notYetText:
      'End the meeting in the presenter view; otherwise After begins 15 minutes after the planned end.',
    nextKicker: (supplier: string) => `Up next · Minutes to ${supplier}`,
    nextTitle: (open: number, transcript: boolean) =>
      `Review ${open} ${plural(open, 'addition', 'additions')} ${
        transcript ? 'from the transcript' : 'from your notes'
      }, then share the minutes`,
    nextText: (captured: number, open: number, supplier: string, transcript: boolean) =>
      `You captured ${captured} ${plural(captured, 'point', 'points')} in the meeting. Reziproq found ${open} more ${
        transcript ? 'in the transcript' : 'in your notes'
      } that nobody captured. After sharing, ${supplier} confirms the commitments, then they are in the file.`,
    review: 'Review additions',
    showTranscript: 'View transcript',
    summaryHeading: 'Summarised by Reziproq',
    sources: {
      captured: 'Captured',
      transcript: 'Transcript',
      notes: 'Notes',
      briefing: 'Briefing',
    },
    statement: (total: number, counts: Counts) =>
      `${total} ${plural(total, 'point', 'points')}: ${[
        counts.entscheidung > 0 &&
          `${counts.entscheidung} ${plural(counts.entscheidung, 'decision', 'decisions')}`,
        counts.zusage > 0 &&
          `${counts.zusage} ${plural(counts.zusage, 'commitment', 'commitments')}`,
        counts.frage > 0 &&
          `${counts.frage} ${plural(counts.frage, 'open question', 'open questions')}`,
        counts.aenderung > 0 &&
          `${counts.aenderung} ${plural(counts.aenderung, 'change to a commitment', 'changes to commitments')}`,
      ]
        .filter(Boolean)
        .join(', ')}.`,
    carried: (supplier: string, theirs: number, ours: number, both: number) =>
      `${supplier} carries ${theirs} ${plural(theirs, 'commitment', 'commitments')}, you ${ours}${
        both > 0 ? `, ${both} carried jointly by both sides` : ''
      }.`,
    mirrorOwn: 'your commitments',
    mirrorTheirs: (supplier: string) => `commitments ${supplier}`,
    mirrorLabel: (ours: number, theirs: number, supplier: string) =>
      `${ours} commitments on your side, ${theirs} commitments of ${supplier}, joint ones count on both sides.`,
    goal: (position: number) => `Goal ${position}`,
    goalStatus: { reached: 'reached', partly: 'partly', not_reached: 'not reached' },
    goalLine: (status: string, reason: string | null) => (reason ? `${status}: ${reason}` : status),
    goalsPrivate: 'The check against your goals is only for you and is not part of the minutes.',
    noTranscript: {
      zustimmung_fehlt: (names: string) =>
        `No transcript: consent missing (${names}). The minutes come from what was captured.`,
      betriebsvereinbarung_fehlt:
        'No transcript: no works agreement on file. The minutes come from what was captured.',
      other: 'No transcript. The minutes come from what was captured and your notes.',
    },
    supplementsHeading: (count: number, transcript: boolean) =>
      `${transcript ? 'Added from the transcript' : 'Added from your notes'} · ${count} · Draft by Reziproq`,
    supplementsSources: 'Sources',
    sourceTranscript: (day: string) => `Transcript of ${day}`,
    sourceNotes: 'Your notes',
    kinds: {
      zusage: 'Commitment',
      entscheidung: 'Decision',
      frage: 'Open question',
      aenderung: 'Change to an existing commitment',
    },
    point: (position: number) => `Item ${position}`,
    addressed: (name: string) => `to ${name}`,
    related: (text: string) => `on commitment ${text}`,
    changeKept: (title: string) => `${title}: done`,
    changeDue: (title: string, date: string) => `${title}: new date ${date}`,
    wasOpen: (date: string) => `The commitment was open until ${date}.`,
    quote: (quote: string, by: string | null, at: string | null) =>
      `“${quote}”${by ? ` · ${by}` : ''}${at ? `, ${at}` : ''}`,
    fromNotes: (text: string) => `From your notes: “${text}”`,
    internal: 'internal',
    accept: 'Accept',
    discard: 'Discard',
    acceptLabel: (text: string) => `Accept “${text}”`,
    discardLabel: (text: string) => `Discard “${text}”`,
    accepted: 'Accepted.',
    discarded: 'Discarded.',
    decideFailed: 'That did not work. Please try again.',
    commitments: (count: number, supplier: string) =>
      `Commitments · ${count} · go into the file once ${supplier} confirms`,
    decisions: 'Decisions and questions',
    sides: { buyer: 'your side', both: 'both sides' },
    due: (date: string) => `due ${date}`,
    dueFrom: (month: string) => `from ${month}`,
    ownerOpen: 'owner open',
    capturedAt: (time: string) => `captured ${time}`,
    supplementAt: (time: string | null) => (time ? `added ${time}` : 'added'),
    captured: 'captured',
    supplemented: 'added',
    decisionDetail: (who: string | null, side: string | null, time: string, origin: string) =>
      ['Decision', side, who ? `${who}, ${time}` : time, origin].filter(Boolean).join(' · '),
    questionDetail: (to: string | null, time: string, origin: string) =>
      [to ? `Open question to ${to}` : 'Open question', time, origin].join(' · '),
    changeDetail: (time: string, origin: string) => `Change to a commitment · ${time} · ${origin}`,
    nextHeading: 'What happens next',
    stepDone: 'done',
    steps: {
      meeting: 'Meeting',
      meetingDetail: (when: string, captured: number) =>
        `${when} · ${captured} ${plural(captured, 'point', 'points')} captured`,
      draft: 'Draft minutes',
      draftDetail: (time: string, transcript: boolean, notes: boolean) =>
        `${time} · from what was captured${transcript ? ' and the transcript' : ''}${notes ? ' and notes' : ''}`,
      draftLater: 'once Reziproq has compared what was captured',
      review: 'You review and share',
      reviewDetail: (open: number) =>
        open > 0
          ? `${open} ${plural(open, 'addition', 'additions')}, then share`
          : 'Share the minutes',
      confirm: (supplier: string) => `${supplier} confirms`,
      confirmDetail: (names: string[]) =>
        names.length > 0 ? `${names.join(', ')} by link` : 'by link',
      file: 'Commitments in the file',
      fileDetail: 'the rate counts from confirmation',
    },
    protocolHeading: (supplier: string) => `How ${supplier} sees the minutes`,
    protocolTitle: (total: number) => `${total} ${plural(total, 'point', 'points')}`,
    protocolDetail: (counts: Counts, open: number) =>
      `${[
        `${counts.zusage} ${plural(counts.zusage, 'commitment', 'commitments')}`,
        `${counts.entscheidung} ${plural(counts.entscheidung, 'decision', 'decisions')}`,
        `${counts.frage} ${plural(counts.frage, 'question', 'questions')}`,
        counts.aenderung > 0 &&
          `${counts.aenderung} ${plural(counts.aenderung, 'change', 'changes')}`,
      ]
        .filter(Boolean)
        .join(', ')}${open > 0 ? ' · once the additions are accepted' : ''}`,
    privateHeading: 'Stays with you',
    privateChip: 'private',
    privateNotes: (count: number) =>
      `${count} private ${plural(count, 'note', 'notes')} on captured points`,
    internalPoints: (count: number) => `${count} internal ${plural(count, 'point', 'points')}`,
    goalsCheck: 'Check against your goals',
    transcriptKept: (date: string) => `Transcript, raw text private until ${date}`,
    transcriptDeleted: 'Transcript, raw text deleted',
    quotes: 'Quotes from the transcript',
    links: 'More on this meeting',
    linkMeeting: 'In the meeting',
    linkMeetingDetail: 'Presentation mode with capturing',
    linkDeck: 'Deck',
    deckShared: (version: number, date: string) => `Version ${version}, shared on ${date}`,
    deckDraft: (version: number) => `Version ${version}, draft`,
    notesHeading: 'Own notes',
    notesHint:
      'Reziproq adds what is still missing, with the sentence as its source. The notes stay with you.',
    notesLabel: 'Notes on the meeting',
    notesSubmit: 'Evaluate notes',
    notesDone: (count: number) =>
      count === 0
        ? 'Evaluated: nothing new found.'
        : `Evaluated: ${count} ${plural(count, 'addition', 'additions')} from your notes.`,
    notesEmpty: 'Please write notes for Reziproq to evaluate.',
    transcriptHeading: 'Transcript',
  } satisfies typeof de,
});
