import { defineMessages } from '@/lib/i18n';

// TE-01 (K3-b.2, Vorlage Termin-Briefing): Texte der Phase Vorbereiten. Was das Briefing selbst
// sagt (Entwurf, Übernehmen, Zeiten), steht weiter unter meetings.brief.

const de = {
  next: {
    kicker: (supplier: string, due: string) => `Als Nächstes · Agenda an ${supplier} bis ${due}`,
    title: (supplier: string) => `Agenda prüfen und an ${supplier} senden`,
    text: (supplier: string) =>
      `Reziproq hat die Agenda aus euren Zielen und den Themen beider Seiten entworfen. Nach der Freigabe sieht ${supplier} die Agenda, nie eure Ziele und Fragen.`,
    acceptedTitle: (supplier: string) => `Agenda an ${supplier} senden`,
    acceptedText: (supplier: string) =>
      `Die Agenda ist übernommen und steht intern im Termin. Bis zur Freigabe sieht ${supplier} sie nicht.`,
    view: 'Agenda ansehen',
    prepareKicker: 'Als Nächstes',
    prepareTitle: 'Termin vorbereiten lassen',
  },
  important: 'Das Wichtigste',
  by: (date: string) => `Briefing von Reziproq · ${date}`,
  byAccepted: (date: string) => `Briefing von Reziproq · ${date} · übernommen`,
  goalSummary: (goals: number, withValue: number) => {
    const words = ['Kein', 'Ein', 'Zwei', 'Drei', 'Vier'];
    const count = (n: number) => words[n] ?? String(n);
    const head = goals === 1 ? 'Ein Ziel' : `${count(goals)} Ziele`;
    if (withValue === 0) return `${head}, keins davon mit Wert.`;
    if (withValue === goals) return goals === 1 ? `${head}, mit Wert.` : `${head}, alle mit Wert.`;
    return `${head}, ${count(withValue).toLowerCase()} davon mit Wert.`;
  },
  ready: 'Bereit',
  missing: 'Fehlt',
  risk: 'Risiko',
  readyItems: {
    plan: 'Lieferantenplan freigegeben',
    feedback: 'Jahres-Feedback aufgedeckt',
  },
  goalsTitle: 'Ziele für das Gespräch · nur für euch',
  private: 'privat',
  goalTitle: (n: number, title: string) => `Ziel ${n} · ${title}`,
  reachedWhen: (text: string) => `Erreicht, wenn ${text.replace(/^erreicht, wenn\s*/i, '')}`,
  noValue: 'kein Wert',
  /** Wert in T€ mit Wirkungsart, z. B. „63 T€ EBIT“ oder „60 bis 90 T€ EBIT“ */
  value: (low: string, high: string | null, kind: string) =>
    high ? `${low} bis ${high} T€ ${kind}` : `${low} T€ ${kind}`,
  impactKinds: { ebit: 'EBIT', cash: 'Cash', cost_avoidance: 'Kostenvermeidung' } as Record<
    string,
    string
  >,
  goalsDraft: (date: string) => `Ziele · Entwurf von Reziproq · ${date}`,
  agendaDraft: 'Agenda · Entwurf, wird nach Freigabe geteilt',
  agendaAccepted: 'Agenda · übernommen, wird nach Freigabe geteilt',
  agendaShared: 'Agenda · geteilt',
  agendaDraftBy: (date: string) => `Agenda · Entwurf von Reziproq · ${date}`,
  itemTitle: (title: string, minutes: number) => `${title} · ${minutes} Min.`,
  leads: (names: string[]) =>
    names.length === 1
      ? `führt ${names[0]}`
      : `führen ${names.slice(0, -1).join(', ')} und ${names.at(-1)}`,
  internalTitle: 'Vorher intern klären',
  send: 'Senden',
  sendTo: (name: string) => `An ${name} senden`,
  expectedTitle: (supplier: string) => `Was ${supplier} fragen wird`,
  answer: (text: string) => `Antwortvorschlag: ${text}`,
  openTitle: 'Offen bis zum Termin',
  openDetail: (side: string, due: string) => `${side} · bis ${due}`,
  yourSide: 'eure Seite',
  participantsTitle: 'Teilnehmende',
  side: (name: string, count: number) => `${name} · ${count}`,
  noParticipants: 'Noch keine Teilnehmenden eingetragen. Ohne sie bleibt „wer führt“ leer.',
  afterTitle: 'Danach im Termin',
  updateOf: (side: string) => `Geschäftsupdate ${side}`,
  ownUpdate: 'Euer Geschäftsupdate',
  sourcesTitle: (count: number) =>
    count === 1
      ? 'Woraus das Briefing entsteht · 1 Quelle'
      : `Woraus das Briefing entsteht · ${count} Quellen`,
  since: (time: string) => `seit ${time} unverändert`,
  changed: 'Eingaben haben sich geändert',
  running: 'Reziproq bereitet gerade vor',
  notPrepared: 'noch nicht vorbereitet',
  sourceKinds: {
    value: 'Wertpotenziale',
    activities: 'Verlauf',
    commitments: 'Zusagen',
    topics: 'Themen beider Seiten',
    feedback: 'Feedback',
    scorecard: 'Kennzahlen',
  } as Record<string, string>,
  moreTitle: 'Zum Termin',
  // BE-01 (K3-c.1): Beiträge
  mirrorOwn: 'eure Beiträge',
  mirrorCounterpart: (supplier: string) => `Beiträge ${supplier}`,
  mirrorLabel: (own: string, counterpart: string, supplier: string) =>
    `Beiträge: ihr ${own}, ${supplier} ${counterpart}`,
  ofTotal: (done: number, total: number) => `${done} von ${total}`,
  missingRequests: (list: string) => `${list} · Reziproq fragt mit der Agenda an`,
  requestOf: (title: string, person: string | null) => (person ? `${title} (${person})` : title),
  contributionStatus: {
    automatisch: () => 'automatisch',
    liegt_vor: () => 'liegt vor',
    offen: (person: string | null) => (person ? `offen · ${person}` : 'offen'),
    angefragt: (person: string | null) => (person ? `angefragt · ${person}` : 'angefragt'),
    fehlt: () => 'fehlt',
  },
  foundOwn: (title: string, date: string) => `euer Beitrag: ${title} vom ${date}`,
  foundSupplier: (supplier: string, title: string, date: string) =>
    `Beitrag von ${supplier}: ${title} vom ${date}`,
  onePerSide: 'Je Punkt höchstens ein Beitrag pro Seite.',
  // BE-01 (K3-c.2): Dialog „Agenda freigeben“
  release: {
    action: 'Agenda freigeben',
    title: 'Agenda freigeben',
    subtitle: (supplier: string, due: string) => `Geht an ${supplier} · Beiträge bis ${due}`,
    agenda: 'Agenda',
    requests: 'Anfragen',
    requestLine: (title: string, person: string | null) =>
      person ? `${title} · an ${person}` : title,
    internal: 'im eigenen Haus, als Aufgabe',
    link: 'als Link, ohne Konto',
    unreachable: 'ohne Adresse oder Konto, geht nicht raus',
    note: (supplier: string) =>
      `${supplier} sieht danach die Agenda und die Anfragen an seine Personen, nie eure Ziele und Fragen. Abgewählte Anfragen bleiben bei euch.`,
    confirm: 'Freigeben',
    cancel: 'Abbrechen',
    close: 'Schließen',
    done: (count: number) =>
      count === 1
        ? 'Freigegeben. Die Agenda ist geteilt, 1 Anfrage ist gesendet.'
        : `Freigegeben. Die Agenda ist geteilt, ${count} Anfragen sind gesendet.`,
  },
  // K3-d.1 (KI-18 schlank): Unterlagen zum Termin, Reziproq ordnet sie einem Punkt zu
  documents: {
    title: 'Unterlagen',
    upload: 'Hochladen',
    hint: 'PDF oder PowerPoint bis 20 MB. Reziproq liest den Text und ordnet die Datei einem Punkt zu.',
    // E-K3-26: beim Lieferanten ist jede hochgeladene Datei geteilt
    supplierHint: (customer: string) =>
      `PDF oder PowerPoint bis 20 MB. ${customer || 'Euer Kunde'} sieht die Datei; Reziproq ordnet sie einem Punkt zu.`,
    loading: 'Unterlagen werden geladen …',
    failed: 'Unterlagen konnten nicht geladen werden.',
    retry: 'Erneut versuchen',
    empty: 'Noch keine Unterlagen',
    emptyDetail: 'Hochgeladene Dateien sind über Frag Reziproq mit Seite oder Folie durchsuchbar.',
    private: 'privat',
    shared: 'geteilt',
    kind: { pdf: 'PDF', pptx: 'PowerPoint' } as Record<'pdf' | 'pptx', string>,
    pages: (kind: 'pdf' | 'pptx', shown: number, pages: number) =>
      kind === 'pptx'
        ? shown === pages
          ? `${pages} ${pages === 1 ? 'Folie' : 'Folien'}`
          : `${shown} von ${pages} Folien`
        : `${pages} ${pages === 1 ? 'Seite' : 'Seiten'}`,
    point: (position: number) => `Punkt ${position}`,
    byReziproq: 'zugeordnet von Reziproq',
    unassigned: 'ohne Punkt',
    unreadable: 'kein Text gefunden',
    fonts: (pages: number[]) =>
      `${pages.length === 1 ? 'Folie' : 'Folien'} ${pages.join(', ')}: Schrift ersetzt, prüfen`,
    assignLabel: (title: string) => `Punkt für ${title}`,
    noPoint: 'Ohne Punkt',
    option: (position: number, title: string) => `${position} · ${title}`,
    errors: {
      format_nicht_unterstuetzt: 'Nur PDF oder PowerPoint (PPTX).',
      datei_zu_gross: 'Die Datei ist größer als 20 MB.',
      datei_unlesbar: 'Die Datei lässt sich nicht lesen.',
      datei_fehlt: 'Bitte eine Datei wählen.',
      other: 'Das hat nicht geklappt. Bitte noch einmal versuchen.',
    } as Record<string, string>,
  },
};

