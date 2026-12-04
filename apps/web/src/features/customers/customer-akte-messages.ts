import { defineMessages } from '@/lib/i18n';

// LP-01 (K5-b.2): Texte der Akte beim Lieferanten (Vorlagen L5-Akte und L5-Akte-Privat). Die
// Einträge in Von <Kunde> nutzen die neutralen Texte aus akte-counterpart-messages.ts.

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const meetingTypesDe: Record<string, string> = {
  jbp: 'JBP',
  quarterly_review: 'QBR',
  strategy_dialogue: 'Strategiedialog',
  negotiation: 'Verhandlung',
  site_visit: 'Besuch',
  escalation: 'Eskalation',
};
const meetingTypesEn: Record<string, string> = {
  jbp: 'JBP',
  quarterly_review: 'QBR',
  strategy_dialogue: 'strategy dialogue',
  negotiation: 'negotiation',
  site_visit: 'visit',
  escalation: 'escalation',
};

export const customerAkteMessages = defineMessages({
  de: {
    back: 'Kunden',
    meta: {
      customer: 'euer Kunde',
      type: (name: string, date: string) => `Typ ${name}, geteilt am ${date}`,
      contact: (name: string) => `Ansprechpartner ${name}`,
      next: (type: string, date: string) => `${meetingTypesDe[type] ?? 'Termin'} am ${date}`,
      last: (type: string, date: string) =>
        `${meetingTypesDe[type] ?? 'Termin'} am ${date} erledigt`,
    },
    views: {
      label: 'Sicht auf die Beziehung',
      shared: 'Gemeinsam',
      private: 'Nur für dich',
      privateShort: 'Für dich',
      counterpart: (name: string) => `Von ${name}`,
    },
    actions: { label: 'Aktionen', meetings: 'Termine', deal: 'Deal vorschlagen' },
    states: {
      loading: 'Akte wird geladen',
      failed: 'Die Akte konnte nicht geladen werden.',
      notFoundTitle: 'Diesen Kunden gibt es hier nicht',
      notFoundText: 'Die Akte gehört zu einem anderen Kunden oder die Beziehung ist beendet.',
    },
    next: {
      kicker: 'Als Nächstes',
      planKicker: (name: string) => `Als Nächstes · ${name} hat intern freigegeben`,
      plan: (year: number | null, version: number) =>
        year
          ? `Gemeinsamer Plan ${year}, Version ${version} freigeben`
          : 'Gemeinsamen Plan freigeben',
      planText: 'Mit deiner Freigabe gilt der Plan für beide Seiten und wird eingefroren.',
      planAction: 'Plan freigeben',
      scorecard: (year: number | null) =>
        year ? `Scorecard ${year} unterschreiben` : 'Scorecard unterschreiben',
      scorecardText: (name: string) => `${name} hat schon unterschrieben.`,
      scorecardAction: 'Unterschreiben',
      meeting: (title: string, date: string) => `${title} am ${date} vorbereiten`,
      meetingText: 'Agenda, Beiträge und eure eigene Vorbereitung liegen im Termin.',
      meetingAction: 'Termin öffnen',
    },
    summary: {
      label: 'Das Wichtigste',
      heading: 'Zusammengefasst von Reziproq',
      quota: (name: string, theirKept: number, theirDue: number, ownKept: number, ownDue: number) =>
        `${name} hält ${theirKept} von ${theirDue} ${plural(theirDue, 'Zusage', 'Zusagen')}, ihr ${ownKept} von ${ownDue}.`,
      none: (year: number) => `${year} ist noch keine Zusage fällig.`,
      ownOverdue: (n: number) =>
        n === 1 ? 'Eine eurer Zusagen ist überfällig.' : `${n} eurer Zusagen sind überfällig.`,
      awaitingOwn: (n: number) =>
        n === 1
          ? 'Eine Zusage wartet auf eure Bestätigung.'
          : `${n} Zusagen warten auf eure Bestätigung.`,
      sources: { commitments: 'Zusagen', scorecard: 'Scorecard' },
    },
    mirror: {
      label: (year: number, own: string, name: string, theirs: string) =>
        `Gehaltene Zusagen ${year}: ihr ${own}, ${name} ${theirs}`,
      own: (kept: number, due: number) => `ihr · ${kept} von ${due}`,
      counterpart: (name: string, kept: number, due: number) => `${name} · ${kept} von ${due}`,
      caption: (name: string) => `links ihr, rechts ${name} · ${name} sieht dieselben Zahlen`,
      none: 'keine fällig',
    },
    open: {
      label: (name: string) => `Offen mit ${name}`,
      plan: (year: number | null, version: number) =>
        year
          ? `Gemeinsamer Plan ${year}, Version ${version}`
          : `Gemeinsamer Plan, Version ${version}`,
      planWaiting: (sponsor: string | null) =>
        sponsor
          ? `${sponsor} hat freigegeben · deine Freigabe fehlt`
          : 'intern freigegeben · eure Freigabe fehlt',
      planChip: 'Freigabe',
      scorecard: (year: number | null) => (year ? `Scorecard ${year}` : 'Scorecard'),
      scorecardWaiting: (name: string) => `${name} hat unterschrieben · eure Unterschrift fehlt`,
      scorecardChip: 'Unterschrift',
      deal: (title: string) => `Deal: ${title}`,
      dealStatus: {
        vorgeschlagen: 'wartet auf den Kunden',
        beantwortet: 'Antwort liegt vor',
        wartet_auf_zweite_person: 'zweite Person fehlt',
      } as Record<string, string>,
      dealChip: 'Deal',
    },
    commitments: {
      label: (n: number) => `Zusagen · ${n} offen`,
      own: 'ihr',
      due: (date: string) => `bis ${date}`,
      overdue: (date: string) => `seit ${date} überfällig`,
      meeting: (date: string) => `Termin ${date}`,
      plan: (year: number) => `Gemeinsamer Plan ${year}`,
      chips: {
        open: 'offen',
        overdue: 'überfällig',
        awaiting_counterpart: (name: string) => `${name} bestätigt noch`,
        awaitingShort: 'bestätigt noch',
        awaiting_own: 'wartet auf euch',
      },
      kept: (n: number, year: number) => `${n} gehalten in ${year}`,
      lastKept: (title: string, side: string) => `zuletzt „${title}“ (${side})`,
      noneKept: 'Alle Zusagen und Aufgaben',
      empty: 'Keine offenen Zusagen',
    },
    agenda: {
      label: 'Termine, Plan und Regeln',
      weeksEmpty: 'In den nächsten vier Wochen steht nichts an.',
      meeting: (time: string, location: string | null) =>
        location ? `${time} · ${location}` : time,
      commitment: (side: string, state: string) => `Frist · ${side} · ${state}`,
      plan: (year: number) => `Gemeinsamer Plan ${year}`,
      planDetail: (version: number) => `Version ${version}`,
      planStatus: {
        draft: 'Entwurf',
        in_review: 'in Freigabe',
        approved: 'freigegeben',
      } as Record<string, string>,
      planNone: 'Noch kein Gemeinsamer Plan',
      scorecard: (year: number | null) => (year ? `Scorecard ${year}` : 'Scorecard'),
      scorecardDetail: (n: number, signed: string) =>
        `${n} ${plural(n, 'Kennzahl', 'Kennzahlen')} · ${signed}`,
      signedBoth: 'beide unterschrieben',
      signedOwnMissing: 'eure Unterschrift fehlt',
      signedCounterpartMissing: (name: string) => `${name} unterschreibt noch`,
      signedNone: 'noch nicht unterschrieben',
      rules: (type: string) => `Spielregeln „${type}“`,
      rulesSince: (date: string) => `gelten seit ${date}`,
      rulesNone: 'Noch keine geteilten Spielregeln',
      feedbackNone: 'Noch keine Feedback-Runde',
      wave: { pulse: 'Feedback Puls', annual: 'Feedback Jahresrunde' } as Record<string, string>,
      waveRunning: (date: string) => `läuft bis ${date}`,
      waveClosed: (date: string) => `abgeschlossen am ${date}`,
      waveRevealed: 'Ergebnis liegt vor',
      turnout: (own: string, name: string, theirs: string) => `ihr ${own} · ${name} ${theirs}`,
      ofTotal: (done: number, all: number) => `${done} von ${all}`,
      impact: 'Ergebnisse gemeinsamer Initiativen',
      impactDetail: 'euer Nutzen aus geteilten Initiativen',
    },
    footnote: (name: string) =>
      `Was hier steht, sieht ${name} genauso. Eure eigene Seite sieht ${name} nie, und ihr die von ${name} nicht.`,
    private: {
      title: (own: string) => `Nur für ${own}`,
      chip: 'privat',
      intro: (name: string) =>
        `Eure eigene Seite zu ${name}. ${name} sieht sie nie, auch nicht über Reziproq.`,
      label: 'Das Wichtigste',
      heading: 'Zusammengefasst von Reziproq',
      rated: (name: string, parts: string) => `${name} ist für euch: ${parts}.`,
      unrated: (name: string) => `${name} ist noch nicht eingeordnet.`,
      notes: (n: number, author: string, date: string) =>
        n === 1
          ? `Eine Notiz, von ${author} am ${date}${date.endsWith('.') ? '' : '.'}`
          : `${n} Notizen, die jüngste von ${author} am ${date}${date.endsWith('.') ? '' : '.'}`,
      noNotes: 'Noch keine Notizen.',
      sources: { rating: 'Kundenwert', notes: 'Notizen' },
      rating: 'Kundenwert',
      ratingNone: 'noch nicht eingeordnet',
      ratingEdit: 'Ändern',
      ratingAdd: 'Einordnen',
      ratingUpdated: (name: string, date: string) => `zuletzt ${name}, ${date}`,
      sheet: {
        title: 'Kundenwert',
        subtitle: (name: string) => `${name} · nur für euch`,
        close: 'Schließen',
        rating: 'Einordnung',
        ratingOptions: { A: 'A-Kunde', B: 'B-Kunde', C: 'C-Kunde' } as Record<string, string>,
        productLine: 'Produktlinie (optional)',
        productLineHint: 'z. B. Leiterplatten',
        year: 'Jahr des Umsatzes (optional)',
        revenue: 'Umsatz in Euro (optional)',
        revenueHint: 'ganze Euro, z. B. 4200000',
        share: 'Anteil am eigenen Umsatz der Produktlinie in % (optional)',
        save: 'Speichern',
        cancel: 'Abbrechen',
        yearMissing: 'Ein Umsatz gilt für ein Jahr. Bitte das Jahr angeben.',
        invalid: 'Bitte eine ganze Zahl eingeben.',
        failed: 'Speichern hat nicht geklappt. Bitte erneut versuchen.',
      },
      notesLabel: (n: number) => `Notizen · ${n}`,
      notesEmpty: 'Noch keine Notizen zu diesem Kunden.',
      noteDetail: (author: string, date: string, context: string | null) =>
        [author, date, context].filter(Boolean).join(' · '),
      noteNew: 'Neue Notiz',
      noteContext: 'Wofür (optional)',
      noteContextHint: 'z. B. für das Angebot bis 19.12.',
      noteSave: 'Notiz speichern',
      noteRemove: 'Löschen',
      noteRemoveQuestion: 'Diese Notiz wirklich löschen?',
      noteFailed: 'Das hat nicht geklappt. Bitte erneut versuchen.',
      ownView: 'Eure Sicht und Ziele',
      middle: 'Was davon in die Mitte darf',
      middleTitle: 'Nur, was ein Mensch teilt',
      middleDetail: 'z. B. die Kostenspanne im Deal · jedes Teilen steht im Verlauf',
      footnote: (own: string, name: string) =>
        `Diese Seite arbeitet für ${own}, nicht für ${name}. Zusagen, Preise und Freigaben gibt immer ein Mensch.`,
    },
    counterpart: {
      sees: (name: string) => `Was ${name} von euch sieht`,
      seesTitle: 'Alles unter Gemeinsam',
      seesDetail: 'Zusagen, Scorecard, Gemeinsamer Plan, Termine mit Agenda, Feedback-Ergebnis',
      never: (name: string) => `Was ihr von ${name} nie seht`,
      neverItems: [
        'Mandat und Zielpreise',
        'Bewertung und Segment',
        'Wertpotenziale',
        'Notizen und Mails',
      ],
      duties: 'Eure Pflichten aus den Spielregeln',
      rules: (type: string) => `Spielregeln „${type}“`,
      version: (version: number, date: string) => `Version ${version}, geteilt am ${date}`,
      ongoing: 'laufend',
      dutiesNone: 'Noch keine geteilten Spielregeln',
      dutiesNoneText: (name: string) =>
        `Sobald ${name} Spielregeln teilt, stehen eure Pflichten hier.`,
    },
    never: {
      own: (name: string) => `Was ${name} nie sieht`,
      ownTitle: 'Eure Seite',
      ownDetail: 'Kundenwert, Kosten, Untergrenzen, Notizen, Mails, euer Agent',
      theirs: (name: string) => `Was ihr von ${name} nie seht`,
      theirsTitle: (name: string) => `Die Seite von ${name}`,
      theirsDetail: 'Mandat, Zielpreise, Bewertung, Segment, Wertpotenziale',
      chip: 'nie',
    },
    others: {
      label: 'Andere Kunden',
      detail: 'eigene Akte · nichts fließt zwischen beiden',
    },
    team: {
      label: 'Team in dieser Akte',
      own: (name: string, n: number) => `${name} · ${n}`,
      counterpart: (name: string, n: number) => `${name} · ${n}`,
      counterpartNone: (name: string) => `${name} teilt noch niemanden mit euch`,
      roles: { sro: 'Key Account', sponsor: 'Sponsor', member: '', viewer: 'liest mit' } as Record<
        string,
        string
      >,
      theirRoles: { sro: 'SRO', sponsor: 'Sponsor', member: '', viewer: '' } as Record<
        string,
        string
      >,
      invite: 'Person einladen',
      inviteDetail: 'sieht danach Gemeinsam und eure Seite, je nach Rolle',
      inviteAction: 'Einladen',
      invited: (email: string, role: string, date: string) =>
        [email, role, `Link gilt bis ${date}`].filter(Boolean).join(' · '),
      invitedChip: 'eingeladen',
      expiredChip: 'abgelaufen',
      sheet: {
        title: 'Person einladen',
        subtitle: (name: string) => `in die Akte ${name}`,
        close: 'Schließen',
        firstName: 'Vorname (optional)',
        email: 'E-Mail',
        role: 'Rolle in dieser Akte',
        roles: { member: 'Mitglied', sro: 'Key Account', sponsor: 'Sponsor' } as Record<
          string,
          string
        >,
        hint: 'Die Person bekommt einen Link, legt ihren Namen fest und meldet sich mit Passkey an. Die Rolle kann sie beim Annehmen ändern.',
        send: 'Einladung senden',
        cancel: 'Abbrechen',
        sent: (email: string) => `Einladung an ${email} gesendet.`,
        duplicate: 'Diese Person ist schon eingeladen.',
        failed: 'Die Einladung hat nicht geklappt.',
      },
    },
  },
  en: {
    back: 'Customers',
    meta: {
      customer: 'your customer',
      type: (name: string, date: string) => `type ${name}, shared on ${date}`,
      contact: (name: string) => `contact ${name}`,
      next: (type: string, date: string) => `${meetingTypesEn[type] ?? 'meeting'} on ${date}`,
      last: (type: string, date: string) => `${meetingTypesEn[type] ?? 'meeting'} on ${date} done`,
    },
    views: {
      label: 'View of the relationship',
      shared: 'Shared',
      private: 'Only for you',
      privateShort: 'For you',
      counterpart: (name: string) => `From ${name}`,
    },
    actions: { label: 'Actions', meetings: 'Meetings', deal: 'Propose a deal' },
    states: {
      loading: 'Loading file',
      failed: 'The file could not be loaded.',
      notFoundTitle: 'This customer does not exist here',
      notFoundText: 'The file belongs to another customer or the relationship has ended.',
    },
    next: {
      kicker: 'Next',
      planKicker: (name: string) => `Next · ${name} approved internally`,
      plan: (year: number | null, version: number) =>
        year ? `Approve joint plan ${year}, version ${version}` : 'Approve the joint plan',
      planText: 'With your approval the plan applies to both sides and is frozen.',
      planAction: 'Approve plan',
      scorecard: (year: number | null) => (year ? `Sign scorecard ${year}` : 'Sign the scorecard'),
      scorecardText: (name: string) => `${name} has already signed.`,
      scorecardAction: 'Sign',
      meeting: (title: string, date: string) => `Prepare ${title} on ${date}`,
      meetingText: 'Agenda, contributions and your own preparation are in the meeting.',
      meetingAction: 'Open meeting',
    },
    summary: {
      label: 'Key points',
      heading: 'Summarised by Reziproq',
      quota: (name: string, theirKept: number, theirDue: number, ownKept: number, ownDue: number) =>
        `${name} keeps ${theirKept} of ${theirDue} ${plural(theirDue, 'commitment', 'commitments')}, you ${ownKept} of ${ownDue}.`,
      none: (year: number) => `No commitment is due in ${year} yet.`,
      ownOverdue: (n: number) =>
        n === 1 ? 'One of your commitments is overdue.' : `${n} of your commitments are overdue.`,
      awaitingOwn: (n: number) =>
        n === 1
          ? 'One commitment awaits your confirmation.'
          : `${n} commitments await your confirmation.`,
      sources: { commitments: 'Commitments', scorecard: 'Scorecard' },
    },
    mirror: {
      label: (year: number, own: string, name: string, theirs: string) =>
        `Commitments kept ${year}: you ${own}, ${name} ${theirs}`,
      own: (kept: number, due: number) => `you · ${kept} of ${due}`,
      counterpart: (name: string, kept: number, due: number) => `${name} · ${kept} of ${due}`,
      caption: (name: string) => `left you, right ${name} · ${name} sees the same numbers`,
      none: 'none due',
    },
    open: {
      label: (name: string) => `Open with ${name}`,
      plan: (year: number | null, version: number) =>
        year ? `Joint plan ${year}, version ${version}` : `Joint plan, version ${version}`,
      planWaiting: (sponsor: string | null) =>
        sponsor
          ? `${sponsor} approved · your approval is missing`
          : 'approved internally · your approval is missing',
      planChip: 'Approval',
      scorecard: (year: number | null) => (year ? `Scorecard ${year}` : 'Scorecard'),
      scorecardWaiting: (name: string) => `${name} signed · your signature is missing`,
      scorecardChip: 'Signature',
      deal: (title: string) => `Deal: ${title}`,
      dealStatus: {
        vorgeschlagen: 'waits for the customer',
        beantwortet: 'answer available',
        wartet_auf_zweite_person: 'second person missing',
      } as Record<string, string>,
      dealChip: 'Deal',
    },
    commitments: {
      label: (n: number) => `Commitments · ${n} open`,
      own: 'you',
      due: (date: string) => `by ${date}`,
      overdue: (date: string) => `overdue since ${date}`,
      meeting: (date: string) => `meeting ${date}`,
      plan: (year: number) => `joint plan ${year}`,
      chips: {
        open: 'open',
        overdue: 'overdue',
        awaiting_counterpart: (name: string) => `${name} still confirms`,
        awaitingShort: 'still confirms',
        awaiting_own: 'waits for you',
      },
      kept: (n: number, year: number) => `${n} kept in ${year}`,
      lastKept: (title: string, side: string) => `last “${title}” (${side})`,
      noneKept: 'All commitments and tasks',
      empty: 'No open commitments',
    },
    agenda: {
      label: 'Meetings, plan and rules',
      weeksEmpty: 'Nothing is due in the next four weeks.',
      meeting: (time: string, location: string | null) =>
        location ? `${time} · ${location}` : time,
      commitment: (side: string, state: string) => `deadline · ${side} · ${state}`,
      plan: (year: number) => `Joint plan ${year}`,
      planDetail: (version: number) => `version ${version}`,
      planStatus: {
        draft: 'draft',
        in_review: 'in approval',
        approved: 'approved',
      } as Record<string, string>,
      planNone: 'No joint plan yet',
      scorecard: (year: number | null) => (year ? `Scorecard ${year}` : 'Scorecard'),
      scorecardDetail: (n: number, signed: string) =>
        `${n} ${plural(n, 'metric', 'metrics')} · ${signed}`,
      signedBoth: 'signed by both',
      signedOwnMissing: 'your signature is missing',
      signedCounterpartMissing: (name: string) => `${name} still signs`,
      signedNone: 'not signed yet',
      rules: (type: string) => `Rules of play “${type}”`,
      rulesSince: (date: string) => `apply since ${date}`,
      rulesNone: 'No shared rules of play yet',
      feedbackNone: 'No feedback round yet',
      wave: { pulse: 'Feedback pulse', annual: 'Feedback annual round' } as Record<string, string>,
      waveRunning: (date: string) => `runs until ${date}`,
      waveClosed: (date: string) => `closed on ${date}`,
      waveRevealed: 'result available',
      turnout: (own: string, name: string, theirs: string) => `you ${own} · ${name} ${theirs}`,
      ofTotal: (done: number, all: number) => `${done} of ${all}`,
      impact: 'Results of joint initiatives',
      impactDetail: 'your benefit from shared initiatives',
    },
    footnote: (name: string) =>
      `What is here, ${name} sees the same way. ${name} never sees your own side, and you never see theirs.`,
    private: {
      title: (own: string) => `Only for ${own}`,
      chip: 'private',
      intro: (name: string) =>
        `Your own page about ${name}. ${name} never sees it, not even through Reziproq.`,
      label: 'Key points',
      heading: 'Summarised by Reziproq',
      rated: (name: string, parts: string) => `For you, ${name} is: ${parts}.`,
      unrated: (name: string) => `${name} is not rated yet.`,
      notes: (n: number, author: string, date: string) =>
        n === 1
          ? `One note, by ${author} on ${date}.`
          : `${n} notes, the latest by ${author} on ${date}.`,
      noNotes: 'No notes yet.',
      sources: { rating: 'Customer value', notes: 'Notes' },
      rating: 'Customer value',
      ratingNone: 'not rated yet',
      ratingEdit: 'Change',
      ratingAdd: 'Rate',
      ratingUpdated: (name: string, date: string) => `last ${name}, ${date}`,
      sheet: {
        title: 'Customer value',
        subtitle: (name: string) => `${name} · only for you`,
        close: 'Close',
        rating: 'Rating',
        ratingOptions: { A: 'A customer', B: 'B customer', C: 'C customer' } as Record<
          string,
          string
        >,
        productLine: 'Product line (optional)',
        productLineHint: 'e.g. printed circuit boards',
        year: 'Year of the revenue (optional)',
        revenue: 'Revenue in euros (optional)',
        revenueHint: 'whole euros, e.g. 4200000',
        share: 'Share of your revenue in the product line in % (optional)',
        save: 'Save',
        cancel: 'Cancel',
        yearMissing: 'Revenue applies to a year. Please enter the year.',
        invalid: 'Please enter a whole number.',
        failed: 'Saving failed. Please try again.',
      },
      notesLabel: (n: number) => `Notes · ${n}`,
      notesEmpty: 'No notes about this customer yet.',
      noteDetail: (author: string, date: string, context: string | null) =>
        [author, date, context].filter(Boolean).join(' · '),
      noteNew: 'New note',
      noteContext: 'What for (optional)',
      noteContextHint: 'e.g. for the offer due 19 Dec',
      noteSave: 'Save note',
      noteRemove: 'Delete',
      noteRemoveQuestion: 'Really delete this note?',
      noteFailed: 'That did not work. Please try again.',
      ownView: 'Your view and goals',
      middle: 'What may go to the middle',
      middleTitle: 'Only what a person shares',
      middleDetail: 'e.g. the cost range in a deal · every share is in the history',
      footnote: (own: string, name: string) =>
        `This page works for ${own}, not for ${name}. Commitments, prices and approvals always come from a person.`,
    },
    counterpart: {
      sees: (name: string) => `What ${name} sees from you`,
      seesTitle: 'Everything under Shared',
      seesDetail: 'commitments, scorecard, joint plan, meetings with agenda, feedback result',
      never: (name: string) => `What you never see from ${name}`,
      neverItems: [
        'mandate and target prices',
        'rating and segment',
        'value potentials',
        'notes and mails',
      ],
      duties: 'Your duties from the rules of play',
      rules: (type: string) => `Rules of play “${type}”`,
      version: (version: number, date: string) => `version ${version}, shared on ${date}`,
      ongoing: 'ongoing',
      dutiesNone: 'No shared rules of play yet',
      dutiesNoneText: (name: string) => `Once ${name} shares rules of play, your duties are here.`,
    },
    never: {
      own: (name: string) => `What ${name} never sees`,
      ownTitle: 'Your side',
      ownDetail: 'customer value, costs, floors, notes, mails, your agent',
      theirs: (name: string) => `What you never see from ${name}`,
      theirsTitle: (name: string) => `The side of ${name}`,
      theirsDetail: 'mandate, target prices, rating, segment, value potentials',
      chip: 'never',
    },
    others: {
      label: 'Other customers',
      detail: 'own file · nothing flows between them',
    },
    team: {
      label: 'Team in this file',
      own: (name: string, n: number) => `${name} · ${n}`,
      counterpart: (name: string, n: number) => `${name} · ${n}`,
      counterpartNone: (name: string) => `${name} shares nobody with you yet`,
      roles: {
        sro: 'key account',
        sponsor: 'sponsor',
        member: '',
        viewer: 'reads along',
      } as Record<string, string>,
      theirRoles: { sro: 'SRO', sponsor: 'sponsor', member: '', viewer: '' } as Record<
        string,
        string
      >,
      invite: 'Invite a person',
      inviteDetail: 'then sees Shared and your side, depending on the role',
      inviteAction: 'Invite',
      invited: (email: string, role: string, date: string) =>
        [email, role, `link valid until ${date}`].filter(Boolean).join(' · '),
      invitedChip: 'invited',
      expiredChip: 'expired',
      sheet: {
        title: 'Invite a person',
        subtitle: (name: string) => `to the file ${name}`,
        close: 'Close',
        firstName: 'First name (optional)',
        email: 'Email',
        role: 'Role in this file',
        roles: { member: 'member', sro: 'key account', sponsor: 'sponsor' } as Record<
          string,
          string
        >,
        hint: 'The person gets a link, sets their name and signs in with a passkey. They can change the role when accepting.',
        send: 'Send invitation',
        cancel: 'Cancel',
        sent: (email: string) => `Invitation sent to ${email}.`,
        duplicate: 'This person is already invited.',
        failed: 'The invitation did not work.',
      },
    },
  },
});
