import { defineMessages } from '@/lib/i18n';

// WZ-01 (K8-b.3, T8-16): Roadmap-Anfrage per Link. Die Person sieht nur den freigegebenen Text der
// Anfrage, keine Anteile, Hypothesen oder Soll-Kosten.

export const roadmapLinkMessages = defineMessages({
  de: {
    documentTitle: 'Roadmap-Anfrage',
    askTitle: (buyer: string) => `${buyer} bittet Sie um Ihre Roadmap`,
    codeIntro: (hint: string) =>
      `Damit nur Sie Ihre Anfrage sehen, schicken wir einen Code an ${hint}.`,
    loginIntro: 'Öffnen Sie Ihre Anfrage mit Ihrem Passkey.',
    privacy: (buyer: string, until: string) =>
      `Sie sehen nur diese Anfrage, bis ${until}. ${buyer} sieht Ihre Antwort erst nach dem Senden.`,
    doneTitle: (date: string) => `Roadmap gesendet am ${date}`,
    doneDetail: (buyer: string) => `${buyer} hat Ihre Roadmap.`,
    expiredTitle: 'Die Frist ist vorbei',
    expiredDetail: (sender: string) => `Bitte wenden Sie sich an ${sender}.`,
    asks: (buyer: string) => `${buyer} fragt`,
    due: (date: string) => `Antwort bis ${date}`,
    send: 'Roadmap senden',
    needsValue: 'Bitte füllen Sie mindestens ein Feld aus.',
    failed: 'Das ließ sich nicht senden. Bitte noch einmal.',
  },
  en: {
    documentTitle: 'Roadmap request',
    askTitle: (buyer: string) => `${buyer} asks you for your roadmap`,
    codeIntro: (hint: string) => `So that only you see your request, we send a code to ${hint}.`,
    loginIntro: 'Open your request with your passkey.',
    privacy: (buyer: string, until: string) =>
      `You only see this request, until ${until}. ${buyer} sees your answer only once you send it.`,
    doneTitle: (date: string) => `Roadmap sent on ${date}`,
    doneDetail: (buyer: string) => `${buyer} has your roadmap.`,
    expiredTitle: 'The deadline has passed',
    expiredDetail: (sender: string) => `Please contact ${sender}.`,
    asks: (buyer: string) => `${buyer} asks`,
    due: (date: string) => `Answer by ${date}`,
    send: 'Send roadmap',
    needsValue: 'Please fill in at least one field.',
    failed: 'That could not be sent. Please try again.',
  },
});
