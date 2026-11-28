// IN-04: Mailtext ohne HTML, Bilder und Tracking-Links. Der Text gilt als Freitext eines
// Lieferanten: Er wird nur gespeichert und angezeigt; an ein Modell geht er nur für die
// Zusammenfassung, deren Ergebnis gegen den Text geprüft wird.

import { numbersIn } from '@reziproq/shared';

const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  szlig: 'ß',
  euro: '€',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

function decode(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
    }
    if (code.startsWith('#')) return String.fromCodePoint(Number.parseInt(code.slice(1), 10));
    return entities[code] ?? whole;
  });
}

/** Links und Adressen von Bildern und Tracking entfernen; Mailadressen bleiben */
export function removeLinks(text: string): string {
  return text
    .replace(/\b(?:https?|ftp):\/\/[^\s<>"')\]]+/gi, '')
    .replace(/\bwww\.[^\s<>"')\]]+/gi, '')
    .replace(/[ \t]+\n/g, '\n');
}

/** HTML einer Mail als Text: Absätze bleiben, alles andere entfällt */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<(script|style|head|title)[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '');
  return decode(text);
}

/** Gespeicherter Mailtext: ohne HTML und Links, Leerzeilen gestrafft, höchstens 100.000 Zeichen */
export function cleanMailText(body: string, isHtml: boolean): string {
  const text = removeLinks(isHtml ? htmlToText(body) : body)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text.slice(0, 100_000);
}

/**
 * Abkürzungen, nach denen ein Punkt keinen Satz beendet: einzelne Buchstaben („z. B.“, „u.a.“,
 * „Rev. C.“) und gängige Kürzel („Rev. C“, „Nr. 4“)
 */
const abbreviation =
  /(?:^|[\s(„"])(?:\p{L}\.)*(?:\p{L}|rev|nr|ca|bzw|vgl|ggf|inkl|zzgl|evtl|usw|etc|hr|fr|dr|prof|st|kw|abs|bspw|tel|no|approx|mr|mrs|ms)\.$/iu;

/**
 * Sätze eines Textes (K2-d.3c). Ein Punkt nach einem Datum oder einer Ordnungszahl („bis 11.12.
 * liefern“, „am 5. Dezember“) oder nach einer Abkürzung beendet keinen Satz, ebenso wenig ein
 * Satzzeichen vor einem klein geschriebenen Wort.
 */
export function sentencesOf(text: string): string[] {
  const flat = text.replace(/\s+/g, ' ').trim();
  const sentences: string[] = [];
  let start = 0;
  for (const match of flat.matchAll(/[.!?]+[“”"»)]*(?= )/g)) {
    const at = match.index ?? 0;
    const end = at + match[0].length;
    if (/\p{Ll}/u.test(flat.charAt(end + 1))) continue;
    const head = flat.slice(start, at + 1);
    if (match[0] === '.' && (/(?:^|\D)\d{1,2}\.$/.test(head) || abbreviation.test(head))) continue;
    sentences.push(flat.slice(start, end).trim());
    start = end;
  }
  const rest = flat.slice(start).trim();
  if (rest) sentences.push(rest);
  return sentences;
}

/**
 * Zusammenfassung prüfen: höchstens zwei Sätze, keine Links, jede Zahl steht im Mailtext oder
 * Betreff. Sonst wird sie verworfen (null).
 */
export function validSummary(summary: string, source: string): string | null {
  const text = summary.replace(/\s+/g, ' ').trim();
  if (!text || text.length > 400) return null;
  if (/(https?:\/\/|www\.)/i.test(text)) return null;
  if (sentencesOf(text).length > 2) return null;
  const allowed = new Set(numbersIn(source));
  if (!numbersIn(text).every((value) => allowed.has(value))) return null;
  return text;
}

/** Anrede am Anfang einer Zeile */
const greeting =
  /^(?:hallo|hello|hi|hey|guten (?:tag|morgen|abend)|dear|sehr geehrte[rs]?|liebe[rs]?|moin|servus)\b/i;

/** Trennlinie und Kopfzeilen einer weitergeleiteten Mail (Outlook, Gmail, Apple Mail) */
const forwardLine =
  /^(?:-{2,}.*-{2,}|_{5,}|(?:begin forwarded message|anfang der weitergeleiteten (?:nachricht|e-mail)):?|(?:von|from|an|to|cc|bcc|kopie|betreff|subject|gesendet|sent|datum|date)\s*:.*)$/i;

/**
 * Erster Satz des Textes als Ersatz, wenn kein Modell läuft (Testanbieter, Demo ohne Aufzeichnung).
 * K2-d.3c: ohne den Kopf einer Weiterleitung; steht die Anrede in derselben Zeile wie der Text,
 * zählt der Text nach der Anrede.
 */
export function fallbackSummary(subject: string, body: string): string {
  let first = '';
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (!line || forwardLine.test(line)) continue;
    if (greeting.test(line)) {
      const comma = line.indexOf(',');
      const rest = comma >= 0 ? line.slice(comma + 1).trim() : '';
      if (!rest) continue;
      first = rest;
      break;
    }
    first = line;
    break;
  }
  const head = sentencesOf(first)[0] ?? '';
  const sentence = head.charAt(0).toUpperCase() + head.slice(1);
  return [`Mail zum Thema „${subject || 'ohne Betreff'}“.`, sentence.slice(0, 200)]
    .filter(Boolean)
    .join(' ');
}

export interface OriginalHeader {
  from: string | null;
  to: string[];
  cc: string[];
  subject: string | null;
}

const emailsIn = (line: string) =>
  [...line.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)].map((match) => match[0].toLowerCase());

/**
 * Kopf der ursprünglichen Mail in einer Weiterleitung (Outlook, Gmail, Apple Mail; Deutsch und
 * Englisch). Liefert die Adressen des ersten weitergeleiteten Blocks.
 */
export function forwardedHeader(text: string): OriginalHeader | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((line) => /^\s*(von|from)\s*:/i.test(line.replace(/^[>\s*]+/, '')));
  if (start < 0) return null;
  const header: OriginalHeader = { from: null, to: [], cc: [], subject: null };
  for (const raw of lines.slice(start, start + 12)) {
    const line = raw.replace(/^[>\s*]+/, '');
    if (!line.trim()) break;
    const [, key, value = ''] = line.match(/^(\w[\w ]*?)\s*:\s*(.*)$/) ?? [];
    if (!key) continue;
    const name = key.toLowerCase();
    if (name === 'von' || name === 'from') header.from = emailsIn(value)[0] ?? null;
    else if (name === 'an' || name === 'to') header.to.push(...emailsIn(value));
    else if (name === 'cc' || name === 'kopie') header.cc.push(...emailsIn(value));
    else if (name === 'betreff' || name === 'subject') header.subject = value.trim();
  }
  return header.from ? header : null;
}
