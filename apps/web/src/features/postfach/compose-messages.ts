import { defineMessages } from '@/lib/i18n';

// K2-d.6b (AK-01, KN-41): Texte des Blatts „Schreiben“ über der Akte. Reziproq entwirft, ein Mensch
// passt an und gibt frei; gesendet wird im Namen der Person (E-K2-15).

export const composeMessages = defineMessages({
  de: {
    title: (name: string) => `Mail an ${name}`,
    subtitle: 'Entwurf von Reziproq, du gibst frei',
    loading: 'Das Blatt lädt',
    failed: 'Das Blatt ließ sich nicht laden.',
    retry: 'Erneut versuchen',
    noRecipients: 'Noch kein Ansprechpartner mit Adresse',
    noRecipientsDetail: (name: string) =>
      `Für ${name} ist niemand mit Mailadresse hinterlegt. Ergänze die Ansprechpartner im Profil.`,
    toProfile: 'Zum Profil',
    to: 'An',
    purpose: 'Worum geht es?',
    purposeCommitments: (count: number) =>
      count === 1 ? 'Zusage nachhalten' : `Zusagen nachhalten (${count})`,
    purposeFree: 'Eigene Nachricht',
    heading: 'Entwurf von Reziproq',
    sources: 'Quellen',
    drafting: 'Reziproq entwirft',
    draftFailed: 'Der Entwurf ließ sich nicht laden.',
    subject: 'Betreff',
    text: 'Text',
    send: 'Freigeben und senden',
    sendHint: (email: string) =>
      `Geht in deinem Namen an ${email}; Antworten kommen zu dir. Danach steht die Mail im Verlauf.`,
    readOnly: 'Ansehen ja, senden nur mit dem Recht, für eure Seite zu handeln.',
    tokenFailed: 'Das Senden ist nicht durchgegangen. Bitte noch einmal „Freigeben und senden“.',
    sendFailed: 'Senden ging gerade nicht. Bitte noch einmal versuchen.',
    subjectMissing: 'Ohne Betreff geht nichts raus.',
  },
  en: {
    title: (name: string) => `Mail to ${name}`,
    subtitle: 'Draft by Reziproq, you approve',
    loading: 'Loading the sheet',
    failed: 'The sheet could not be loaded.',
    retry: 'Try again',
    noRecipients: 'No contact with an address yet',
    noRecipientsDetail: (name: string) =>
      `Nobody with a mail address is recorded for ${name}. Add the contacts in the profile.`,
    toProfile: 'To the profile',
    to: 'To',
    purpose: 'What is it about?',
    purposeCommitments: (count: number) =>
      count === 1 ? 'Follow up on a commitment' : `Follow up on commitments (${count})`,
    purposeFree: 'Own message',
    heading: 'Draft by Reziproq',
    sources: 'Sources',
    drafting: 'Reziproq is drafting',
    draftFailed: 'The draft could not be loaded.',
    subject: 'Subject',
    text: 'Text',
    send: 'Approve and send',
    sendHint: (email: string) =>
      `Goes to ${email} in your name; answers come to you. The mail then appears in the history.`,
    readOnly: 'You can view this; sending needs the right to act for your side.',
    tokenFailed: 'Sending did not go through. Please choose “Approve and send” again.',
    sendFailed: 'Sending did not work just now. Please try again.',
    subjectMissing: 'Nothing goes out without a subject.',
  },
});
