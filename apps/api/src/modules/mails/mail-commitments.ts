import type { MailMandate, OfferCheck } from '@reziproq/shared';
import { type MailItem, spanOf } from './mail-extract.js';

// PO-01 (K2-d.3): Aus den erkannten Zusagen einer Mail wird der Entwurf „Zusagen aus Mail“: Person
// und Ersatz aufgelöst, Textstelle gesetzt, dazu ein Antwortentwurf. Ohne Datenbank, damit sich
// jede Regel einzeln prüfen lässt.

export interface OpenCommitment {
  id: string;
  title: string;
  side: 'buyer' | 'supplier';
  dueOn: string;
}

export interface MailCommitment {
  title: string;
  side: 'buyer' | 'supplier';
  ownerName: string;
  /** Person der eigenen Seite mit Konto; beim Lieferanten null */
  ownerUserId: string | null;
  dueOn: string | null;
  quote: string;
  /** Textstelle im Mailtext, [Anfang, Ende) */
  span: [number, number] | null;
  /** Offene Zusage, die diese ersetzt (E-K2-2) */
  replaces: { id: string; title: string; dueOn: string } | null;
}

export interface MailCommitmentsContent {
  sender: { name: string; email: string };
  commitments: MailCommitment[];
  reply: { to: string; subject: string; text: string };
  /** K2-g.3 (E-K2-53): Prüfung gegen das Mandat; bei blocked ist die Antwort leer */
  mandate?: MailMandate;
  /** PO-01 Ablauf 7 (K7-b.1, T7-12): Angebot gegen Zusage und Protokoll */
  offer?: OfferCheck;
  /** K7-b.2: offene Zusage des Lieferanten, die diese Mail erfüllt */
  fulfilled?: { commitmentId: string; title: string; dueOn: string; booked: boolean };
}

const monthNames = [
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
];
/** „Oktober 2026“ */
export const monthOf = (period: string) =>
  `${monthNames[Number(period.slice(5, 7)) - 1] ?? ''} ${period.slice(0, 4)}`;

/**
 * K7-b.1 (Vorlage K7-Mail): Antwort auf ein Angebot mit anderer Basis, freundlich mit Verweis auf
 * die Vereinbarung; sendet nie Reziproq, sondern ein Mensch nach Prüfung
 */
export function offerReplyText(input: { sender: string; offer: OfferCheck; signer: string }) {
  const from =
    input.offer.agreedFrom.kind === 'zusage'
      ? 'wie im JBP vereinbart'
      : input.offer.agreedFrom.kind === 'protokoll'
        ? 'wie im Protokoll festgehalten'
        : 'wie besprochen';
  return [
    `Guten Tag ${input.sender},`,
    '',
    `vielen Dank für Ihr Angebot zur Preisgleitklausel ${input.offer.material}. ${from.charAt(0).toUpperCase()}${from.slice(1)}, gehen wir von der Basis ${monthOf(input.offer.agreedBase)} aus, nicht ${monthOf(input.offer.offeredBase)}.`,
    `Bitte schicken Sie uns das Angebot auf dieser Basis; alles andere passt für uns.`,
    '',
    'Viele Grüße',
    input.signer,
  ].join('\n');
}

/** Wörter, an denen zwei Zusagen als dieselbe gelten: lange Wörter und alles mit Ziffern */
const keyWords = (title: string) =>
  title
    .toLowerCase()
    .split(/[^a-zäöüß0-9-]+/)
    .filter((word) => word.length >= 5 || /\d/.test(word));

/**
 * Ersetzt die erkannte Zusage eine offene derselben Seite? Ja, wenn mindestens zwei Schlüsselwörter
 * übereinstimmen oder ein Wort mit Ziffern (etwa die Charge 4711). Bei mehreren die mit den meisten.
 */
export function replacedBy(
  item: Pick<MailItem, 'title' | 'side'>,
  open: OpenCommitment[],
): OpenCommitment | null {
  const words = new Set(keyWords(item.title));
  let best: { entry: OpenCommitment; score: number } | null = null;
  for (const entry of open) {
    if (entry.side !== item.side) continue;
    const shared = keyWords(entry.title).filter((word) => words.has(word));
    const score = shared.length + (shared.some((word) => /\d/.test(word)) ? 1 : 0);
    if (score >= 2 && (!best || score > best.score)) best = { entry, score };
  }
  return best?.entry ?? null;
}

/** „Herr Ott“ → der Ansprechpartner mit diesem Nachnamen; ohne Treffer der Name, wie er dasteht */
function supplierOwner(
  owner: string | null,
  sender: { name: string; email: string },
  contacts: { name: string; email: string }[],
): string {
  if (!owner) return sender.name;
  const last = owner
    .replace(/^(herr|frau)\s+/i, '')
    .trim()
    .toLowerCase();
  const contact = contacts.find((entry) => entry.name.toLowerCase().split(/\s+/).at(-1) === last);
  return contact?.name ?? owner.replace(/^(herr|frau)\s+/i, '').trim();
}

