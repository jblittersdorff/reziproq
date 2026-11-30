import { defineMessages } from '@/lib/i18n';

// BZ-01 (K2-e.4, Vorlagen K2-Segmente und Lieferanten, E-K2-25): Texte der Karte Bewertungsrunde,
// von „Wie die Runde entstand“ und von Als Nächstes in der Linse Segmente.

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const wordsDe = ['keine', 'eine', 'zwei', 'drei', 'vier', 'fünf', 'sechs'];
const wordsEn = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
const listDe = (values: string[]) =>
  values.length <= 1 ? values.join('') : `${values.slice(0, -1).join(', ')} und ${values.at(-1)}`;
const listEn = (values: string[]) =>
  values.length <= 1 ? values.join('') : `${values.slice(0, -1).join(', ')} and ${values.at(-1)}`;

export const roundCardMessages = defineMessages({
  de: {
    progress: (submitted: number, total: number) =>
      `${submitted} von ${total} ${plural(total, 'Bewertung', 'Bewertungen')}`,
    progressDetail: (raters: number, due: string) =>
      `${raters === 1 ? '1 bewertende Person' : `${raters} Bewertende`} · Frist ${due}`,
    percent: (value: number) => `${value} %`,
    detail: {
      decided: (counts: string, segment: string | null) =>
        segment ? `${counts} · entschieden: ${segment}` : `${counts} · entschieden`,
      decide: (counts: string) => `${counts} · Bewertungen liegen weit auseinander`,
      agreed: (counts: string) => `${counts} · alle einig`,
      draft: (counts: string) => `${counts} · deine fehlt, vorausgefüllt`,
      open: (counts: string, mine: boolean, due: string) =>
        mine ? `${counts} · deine fehlt` : `${counts} · Frist ${due}`,
    },
    counts: (submitted: number, total: number) => `${submitted} von ${total}`,
    chips: {
      decided: 'fertig',
      decide: 'entscheiden',
      agreed: 'bewertet',
      draft: 'Entwurf',
      open: 'offen',
    },
    rest: (count: number) => `${count} weitere`,
    // E-K2-34: nur Admins
    change: 'Runde ändern',
    changeDetail: 'Frist, Nachnominieren, Schließen',
    restDetail: (complete: number) =>
      complete === 0 ? 'noch keiner vollständig' : `davon ${complete} vollständig`,
    origin: {
      heading: 'Wie die Runde entstand',
      reziproq: 'Vorgeschlagen von Reziproq',
      human: 'Von Hand angelegt',
      reasons: {
        focus: (n: number) => `${n} ${plural(n, 'Fokuslieferant', 'Fokuslieferanten')}`,
        unrated: (n: number) => `${n} ohne Bewertung über 300 T€`,
        stale: (n: number) => `${n} mit Bewertung älter als 2 Jahre`,
        added: (n: number) => `${n} von Hand ergänzt`,
      },
      confirmed: (by: string) => `bestätigt von ${by}`,
      created: (by: string) => `von ${by}`,
    },
    next: {
      kicker: (round: string, due: string) => `Als Nächstes · ${round} · bis ${due}`,
      decideTitle: (name: string, criterion: string) =>
        `${name}: ${criterion} festlegen, dann steht das Segment`,
      decideText: (
        count: number,
        values: string[],
        name: string,
        options: { value: number; segment: string; stays: boolean }[],
      ) => {
        const [first, ...others] = options;
        const outcome = first
          ? [
              `Mit ${first.value} ${first.stays ? `bleibt ${name} in` : `wird ${name}`} „${first.segment}“`,
              ...others.map((option) => `mit ${option.value} „${option.segment}“`),
            ].join(', ')
          : null;
        return [
          `Die ${wordsDe[count] ?? count} Bewertungen liegen bei ${listDe(values)}.`,
          outcome ? `${outcome}.` : null,
          'Reziproq hat die Begründungen zusammengelegt.',
        ]
          .filter(Boolean)
          .join(' ');
      },
      decideAction: 'Mappe öffnen',
      draftTitle: (name: string) => `Deine Bewertung von ${name} prüfen`,
      draftText: 'Reziproq hat sie vorausgefüllt, mit Grund und Quellen je Kriterium.',
      draftAction: 'Prüfen',
    },
    list: {
      heading: (round: string) => round,
      progress: (submitted: number, total: number) =>
        `${submitted} von ${total} ${plural(total, 'Bewertung', 'Bewertungen')} da`,
      progressDetail: (due: string, open: number) =>
        open > 0
          ? `Frist ${due} · ${open} ${plural(open, 'Entscheidung', 'Entscheidungen')} offen`
          : `Frist ${due}`,
      mine: (name: string) => `Deine Bewertung ${name}`,
      mineDetail: 'vorausgefüllt von Reziproq · in Kurz prüfen',
    },
  },
  en: {
    progress: (submitted: number, total: number) =>
      `${submitted} of ${total} ${plural(total, 'rating', 'ratings')}`,
    progressDetail: (raters: number, due: string) =>
      `${raters} ${plural(raters, 'rater', 'raters')} · due ${due}`,
    percent: (value: number) => `${value} %`,
    detail: {
      decided: (counts: string, segment: string | null) =>
        segment ? `${counts} · decided: ${segment}` : `${counts} · decided`,
      decide: (counts: string) => `${counts} · ratings far apart`,
      agreed: (counts: string) => `${counts} · all agree`,
      draft: (counts: string) => `${counts} · yours is missing, prefilled`,
      open: (counts: string, mine: boolean, due: string) =>
        mine ? `${counts} · yours is missing` : `${counts} · due ${due}`,
    },
    counts: (submitted: number, total: number) => `${submitted} of ${total}`,
    chips: {
      decided: 'done',
      decide: 'decide',
      agreed: 'rated',
      draft: 'Draft',
      open: 'open',
    },
    rest: (count: number) => `${count} more`,
    change: 'Change round',
    changeDetail: 'Due date, add raters, close',
    restDetail: (complete: number) =>
      complete === 0 ? 'none complete yet' : `${complete} of them complete`,
    origin: {
      heading: 'How the round came about',
      reziproq: 'Proposed by Reziproq',
      human: 'Created by hand',
      reasons: {
        focus: (n: number) => `${n} focus ${plural(n, 'supplier', 'suppliers')}`,
        unrated: (n: number) => `${n} without a rating over €300k`,
        stale: (n: number) => `${n} with a rating older than 2 years`,
        added: (n: number) => `${n} added by hand`,
      },
      confirmed: (by: string) => `confirmed by ${by}`,
      created: (by: string) => `by ${by}`,
    },
    next: {
      kicker: (round: string, due: string) => `Up next · ${round} · by ${due}`,
      decideTitle: (name: string, criterion: string) =>
        `${name}: set ${criterion}, then the segment is settled`,
      decideText: (
        count: number,
        values: string[],
        name: string,
        options: { value: number; segment: string; stays: boolean }[],
      ) => {
        const [first, ...others] = options;
        const outcome = first
          ? [
              `With ${first.value} ${name} ${first.stays ? 'stays' : 'becomes'} “${first.segment}”`,
              ...others.map((option) => `with ${option.value} “${option.segment}”`),
            ].join(', ')
          : null;
        return [
          `The ${wordsEn[count] ?? count} ratings are ${listEn(values)}.`,
          outcome ? `${outcome}.` : null,
          'Reziproq has put the reasons together.',
        ]
          .filter(Boolean)
          .join(' ');
      },
      decideAction: 'Open folder',
      draftTitle: (name: string) => `Review your rating of ${name}`,
      draftText: 'Reziproq prefilled it, with a reason and sources per criterion.',
      draftAction: 'Review',
    },
    list: {
      heading: (round: string) => round,
      progress: (submitted: number, total: number) =>
        `${submitted} of ${total} ${plural(total, 'rating', 'ratings')} in`,
      progressDetail: (due: string, open: number) =>
        open > 0
          ? `Due ${due} · ${open} ${plural(open, 'decision', 'decisions')} open`
          : `Due ${due}`,
      mine: (name: string) => `Your rating ${name}`,
      mineDetail: 'prefilled by Reziproq · in quick review',
    },
  },
});
