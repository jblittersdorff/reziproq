import { defineMessages } from '@/lib/i18n';

// LP-01 (K5-b.3b): Texte von Heute beim Lieferanten (Vorlage L5-Heute).

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const supplierTodayMessages = defineMessages({
  de: {
    title: 'Heute',
    where: (date: string, greeting: string) => `${date} · ${greeting}`,
    kicker: (n: number, total: number, customer: string) =>
      total > 1
        ? `Als Nächstes · Fokus ${n} von ${total} · ${customer}`
        : `Als Nächstes · ${customer}`,
    confirm: {
      one: (title: string) => `Zusage „${title}“ bestätigen`,
      many: (n: number, customer: string) => `${n} Zusagen von ${customer} bestätigen`,
      text: (customer: string) =>
        `${customer} hat sie eingetragen. Mit eurer Bestätigung gelten sie für beide Seiten; bestätigen ist bindend.`,
      action: 'Bestätigen',
      look: 'Ansehen',
      done: (n: number) =>
        n === 1 ? 'Eine Zusage ist bestätigt.' : `${n} Zusagen sind bestätigt.`,
      changed: 'Inzwischen hat sich etwas geändert. Bitte noch einmal ansehen.',
      failed: 'Das Bestätigen hat nicht geklappt.',
      chip: 'Bestätigen',
    },
    plan: {
      title: (year: number | null, version: number) =>
        year
          ? `Gemeinsamer Plan ${year}, Version ${version} freigeben`
          : 'Gemeinsamen Plan freigeben',
      text: (customer: string) => `${customer} hat intern freigegeben, jetzt du.`,
      action: 'Plan freigeben',
      chip: 'Freigabe',
    },
    scorecard: {
      title: (year: number | null) =>
        year ? `Scorecard ${year} unterschreiben` : 'Scorecard unterschreiben',
      text: (customer: string) => `${customer} hat schon unterschrieben.`,
      action: 'Unterschreiben',
      chip: 'Unterschrift',
    },
    overdue: {
      title: (title: string) => `Zusage „${title}“ ist überfällig`,
      text: (date: string) => `Die Frist war am ${date}.`,
      action: 'Zusage öffnen',
      chip: 'überfällig',
    },
    feedback: {
      title: (customer: string) => `Feedback zu ${customer} geben`,
      text: (date: string | null) =>
        date
          ? `Der Fragebogen läuft bis ${date}; beide Seiten sehen das Ergebnis.`
          : 'Der Fragebogen ist offen.',
      action: 'Feedback geben',
      chip: 'Feedback geben',
    },
    meeting: {
      title: (title: string, date: string) => `${title} am ${date} vorbereiten`,
      text: 'Agenda, Beiträge und eure eigene Vorbereitung liegen im Termin.',
      action: 'Termin öffnen',
      chip: 'Termin',
    },
    summary: {
      heading: 'Zusammengefasst von Reziproq',
      label: 'Das Wichtigste',
      none: 'Heute braucht nichts dich.',
      some: (n: number) => `${n} ${plural(n, 'Thema braucht', 'Themen brauchen')} dich.`,
      sources: 'Akten deiner Kunden',
    },
    focus: (n: number) => `${plural(n, 'Weiteres Thema', 'Weitere Themen')} · ${n}`,
    // K5-e.5 (LA-01 KN-50, Vorlage L5-Heute): Entwürfe des Agenten und Erledigtes
    review: {
      label: (count: number, minutes: number) =>
        `Kurz prüfen · ${count} ${plural(count, 'Entwurf', 'Entwürfe')} · ca. ${minutes} Min.`,
      goThrough: 'Durchgehen',
      chip: 'Entwurf',
      selfAssessment: (customer: string, answered: number, total: number) =>
        `${customer} · ${answered} von ${total} Fragen aus euren Unterlagen vorausgefüllt`,
      phoneTitle: 'Kurz prüfen',
      phoneDetail: (count: number, minutes: number) =>
        `${count} ${plural(count, 'Entwurf', 'Entwürfe')} von Reziproq, ca. ${minutes} Min.`,
    },
    done: {
      title: (count: number) => `Erledigt im Hintergrund · ${count}`,
      some: (count: number) =>
        `${count} ${plural(count, 'Vorgang', 'Vorgänge')} seit gestern 18:00`,
      none: 'Seit gestern 18:00 hat Reziproq nichts für dich erledigt.',
    },
    week: {
      label: 'Diese Woche',
      empty: 'In den nächsten sieben Tagen steht nichts an.',
      meeting: (customer: string) => `${customer} · Termin`,
      own: (customer: string) => `${customer} · eure Frist`,
      theirs: (customer: string) => `${customer} · Frist des Kunden`,
    },
    customers: {
      label: (n: number) => `Deine Kunden · ${n}`,
      typeNone: 'Typ noch nicht geteilt',
      planWaiting: 'Plan wartet auf dich',
      footnote:
        'Jeder Kunde hat seine eigene Akte. Zwischen den Akten fließt nichts, auch nicht über deinen Agenten.',
    },
    states: { loading: 'Heute wird geladen', failed: 'Heute konnte nicht geladen werden.' },
  },
  en: {
    title: 'Today',
    where: (date: string, greeting: string) => `${date} · ${greeting}`,
    kicker: (n: number, total: number, customer: string) =>
      total > 1 ? `Next · focus ${n} of ${total} · ${customer}` : `Next · ${customer}`,
    confirm: {
      one: (title: string) => `Confirm commitment “${title}”`,
      many: (n: number, customer: string) => `Confirm ${n} commitments from ${customer}`,
      text: (customer: string) =>
        `${customer} entered them. With your confirmation they apply to both sides; confirming is binding.`,
      action: 'Confirm',
      look: 'View',
      done: (n: number) =>
        n === 1 ? 'One commitment is confirmed.' : `${n} commitments are confirmed.`,
      changed: 'Something has changed in the meantime. Please look again.',
      failed: 'Confirming did not work.',
      chip: 'Confirm',
    },
    plan: {
      title: (year: number | null, version: number) =>
        year ? `Approve joint plan ${year}, version ${version}` : 'Approve the joint plan',
      text: (customer: string) => `${customer} approved internally, now it is your turn.`,
      action: 'Approve plan',
      chip: 'Approval',
    },
    scorecard: {
      title: (year: number | null) => (year ? `Sign scorecard ${year}` : 'Sign the scorecard'),
      text: (customer: string) => `${customer} has already signed.`,
      action: 'Sign',
      chip: 'Signature',
    },
    overdue: {
      title: (title: string) => `Commitment “${title}” is overdue`,
      text: (date: string) => `It was due on ${date}.`,
      action: 'Open commitment',
      chip: 'overdue',
    },
    feedback: {
      title: (customer: string) => `Give feedback on ${customer}`,
      text: (date: string | null) =>
        date
          ? `The questionnaire runs until ${date}; both sides see the result.`
          : 'The questionnaire is open.',
      action: 'Give feedback',
      chip: 'Give feedback',
    },
    meeting: {
      title: (title: string, date: string) => `Prepare ${title} on ${date}`,
      text: 'Agenda, contributions and your own preparation are in the meeting.',
      action: 'Open meeting',
      chip: 'Meeting',
    },
    summary: {
      heading: 'Summarised by Reziproq',
      label: 'Key points',
      none: 'Nothing needs you today.',
      some: (n: number) => `${n} ${plural(n, 'topic needs', 'topics need')} you.`,
      sources: 'Files of your customers',
    },
    focus: (n: number) => `${plural(n, 'More topic', 'More topics')} · ${n}`,
    review: {
      label: (count: number, minutes: number) =>
        `Quick review · ${count} ${plural(count, 'draft', 'drafts')} · about ${minutes} min`,
      goThrough: 'Go through',
      chip: 'Draft',
      selfAssessment: (customer: string, answered: number, total: number) =>
        `${customer} · ${answered} of ${total} questions prefilled from your documents`,
      phoneTitle: 'Quick review',
      phoneDetail: (count: number, minutes: number) =>
        `${count} ${plural(count, 'draft', 'drafts')} by Reziproq, about ${minutes} min`,
    },
    done: {
      title: (count: number) => `Done in the background · ${count}`,
      some: (count: number) =>
        `${count} ${plural(count, 'action', 'actions')} since 6 pm yesterday`,
      none: 'Reziproq has not completed anything for you since 6 pm yesterday.',
    },
    week: {
      label: 'This week',
      empty: 'Nothing is due in the next seven days.',
      meeting: (customer: string) => `${customer} · meeting`,
      own: (customer: string) => `${customer} · your deadline`,
      theirs: (customer: string) => `${customer} · customer deadline`,
    },
    customers: {
      label: (n: number) => `Your customers · ${n}`,
      typeNone: 'type not shared yet',
      planWaiting: 'plan waits for you',
      footnote:
        'Every customer has their own file. Nothing flows between files, not even through your agent.',
    },
    states: { loading: 'Loading today', failed: 'Today could not be loaded.' },
  },
});
