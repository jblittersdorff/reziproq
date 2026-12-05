import { defineMessages } from '@/lib/i18n';

// KA-01 Kalender (K7-c, Vorlage K7-Kalender): Abschnitt „Briefing von Reziproq“ im Termin

const deWords = [
  'keine',
  'ein',
  'zwei',
  'drei',
  'vier',
  'fünf',
  'sechs',
  'sieben',
  'acht',
  'neun',
  'zehn',
  'elf',
  'zwölf',
];
const enWords = [
  'no',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];
const capital = (word: string) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`;

export const calendarMessages = defineMessages({
  de: {
    loading: 'Reziproq lädt',
    failed: 'Reziproq ist hier gerade nicht erreichbar.',
    off: 'Der Kanal Kalender ist für dich oder deine Organisation aus. Hier kommt nichts an.',
    when: (date: string, from: string, to: string, online: boolean, people: number) =>
      [`${date}, ${from} bis ${to}`, online ? 'Online-Besprechung' : null, `${people} Teilnehmende`]
        .filter(Boolean)
        .join(' · '),
    briefing: (org: string, at: string | null) =>
      ['Briefing von Reziproq', `nur für ${org} sichtbar`, at ? `Stand ${at}` : null]
        .filter(Boolean)
        .join(' · '),
    noBriefing: 'Für diesen Termin gibt es noch kein Briefing.',
    summary: (goals: number, agenda: number, done: number, total: number) =>
      `${capital(deWords[goals] ?? String(goals))} ${goals === 1 ? 'Ziel' : 'Ziele'}, ${deWords[agenda] ?? agenda} ${agenda === 1 ? 'Agendapunkt' : 'Agendapunkte'}, ${
        total === 0
          ? 'keine Beiträge angefragt'
          : done === total
            ? 'alle Beiträge liegen vor'
            : `${done} von ${total} Beiträgen liegen vor`
      }.`,
    goal: (position: number, title: string) => `Ziel ${position} · ${title}`,
    impact: { ebit: 'EBIT', cash: 'Cash', cost_avoidance: 'Kostenvermeidung' },
    achieved: (text: string) => `erreicht, wenn ${text}`,
    open: 'Briefing öffnen',
    deck: 'Präsentation',
    lead: 'Im Termin führen',
    after: 'Nach dem Termin',
    afterText: (transcript: boolean): string =>
      transcript
        ? 'Reziproq übernimmt das Transkript und legt das Protokoll unter „Danach“ an'
        : 'Reziproq legt das Protokoll unter „Danach“ an',
    sees: (name: string) => `${name} sieht`,
    seesText: 'Einladung mit Agenda; nie das Briefing, eure Ziele oder Werte',
    note: (name: string) =>
      `Das Briefing hängt als Link am Kalendereintrag und steht nur in eurer Kopie. Teilnehmende von ${name} bekommen die Einladung ohne diesen Abschnitt.`,
    preview: (now: string) => `Vorschau · Kalender stark vereinfacht · ${now}`,
    calendar: 'Kalender',
    meetings: (count: number) => `${count} ${count === 1 ? 'Termin' : 'Termine'}`,
    empty: 'Keine Termine in den nächsten Tagen.',
    withBriefing: 'Briefing von Reziproq',
    duration: (time: string, minutes: number) => `${time} · ${minutes} Min.`,
    back: 'Demo-Regie',
  },
  en: {
    loading: 'Reziproq is loading',
    failed: 'Reziproq cannot be reached here right now.',
    off: 'The calendar channel is off for you or your organisation. Nothing arrives here.',
    when: (date: string, from: string, to: string, online: boolean, people: number) =>
      [`${date}, ${from} to ${to}`, online ? 'online meeting' : null, `${people} participants`]
        .filter(Boolean)
        .join(' · '),
    briefing: (org: string, at: string | null) =>
      ['Briefing by Reziproq', `only visible to ${org}`, at ? `as of ${at}` : null]
        .filter(Boolean)
        .join(' · '),
    noBriefing: 'There is no briefing for this meeting yet.',
    summary: (goals: number, agenda: number, done: number, total: number) =>
      `${capital(enWords[goals] ?? String(goals))} ${goals === 1 ? 'goal' : 'goals'}, ${enWords[agenda] ?? agenda} agenda ${agenda === 1 ? 'item' : 'items'}, ${
        total === 0
          ? 'no contributions requested'
          : done === total
            ? 'all contributions are in'
            : `${done} of ${total} contributions are in`
      }.`,
    goal: (position: number, title: string) => `Goal ${position} · ${title}`,
    impact: { ebit: 'EBIT', cash: 'cash', cost_avoidance: 'cost avoidance' },
    achieved: (text: string) => `achieved when ${text}`,
    open: 'Open briefing',
    deck: 'Presentation',
    lead: 'Lead the meeting',
    after: 'After the meeting',
    afterText: (transcript: boolean): string =>
      transcript
        ? 'Reziproq takes the transcript and creates the minutes under “After”'
        : 'Reziproq creates the minutes under “After”',
    sees: (name: string) => `${name} sees`,
    seesText: 'the invitation with the agenda; never the briefing, your goals or values',
    note: (name: string) =>
      `The briefing is attached to the calendar entry as a link and only appears in your copy. Participants from ${name} get the invitation without this section.`,
    preview: (now: string) => `Preview · calendar greatly simplified · ${now}`,
    calendar: 'Calendar',
    meetings: (count: number) => `${count} ${count === 1 ? 'meeting' : 'meetings'}`,
    empty: 'No meetings in the coming days.',
    withBriefing: 'Briefing by Reziproq',
    duration: (time: string, minutes: number) => `${time} · ${minutes} min`,
    back: 'Demo director',
  },
});
