import { defineMessages } from '@/lib/i18n';

// PO-01 (K2-d.3b, K2-d.4b): Texte der Seite „Zusagen aus Mail“ (Vorlage K2-Mail-Zusage). Die Seite
// öffnet aus Heute (E-K0-27).

const countDe = (count: number) =>
  ['Keine', 'Eine', 'Zwei', 'Drei', 'Vier', 'Fünf'][count] ?? String(count);
const countEn = (count: number) =>
  ['No', 'One', 'Two', 'Three', 'Four', 'Five'][count] ?? String(count);

export const mailDraftMessages = defineMessages({
  de: {
    back: 'Heute',
    loading: 'Der Entwurf lädt',
    failed: 'Der Entwurf ließ sich nicht laden.',
    missing: 'Diesen Entwurf gibt es nicht oder nicht für dich.',
    retry: 'Erneut versuchen',
    title: (name: string) => `Zusagen aus der Mail von ${name} freigeben`,
    where: (counterpart: string, time: string) => `${counterpart} · Mail seit ${time}`,
    heading: (time: string) => `Entwurf von Reziproq · ${time}`,
    sources: 'Quellen',
    sourceMail: 'Mail',
    sourceCommitments: 'Zusagen',
    context: (counterpart: string, byReziproq: boolean) =>
      `${counterpart} · Postfach · ${byReziproq ? 'zugeordnet von Reziproq' : 'zugeordnet von Hand'}`,
    task: (count: number, name: string) =>
      `${countDe(count)} ${count === 1 ? 'Zusage' : 'Zusagen'} aus der Mail von ${name} eintragen und antworten`,
    mailTitle: (name: string, time: string) => `Mail von ${name}, ${time} · zusammengefasst`,
    mailOnly: 'nur für dich',
    noSummary: 'Ohne Zusammenfassung; der Text steht im Verlauf der Akte.',
    middle: 'Das kommt in die Mitte',
    commitmentTitle: (title: string, due: string | null) => (due ? `${title} bis ${due}` : title),
    ownSide: 'eure Seite',
    replaces: (date: string, overdue: boolean) =>
      overdue ? `ersetzt die überfällige Zusage vom ${date}` : `statt ${date}`,
    fresh: 'neue Zusage, gilt erst mit deiner Freigabe',
    freshApproved: 'neue Zusage, freigegeben',
    reply: (organization: string) => `Antwort im Ton von ${organization}`,
    shorter: 'Kürzer',
    formal: 'Förmlicher',
    english: 'Auf Englisch',
    approve: 'Freigeben und senden',
    // K2-g.3 (E-K2-53): Prüfung gegen das Mandat
    mandate: {
      blocked: 'Antwort nicht vorbereitet',
      checked: 'Gegen das Mandat geprüft',
      never: 'nur für euch',
      outside: 'außerhalb',
      inside: 'im Mandat',
      title: (name: string) => `Mail von ${name} klären: außerhalb des Mandats`,
      task: (name: string) => `Antwort an ${name} nicht vorbereitet`,
      step: 'Du klärst die Bedingungen',
      stepDetail: (lead: string | null) =>
        lead ? `außerhalb des Mandats nimmt nur ${lead} an` : 'zuerst das Mandat bestätigen',
      missing: (name: string) =>
        `Für ${name} gilt noch kein bestätigtes Mandat. Ohne Mandat entwirft Reziproq bei einem Fokuslieferanten keine Antwort.`,
      link: (name: string) => `Mandat für ${name}`,
      linkDetail: (version: number | null) =>
        version
          ? `Version ${version} · Ziel und Grenzen`
          : 'bestätigen, dann prüft Reziproq dagegen',
      lead: (lead: string) => `Außerhalb des Mandats nimmt nur ${lead} an.`,
      quote: (quote: string) => `„${quote}“`,
    },
    approveHint: (to: string) =>
      `Die Antwort geht in deinem Namen an ${to}; Antworten kommen zu dir. Danach bekommt der Lieferant die Links zum Bestätigen.`,
    approved: 'Freigegeben und gesendet.',
    tokenFailed: 'Die Freigabe ist nicht durchgegangen. Bitte noch einmal „Freigeben und senden“.',
    dueMissing: 'Eine Zusage hat keine Frist. Ergänze sie über „Anpassen“.',
    approveFailed: 'Freigeben ging gerade nicht. Bitte noch einmal versuchen.',
    acceptedNote: (counterpart: string) =>
      `Freigegeben. Die Zusagen stehen in der Mitte und zählen, sobald ${counterpart} bestätigt.`,
    sent: 'Gesendet',
    sentReply: (name: string) => `Antwort an ${name}`,
    sentReplyDetail: (to: string) => `${to} · in deinem Namen, Antworten an dich`,
    sentLink: (name: string) => `Link an ${name}`,
    sentLinkDetail: (count: number) =>
      `${count === 1 ? 'eine Zusage' : `${countDe(count).toLowerCase()} Zusagen`} zum Bestätigen · gilt 14 Tage`,
    noAddress: (name: string) => `Kein Link an ${name}`,
    noAddressDetail: 'Für diese Person ist keine Adresse bekannt.',
    linkConfirmed: (date: string) => `bestätigt am ${date}`,
    linkDeclined: (reason: string) => `Etwas stimmt nicht: ${reason}`,
    linkDeclinedHandled: (reason: string) => `Etwas stimmt nicht: ${reason} · geklärt`,
    linkExpired: 'abgelaufen, nicht genutzt',
    settle: 'Geklärt',
    settled: 'Als geklärt markiert.',
    stepConfirmedDetail: 'alle Zusagen sind von beiden Seiten bestätigt',
    adjust: 'Anpassen',
    discard: 'Verwerfen',
    save: 'Speichern',
    cancel: 'Abbrechen',
    owner: 'Person',
    due: 'Frist',
    replyLabel: 'Antwort',
    reason: 'Warum verwerfen?',
    discardYes: 'Ja, verwerfen',
    saved: 'Gespeichert.',
    discarded: (reason: string) => `Verworfen: ${reason}`,
    accepted: 'Freigegeben.',
    readOnly: 'Ansehen ja, anpassen nur mit dem Recht für Zusagen in dieser Beziehung.',
    next: 'So geht es weiter',
    stepAssigned: 'Mail zugeordnet',
    stepAssignedDetail: (time: string, counterpart: string) => `${time} · Postfach, ${counterpart}`,
    stepApprove: 'Du gibst frei',
    stepApproveDetail: (owner: string | null) =>
      owner ? `die Zusage von ${owner} braucht dich` : 'Antwort und Zusagen gehen erst danach raus',
    stepApprovedDetail: 'Antwort und Links sind raus',
    stepConfirm: (counterpart: string) => `${counterpart} bestätigt`,
    stepConfirmDetail: (names: string) =>
      `${names} ${names.includes(' und ') ? 'bekommen' : 'bekommt'} einen Link`,
    stepConfirmSentDetail: (names: string) =>
      `${names} ${names.includes(' und ') ? 'haben' : 'hat'} den Link, 14 Tage gültig`,
    stepCount: 'Quote zählt',
    stepCountDetail: 'erst bestätigte Zusagen gehen in den Spiegel',
    today: 'Was sich in Heute ändert',
    todayOverdue: (title: string) => `„${title}“ hat wieder eine Frist.`,
    todayOverdueDetail: (due: string) =>
      `Bis ${due}; verstreicht sie, meldet Reziproq sich erneut.`,
    todayNone: 'Die Zusagen stehen nach der Bestätigung in der Akte und zählen in der Quote.',
    guardrail: 'Leitplanke',
    guardrailChip: 'immer',
    guardrailText: (owner: string | null, accepted: boolean) =>
      owner
        ? accepted
          ? `Eine Zusage eurer Seite gibt nur ein Mensch. Sie steht jetzt in Heute von ${owner}.`
          : `Eine Zusage eurer Seite gibt nur ein Mensch. ${owner} bekommt sie nach der Freigabe als Aufgabe in Heute.`
        : 'Eine Zusage eurer Seite gibt nur ein Mensch; Reziproq sendet nichts ohne deine Freigabe.',
  },
  en: {
    back: 'Today',
    loading: 'Loading the draft',
    failed: 'The draft could not be loaded.',
    missing: 'This draft does not exist or is not yours to see.',
    retry: 'Try again',
    title: (name: string) => `Approve the commitments from ${name}'s mail`,
    where: (counterpart: string, time: string) => `${counterpart} · mail since ${time}`,
    heading: (time: string) => `Draft by Reziproq · ${time}`,
    sources: 'Sources',
    sourceMail: 'Mail',
    sourceCommitments: 'Commitments',
    context: (counterpart: string, byReziproq: boolean) =>
      `${counterpart} · Inbox · ${byReziproq ? 'assigned by Reziproq' : 'assigned by hand'}`,
    task: (count: number, name: string) =>
      `Record ${countEn(count).toLowerCase()} ${count === 1 ? 'commitment' : 'commitments'} from ${name}'s mail and reply`,
    mailTitle: (name: string, time: string) => `Mail from ${name}, ${time} · summarised`,
    mailOnly: 'only you',
    noSummary: 'No summary; the text is in the history of the file.',
    middle: 'What goes into the middle',
    commitmentTitle: (title: string, due: string | null) => (due ? `${title} by ${due}` : title),
    ownSide: 'your side',
    replaces: (date: string, overdue: boolean) =>
      overdue ? `replaces the overdue commitment of ${date}` : `instead of ${date}`,
    fresh: 'new commitment, only valid with your approval',
    freshApproved: 'new commitment, approved',
    reply: (organization: string) => `Reply in the tone of ${organization}`,
    shorter: 'Shorter',
    formal: 'More formal',
    english: 'In English',
    approve: 'Approve and send',
    mandate: {
      blocked: 'Reply not prepared',
      checked: 'Checked against the mandate',
      never: 'only for you',
      outside: 'outside',
      inside: 'within',
      title: (name: string) => `Clarify the mail from ${name}: outside the mandate`,
      task: (name: string) => `Reply to ${name} not prepared`,
      step: 'You clarify the terms',
      stepDetail: (lead: string | null) =>
        lead ? `only ${lead} accepts outside the mandate` : 'confirm the mandate first',
      missing: (name: string) =>
        `No confirmed mandate applies to ${name} yet. Without a mandate Reziproq drafts no reply for a focus supplier.`,
      link: (name: string) => `Mandate for ${name}`,
      linkDetail: (version: number | null) =>
        version
          ? `Version ${version} · goals and limits`
          : 'confirm it, then Reziproq checks against it',
      lead: (lead: string) => `Only ${lead} accepts outside the mandate.`,
      quote: (quote: string) => `“${quote}”`,
    },
    approveHint: (to: string) =>
      `The reply goes to ${to} in your name; answers come to you. The supplier then gets the links to confirm.`,
    approved: 'Approved and sent.',
    tokenFailed: 'The approval did not go through. Please choose “Approve and send” again.',
    dueMissing: 'A commitment has no due date. Add it via “Adjust”.',
    approveFailed: 'Approving did not work just now. Please try again.',
    acceptedNote: (counterpart: string) =>
      `Approved. The commitments are in the middle and count once ${counterpart} confirms.`,
    sent: 'Sent',
    sentReply: (name: string) => `Reply to ${name}`,
    sentReplyDetail: (to: string) => `${to} · in your name, answers to you`,
    sentLink: (name: string) => `Link to ${name}`,
    sentLinkDetail: (count: number) =>
      `${count === 1 ? 'one commitment' : `${countEn(count).toLowerCase()} commitments`} to confirm · valid for 14 days`,
    noAddress: (name: string) => `No link to ${name}`,
    noAddressDetail: 'No address is known for this person.',
    linkConfirmed: (date: string) => `confirmed on ${date}`,
    linkDeclined: (reason: string) => `Something is not right: ${reason}`,
    linkDeclinedHandled: (reason: string) => `Something is not right: ${reason} · cleared up`,
    linkExpired: 'expired, not used',
    settle: 'Cleared up',
    settled: 'Marked as cleared up.',
    stepConfirmedDetail: 'all commitments are confirmed by both sides',
    adjust: 'Adjust',
    discard: 'Discard',
    save: 'Save',
    cancel: 'Cancel',
    owner: 'Person',
    due: 'Due',
    replyLabel: 'Reply',
    reason: 'Why discard?',
    discardYes: 'Yes, discard',
    saved: 'Saved.',
    discarded: (reason: string) => `Discarded: ${reason}`,
    accepted: 'Approved.',
    readOnly: 'You can view this; adjusting needs the right for commitments in this relationship.',
    next: 'What happens next',
    stepAssigned: 'Mail assigned',
    stepAssignedDetail: (time: string, counterpart: string) => `${time} · inbox, ${counterpart}`,
    stepApprove: 'You approve',
    stepApproveDetail: (owner: string | null) =>
      owner ? `${owner}'s commitment needs you` : 'reply and commitments only go out afterwards',
    stepApprovedDetail: 'reply and links are out',
    stepConfirm: (counterpart: string) => `${counterpart} confirms`,
    stepConfirmDetail: (names: string) =>
      `${names} ${names.includes(' and ') ? 'get' : 'gets'} a link`,
    stepConfirmSentDetail: (names: string) =>
      `${names} ${names.includes(' and ') ? 'have' : 'has'} the link, valid for 14 days`,
    stepCount: 'Quota counts',
    stepCountDetail: 'only confirmed commitments go into the mirror',
    today: 'What changes in Today',
    todayOverdue: (title: string) => `“${title}” has a due date again.`,
    todayOverdueDetail: (due: string) => `By ${due}; if it passes, Reziproq will remind you again.`,
    todayNone: 'After confirmation the commitments are in the file and count in the quota.',
    guardrail: 'Guardrail',
    guardrailChip: 'always',
    guardrailText: (owner: string | null, accepted: boolean) =>
      owner
        ? accepted
          ? `Only a person gives a commitment for your side. It is now in ${owner}'s Today.`
          : `Only a person gives a commitment for your side. ${owner} gets it as a task in Today after approval.`
        : 'Only a person gives a commitment for your side; Reziproq sends nothing without your approval.',
  },
});
