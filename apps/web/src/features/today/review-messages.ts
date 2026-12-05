import { defineMessages } from '@/lib/i18n';

// HE-01 Kurz prüfen (K1-e.2, Vorlagen K1-Kurz-Pruefen und K1-Kurz-Pruefen-Mobil)

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');

const kindsDe: Record<string, string> = {
  self_assessment: 'Selbstauskunft',
  routine_receipt: 'Routineantwort · Empfang',
  routine_meeting: 'Routineantwort · Termin',
  brief_situation: 'Briefing · Lage',
  brief_goals: 'Briefing · Ziele',
  brief_internal_questions: 'Briefing · Interne Fragen',
  brief_supplier_questions: 'Briefing · Fragen an den Lieferanten',
  brief_expected_questions: 'Briefing · Erwartete Fragen',
  brief_risks: 'Briefing · Risiken',
  brief_open_points: 'Briefing · Offene Punkte',
  capture_action: 'Ergebnis · Aufgabe',
  capture_decision: 'Ergebnis · Entscheidung',
  capture_question: 'Ergebnis · Offene Frage',
  capture_goal_check: 'Ergebnis · Stand der Ziele',
  capture_commitment: 'Ergebnis · Zusage des Lieferanten',
  pre_read: 'Vorab-Info',
  plan_summary: 'Lieferantenplan · Zusammenfassung',
  feedback_themes: 'Feedback · Themen',
  feedback_wave: 'Feedback · Welle vorbereitet',
  rules_share: 'Spielregeln · Änderungen teilen',
  deviation_explanation: 'Bewertung · Erklärung der Abweichung',
  agent_result: 'Eigener Agent · Ergebnis',
  qbr_topics: 'QBR-Vorbereitung · Themen',
  qbr_risks: 'QBR-Vorbereitung · Risiken',
  qbr_open_points: 'QBR-Vorbereitung · Offene Punkte',
  inbound: 'Postfach · Termin zuordnen',
  inbound_mail: 'Postfach · Mail zuordnen',
};
const kindsEn: Record<string, string> = {
  self_assessment: 'Self-assessment',
  routine_receipt: 'Routine reply · receipt',
  routine_meeting: 'Routine reply · meeting',
  brief_situation: 'Briefing · Situation',
  brief_goals: 'Briefing · Goals',
  brief_internal_questions: 'Briefing · Internal questions',
  brief_supplier_questions: 'Briefing · Questions for the supplier',
  brief_expected_questions: 'Briefing · Expected questions',
  brief_risks: 'Briefing · Risks',
  brief_open_points: 'Briefing · Open points',
  capture_action: 'Outcome · Task',
  capture_decision: 'Outcome · Decision',
  capture_question: 'Outcome · Open question',
  capture_goal_check: 'Outcome · Goal status',
  capture_commitment: 'Outcome · Supplier commitment',
  pre_read: 'Pre-read',
  plan_summary: 'Supplier plan · Summary',
  feedback_themes: 'Feedback · Themes',
  feedback_wave: 'Feedback · Wave prepared',
  rules_share: 'Rules · Share changes',
  deviation_explanation: 'Rating · Deviation explanation',
  agent_result: 'Custom agent · Result',
  qbr_topics: 'QBR preparation · Topics',
  qbr_risks: 'QBR preparation · Risks',
  qbr_open_points: 'QBR preparation · Open points',
  inbound: 'Inbox · Assign meeting',
  inbound_mail: 'Inbox · Assign mail',
};

