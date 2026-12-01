import { defineMessages } from '@/lib/i18n';

// BL-01 (K2-d.5b): Texte der Seite /b/<token> nach der Vorlage K2-Bestaetigen-Mobil. Die Person
// beim Lieferanten hat kein Konto; die Seite siezt wie die Vorlage.

// K3-f.2: bis zwölf ausgeschrieben (Tom Weber bestätigt sechs Zusagen aus dem JBP)
const countDe = (count: number) =>
  [
    'keine',
    'eine',
    'zwei',
    'drei',
    'vier',
    'fünf',
    'sechs',
    'sieben',
    'acht',
    'neun',
    'zehn',
    'elf',
    'zwölf',
  ][count] ?? String(count);
const countEn = (count: number) =>
  [
    'no',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
  ][count] ?? String(count);

export const confirmLinkMessages = defineMessages({
  de: {
    documentTitle: 'Zusagen bestätigen',
    forSupplier: (supplier: string) => `für ${supplier}`,
    loading: 'Der Link lädt',
    missing: 'Diesen Link gibt es nicht',
    missingDetail: 'Prüfen Sie, ob Sie ihn vollständig aus der Mail übernommen haben.',
    failed: 'Der Link ließ sich nicht laden.',
    retry: 'Erneut versuchen',
    greeting: (name: string) => `Guten Tag ${name}`,
    askTitle: (buyer: string) => `${buyer} bittet Sie, Zusagen zu bestätigen`,
    readyTitle: (buyer: string, count: number) =>
      count === 1
        ? `${buyer} hat eine Zusage aus Ihrer Mail eingetragen`
        : `${buyer} hat ${count} Zusagen aus Ihrer Mail eingetragen`,
    fromMail: (date: string, sender: string) =>
      `Aus Ihrer Mail vom ${date} an ${sender}. Bitte prüfen Sie, ob es so stimmt.`,
    fromMailNoDate: (sender: string) =>
      `Eingetragen von ${sender}. Bitte prüfen Sie, ob es so stimmt.`,
    // PR-01 (K3-e.4b): Zusagen aus dem geteilten Protokoll eines Termins
    readyTitleMeeting: (buyer: string, count: number, day: string) =>
      count === 1
        ? `${buyer} hat eine Zusage aus dem Termin am ${day} eingetragen`
        : `${buyer} hat ${count} Zusagen aus dem Termin am ${day} eingetragen`,
    fromMeeting: (title: string, day: string, sender: string) =>
      `Festgehalten im Termin „${title}“ am ${day}, eingetragen von ${sender}. Bitte prüfen Sie, ob es so stimmt.`,
    codeIntro: (hint: string) =>
      `Damit nur Sie Ihre Zusagen sehen, schicken wir einen Code an ${hint}.`,
    sendCode: 'Code senden',
    codeSent: (hint: string) => `Der Code ist unterwegs an ${hint}. Er gilt 10 Minuten.`,
    codeLabel: 'Code aus der Mail',
    checkCode: 'Weiter',
    resendCode: 'Neuen Code senden',
    codeWrong: 'Der Code stimmt nicht. Prüfen Sie die sechs Ziffern aus der Mail.',
    codeExpired: 'Der Code ist abgelaufen. Lassen Sie sich einen neuen schicken.',
    codeLocked: 'Zu viele Versuche. Lassen Sie sich einen neuen Code schicken.',
    codeWait: 'Ein Code ist schon unterwegs. Einen neuen gibt es nach einer Minute.',
    passkeyIntro:
      'Legen Sie jetzt einen Passkey an. Mit ihm öffnen nur Sie diesen Link wieder, ohne Passwort und ohne Konto.',
    createPasskey: 'Passkey anlegen',
    loginIntro: 'Öffnen Sie Ihre Zusagen mit Ihrem Passkey.',
    login: 'Mit Passkey öffnen',
    passkeyFailed: 'Der Passkey ging nicht durch. Versuchen Sie es noch einmal.',
    passkeyUnsupported:
      'Dieser Browser kann keine Passkeys. Öffnen Sie den Link auf dem Telefon oder in einem aktuellen Browser.',
    together: (buyer: string) => `Gemeinsam mit ${buyer}`,
    commitment: (title: string, due: string) => `${title} bis ${due}`,
    yourSide: (owner: string) => `Ihre Seite · ${owner}`,
    // K3-f.2: Ohne verantwortliche Person steht die Organisation als Träger (E-K3-30), nicht doppelt
    theirSide: (buyer: string, owner: string) => (owner === buyer ? buyer : `${buyer} · ${owner}`),
    confirmed: 'bestätigt',
    confirmAll: (count: number) =>
      count === 1 ? 'Bestätigen' : `Alle ${countDe(count)} bestätigen`,
    somethingWrong: 'Etwas stimmt nicht',
    reasonLabel: 'Was stimmt nicht?',
    sendReason: 'Hinweis senden',
    cancel: 'Abbrechen',
    sessionExpired:
      'Die Anmeldung ist abgelaufen. Öffnen Sie den Link noch einmal mit Ihrem Passkey.',
    actionFailed: 'Das ging gerade nicht. Bitte noch einmal versuchen.',
    privacy: (buyer: string, until: string) =>
      `Bestätigte Zusagen sehen beide Seiten gleich. Notizen von ${buyer} sehen Sie nie, Ihre eigenen sieht ${buyer} nie; ${buyer} sieht nur, was Sie hier senden. Anmeldung mit Passkey, der Link gilt bis ${until}`,
    doneTitle: (date: string) => `Bereits bestätigt am ${date}`,
    doneDetail: (buyer: string) =>
      `${buyer} hat Ihre Bestätigung. Die Zusagen stehen jetzt bei beiden Seiten gleich.`,
    declinedTitle: (date: string) => `Hinweis gesendet am ${date}`,
    declinedDetail: (buyer: string) =>
      `${buyer} hat Ihren Hinweis bekommen und meldet sich bei Ihnen. Bis dahin bleibt alles, wie es ist.`,
    expiredTitle: 'Dieser Link ist abgelaufen',
    expiredDetail: (sender: string) =>
      `Bitten Sie ${sender} um einen neuen Link; antworten Sie dazu einfach auf die Mail.`,
  },
  en: {
    documentTitle: 'Confirm commitments',
    forSupplier: (supplier: string) => `for ${supplier}`,
    loading: 'Loading the link',
    missing: 'This link does not exist',
    missingDetail: 'Check whether you copied it completely from the mail.',
    failed: 'The link could not be loaded.',
    retry: 'Try again',
    greeting: (name: string) => `Hello ${name}`,
    askTitle: (buyer: string) => `${buyer} asks you to confirm commitments`,
    readyTitle: (buyer: string, count: number) =>
      count === 1
        ? `${buyer} recorded one commitment from your mail`
        : `${buyer} recorded ${count} commitments from your mail`,
    fromMail: (date: string, sender: string) =>
      `From your mail of ${date} to ${sender}. Please check whether this is correct.`,
    fromMailNoDate: (sender: string) =>
      `Recorded by ${sender}. Please check whether this is correct.`,
    readyTitleMeeting: (buyer: string, count: number, day: string) =>
      count === 1
        ? `${buyer} recorded one commitment from the meeting on ${day}`
        : `${buyer} recorded ${count} commitments from the meeting on ${day}`,
    fromMeeting: (title: string, day: string, sender: string) =>
      `Captured in the meeting “${title}” on ${day}, recorded by ${sender}. Please check whether this is correct.`,
    codeIntro: (hint: string) =>
      `So that only you see your commitments, we send a code to ${hint}.`,
    sendCode: 'Send code',
    codeSent: (hint: string) => `The code is on its way to ${hint}. It is valid for 10 minutes.`,
    codeLabel: 'Code from the mail',
    checkCode: 'Continue',
    resendCode: 'Send a new code',
    codeWrong: 'The code is not correct. Check the six digits from the mail.',
    codeExpired: 'The code has expired. Request a new one.',
    codeLocked: 'Too many attempts. Request a new code.',
    codeWait: 'A code is already on its way. You can request a new one after a minute.',
    passkeyIntro:
      'Now create a passkey. With it only you open this link again, without a password and without an account.',
    createPasskey: 'Create passkey',
    loginIntro: 'Open your commitments with your passkey.',
    login: 'Open with passkey',
    passkeyFailed: 'The passkey did not go through. Please try again.',
    passkeyUnsupported:
      'This browser cannot use passkeys. Open the link on your phone or in a current browser.',
    together: (buyer: string) => `Together with ${buyer}`,
    commitment: (title: string, due: string) => `${title} by ${due}`,
    yourSide: (owner: string) => `Your side · ${owner}`,
    // K3-f.2: Ohne verantwortliche Person steht die Organisation als Träger (E-K3-30), nicht doppelt
    theirSide: (buyer: string, owner: string) => (owner === buyer ? buyer : `${buyer} · ${owner}`),
    confirmed: 'confirmed',
    confirmAll: (count: number) => (count === 1 ? 'Confirm' : `Confirm all ${countEn(count)}`),
    somethingWrong: 'Something is not right',
    reasonLabel: 'What is not right?',
    sendReason: 'Send note',
    cancel: 'Cancel',
    sessionExpired: 'Your sign-in has expired. Open the link again with your passkey.',
    actionFailed: 'That did not work just now. Please try again.',
    privacy: (buyer: string, until: string) =>
      `Confirmed commitments look the same to both sides. You never see notes from ${buyer}, ${buyer} never sees yours; ${buyer} only sees what you send here. Sign-in with passkey, the link is valid until ${until}.`,
    doneTitle: (date: string) => `Already confirmed on ${date}`,
    doneDetail: (buyer: string) =>
      `${buyer} has your confirmation. The commitments now look the same on both sides.`,
    declinedTitle: (date: string) => `Note sent on ${date}`,
    declinedDetail: (buyer: string) =>
      `${buyer} has received your note and will get back to you. Until then everything stays as it is.`,
    expiredTitle: 'This link has expired',
    expiredDetail: (sender: string) => `Ask ${sender} for a new link; simply reply to the mail.`,
  },
});
