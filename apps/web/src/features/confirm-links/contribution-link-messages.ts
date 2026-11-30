import { defineMessages } from '@/lib/i18n';

// BE-01 (K3-c.3, Vorlage K3-Beitrag-Mobil): Texte der Seite /b/<token>, wenn der Link um einen
// Beitrag bittet. Anmeldung und Endzustände wie beim Bestätigen (BL-01), die Seite siezt.

const de = {
  documentTitle: 'Ihr Beitrag',
  askTitle: (buyer: string) => `${buyer} bittet Sie um einen Beitrag`,
  codeIntro: (hint: string) =>
    `Damit nur Sie Ihre Anfrage sehen, schicken wir einen Code an ${hint}.`,
  loginIntro: 'Öffnen Sie Ihre Anfrage mit Ihrem Passkey.',
  privacy: (buyer: string, until: string) =>
    `${buyer} sieht nur, was Sie hier senden. Ohne Beitrag bleibt der Punkt offen und wird im Termin geklärt. Anmeldung mit Passkey, der Link gilt bis ${until}`,
  greeting: (name: string, due: string | null) =>
    due ? `Guten Tag ${name} · Frist ${due}` : `Guten Tag ${name}`,
  title: (day: string, title: string) => `Ihr Beitrag zum Termin am ${day}: ${title}`,
  titleMany: (day: string, count: number) => `Ihre ${count} Beiträge zum Termin am ${day}`,
  context: (position: number, agenda: string, meeting: string) =>
    `Punkt ${position} · ${agenda} · ${meeting}`,
  asks: (buyer: string, question: string) => `${buyer} fragt: ${question}`,
  preview: 'So erscheint es im Termin',
  previewOf: (supplier: string) => `Beitrag ${supplier}`,
  previewEmpty: 'Noch leer',
  send: 'Beitrag senden',
  sendMany: (count: number) => `${count} Beiträge senden`,
  needsValue: 'Tragen Sie mindestens einen Wert ein oder hängen Sie eine Datei an.',
  // K3-d.2: Datei als Beitrag (PDF oder PowerPoint), geht erst mit „Beitrag senden“ raus
  attach: 'Datei anhängen',
  attachHint: 'PDF oder PowerPoint bis 20 MB, optional.',
  attached: (name: string) => `Angehängt: ${name}`,
  removeFile: 'Datei entfernen',
  fileTooLarge: 'Die Datei ist größer als 20 MB.',
  fileFormat: 'Nur PDF oder PowerPoint (PPTX).',
  failed: 'Das ging gerade nicht. Bitte noch einmal versuchen.',
  doneTitle: (date: string) => `Beitrag gesendet am ${date}`,
  doneDetail: (buyer: string) => `${buyer} hat Ihren Beitrag. Er steht im Termin bei Ihrem Punkt.`,
  expiredTitle: 'Die Frist ist vorbei',
  expiredDetail: (sender: string) =>
    `Der Punkt wird im Termin geklärt. Möchten Sie doch noch etwas beitragen, antworten Sie ${sender} auf die Mail.`,
};

export const contributionLinkMessages = defineMessages({
  de,
  en: {
    documentTitle: 'Your contribution',
    askTitle: (buyer: string) => `${buyer} asks you for a contribution`,
    codeIntro: (hint: string) => `So that only you see your request, we send a code to ${hint}.`,
    loginIntro: 'Open your request with your passkey.',
    privacy: (buyer: string, until: string) =>
      `${buyer} only sees what you send here. Without a contribution the item stays open and is clarified in the meeting. Sign-in with passkey, the link is valid until ${until}`,
    greeting: (name: string, due: string | null) =>
      due ? `Hello ${name} · due ${due}` : `Hello ${name}`,
    title: (day: string, title: string) => `Your contribution to the meeting on ${day}: ${title}`,
    titleMany: (day: string, count: number) =>
      `Your ${count} contributions to the meeting on ${day}`,
    context: (position: number, agenda: string, meeting: string) =>
      `Item ${position} · ${agenda} · ${meeting}`,
    asks: (buyer: string, question: string) => `${buyer} asks: ${question}`,
    preview: 'How it appears in the meeting',
    previewOf: (supplier: string) => `Contribution ${supplier}`,
    previewEmpty: 'Still empty',
    send: 'Send contribution',
    sendMany: (count: number) => `Send ${count} contributions`,
    needsValue: 'Enter at least one value or attach a file.',
    attach: 'Attach file',
    attachHint: 'PDF or PowerPoint up to 20 MB, optional.',
    attached: (name: string) => `Attached: ${name}`,
    removeFile: 'Remove file',
    fileTooLarge: 'The file is larger than 20 MB.',
    fileFormat: 'Only PDF or PowerPoint (PPTX).',
    failed: 'That did not work. Please try again.',
    doneTitle: (date: string) => `Contribution sent on ${date}`,
    doneDetail: (buyer: string) =>
      `${buyer} has your contribution. It is shown in the meeting at your item.`,
    expiredTitle: 'The deadline has passed',
    expiredDetail: (sender: string) =>
      `The item will be clarified in the meeting. If you still want to contribute, reply to ${sender} by mail.`,
  } satisfies typeof de,
});
