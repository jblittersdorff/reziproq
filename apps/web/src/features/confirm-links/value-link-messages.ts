import { defineMessages } from '@/lib/i18n';

// WK-01 (K4-c.4, E-K4-1, E-K4-12): Texte der Seite /b/<token>, wenn das Controlling eine Wirkung
// bestätigt. Anmeldung und Endzustände wie beim Bestätigen (BL-01); die Seite siezt wie die Mail.

const de = {
  documentTitle: 'Wirkung bestätigen',
  askTitle: (buyer: string) => `${buyer} bittet Sie, eine Wirkung zu bestätigen`,
  codeIntro: (hint: string) =>
    `Damit nur Sie Rechenweg und Beträge sehen, schicken wir einen Code an ${hint}.`,
  loginIntro: 'Öffnen Sie den Rechenweg mit Ihrem Passkey.',
  privacy: (buyer: string, until: string) =>
    `Rechenweg und Beträge bleiben bei ${buyer}; der Lieferant sieht sie nie. Anmeldung mit Passkey, der Link gilt bis ${until}`,
  intro: (by: string | null, relationship: string) =>
    by
      ? `Freigegeben von ${by} für die Beziehung mit ${relationship}. Bitte prüfen Sie Rechenweg und Nachweis.`
      : `Für die Beziehung mit ${relationship}. Bitte prüfen Sie Rechenweg und Nachweis.`,
  confirmText:
    'Mit Ihrer Bestätigung zählt der Wert als gesichert. R5 vergeben Sie nur, wenn die Initiative realisiert ist.',
  reasonLabel: (owner: string) =>
    `Was stimmt nicht? Der Grund geht an ${owner} und an die Person, die freigab.`,
  failed: 'Das ging gerade nicht. Bitte noch einmal versuchen.',
  closed: 'Die Wirkung ist schon entschieden. Laden Sie die Seite neu, um den Stand zu sehen.',
  doneTitle: (date: string) => `Bestätigt am ${date}`,
  doneDetail: (buyer: string) => `Der Wert zählt bei ${buyer} jetzt als gesichert.`,
  declinedTitle: (date: string) => `Zurückgegeben am ${date}`,
  declinedDetail: (buyer: string) =>
    `${buyer} hat Ihren Grund. Die Monate stehen wieder in Prüfung, bis sie erneut freigegeben sind; dann bekommen Sie einen neuen Link.`,
  expiredTitle: 'Dieser Link ist abgelaufen',
  expiredDetail: (sender: string) =>
    `Die Wirkung bleibt in Prüfung. ${sender} kann sie erneut an Sie geben.`,
  // Inzwischen in der App entschieden oder neu freigegeben: der Link zeigt nur noch den Stand
  settledTitle: (by: string, date: string) => `Bereits bestätigt von ${by} am ${date}`,
  settledDetail: (buyer: string) => `Der Wert zählt bei ${buyer} als gesichert.`,
  staleTitle: 'Diese Anfrage ist nicht mehr offen',
  staleDetail:
    'Die Wirkung steht wieder in Prüfung. Sobald sie erneut freigegeben ist, bekommen Sie einen neuen Link.',
};

export const valueLinkMessages = defineMessages({
  de,
  en: {
    documentTitle: 'Confirm impact',
    askTitle: (buyer: string) => `${buyer} asks you to confirm an impact`,
    codeIntro: (hint: string) =>
      `So that only you see the calculation and amounts, we send a code to ${hint}.`,
    loginIntro: 'Open the calculation with your passkey.',
    privacy: (buyer: string, until: string) =>
      `Calculation and amounts stay with ${buyer}; the supplier never sees them. Sign-in with passkey, the link is valid until ${until}`,
    intro: (by: string | null, relationship: string) =>
      by
        ? `Released by ${by} for the relationship with ${relationship}. Please check the calculation and the evidence.`
        : `For the relationship with ${relationship}. Please check the calculation and the evidence.`,
    confirmText:
      'With your confirmation the value counts as secured. Only award R5 if the initiative is realised.',
    reasonLabel: (owner: string) =>
      `What is wrong? The reason goes to ${owner} and to the person who released it.`,
    failed: 'That did not work. Please try again.',
    closed: 'The impact has already been decided. Reload the page to see where it stands.',
    doneTitle: (date: string) => `Confirmed on ${date}`,
    doneDetail: (buyer: string) => `The value now counts as secured at ${buyer}.`,
    declinedTitle: (date: string) => `Returned on ${date}`,
    declinedDetail: (buyer: string) =>
      `${buyer} has your reason. The months are back in review until they are released again; then you get a new link.`,
    expiredTitle: 'This link has expired',
    expiredDetail: (sender: string) =>
      `The impact stays in review. ${sender} can send it to you again.`,
    settledTitle: (by: string, date: string) => `Already confirmed by ${by} on ${date}`,
    settledDetail: (buyer: string) => `The value counts as secured at ${buyer}.`,
    staleTitle: 'This request is no longer open',
    staleDetail:
      'The impact is back in review. As soon as it is released again, you get a new link.',
  } satisfies typeof de,
});
