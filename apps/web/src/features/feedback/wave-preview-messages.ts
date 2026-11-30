import { defineMessages } from '@/lib/i18n';

// AK-01 (K2-f.2, T2-I28, E-K2-39 bis E-K2-41): Texte der vorbereiteten Welle in Kurz prüfen und auf
// der Feedback-Seite.

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const months = {
  de: [
    'Januar',
    'Februar',
    'März',
    'April',
    'Mai',
    'Juni',
    'Juli',
    'August',
    'September',
    'Oktober',
    'November',
    'Dezember',
  ],
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
};
const monthOf = (locale: 'de' | 'en', date: string) =>
  months[locale][Number(date.slice(5, 7)) - 1] ?? date;

export const wavePreviewMessages = defineMessages({
  de: {
    questions: (n: number) => `${n} ${plural(n, 'Frage', 'Fragen')}`,
    own: (n: number) => `Bei euch · ${n} ${plural(n, 'Person', 'Personen')}`,
    counterpart: (name: string, n: number) =>
      `Bei ${name} · ${n} ${plural(n, 'Person', 'Personen')}`,
    nobody: 'Noch niemand. Personen ergänzt du im Ablauf.',
    due: 'Frist',
    dueText: (due: string, sendBy: string) => `${due} · freigeben bis ${sendBy}`,
    occasion: (title: string, date: string) => `vor dem Termin „${title}“ am ${date}`,
    mail: 'So geht die Einladung hinaus',
    anonymous:
      'Antworten sind anonym. Reziproq deckt das Ergebnis erst ab 3 Antworten je Seite auf, für beide gleichzeitig.',
    // Feedback-Seite
    nextKicker: (sendBy: string) =>
      `Als Nächstes · vorbereitet von Reziproq · freigeben bis ${sendBy}`,
    nextTitle: (wave: string) => `${wave} freigeben`,
    nextText: (due: string, own: number, name: string, theirs: number) =>
      `Frist ${due} · ${own} ${plural(own, 'Person', 'Personen')} bei euch, ${theirs} bei ${name}. Erst mit Freigeben gehen die Einladungen per Mail hinaus.`,
    release: 'Freigeben',
    adjust: 'Im Ablauf anpassen',
    released: 'Freigegeben: Die Einladungen sind unterwegs.',
    releaseFailed: 'Freigeben hat nicht geklappt. Bitte noch einmal versuchen.',
    expired: 'Die Frist ist vorbei. Passe die Welle im Ablauf an.',
    preparedHeading: (wave: string) => `Vorbereitet von Reziproq · ${wave}`,
    readyHeading: (wave: string) => `Übernommen · ${wave} wartet aufs Freigeben`,
    sources: 'Quellen',
    inReview: (wave: string) => `${wave} liegt als Entwurf in Kurz prüfen`,
    inReviewDetail: 'Prüfen, übernehmen, dann hier freigeben',
    readyRow: (wave: string) => `${wave} ist bereit`,
    readyDetail: (sendBy: string) => `freigeben bis ${sendBy}; freigeben dürfen SRO und Admins`,
    nextWave: (wave: string) => wave,
    nextWaveDetail: (title: string, date: string) =>
      `Reziproq bereitet ihn vor dem Termin „${title}“ am ${date} vor: Fragen, Personen, Frist · als Entwurf`,
    nextWaveFrom: (from: string) => `ab ${monthOf('de', from)}`,
    prepare: 'Welle vorbereiten',
    prepareTitle: 'Reziproq bereitet die nächste Welle vor',
    prepareDetail:
      'Art, Fragen, Personen beider Seiten und Frist; der Entwurf kommt in Kurz prüfen',
    prepareFailed: 'Vorbereiten hat nicht geklappt. Bitte später noch einmal.',
  },
  en: {
    questions: (n: number) => `${n} ${plural(n, 'question', 'questions')}`,
    own: (n: number) => `Your side · ${n} ${plural(n, 'person', 'people')}`,
    counterpart: (name: string, n: number) => `At ${name} · ${n} ${plural(n, 'person', 'people')}`,
    nobody: 'Nobody yet. Add people in the wizard.',
    due: 'Deadline',
    dueText: (due: string, sendBy: string) => `${due} · release by ${sendBy}`,
    occasion: (title: string, date: string) => `before the meeting “${title}” on ${date}`,
    mail: 'This is the invitation that goes out',
    anonymous:
      'Answers are anonymous. Reziproq reveals the result only from 3 answers per side, for both at the same time.',
    nextKicker: (sendBy: string) => `Next · prepared by Reziproq · release by ${sendBy}`,
    nextTitle: (wave: string) => `Release ${wave}`,
    nextText: (due: string, own: number, name: string, theirs: number) =>
      `Deadline ${due} · ${own} ${plural(own, 'person', 'people')} on your side, ${theirs} at ${name}. The invitations go out by mail only when you release.`,
    release: 'Release',
    adjust: 'Adjust in the wizard',
    released: 'Released: the invitations are on their way.',
    releaseFailed: 'Releasing did not work. Please try again.',
    expired: 'The deadline has passed. Adjust the wave in the wizard.',
    preparedHeading: (wave: string) => `Prepared by Reziproq · ${wave}`,
    readyHeading: (wave: string) => `Accepted · ${wave} waits to be released`,
    sources: 'Sources',
    inReview: (wave: string) => `${wave} is waiting as a draft in Quick review`,
    inReviewDetail: 'Review, accept, then release here',
    readyRow: (wave: string) => `${wave} is ready`,
    readyDetail: (sendBy: string) => `release by ${sendBy}; SRO and admins can release`,
    nextWave: (wave: string) => wave,
    nextWaveDetail: (title: string, date: string) =>
      `Reziproq prepares it before the meeting “${title}” on ${date}: questions, people, deadline · as a draft`,
    nextWaveFrom: (from: string) => `from ${monthOf('en', from)}`,
    prepare: 'Prepare a wave',
    prepareTitle: 'Reziproq prepares the next wave',
    prepareDetail:
      'Type, questions, people on both sides and deadline; the draft goes to Quick review',
    prepareFailed: 'Preparing did not work. Please try again later.',
  },
});