export const reviewMessages = defineMessages({
  de: {
    title: 'Kurz prüfen',
    back: 'Heute',
    where: (count: number, minutes: number) =>
      join(
        `${count} ${plural(count, 'Entwurf', 'Entwürfe')} von Reziproq`,
        `ca. ${minutes} ${plural(minutes, 'Minute', 'Minuten')}`,
        'ein Klick je Entwurf',
      ),
    loading: 'Die Entwürfe werden geladen …',
    failed: 'Kurz prüfen konnte nicht geladen werden.',
    retry: 'Erneut versuchen',
    counter: (index: number, total: number) => `Entwurf ${index} von ${total}`,
    finished: 'Fertig',
    progress: 'Fortschritt',
    heading: (when: string) => `Entwurf von Reziproq · ${when}`,
    today: (time: string) => `heute ${time}`,
    yesterday: (time: string) => `gestern ${time}`,
    kinds: kindsDe,
    sources: 'Quellen',
    accept: 'Übernehmen',
    adjust: 'Anpassen',
    adjustAtPlace: 'Am Ort anpassen',
    // K2-e.4c (E-K2-28): Runde als Entwurf anlegen und im bisherigen Ablauf anpassen
    adjustRound: 'Im Ablauf anpassen',
    discard: 'Verwerfen',
    later: 'Später',
    keys: 'Enter übernimmt · V verwirft',
    swipe: 'Nach rechts wischen übernimmt, nach links verwirft',
    // K2-e.1: Bei der Bewertung gibt es kein Verwerfen
    keysAccept: 'Enter übernimmt',
    swipeAccept: 'Nach rechts wischen übernimmt',
    // K5-e.5: Was an den Kunden geht, sendet nur der Knopf
    keysSend: 'Senden nur mit dem Knopf · V verwirft',
    swipeSend: 'Senden nur mit dem Knopf; nach links wischen verwirft',
    reasonLabel: 'Warum passt der Entwurf nicht?',
    reasonHint: 'Mindestens drei Zeichen. Reziproq merkt sich, was nicht passt.',
    discardNow: 'Verwerfen',
    cancel: 'Abbrechen',
    textLabel: 'Text anpassen',
    titleLabel: 'Titel anpassen',
    acceptAdjusted: 'Angepasst übernehmen',
    failedDecision: 'Das hat nicht geklappt. Bitte noch einmal versuchen.',
    needsChoice: 'Bitte wähle, wohin der Termin gehört.',
    assignLabel: 'Zuordnen zu',
    assignChoose: 'Bitte wählen',
    assignEvent: 'Als Ereignis ohne Lieferant',
    assignSubmit: 'Zuordnen',
    fileLabel: 'Ablegen bei',
    fileSubmit: 'Ablegen',
    inbound: {
      when: (date: string) => `Termin am ${date}`,
      mailFrom: (from: string) => `Mail von ${from}`,
      mailSuggestion: (names: string) => `Vorschlag: ablegen bei ${names}`,
      suggestion: (names: string, type: string) => `Vorschlag: ${names}, ${type}`,
      event: 'Vorschlag: als Ereignis ohne Lieferant speichern',
      none: 'Kein Vorschlag: Reziproq hat keinen passenden Lieferanten gefunden.',
      reason: (reason: string) => `Begründung: ${reason}`,
    },
    done: (accepted: number, total: number) =>
      `Alles geprüft. ${accepted} von ${total} übernommen.`,
    doneText:
      'Übernommenes steht jetzt an seinem Ort. Der Lieferant sieht nur, was in geteilte Bereiche gehört.',
    backToToday: 'Zurück zu Heute',
    empty: 'Nichts zu prüfen. Reziproq legt neue Entwürfe hier ab.',
    effects: {
      label: 'Was übernehmen bewirkt',
      accept: 'Der Entwurf wird zu deinem Eintrag. Die Zeile „Entwurf von Reziproq“ entfällt.',
      adjust: 'Du änderst den Text, dann gilt er als übernommen.',
      discard: 'Mit Grund. Reziproq merkt sich, was nicht passt.',
      // K2-e.4c (E-K2-28): Vorschlag einer Bewertungsrunde
      roundAccept: 'Die Runde startet; jede bewertende Person bekommt eine Einladung.',
      roundAdjust:
        'Die Runde entsteht als Entwurf; Lieferanten, Bewertende und Frist änderst du im Ablauf.',
      // K2-f.2 (E-K2-35, E-K2-41): vorbereitete Feedback-Welle
      waveAccept:
        'Die Welle liegt bereit. Die Einladungen gehen erst hinaus, wenn du sie auf der Feedback-Seite freigibst.',
      waveAdjust:
        'Art, Frist und Personen änderst du im bisherigen Ablauf; Starten dort gibt frei.',
    },
    // BZ-01 (K2-e.1): vorausgefüllte Bewertung, Vorlage K2-Bewertung
    rating: {
      context: (round: string, open: number) =>
        open <= 1
          ? `${round} · deine letzte offene Bewertung`
          : `${round} · noch ${open} offene Bewertungen`,
      supplier: (parts: string[]) => join(...parts, 'nur eure Einschätzung'),
      criteria: 'Kriterien, Skala 1 bis 5',
      criterion: (label: string, value: number) => `${label} · ${value}`,
      of: (value: number) => `${value} von 5`,
      rationale: (needed: boolean): string =>
        needed
          ? 'Bei 1 oder 5 verlangt die Runde eine Begründung. Sie steht beim Wert.'
          : 'Bei 1 oder 5 verlangt die Runde eine Begründung. Hier ist keine nötig.',
      reasonLabel: 'Warum weichst du ab?',
      reasonHint:
        'Der Grund liegt bei der Konsolidierung vor. Bei 1 oder 5 ist er zugleich die Begründung.',
      acceptAdjusted: 'Angepasst übernehmen',
      reasonMissing: 'Ohne Grund geht eine Abweichung nicht. Schreib kurz, warum.',
      whyLabel: 'Warum nicht leer?',
      whyTitle: 'Die Daten sagen meist dasselbe wie du.',
      whyText: (total: number, unchanged: number) =>
        total === 0
          ? 'Reziproq füllt vor, die Bewertung bleibt deine. Weichst du ab, fragt Reziproq nach dem Grund, damit er bei der Konsolidierung vorliegt.'
          : `Von deinen ${total} vorausgefüllten ${plural(total, 'Bewertung', 'Bewertungen')} in dieser Runde hast du ${unchanged} unverändert übernommen.`,
      mineLabel: 'Deine Bewertungen in der Runde',
      submitted: (date: string, changed: string[]) =>
        join(`abgegeben ${date}`, changed.length > 0 ? `${changed.join(', ')} geändert` : null),
      now: 'jetzt',
      states: { done: 'fertig', draft: 'Entwurf', open: 'offen' },
      privateTitle: 'Nur für euch',
      privateChip: 'privat',
      privateText: (name: string) => `${name} sieht die Bewertung nie.`,
    },
    never: {
      title: 'Nie aus Kurz prüfen',
      // K5-f.3 (E-K5-27): Routineantworten gehen aus Kurz prüfen hinaus, nur mit dem Knopf
      text: 'Zusagen im Namen deiner Seite, Freigaben, Wertbestätigungen und alles, was dein Haus gegenüber dem Lieferanten bindet. Sie kommen als Fokus-Thema.',
    },
    // K5-e.5 (LA-01 KN-50, T5-LA4): Selbstauskunft beim Lieferanten; gesendet wird nur durch den
    // Menschen, dem der Entwurf gehört
    selfAssessment: {
      send: (customer: string) => `An ${customer} senden`,
      summary: (answered: number, total: number) =>
        `${answered} von ${total} Fragen aus euren Unterlagen vorausgefüllt, je mit Fundstelle.`,
      requested: (name: string, due: string | null) =>
        due ? `Erbeten von ${name}, bis ${due}` : `Erbeten von ${name}`,
      openLabel: (count: number) =>
        `${count} ${plural(count, 'Frage', 'Fragen')} offen: bleiben leer, bis du sie beantwortest`,
      open: 'offen',
      section: (section: string, answered: number, total: number) =>
        `${section} · ${answered} von ${total}`,
      source: (source: string) => `Quelle: ${source}`,
      documents: (count: number) => `Eure Unterlagen (${count}), Fundstelle je Antwort`,
      effectSend: (customer: string) =>
        `${customer} bekommt die Antworten in eurer gemeinsamen Akte; offene Fragen bleiben leer.`,
      effectDiscard: 'Mit Grund. An den Kunden geht nichts.',
    },
    supplierDoneText:
      'Gesendetes sieht der Kunde in eurer gemeinsamen Akte. Alles andere bleibt bei euch.',
    // K5-f.3 (AU-01, E-K5-27): Routineantwort an das Gegenüber, nur mit dem Knopf
    routine: {
      send: (recipient: string) => `An ${recipient} senden`,
      sendAdjusted: 'Angepasst senden',
      to: (recipient: string, subject: string) => `An ${recipient} · ${subject}`,
      effectSend: (recipient: string) =>
        `Die Antwort geht sofort an ${recipient}, mit der Zeile „vorbereitet mit Reziproq“.`,
    },
    supplierNever: {
      title: 'Nie aus Kurz prüfen',
      text: 'Zusagen, Preise und Freigaben gibt immer ein Mensch. An den Kunden geht nur, was du hier selbst sendest; Untergrenze, Marge und Herleitung bleiben bei euch.',
    },
    // K8-c.3 (SZ-01 Weitergabe, Vorlage K8-Weitergabe): Entwürfe aus einer Entscheidung über Anteile
    cascade: {
      where: (title: string, by: string, mine: number, total: number, minutes: number) =>
        join(
          `Aus der Entscheidung „${title}“ von ${by}`,
          `${mine} von ${total} Entwürfen ${mine === 1 ? 'ist' : 'sind'} für dich`,
          `ca. ${minutes} ${plural(minutes, 'Minute', 'Minuten')}`,
        ),
      from: (option: string) => `aus Entscheidung ${option}`,
      kinds: {
        mandat: 'Mandat',
        plan: 'Lieferantenplan',
        jbp: 'JBP-Thema',
        anfrage: 'Anfrage',
        strategie: 'Strategie',
      },
      accept: {
        mandat:
          'Legt den Vorschlag für das Mandat an. Er gilt erst, wenn du ihn in der Mappe des Mandats bestätigst.',
        plan: 'Legt die Aufgabe in der Akte an, bei dir, fällig in einer Woche.',
        jbp: 'Legt die Aufgabe in der Akte an, bei dir, fällig in einer Woche.',
        anfrage: 'Legt die Aufgabe in der Akte an, bei dir, fällig in einer Woche.',
        strategie:
          'Legt den Entwurf der nächsten Version an. Die geltende Version bleibt, bis die neue freigegeben ist.',
      },
      adjust: 'Du änderst, was der Entwurf vorschlägt; dann gilt er als übernommen.',
      all: (count: number) => `Alle Entwürfe aus der Entscheidung · ${count}`,
      you: (current: boolean): string => (current ? 'du · jetzt' : 'du · danach'),
      position: (index: number, total: number) => `${index} von ${total}`,
      states: { offen: 'offen', uebernommen: 'übernommen', verworfen: 'verworfen' },
      // E-K8-16 (wie E-K6-3): Erinnerung nach einer Woche, Hinweis an den Lead nach 10 Tagen
      until: (lead: string | null) =>
        `Bleibt ein Entwurf 5 Arbeitstage liegen, erinnert Reziproq; nach 10 Tagen erfährt es ${lead ?? 'der Lead'}. Bis dahin gilt, was heute gilt.`,
      sees: (supplier: string) => `Was ${supplier} sieht`,
      seesNone: 'Was Lieferanten sehen',
      seesText:
        'Nichts davon. Ein JBP-Thema erscheint erst in der gemeinsamen Akte, wenn du es dort teilst.',
    },
  },
  en: {
    title: 'Quick review',
    back: 'Today',
    where: (count: number, minutes: number) =>
      join(
        `${count} ${plural(count, 'draft', 'drafts')} by Reziproq`,
        `about ${minutes} ${plural(minutes, 'minute', 'minutes')}`,
        'one click per draft',
      ),
    loading: 'Loading drafts …',
    failed: 'Quick review could not be loaded.',
    retry: 'Try again',
    counter: (index: number, total: number) => `Draft ${index} of ${total}`,
    finished: 'Done',
    progress: 'Progress',
    heading: (when: string) => `Draft by Reziproq · ${when}`,
    today: (time: string) => `today ${time}`,
    yesterday: (time: string) => `yesterday ${time}`,
    kinds: kindsEn,
    sources: 'Sources',
    accept: 'Accept',
    adjust: 'Adjust',
    adjustAtPlace: 'Adjust in place',
    adjustRound: 'Adjust in the wizard',
    discard: 'Discard',
    later: 'Later',
    keys: 'Enter accepts · V discards',
    swipe: 'Swipe right to accept, left to discard',
    keysAccept: 'Enter accepts',
    swipeAccept: 'Swipe right to accept',
    keysSend: 'Send only with the button · V discards',
    swipeSend: 'Send only with the button; swipe left to discard',
    reasonLabel: 'Why does the draft not fit?',
    reasonHint: 'At least three characters. Reziproq remembers what does not fit.',
    discardNow: 'Discard',
    cancel: 'Cancel',
    textLabel: 'Adjust text',
    titleLabel: 'Adjust title',
    acceptAdjusted: 'Accept adjusted',
    failedDecision: 'That did not work. Please try again.',
    needsChoice: 'Please choose where the meeting belongs.',
    assignLabel: 'Assign to',
    assignChoose: 'Please choose',
    assignEvent: 'As an event without supplier',
    assignSubmit: 'Assign',
    fileLabel: 'File with',
    fileSubmit: 'File',
    inbound: {
      when: (date: string) => `Meeting on ${date}`,
      mailFrom: (from: string) => `Mail from ${from}`,
      mailSuggestion: (names: string) => `Suggestion: file with ${names}`,
      suggestion: (names: string, type: string) => `Suggestion: ${names}, ${type}`,
      event: 'Suggestion: save as an event without supplier',
      none: 'No suggestion: Reziproq found no matching supplier.',
      reason: (reason: string) => `Reason: ${reason}`,
    },
    done: (accepted: number, total: number) => `All reviewed. ${accepted} of ${total} accepted.`,
    doneText:
      'What you accepted is now in its place. The supplier only sees what belongs in shared areas.',
    backToToday: 'Back to today',
    empty: 'Nothing to review. Reziproq puts new drafts here.',
    effects: {
      label: 'What accepting does',
      accept: 'The draft becomes your entry. The line “Draft by Reziproq” disappears.',
      adjust: 'You change the text; then it counts as accepted.',
      discard: 'With a reason. Reziproq remembers what does not fit.',
      roundAccept: 'The round starts; every rater gets an invitation.',
      roundAdjust:
        'The round is created as a draft; change suppliers, raters and due date in the wizard.',
      waveAccept:
        'The wave is ready. The invitations go out only when you release it on the feedback page.',
      waveAdjust: 'Change type, deadline and people in the wizard; starting there releases it.',
    },
    rating: {
      context: (round: string, open: number) =>
        open <= 1 ? `${round} · your last open rating` : `${round} · ${open} open ratings left`,
      supplier: (parts: string[]) => join(...parts, 'only your assessment'),
      criteria: 'Criteria, scale 1 to 5',
      criterion: (label: string, value: number) => `${label} · ${value}`,
      of: (value: number) => `${value} of 5`,
      rationale: (needed: boolean) =>
        needed
          ? 'At 1 or 5 the round asks for a reason. It is shown with the value.'
          : 'At 1 or 5 the round asks for a reason. None is needed here.',
      reasonLabel: 'Why do you deviate?',
      reasonHint:
        'The reason is available for the consolidation. At 1 or 5 it is also the rationale.',
      acceptAdjusted: 'Accept as adjusted',
      reasonMissing: 'A deviation needs a reason. Briefly say why.',
      whyLabel: 'Why not empty?',
      whyTitle: 'The data usually says what you would say.',
      whyText: (total: number, unchanged: number) =>
        total === 0
          ? 'Reziproq prefills, the rating stays yours. If you deviate, Reziproq asks for the reason so it is there for the consolidation.'
          : `Of your ${total} prefilled ${plural(total, 'rating', 'ratings')} in this round you accepted ${unchanged} unchanged.`,
      mineLabel: 'Your ratings in the round',
      submitted: (date: string, changed: string[]) =>
        join(`submitted ${date}`, changed.length > 0 ? `${changed.join(', ')} changed` : null),
      now: 'now',
      states: { done: 'done', draft: 'draft', open: 'open' },
      privateTitle: 'Only for you',
      privateChip: 'private',
      privateText: (name: string) => `${name} never sees the rating.`,
    },
    never: {
      title: 'Never in quick review',
      text: 'Commitments on behalf of your side, approvals, value confirmations and anything that binds your organisation towards the supplier. They come as a focus topic.',
    },
    selfAssessment: {
      send: (customer: string) => `Send to ${customer}`,
      summary: (answered: number, total: number) =>
        `${answered} of ${total} questions prefilled from your documents, each with its source.`,
      requested: (name: string, due: string | null) =>
        due ? `Requested by ${name}, due ${due}` : `Requested by ${name}`,
      openLabel: (count: number) =>
        `${count} ${plural(count, 'question', 'questions')} open: they stay empty until you answer them`,
      open: 'open',
      section: (section: string, answered: number, total: number) =>
        `${section} · ${answered} of ${total}`,
      source: (source: string) => `Source: ${source}`,
      documents: (count: number) => `Your documents (${count}), source per answer`,
      effectSend: (customer: string) =>
        `${customer} receives the answers in your shared file; open questions stay empty.`,
      effectDiscard: 'With a reason. Nothing goes to the customer.',
    },
    supplierDoneText:
      'The customer sees what you sent in your shared file. Everything else stays with you.',
    routine: {
      send: (recipient: string) => `Send to ${recipient}`,
      sendAdjusted: 'Send adjusted',
      to: (recipient: string, subject: string) => `To ${recipient} · ${subject}`,
      effectSend: (recipient: string) =>
        `The reply goes to ${recipient} right away, with the line “prepared with Reziproq”.`,
    },
    supplierNever: {
      title: 'Never from quick review',
      text: 'Commitments, prices and approvals always come from a person. Only what you send here yourself goes to the customer; floor, margin and derivation stay with you.',
    },
    cascade: {
      where: (title: string, by: string, mine: number, total: number, minutes: number) =>
        join(
          `From the decision “${title}” by ${by}`,
          `${mine} of ${total} drafts ${mine === 1 ? 'is' : 'are'} for you`,
          `about ${minutes} ${plural(minutes, 'minute', 'minutes')}`,
        ),
      from: (option: string) => `from decision ${option}`,
      kinds: {
        mandat: 'Mandate',
        plan: 'Supplier plan',
        jbp: 'JBP topic',
        anfrage: 'Request',
        strategie: 'Strategy',
      },
      accept: {
        mandat:
          'Creates the mandate proposal. It applies only once you confirm it in the mandate folder.',
        plan: 'Creates the task in the file, assigned to you, due in one week.',
        jbp: 'Creates the task in the file, assigned to you, due in one week.',
        anfrage: 'Creates the task in the file, assigned to you, due in one week.',
        strategie:
          'Creates the draft of the next version. The current version applies until the new one is approved.',
      },
      adjust: 'You change what the draft proposes; then it counts as accepted.',
      all: (count: number) => `All drafts from the decision · ${count}`,
      you: (current: boolean) => (current ? 'you · now' : 'you · next'),
      position: (index: number, total: number) => `${index} of ${total}`,
      states: { offen: 'open', uebernommen: 'accepted', verworfen: 'discarded' },
      until: (lead: string | null) =>
        `If a draft sits for 5 working days, Reziproq reminds; after 10 days ${lead ?? 'the lead'} hears about it. Until then, what applies today still applies.`,
      sees: (supplier: string) => `What ${supplier} sees`,
      seesNone: 'What suppliers see',
      seesText: 'None of it. A JBP topic only appears in the shared file once you share it there.',
    },
  },
});
