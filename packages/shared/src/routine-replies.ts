// MA-01 Routineantworten, AU-01 (K5-f, E-K5-27): Empfang bestätigen und Termin bestätigen. Der Text
// kommt aus festen Bausteinen im Ton der Organisation; er enthält nie eine Zusage, Menge oder einen
// Preis (KI-07). Alles, was nicht eindeutig Routine ist, bleibt ohne Antwort und damit beim Menschen.

import { z } from 'zod';

export const routineReplyKinds = ['routine_receipt', 'routine_meeting'] as const;
export type RoutineReplyKind = (typeof routineReplyKinds)[number];

/** Inhalt eines Entwurfs routine_receipt oder routine_meeting (ai_draft.content als JSON) */
export const routineReplyContentSchema = z.object({
  to: z.email(),
  toName: z.string(),
  subject: z.string(),
  text: z.string(),
  mailId: z.uuid(),
});
export type RoutineReplyContent = z.infer<typeof routineReplyContentSchema>;

/** So lange wartet eine Antwort, die Reziproq selbst sendet, in der Ausgangspost (E-K5-27) */
export const routineHoldMinutes = 15;

export interface RoutineMail {
  subject: string;
  body: string;
  /** Absender, z. B. „Kim Kaiser“ */
  fromName: string | null;
  /** Dateinamen der Anhänge */
  attachments: readonly string[];
  /** Wer antwortet, z. B. „Jan-Luka“ */
  ownName: string;
}

export interface RoutineReply {
  kind: RoutineReplyKind;
  subject: string;
  body: string;
  /** Beim Termin: das bestätigte Datum (TT.MM.) und, wenn genannt, die Uhrzeit */
  meeting: { day: string; time: string | null } | null;
}

/** Wörter und Angaben, die eine Mail aus der Routine nehmen: Geld, Mengen, Zusagen, Probleme */
/**
 * Wörter, die mit einem der Anfänge beginnen, z. B. „preis“ für Preis, Preise, Preisanpassung. Die
 * Grenze ist ein Buchstabe nach Unicode: `\b` kennt in JavaScript kein „ü“ (übersende).
 */
const startsWord = (...stems: string[]) => new RegExp(`(?<!\\p{L})(?:${stems.join('|')})`, 'iu');

/** Wörter und Angaben, die eine Mail aus der Routine nehmen: Geld, Mengen, Zusagen, Probleme */
const notRoutine = [
  /\?/u,
  startsWord(
    'preis',
    'kosten',
    'rabatt',
    'nachlass',
    'rechnung',
    'angebot',
    'kondition',
    'zahlung',
  ),
  startsWord('menge', 'stück', 'stk(?!\\p{L})', 'abruf', 'eilabruf', 'prognose', 'kapazität'),
  startsWord('zusag', 'verbindlich', 'garantier', 'vertrag', 'kündig'),
  startsWord(
    'verzug',
    'verzöger',
    'verschieb',
    'verspät',
    'reklamation',
    'mangel',
    'fehler',
    'ausfall',
    'stillstand',
    'absag',
    'abgesagt',
    'storn',
  ),
  // „Bitte um kurze Bestätigung“ ist Routine, jede andere Bitte nicht
  /(?<!\p{L})bitte(?!\p{L})(?!\s+um\s+(eine\s+)?(kurze\s+)?(empfangs|termin)?bestätigung)/iu,
  startsWord('können sie', 'könnten sie', 'würden sie', 'benötigen', 'brauchen'),
  /\d\s?(%|€|eur(?!\p{L})|euro(?!\p{L})|kg(?!\p{L})|t(?!\p{L})|stück|stk)/iu,
];

const receiptWords = startsWord(
  'anbei',
  'im anhang',
  'beigefügt',
  'beiliegend',
  'übersende',
  'übermittle',
  'zur kenntnis',
  'zur info',
  'wie besprochen',
);
const meetingWords = startsWord(
  'termin',
  'treffen',
  'besprechung',
  'gespräch',
  'call(?!\\p{L})',
  'jour fixe',
  'audit',
);
const confirmWords = startsWord(
  'passt',
  'bestätig',
  'einverstanden',
  'gerne',
  'steht',
  'vorschlag',
  'schlage',
  'festhalten',
);
const dayPattern = /\b(\d{1,2})\.(\d{1,2})\.(?:(\d{2}|\d{4})\b)?/gu;
const timePattern = /\b(\d{1,2})[:.](\d{2})\s?uhr\b|\b(\d{1,2}):(\d{2})\b/iu;

const pad = (value: string) => value.padStart(2, '0');
const firstName = (name: string | null) => (name ?? '').trim().split(/\s+/u)[0] ?? '';
const replySubject = (subject: string) =>
  /^(re|aw|antw):/iu.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`;
const greeting = (name: string | null) => {
  const first = firstName(name);
  return first ? `Hallo ${first},` : 'Hallo,';
};

/**
 * Antwort auf eine Mail, wenn sie eindeutig Routine ist; sonst null. Termin: genau ein Datum, ein
 * Wort für Termin und eines für Bestätigen. Empfang: Anhänge oder „anbei“ und nichts anderes.
 */
export function routineReplyOf(mail: RoutineMail): RoutineReply | null {
  const text = `${mail.subject}\n${mail.body}`;
  if (notRoutine.some((pattern) => pattern.test(text))) return null;
  const days = [...text.matchAll(dayPattern)];
  const sign = `Viele Grüße\n${mail.ownName}`;

  if (meetingWords.test(text) && confirmWords.test(text)) {
    const unique = new Set(days.map((match) => `${pad(match[1] ?? '')}.${pad(match[2] ?? '')}.`));
    if (unique.size !== 1) return null;
    const day = [...unique][0] as string;
    const time = timePattern.exec(text);
    const clock = time ? `${pad(time[1] ?? time[3] ?? '')}:${time[2] ?? time[4] ?? ''}` : null;
    const when = clock ? `am ${day} um ${clock} Uhr` : `am ${day}`;
    return {
      kind: 'routine_meeting',
      subject: replySubject(mail.subject),
      body: `${greeting(mail.fromName)}\n\ndanke, der Termin ${when} passt. Bis dann.\n\n${sign}`,
      meeting: { day, time: clock },
    };
  }
  if (days.length > 0) return null;
  if (mail.attachments.length > 0 || receiptWords.test(text)) {
    const files =
      mail.attachments.length === 1
        ? ` „${mail.attachments[0]}“`
        : mail.attachments.length > 1
          ? ` (${mail.attachments.length} Anhänge)`
          : '';
    return {
      kind: 'routine_receipt',
      subject: replySubject(mail.subject),
      body: `${greeting(mail.fromName)}\n\ndanke, ist angekommen${files}. Wir schauen es uns an und melden uns, falls etwas fehlt.\n\n${sign}`,
      meeting: null,
    };
  }
  return null;
}

/** Zeile unter einer Mail an das Gegenüber (AU-01 KN-53) */
export function authorLine(
  kind: 'mensch' | 'mit_reziproq' | 'reziproq',
  names: { person: string; organization: string },
): string | null {
  if (kind === 'reziproq') return `Von Reziproq für ${names.organization}`;
  if (kind === 'mit_reziproq') return `${names.person}, vorbereitet mit Reziproq`;
  return null;
}
