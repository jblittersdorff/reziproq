import { defineMessages } from '@/lib/i18n';

// KA-01 Sprache (K7-e, Vorlage K7-Sprache-Mobil): Halten zum Sprechen, Antworten auch vorgelesen

const deWords = ['Keine', 'Ein', 'Zwei', 'Drei', 'Vier', 'Fünf'];
const enWords = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];
const list = (items: string[], and: string) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${and} ${items.at(-1)}`;

export const voiceMessages = defineMessages({
  de: {
    title: 'Sprache',
    where: (now: string) => `Reziproq · ${now}`,
    hold: 'Halten zum Sprechen',
    listening: 'Ich höre zu …',
    or: 'Oder tippen',
    ask: 'Fragen',
    question: 'Deine Frage',
    answer: 'Antwort, auch vorgelesen',
    today: (titles: string[]) =>
      titles.length === 0
        ? 'Heute steht nichts Dringendes an.'
        : `${deWords[titles.length] ?? titles.length} ${titles.length === 1 ? 'Thema' : 'Themen'}: ${list(titles, 'und')}.`,
    openToday: 'Heute öffnen',
    refused: (raised: boolean): string =>
      raised
        ? 'Freigaben gehen nicht per Sprache. Ich habe dir die Mappe nach oben gelegt; ein Tipp genügt.'
        : 'Freigaben gehen nicht per Sprache. Öffne die Mappe in Reziproq.',
    openFolder: 'Mappe öffnen',
    thinking: 'Reziproq denkt nach …',
    failed: 'Das hat gerade nicht geklappt. Bitte noch einmal.',
    off: 'Sprache ist für dich oder deine Organisation aus. Hier kommt nichts an.',
    mobile:
      'Sprache ist fürs Telefon gedacht; tippen geht überall. Die Abschrift lebt nur bis zur Antwort.',
  },
  en: {
    title: 'Voice',
    where: (now: string) => `Reziproq · ${now}`,
    hold: 'Hold to speak',
    listening: 'Listening …',
    or: 'Or type',
    ask: 'Ask',
    question: 'Your question',
    answer: 'Answer, also read aloud',
    today: (titles: string[]) =>
      titles.length === 0
        ? 'Nothing urgent today.'
        : `${enWords[titles.length] ?? titles.length} ${titles.length === 1 ? 'topic' : 'topics'}: ${list(titles, 'and')}.`,
    openToday: 'Open Today',
    refused: (raised: boolean): string =>
      raised
        ? 'Approvals do not work by voice. I put the folder on top for you; one tap is enough.'
        : 'Approvals do not work by voice. Open the folder in Reziproq.',
    openFolder: 'Open folder',
    thinking: 'Reziproq is thinking …',
    failed: 'That did not work. Please try again.',
    off: 'Voice is off for you or your organisation. Nothing arrives here.',
    mobile:
      'Voice is meant for the phone; typing works everywhere. The transcript only lives until the answer.',
  },
});