export function resolveCommitments(
  items: MailItem[],
  context: {
    body: string;
    sender: { name: string; email: string };
    contacts: { name: string; email: string }[];
    /** Wer die Mail abgelegt hat; trägt Zusagen der eigenen Seite, bis jemand anderes sie bekommt */
    filer: { userId: string; name: string };
    open: OpenCommitment[];
  },
): MailCommitment[] {
  return items.map((item) => {
    const replaces = replacedBy(item, context.open);
    return {
      title: item.title,
      side: item.side,
      ownerName:
        item.side === 'supplier'
          ? supplierOwner(item.owner, context.sender, context.contacts)
          : (item.owner?.replace(/^(herr|frau)\s+/i, '').trim() ?? context.filer.name),
      ownerUserId: item.side === 'buyer' && !item.owner ? context.filer.userId : null,
      dueOn: item.dueOn,
      quote: item.quote,
      span: spanOf(context.body, item.quote),
      replaces: replaces ? { id: replaces.id, title: replaces.title, dueOn: replaces.dueOn } : null,
    };
  });
}

const weekday = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const shortDate = (iso: string) => {
  const date = new Date(`${iso}T12:00:00Z`);
  return `${weekday[date.getUTCDay()]} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
};

/**
 * Antwortentwurf an die Absenderin, sachlich und im Namen der Person, die freigibt (E-K2-15). Die
 * Anrede nennt den ganzen Namen: Aus einem Namen lässt sich nicht sicher auf Herr oder Frau schließen.
 */
export function replyText(input: {
  sender: string;
  commitments: MailCommitment[];
  signer: string;
}): string {
  const line = (entry: MailCommitment) =>
    `- ${entry.title}${entry.dueOn ? ` bis ${shortDate(entry.dueOn)}` : ''} (${entry.ownerName})`;
  const own = input.commitments.filter((entry) => entry.side === 'buyer');
  const theirs = input.commitments.filter((entry) => entry.side === 'supplier');
  return [
    `Guten Tag ${input.sender},`,
    '',
    'danke für die Rückmeldung. So halten wir es fest:',
    ...theirs.map(line),
    ...own.map(line),
    '',
    'Alle Punkte stehen jetzt in Reziproq; bitte bestätigen Sie sie kurz über den Link, den Sie gleich bekommen.',
    '',
    'Viele Grüße',
    input.signer,
  ].join('\n');
}

const englishDay = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const englishMonth = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const englishDate = (iso: string) => {
  const date = new Date(`${iso}T12:00:00Z`);
  return `${englishDay[date.getUTCDay()]} ${date.getUTCDate()} ${englishMonth[date.getUTCMonth()]}`;
};

/**
 * PO-01 (K2-d.3b): Antwort kürzer, förmlicher oder auf Englisch, ohne Modell als feste Umformung.
 * Die Zusagen bleiben vollständig, nur der Ton ändert sich; die Anrede rät nie ein Geschlecht.
 */
export function replyVariant(input: {
  sender: string;
  commitments: MailCommitment[];
  signer: string;
  variant: 'kuerzer' | 'foermlicher' | 'englisch';
}): string {
  const ordered = [
    ...input.commitments.filter((entry) => entry.side === 'supplier'),
    ...input.commitments.filter((entry) => entry.side === 'buyer'),
  ];
  if (input.variant === 'kuerzer') {
    const points = ordered
      .map((entry) => `${entry.title}${entry.dueOn ? ` bis ${shortDate(entry.dueOn)}` : ''}`)
      .join('; ');
    // Eine Frist endet schon auf einem Punkt („11.12.“); kein zweiter dahinter
    return [
      `Guten Tag ${input.sender},`,
      '',
      `danke, so halten wir es fest: ${points}${points.endsWith('.') ? '' : '.'} Bitte kurz über den Link bestätigen.`,
      '',
      'Viele Grüße',
      input.signer,
    ].join('\n');
  }
  if (input.variant === 'foermlicher') {
    return [
      `Guten Tag ${input.sender},`,
      '',
      'vielen Dank für Ihre Nachricht. Wir haben die folgenden Vereinbarungen festgehalten:',
      ...ordered.map(
        (entry) =>
          `- ${entry.title}${entry.dueOn ? ` bis ${shortDate(entry.dueOn)}` : ''}, verantwortlich ${entry.ownerName}`,
      ),
      '',
      'Wir bitten Sie, diese über den Link zu bestätigen, den Sie in Kürze erhalten.',
      '',
      'Mit freundlichen Grüßen',
      input.signer,
    ].join('\n');
  }
  return [
    `Hello ${input.sender},`,
    '',
    'thank you for your reply. This is what we have noted:',
    ...ordered.map(
      (entry) =>
        `- ${entry.title}${entry.dueOn ? ` by ${englishDate(entry.dueOn)}` : ''} (${entry.ownerName})`,
    ),
    '',
    'All points are now in Reziproq; please confirm them briefly via the link you will receive shortly.',
    '',
    'Best regards',
    input.signer,
  ].join('\n');
}
