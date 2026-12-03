import { defineMessages } from '@/lib/i18n';

// WB-01 (K4-f.2, Vorlage K4-Wertbericht): Texte der Seite des Wertberichts. Kernaussage und Punkte
// schreibt Reziproq aus der Engine (auf Deutsch, wie der gesendete Bericht); hier stehen nur die
// Beschriftungen.

const monthDe = (period: string) =>
  new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${period}T12:00:00Z`),
  );
const monthEn = (period: string) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${period}T12:00:00Z`),
  );
const people = (names: string[], or: string) =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} ${or} ${names[names.length - 1]}`;

const de = {
  back: 'Ergebnisse',
  loading: 'Der Wertbericht wird geladen …',
  failed: 'Der Wertbericht ließ sich nicht laden.',
  missing: 'Für diesen Monat gibt es keinen Wertbericht.',
  missingText: 'Reziproq entwirft ihn am ersten Montag des Folgemonats.',
  retry: 'Erneut versuchen',
  title: (period: string) => `Wertbericht ${monthDe(period)}`,
  titlePlain: 'Wertbericht',
  month: monthDe,
  whereDraft: (recipient: string | null) =>
    `Entwurf von Reziproq${recipient ? ` · für ${recipient}` : ''} · erscheint monatlich am ersten Montag`,
  whereSent: (day: string, by: string | null, to: string | null) =>
    `Gesendet am ${day}${by ? ` von ${by}` : ''}${to ? ` an ${to}` : ''}`,
  nextKicker: (day: string) => `Als Nächstes · bis ${day}`,
  nextTitle: (recipient: string) => `Bericht prüfen und an ${recipient} senden`,
  nextText:
    'Alle Zahlen kommen aus dem Wertkonto. Reziproq hat Aussagen und Reihenfolge entworfen. Der Bericht bleibt intern.',
  send: 'Senden',
  noRecipientTitle: 'Empfänger für den Wertbericht festlegen',
  noRecipientText:
    'In den Einstellungen „Wert“ steht, an wen der Bericht geht. Danach kannst du ihn senden.',
  toSettings: 'Zu den Einstellungen',
  waiting: (senders: string[], day: string, recipient: string | null) =>
    `${people(senders, 'oder')} ${senders.length > 1 ? 'senden' : 'sendet'} bis ${day}${recipient ? ` an ${recipient}` : ''}.`,
  draftHeading: (when: string) => `Entwurf von Reziproq · ${when}`,
  sentHeading: 'Gesendete Fassung',
  sources: ['Wertkonto', 'Controlling'],
  point: (index: number, title: string) => `${index} · ${title}`,
  note: 'Werte verschiedener Art stehen nie in einer Summe. Schätzungen sind als solche markiert.',
  privateTitle: 'Intern',
  privateChip: 'privat',
  privateText:
    'Der Bericht geht nur an eure Seite. Für Lieferanten gibt es keinen Wertbericht mit Zahlen.',
  earlierLabel: 'Frühere Berichte',
  noEarlier: 'Noch keine früheren Berichte.',
  earlierSent: (day: string, to: string | null) => `gesendet ${day}${to ? ` an ${to}` : ''}`,
  earlierDraft: 'Entwurf, nicht gesendet',
  statusDraft: 'Entwurf',
  statusSent: 'gesendet',
  pdfName: (slug: string) => `Wertbericht ${slug}.pdf`,
  sent: (recipient: string | null) => (recipient ? `Gesendet an ${recipient}.` : 'Gesendet.'),
  changed: 'Die Zahlen haben sich gerade geändert. Bitte prüfe den Bericht noch einmal.',
  sendFailed: 'Das Senden hat nicht geklappt. Bitte versuche es noch einmal.',
};

export const reportMessages = defineMessages({
  de,
  en: {
    back: 'Results',
    loading: 'Loading the value report …',
    failed: 'The value report could not be loaded.',
    missing: 'There is no value report for this month.',
    missingText: 'Reziproq drafts it on the first Monday of the following month.',
    retry: 'Try again',
    title: (period: string) => `Value report ${monthEn(period)}`,
    titlePlain: 'Value report',
    month: monthEn,
    whereDraft: (recipient: string | null) =>
      `Draft by Reziproq${recipient ? ` · for ${recipient}` : ''} · published monthly on the first Monday`,
    whereSent: (day: string, by: string | null, to: string | null) =>
      `Sent on ${day}${by ? ` by ${by}` : ''}${to ? ` to ${to}` : ''}`,
    nextKicker: (day: string) => `Next · by ${day}`,
    nextTitle: (recipient: string) => `Review the report and send it to ${recipient}`,
    nextText:
      'All figures come from the value account. Reziproq drafted the statements and their order. The report stays internal.',
    send: 'Send',
    noRecipientTitle: 'Choose the recipient of the value report',
    noRecipientText: 'The value settings say who receives the report. After that you can send it.',
    toSettings: 'Go to settings',
    waiting: (senders: string[], day: string, recipient: string | null) =>
      `${people(senders, 'or')} ${senders.length > 1 ? 'send' : 'sends'} it by ${day}${recipient ? ` to ${recipient}` : ''}.`,
    draftHeading: (when: string) => `Draft by Reziproq · ${when}`,
    sentHeading: 'Sent version',
    sources: ['Value account', 'Controlling'],
    point: (index: number, title: string) => `${index} · ${title}`,
    note: 'Values of different kinds are never added up. Estimates are marked as such.',
    privateTitle: 'Internal',
    privateChip: 'private',
    privateText:
      'The report goes only to your side. Suppliers never get a value report with figures.',
    earlierLabel: 'Earlier reports',
    noEarlier: 'No earlier reports yet.',
    earlierSent: (day: string, to: string | null) => `sent ${day}${to ? ` to ${to}` : ''}`,
    earlierDraft: 'Draft, not sent',
    statusDraft: 'Draft',
    statusSent: 'sent',
    pdfName: (slug: string) => `Value report ${slug}.pdf`,
    sent: (recipient: string | null) => (recipient ? `Sent to ${recipient}.` : 'Sent.'),
    changed: 'The figures have just changed. Please review the report again.',
    sendFailed: 'Sending did not work. Please try again.',
  } satisfies typeof de,
});
