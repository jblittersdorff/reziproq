import { defineMessages } from '@/lib/i18n';

// AK-01 (K2-f.1, Vorlage K2-Feedback): Texte der Seite Feedback als Objekt.

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const listDe = (values: string[]) =>
  values.length <= 1 ? values.join('') : `${values.slice(0, -1).join(', ')} und ${values.at(-1)}`;
const listEn = (values: string[]) =>
  values.length <= 1 ? values.join('') : `${values.slice(0, -1).join(', ')} and ${values.at(-1)}`;

type Dimension = 'trust' | 'collaboration' | 'integration' | 'transparency' | 'strategy';
type Kind = 'pulse' | 'annual';

/** Name einer Welle aus Art und Anlage: Puls im Frühjahr oder Herbst, Jahres-Feedback je Jahr */
const waveNameOf =
  (
    pulse: (season: 'spring' | 'autumn', year: number) => string,
    annual: (year: number) => string,
  ) =>
  (kind: Kind, createdAt: string) => {
    const date = new Date(createdAt);
    const year = date.getUTCFullYear();
    return kind === 'annual'
      ? annual(year)
      : pulse(date.getUTCMonth() < 6 ? 'spring' : 'autumn', year);
  };

/** Wie deutlich zwei Mittel auseinanderliegen (Betrag der Lücke auf der Skala 1 bis 5) */
const strengthOf = (delta: number) => (delta >= 0.5 ? 'clear' : delta >= 0.2 ? 'some' : 'none');

