// KI-18 schlank (K3-d.1, DK-01 Schritt 2): Reziproq ordnet eine Unterlage dem passenden Agendapunkt
// zu, auf Stufe Erledigen und im Code (wie E-K3-17: Code ordnet, Modell fragt). Verglichen werden
// Wortstämme (die ersten sechs Buchstaben) aus Titel und Text der Datei mit Titel, Erläuterung und
// den Beiträgen je Punkt. Titel zählen mehr als Fließtext. Gibt es keinen klaren besten Punkt,
// bleibt die Datei ohne Punkt; ein Mensch hängt sie dann um.

const stopwords = new Set([
  'aber',
  'alle',
  'also',
  'auch',
  'beide',
  'damit',
  'dann',
  'dass',
  'dein',
  'deine',
  'denn',
  'diese',
  'dieser',
  'eine',
  'einem',
  'einen',
  'einer',
  'eines',
  'euer',
  'eure',
  'euren',
  'eurer',
  'für',
  'gegen',
  'heute',
  'ihre',
  'ihren',
  'ihrer',
  'jede',
  'jeder',
  'kein',
  'keine',
  'mehr',
  'nach',
  'nicht',
  'noch',
  'oder',
  'ohne',
  'schon',
  'sein',
  'seine',
  'sich',
  'sind',
  'stand',
  'über',
  'unser',
  'unsere',
  'viel',
  'vom',
  'von',
  'wann',
  'warum',
  'weil',
  'welche',
  'welchen',
  'welcher',
  'wenn',
  'werden',
  'wird',
  'wofür',
  'zwei',
  'zum',
  'zur',
  'with',
  'from',
  'that',
  'this',
]);

/** Wortstämme eines Textes: Wörter ab vier Zeichen ohne Füllwörter, je die ersten sechs Zeichen */
export function stems(text: string): string[] {
  return text
    .toLocaleLowerCase('de')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 4 && !stopwords.has(word))
    .map((word) => word.slice(0, 6));
}

export interface AssignableItem {
  id: string;
  title: string;
  detail: string | null;
  /** Titel und Fragen der Beiträge zu diesem Punkt */
  contributions: string[];
}

export interface AssignableDocument {
  title: string;
  pages: { title: string | null; text: string; hidden: boolean }[];
}

/** Gewicht je Stamm der Datei: Titel 3, Titel einer Seite 2, Text 1 (je Stamm das höchste) */
function documentWeights(document: AssignableDocument): Map<string, number> {
  const weights = new Map<string, number>();
  const add = (text: string | null, weight: number) => {
    for (const stem of stems(text ?? '')) {
      weights.set(stem, Math.max(weights.get(stem) ?? 0, weight));
    }
  };
  for (const page of document.pages) {
    if (page.hidden) continue;
    add(page.text, 1);
    add(page.title, 2);
  }
  add(document.title, 3);
  return weights;
}

/** Mindestpunktzahl: mehr als ein einzelnes Wort aus dem Fließtext */
const minimumScore = 3;

/** Bester Punkt oder null, wenn keiner klar vorne liegt */
export function assignAgendaItem(
  document: AssignableDocument,
  items: AssignableItem[],
): string | null {
  const weights = documentWeights(document);
  const scored = items
    .map((item) => {
      const keys = new Set(stems([item.title, item.detail ?? '', ...item.contributions].join(' ')));
      let score = 0;
      for (const key of keys) score += weights.get(key) ?? 0;
      return { id: item.id, score };
    })
    .sort((a, b) => b.score - a.score);
  const [best, second] = scored;
  if (!best || best.score < minimumScore) return null;
  if (second && second.score === best.score) return null;
  return best.id;
}