export const prepareMessages = defineMessages({
  de,
  en: {
    next: {
      kicker: (supplier: string, due: string) => `Next · agenda to ${supplier} by ${due}`,
      title: (supplier: string) => `Review the agenda and send it to ${supplier}`,
      text: (supplier: string) =>
        `Reziproq drafted the agenda from your goals and both sides' topics. After release ${supplier} sees the agenda, never your goals and questions.`,
      acceptedTitle: (supplier: string) => `Send the agenda to ${supplier}`,
      acceptedText: (supplier: string) =>
        `The agenda is accepted and stays internal in the meeting. ${supplier} does not see it until you release it.`,
      view: 'View agenda',
      prepareKicker: 'Next',
      prepareTitle: 'Have the meeting prepared',
    },
    important: 'Key points',
    by: (date: string) => `Briefing by Reziproq · ${date}`,
    byAccepted: (date: string) => `Briefing by Reziproq · ${date} · accepted`,
    goalSummary: (goals: number, withValue: number) => {
      const head = goals === 1 ? 'One goal' : `${goals} goals`;
      if (withValue === 0) return `${head}, none with a value.`;
      if (withValue === goals)
        return goals === 1 ? `${head}, with a value.` : `${head}, all with a value.`;
      return `${head}, ${withValue} of them with a value.`;
    },
    ready: 'Ready',
    missing: 'Missing',
    risk: 'Risk',
    readyItems: {
      plan: 'Supplier plan approved',
      feedback: 'Annual feedback revealed',
    },
    goalsTitle: 'Goals for the meeting · only for you',
    private: 'private',
    goalTitle: (n: number, title: string) => `Goal ${n} · ${title}`,
    reachedWhen: (text: string) => `Reached when ${text}`,
    noValue: 'no value',
    value: (low: string, high: string | null, kind: string) =>
      high ? `€${low}k to €${high}k ${kind}` : `€${low}k ${kind}`,
    impactKinds: { ebit: 'EBIT', cash: 'cash', cost_avoidance: 'cost avoidance' } as Record<
      string,
      string
    >,
    goalsDraft: (date: string) => `Goals · draft by Reziproq · ${date}`,
    agendaDraft: 'Agenda · draft, shared after release',
    agendaAccepted: 'Agenda · accepted, shared after release',
    agendaShared: 'Agenda · shared',
    agendaDraftBy: (date: string) => `Agenda · draft by Reziproq · ${date}`,
    itemTitle: (title: string, minutes: number) => `${title} · ${minutes} min`,
    leads: (names: string[]) =>
      names.length === 1
        ? `led by ${names[0]}`
        : `led by ${names.slice(0, -1).join(', ')} and ${names.at(-1)}`,
    internalTitle: 'Clarify internally first',
    send: 'Send',
    sendTo: (name: string) => `Send to ${name}`,
    expectedTitle: (supplier: string) => `What ${supplier} will ask`,
    answer: (text: string) => `Suggested answer: ${text}`,
    openTitle: 'Open until the meeting',
    openDetail: (side: string, due: string) => `${side} · due ${due}`,
    yourSide: 'your side',
    participantsTitle: 'Participants',
    side: (name: string, count: number) => `${name} · ${count}`,
    noParticipants: 'No participants yet. Without them "who leads" stays empty.',
    afterTitle: 'After in the meeting',
    updateOf: (side: string) => `Business update ${side}`,
    ownUpdate: 'Your business update',
    sourcesTitle: (count: number) =>
      count === 1
        ? 'What the briefing is based on · 1 source'
        : `What the briefing is based on · ${count} sources`,
    since: (time: string) => `unchanged since ${time}`,
    changed: 'Inputs have changed',
    running: 'Reziproq is preparing',
    notPrepared: 'not prepared yet',
    sourceKinds: {
      value: 'Value potentials',
      activities: 'History',
      commitments: 'Commitments',
      topics: 'Topics of both sides',
      feedback: 'Feedback',
      scorecard: 'KPIs',
    } as Record<string, string>,
    moreTitle: 'About the meeting',
    mirrorOwn: 'your contributions',
    mirrorCounterpart: (supplier: string) => `contributions ${supplier}`,
    mirrorLabel: (own: string, counterpart: string, supplier: string) =>
      `Contributions: you ${own}, ${supplier} ${counterpart}`,
    ofTotal: (done: number, total: number) => `${done} of ${total}`,
    missingRequests: (list: string) => `${list} · Reziproq asks with the agenda`,
    requestOf: (title: string, person: string | null) => (person ? `${title} (${person})` : title),
    contributionStatus: {
      automatisch: () => 'automatic',
      liegt_vor: () => 'available',
      offen: (person: string | null) => (person ? `open · ${person}` : 'open'),
      angefragt: (person: string | null) => (person ? `requested · ${person}` : 'requested'),
      fehlt: () => 'missing',
    },
    foundOwn: (title: string, date: string) => `your contribution: ${title} of ${date}`,
    foundSupplier: (supplier: string, title: string, date: string) =>
      `contribution from ${supplier}: ${title} of ${date}`,
    onePerSide: 'At most one contribution per item and side.',
    release: {
      action: 'Release agenda',
      title: 'Release agenda',
      subtitle: (supplier: string, due: string) => `Goes to ${supplier} · contributions by ${due}`,
      agenda: 'Agenda',
      requests: 'Requests',
      requestLine: (title: string, person: string | null) =>
        person ? `${title} · to ${person}` : title,
      internal: 'in your organisation, as a task',
      link: 'as a link, no account needed',
      unreachable: 'no address or account, will not be sent',
      note: (supplier: string) =>
        `${supplier} then sees the agenda and the requests to its people, never your goals and questions. Deselected requests stay with you.`,
      confirm: 'Release',
      cancel: 'Cancel',
      close: 'Close',
      done: (count: number) =>
        count === 1
          ? 'Released. The agenda is shared, 1 request was sent.'
          : `Released. The agenda is shared, ${count} requests were sent.`,
    },
    documents: {
      title: 'Documents',
      upload: 'Upload',
      hint: 'PDF or PowerPoint up to 20 MB. Reziproq reads the text and assigns the file to an item.',
      supplierHint: (customer: string) =>
        `PDF or PowerPoint up to 20 MB. ${customer || 'Your customer'} sees the file; Reziproq assigns it to an item.`,
      loading: 'Loading documents …',
      failed: 'Documents could not be loaded.',
      retry: 'Try again',
      empty: 'No documents yet',
      emptyDetail: 'Uploaded files are searchable in Ask Reziproq with page or slide.',
      private: 'private',
      shared: 'shared',
      kind: { pdf: 'PDF', pptx: 'PowerPoint' },
      pages: (kind: 'pdf' | 'pptx', shown: number, pages: number) =>
        kind === 'pptx'
          ? shown === pages
            ? `${pages} ${pages === 1 ? 'slide' : 'slides'}`
            : `${shown} of ${pages} slides`
          : `${pages} ${pages === 1 ? 'page' : 'pages'}`,
      point: (position: number) => `Item ${position}`,
      byReziproq: 'assigned by Reziproq',
      unassigned: 'no item',
      unreadable: 'no text found',
      fonts: (pages: number[]) =>
        `${pages.length === 1 ? 'Slide' : 'Slides'} ${pages.join(', ')}: font replaced, check`,
      assignLabel: (title: string) => `Item for ${title}`,
      noPoint: 'No item',
      option: (position: number, title: string) => `${position} · ${title}`,
      errors: {
        format_nicht_unterstuetzt: 'Only PDF or PowerPoint (PPTX).',
        datei_zu_gross: 'The file is larger than 20 MB.',
        datei_unlesbar: 'The file cannot be read.',
        datei_fehlt: 'Please choose a file.',
        other: 'That did not work. Please try again.',
      },
    },
  } satisfies typeof de,
});