export const feedbackObjectMessages = defineMessages({
  de: {
    title: (name: string) => `Feedback mit ${name}`,
    waveName: waveNameOf(
      (season, year) => `Puls ${season === 'spring' ? 'Frühjahr' : 'Herbst'} ${year}`,
      (year) => `Jahres-Feedback ${year}`,
    ),
    revealed: (wave: string) => `${wave} aufgedeckt`,
    running: (wave: string, due: string) => `${wave} läuft bis ${due}`,
    none: 'Noch keine Feedback-Welle',
    dimensions: {
      trust: 'Vertrauen',
      collaboration: 'Zusammenarbeit',
      integration: 'Integration',
      transparency: 'Transparenz',
      strategy: 'Strategische Ausrichtung',
    } satisfies Record<Dimension, string>,
    next: {
      kicker: (wave: string) => `Als Nächstes · ${wave} · 2 Minuten`,
      title: 'Deine Antwort fehlt noch',
      text: (missing: number, threshold: number) =>
        `${
          missing <= 1
            ? 'Bei euch fehlt nur noch deine.'
            : `Bei euch fehlen noch ${missing} Antworten, darunter deine.`
        } Ohne ${threshold} Antworten je Seite bleibt das Ergebnis für beide verdeckt.`,
      action: 'Jetzt antworten',
      snooze: 'Morgen erinnern',
      snoozed: 'Reziproq erinnert dich morgen früh.',
    },
    summary: {
      heading: 'Zusammengefasst von Reziproq',
      responses: (buyer: number, supplier: number) => `${buyer} und ${supplier} Antworten`,
      statement: (
        name: string,
        dimension: Dimension,
        own: string,
        theirs: string,
        delta: number,
      ) => {
        const article: Record<Dimension, string> = {
          trust: 'das Vertrauen',
          collaboration: 'die Zusammenarbeit',
          integration: 'die Integration',
          transparency: 'die Transparenz',
          strategy: 'die strategische Ausrichtung',
        };
        const strength = strengthOf(Math.abs(delta));
        if (strength === 'none') {
          return `${name} und ihr seht ${article[dimension]} gleich: ${theirs} zu ${own}.`;
        }
        const word = strength === 'clear' ? 'deutlich' : 'etwas';
        return `${name} sieht ${article[dimension]} ${word} ${delta > 0 ? 'schlechter' : 'besser'} als ihr: ${theirs} zu ${own}.`;
      },
      widest: (question: string, own: string, name: string, theirs: string) =>
        `Am weitesten auseinander: „${question}“, ihr ${own}, ${name} ${theirs}.`,
      noGap: 'Beide Seiten liegen bei allen Themen nah beieinander.',
      scale: (name: string) =>
        `Skala 1 bis 5, links ihr, rechts ${name}. Wer geantwortet hat, zeigt Reziproq nie.`,
      own: 'ihr',
      mirror: (question: string, own: string, name: string, theirs: string) =>
        `${question}: ihr ${own}, ${name} ${theirs}`,
      pdf: 'Ergebnis als PDF',
    },
    themes: {
      heading: 'Alle Themen der Welle',
      detail: (own: string, name: string, theirs: string) => `ihr ${own} · ${name} ${theirs}`,
      gap: (value: string) => `Lücke ${value}`,
      shown: 'gezeigt',
    },
    outcomes: {
      heading: 'Daraus geworden',
      commitment: (title: string) => `Zusage: ${title}`,
      task: (title: string) => `Aufgabe: ${title}`,
      topic: (title: string) => `Thema im JBP: ${title}`,
      ownSide: 'eure Seite',
      onlyYou: 'nur eure Seite',
      due: (date: string) => `bis ${date}`,
      topicBy: (by: string) => `von ${by} eingebracht · wird im JBP zur Zusage`,
      you: 'euch',
      statuses: {
        open: 'offen',
        in_progress: 'in Arbeit',
        done: 'erledigt',
        cancelled: 'abgebrochen',
        kept: 'gehalten',
        missed: 'verfehlt',
        replaced: 'ersetzt',
        withdrawn: 'zurückgezogen',
        proposed: 'im JBP',
        merged: 'zusammengeführt',
        parked: 'geparkt',
      } as Record<string, string>,
      empty: 'Aus dieser Welle ist noch nichts geworden.',
      create: 'Zusage zu dieser Lücke anlegen',
      createDetail: (dimension: string) => `${dimension} · eure Seite oder die andere`,
    },
    freeText: {
      heading: (name: string) => `Was ${name} im Freitext schreibt`,
      by: 'Zusammengefasst von Reziproq',
      tones: { issue: 'Hakt', good: 'Gut', none: 'Thema' },
      foot: (withText: number, total: number) =>
        `${withText} von ${total} Antworten mit Text · keine Zitate, damit niemand erkennbar ist.`,
      none: (name: string) => `${name} hat in dieser Welle keinen Freitext geschrieben.`,
      draft: 'Zusammenfassung liegt in Kurz prüfen',
      draftDetail: 'Reziproq hat die Freitexte zusammengefasst, ohne Zitate.',
      summarize: 'Zusammenfassen lassen',
      summarizeDetail:
        'Reziproq fasst die Freitexte ohne Zitate zusammen; der Entwurf kommt in Kurz prüfen.',
      summarizeFailed: 'Das Zusammenfassen hat nicht geklappt. Bitte später noch einmal.',
      notYet: 'Noch nicht zusammengefasst.',
    },
    turnout: {
      heading: (wave: string) => `${wave} · Rücklauf`,
      label: (own: string, name: string, theirs: string) =>
        `Rücklauf: ihr ${own}, ${name} ${theirs}`,
      of: (completed: number, invited: number) => `${completed} von ${invited}`,
      own: 'ihr',
      text: (threshold: number, reveal: string) =>
        `Schwelle: ${threshold} Antworten je Seite. Aufgedeckt wird am ${reveal}, für beide gleichzeitig.`,
      invite: 'Weitere einladen',
      extend: 'Frist ändern',
      close: 'Eure Seite abschließen',
      closeQuestion: 'Eure Seite abschließen? Danach kann von euch niemand mehr antworten.',
      closeConfirm: 'Abschließen',
      cancel: 'Abbrechen',
      closed: 'Eure Seite ist abgeschlossen.',
      closeFailed: 'Das Abschließen hat nicht geklappt. Bitte später noch einmal.',
    },
    earlier: {
      heading: 'Frühere Wellen',
      revealed: (buyer: number, supplier: number) =>
        `aufgedeckt · ${buyer} und ${supplier} Antworten`,
      hidden: (buyer: number, supplier: number) =>
        `verdeckt · ${buyer} und ${supplier} Antworten, zu wenige für ein Ergebnis`,
      shown: 'gezeigt',
    },
    invited: {
      title: (count: number) => `Eingeladene Personen · ${count}`,
      chip: 'privat',
      text: (names: string[], rest: number) =>
        `${rest > 0 ? `${names.join(', ')} und ${rest} ${plural(rest, 'weitere Person', 'weitere')}` : listDe(names)}. Die Liste sieht nur eure Seite.`,
    },
    nextWave: {
      heading: 'Nächste Welle',
      start: 'Welle starten',
      startDetail: 'Puls oder Jahres-Feedback: Fragen, Personen, Frist',
    },
    noResult: {
      title: 'Noch kein Ergebnis',
      text: (threshold: number) =>
        `Reziproq deckt auf, wenn beide Seiten mindestens ${threshold} Antworten haben, für beide gleichzeitig.`,
    },
    empty: {
      title: (name: string) => `Noch kein Feedback mit ${name}`,
      text: 'Eine Welle fragt beide Seiten anonym, wie die Zusammenarbeit läuft.',
    },
    loading: 'Feedback wird geladen …',
    error: 'Das Feedback ließ sich nicht laden.',
  },
  en: {
    title: (name: string) => `Feedback with ${name}`,
    waveName: waveNameOf(
      (season, year) => `Pulse ${season === 'spring' ? 'spring' : 'autumn'} ${year}`,
      (year) => `Annual feedback ${year}`,
    ),
    revealed: (wave: string) => `${wave} revealed`,
    running: (wave: string, due: string) => `${wave} runs until ${due}`,
    none: 'No feedback wave yet',
    dimensions: {
      trust: 'Trust',
      collaboration: 'Collaboration',
      integration: 'Integration',
      transparency: 'Transparency',
      strategy: 'Strategic alignment',
    } satisfies Record<Dimension, string>,
    next: {
      kicker: (wave: string) => `Next · ${wave} · 2 minutes`,
      title: 'Your answer is still missing',
      text: (missing: number, threshold: number) =>
        `${
          missing <= 1
            ? 'On your side only yours is missing.'
            : `On your side ${missing} answers are missing, including yours.`
        } Without ${threshold} answers per side the result stays hidden for both.`,
      action: 'Answer now',
      snooze: 'Remind me tomorrow',
      snoozed: 'Reziproq will remind you tomorrow morning.',
    },
    summary: {
      heading: 'Summarised by Reziproq',
      responses: (buyer: number, supplier: number) => `${buyer} and ${supplier} answers`,
      statement: (
        name: string,
        dimension: Dimension,
        own: string,
        theirs: string,
        delta: number,
      ) => {
        const names: Record<Dimension, string> = {
          trust: 'trust',
          collaboration: 'collaboration',
          integration: 'integration',
          transparency: 'transparency',
          strategy: 'strategic alignment',
        };
        const strength = strengthOf(Math.abs(delta));
        if (strength === 'none') {
          return `${name} and you see ${names[dimension]} alike: ${theirs} to ${own}.`;
        }
        const word = strength === 'clear' ? 'clearly' : 'slightly';
        return `${name} rates ${names[dimension]} ${word} ${delta > 0 ? 'lower' : 'higher'} than you: ${theirs} to ${own}.`;
      },
      widest: (question: string, own: string, name: string, theirs: string) =>
        `Furthest apart: “${question}”, you ${own}, ${name} ${theirs}.`,
      noGap: 'Both sides are close on every theme.',
      scale: (name: string) =>
        `Scale 1 to 5, you on the left, ${name} on the right. Reziproq never shows who answered.`,
      own: 'you',
      mirror: (question: string, own: string, name: string, theirs: string) =>
        `${question}: you ${own}, ${name} ${theirs}`,
      pdf: 'Result as PDF',
    },
    themes: {
      heading: 'All themes of the wave',
      detail: (own: string, name: string, theirs: string) => `you ${own} · ${name} ${theirs}`,
      gap: (value: string) => `Gap ${value}`,
      shown: 'shown',
    },
    outcomes: {
      heading: 'What came of it',
      commitment: (title: string) => `Commitment: ${title}`,
      task: (title: string) => `Task: ${title}`,
      topic: (title: string) => `JBP topic: ${title}`,
      ownSide: 'your side',
      onlyYou: 'your side only',
      due: (date: string) => `due ${date}`,
      topicBy: (by: string) => `raised by ${by} · becomes a commitment in the JBP`,
      you: 'you',
      statuses: {
        open: 'open',
        in_progress: 'in progress',
        done: 'done',
        cancelled: 'cancelled',
        kept: 'kept',
        missed: 'missed',
        replaced: 'replaced',
        withdrawn: 'withdrawn',
        proposed: 'in the JBP',
        merged: 'merged',
        parked: 'parked',
      } as Record<string, string>,
      empty: 'Nothing has come of this wave yet.',
      create: 'Create a commitment for this gap',
      createDetail: (dimension: string) => `${dimension} · your side or theirs`,
    },
    freeText: {
      heading: (name: string) => `What ${name} writes in free text`,
      by: 'Summarised by Reziproq',
      tones: { issue: 'Snag', good: 'Good', none: 'Theme' },
      foot: (withText: number, total: number) =>
        `${withText} of ${total} answers with text · no quotes, so that nobody can be identified.`,
      none: (name: string) => `${name} wrote no free text in this wave.`,
      draft: 'Summary is waiting in Quick review',
      draftDetail: 'Reziproq summarised the free texts without quotes.',
      summarize: 'Have it summarised',
      summarizeDetail:
        'Reziproq summarises the free texts without quotes; the draft goes to Quick review.',
      summarizeFailed: 'Summarising did not work. Please try again later.',
      notYet: 'Not summarised yet.',
    },
    turnout: {
      heading: (wave: string) => `${wave} · Turnout`,
      label: (own: string, name: string, theirs: string) =>
        `Turnout: you ${own}, ${name} ${theirs}`,
      of: (completed: number, invited: number) => `${completed} of ${invited}`,
      own: 'you',
      text: (threshold: number, reveal: string) =>
        `Threshold: ${threshold} answers per side. Revealed on ${reveal}, for both at the same time.`,
      invite: 'Invite more people',
      extend: 'Change deadline',
      close: 'Close your side',
      closeQuestion: 'Close your side? Nobody on your side can answer afterwards.',
      closeConfirm: 'Close',
      cancel: 'Cancel',
      closed: 'Your side is closed.',
      closeFailed: 'Closing did not work. Please try again later.',
    },
    earlier: {
      heading: 'Earlier waves',
      revealed: (buyer: number, supplier: number) => `revealed · ${buyer} and ${supplier} answers`,
      hidden: (buyer: number, supplier: number) =>
        `hidden · ${buyer} and ${supplier} answers, too few for a result`,
      shown: 'shown',
    },
    invited: {
      title: (count: number) => `Invited people · ${count}`,
      chip: 'private',
      text: (names: string[], rest: number) =>
        `${rest > 0 ? `${names.join(', ')} and ${rest} ${plural(rest, 'other', 'others')}` : listEn(names)}. Only your side sees this list.`,
    },
    nextWave: {
      heading: 'Next wave',
      start: 'Start a wave',
      startDetail: 'Pulse or annual feedback: questions, people, deadline',
    },
    noResult: {
      title: 'No result yet',
      text: (threshold: number) =>
        `Reziproq reveals once both sides have at least ${threshold} answers, for both at the same time.`,
    },
    empty: {
      title: (name: string) => `No feedback with ${name} yet`,
      text: 'A wave asks both sides anonymously how the collaboration is going.',
    },
    loading: 'Loading feedback …',
    error: 'The feedback could not be loaded.',
  },
});
