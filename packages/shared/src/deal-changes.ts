import { dealMandateTerms } from './deal-terms.js';
import type { DealTerm } from './deals.js';

// DL-01 Ablauf 5 und 6 (K5-d.5, Vorlage L5-Bestaetigen-Mobil): Was eine Antwort gegenüber der
// eigenen Fassung ändert. Zwei Bedingungen sind dieselbe, wenn Seite und Text ohne Zahlen gleich
// sind („Prognose 12 Monate, davon 6 verbindlich“ und „… davon 3 verbindlich“); dann ist sie
// geändert, sonst dazu oder gestrichen.

export interface TermChange {
  from: DealTerm;
  to: DealTerm;
  /** Verbindliche Monate vorher und nachher, wenn die Bedingung sie nennt */
  binding: { from: number; to: number } | null;
}

export interface TermChanges {
  changed: TermChange[];
  added: DealTerm[];
  removed: DealTerm[];
  unchanged: DealTerm[];
}

/** Gegenstand einer Bedingung: Seite und Text ohne Zahlen und Satzzeichen */
const subjectOf = (term: DealTerm) =>
  `${term.side}:${term.text
    .toLowerCase()
    .replace(/[−–+-]?\d+(?:[.,]\d+)?/gu, '#')
    .replace(/[^\p{L}#]+/gu, ' ')
    .trim()}`;

const bindingOf = (term: DealTerm) =>
  dealMandateTerms([term]).find((entry) => entry.key === 'forecast_binding')?.value ?? null;

/** Änderungen von der eigenen Fassung (`previous`) zur Antwort des Gegenübers (`next`) */
export function termChanges(previous: DealTerm[], next: DealTerm[]): TermChanges {
  const open = [...previous];
  const result: TermChanges = { changed: [], added: [], removed: [], unchanged: [] };
  for (const term of next) {
    const same = open.findIndex(
      (entry) => entry.side === term.side && entry.text.trim() === term.text.trim(),
    );
    if (same >= 0) {
      const [kept] = open.splice(same, 1);
      if (kept) result.unchanged.push(term);
      continue;
    }
    const like = open.findIndex((entry) => subjectOf(entry) === subjectOf(term));
    if (like >= 0) {
      const [from] = open.splice(like, 1);
      if (!from) continue;
      const before = bindingOf(from);
      const after = bindingOf(term);
      result.changed.push({
        from,
        to: term,
        binding: before !== null && after !== null ? { from: before, to: after } : null,
      });
      continue;
    }
    result.added.push(term);
  }
  result.removed = open;
  return result;
}
