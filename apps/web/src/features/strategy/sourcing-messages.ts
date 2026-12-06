import { defineMessages } from '@/lib/i18n';

// VG-01 (K8-d): Seite Vergabe (Vorlage K8-Vergabe), Mappe „<Familie> vergeben“ (Vorlage
// K8-Vergabe-Mappe) und Abschnitt „Vergaben“ an der Warengruppe (Vorlage K8-Warengruppe)

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');

export const sourcingMessages = defineMessages({
  de: {
    loading: 'Die Vergabe wird geladen …',
    failed: 'Die Vergabe konnte nicht geladen werden.',
    documentTitle: (title: string) => `Vergabe: ${title}`,
    where: (group: string, volume: string, start: string, owner: string | null) =>
      join(
        `Vergabe · ${group}`,
        `${volume} im Jahr ab ${start}`,
        owner ? `verantwortlich ${owner}` : null,
      ),
    stepsLabel: 'Ablauf der Vergabe',
    done: 'erledigt',
    steps: {
      vorbereiten: 'Vorbereiten',
      anfragen: 'Anfragen',
      angebote: 'Angebote',
      verhandeln: 'Verhandeln',
      vergeben: 'Vergeben',
    },
    next: 'Als Nächstes',
    nextDraft: 'Als Nächstes · Entwurf von Reziproq',
    sendTitle: (count: number) => `Anfragen an ${count} Lieferanten senden`,
    sendText: (due: string) =>
      `Reziproq hat Shortlist und Anfragen vorbereitet. Jede Anfrage geht einzeln in die Akte des Lieferanten, Frist ${due}; kein Bieter sieht die anderen.`,
    send: 'Anfragen senden',
    waitTitle: (due: string) => `Angebote bis ${due}`,
    waitText: (received: number, total: number) =>
      `${received} von ${total} Angeboten sind da. Rückfragen beantwortet ein Mensch oder Reziproq als Entwurf, jede nur in der Akte, aus der sie kam.`,
    readyTitle: 'Alle Angebote sind da',
    readyText:
      'Reziproq hat die Vergabe als Mappe für den Lead vorbereitet: Optionen mit EBIT im Jahr und Abstand zu Soll.',
    openFolder: 'Mappe öffnen',
    noticesKicker: 'Als Nächstes · bindet gegenüber den Lieferanten',
    noticesTitle: 'Zuschläge und Absagen senden',
    noticesText:
      'Je Lieferant in seiner Akte. Eine Absage nennt nur den eigenen Grund, nie andere Bieter.',
    sendNotices: 'Zuschläge und Absagen senden',
    // dayMonth endet schon mit einem Punkt („09.12.“)
    awarded: (option: string, by: string, at: string) => `Vergeben: ${option}, von ${by} am ${at}`,
    sendFailed: 'Das hat nicht geklappt. Bitte noch einmal versuchen.',
    summaryHeading: 'Zusammengefasst von Reziproq',
    summarySources: (offers: number) => [`${offers} Angebote`, 'Soll-Kosten', 'Supplier Map'],
    summaryCount: (count: number) =>
      count === 0 ? 'Noch keine Angebote.' : `${count} ${count === 1 ? 'Angebot' : 'Angebote'}.`,
    summaryBelow: (name: string, capacity: string | null) =>
      capacity
        ? `${name} liegt unter Soll, hat aber nur ${capacity} frei.`
        : `${name} liegt unter Soll.`,
    summaryAbove: (name: string, percent: string) => `${name} liegt noch ${percent} % über Soll.`,
    offers: 'Angebote · strukturiert, gegen heutigen Preis und gegen Soll',
    noOffers: 'Noch keine Angebote. Sie erscheinen hier, sobald die Lieferanten antworten.',
    offerDetail: (date: string, capacity: string, reserved: string | null, conditions: string[]) =>
      join(
        `Angebot ${date}`,
        reserved
          ? `Kapazität nur ${capacity}, für ${reserved} vorgesehen`
          : `Kapazität ${capacity}`,
        ...conditions,
      ),
    vsToday: 'gegen heute',
    vsShould: 'gegen Soll',
    criteria: (criteria: string, mandatory: string) =>
      `Bewertung nach ${criteria}. Pflicht für alle: ${mandatory}.`,
    invites: 'Anfragen · je Lieferant einzeln über seine Akte',
    invitesDraft: (count: number) => `${count} Anfragen als Entwurf`,
    invitesSent: (count: number) => `${count} Anfragen gesendet`,
    invitesDraftDetail: 'Entwurf von Reziproq aus Teilestamm und Mengen',
    invitesSentDetail: (at: string, by: string | null, due: string | null) =>
      join(`${at}${by ? ` von ${by}` : ''}`, due ? `Frist ${due}` : null),
    withReziproq: 'mit Reziproq',
    inviteStates: { entwurf: 'Entwurf', gesendet: 'gesendet' },
    outcomes: { zuschlag: 'Zuschlag', absage: 'Absage' },
    shortlist: 'Shortlist · aus der Supplier Map',
    groups: { bestand: 'Bestand', ausbau: 'Ausbau', nicht: 'nicht angefragt' },
    notAsked: 'nicht',
    hypothesis: 'Hypothese dahinter',
    hypothesisStates: {
      im_plan: 'im Plan',
      gefaehrdet: 'gefährdet',
      bestaetigt: 'bestätigt',
      offen: 'offen',
      verworfen: 'verworfen',
    } as Record<string, string>,
    certainty: (level: string) => `Sicherheit ${level}`,
    certainties: { hoch: 'hoch', mittel: 'mittel', niedrig: 'niedrig' },
    separateTitle: 'Getrennt je Bieter',
    rule: 'Regel',
    separateText:
      'Jeder Lieferant sieht nur seine Anfrage, seine Rückfragen und sein Angebot. Kein Bieter erfährt Namen, Preise oder den Rang eines anderen, auch nicht über die Agenten.',
    privateTitle: 'Nur für euch',
    privateChip: 'privat',
    privateText: 'Soll-Kosten, Optionen und die Bewertung bleiben bei euch.',
    notices: 'Zuschläge und Absagen · je Akte',
    noticeStates: { geplant: 'geplant', entwurf: 'Entwurf', gesendet: 'gesendet' },
    // Abschnitt an der Warengruppe
    section: (open: number) => `Vergaben · ${open} in Vorbereitung`,
    sectionDetail: (volume: string, state: string, owner: string | null) =>
      join(volume, state, owner),
    sectionStates: {
      vorbereiten: 'Shortlist und Anfragen als Entwurf',
      anfragen: 'Anfragen gesendet',
      angebote: 'Angebote liegen vor',
      verhandeln: 'Verhandlung läuft',
      vergeben: 'vergeben',
      abgeschlossen: 'abgeschlossen',
    },
    sectionChips: {
      vorbereiten: 'Entwurf',
      anfragen: 'angefragt',
      angebote: 'Angebote da',
      verhandeln: 'Verhandlung',
      vergeben: 'vergeben',
      abgeschlossen: 'abgeschlossen',
    },
    // Mappe
    folderLoading: 'Die Mappe wird geladen …',
    folderFailed: 'Die Mappe konnte nicht geladen werden.',
    back: 'Heute',
    folderWhere: (lead: string | null, event: string, owner: string | null) =>
      join(
        lead ? `Mappe für ${lead}` : null,
        `Vergabe ${event}`,
        owner ? `verantwortlich ${owner}` : null,
      ),
    recommendKicker: 'Als Nächstes · Empfehlung von Reziproq',
    recommendTitle: (key: string, allocation: string) => `${key}: ${allocation}`,
    recommendText: (
      ebit: string,
      percent: string,
      start: string,
      startYear: string,
      hypothesis: string | null,
    ) =>
      `Das bringt ${ebit} EBIT im Jahr (${percent} %), ab ${start} ${startYear}. Alle Regeln sind eingehalten.${hypothesis ? ` Die Hypothese ${hypothesis} ist damit bestätigt.` : ''}`,
    award: (key: string) => `${key} vergeben`,
    seeOffers: 'Angebote ansehen',
    awardFailed: 'Die Vergabe hat nicht geklappt. Bitte noch einmal versuchen.',
    folderStatement: (offers: number, key: string | null, gap: string | null) =>
      `Alle ${offers} Angebote liegen vor.${key && gap ? ` Mit ${key} liegt der Abstand zu den Soll-Kosten im Los bei ${gap} %.` : ''}`,
    folderSources: (offers: number) => [
      `${offers} Angebote`,
      'Soll-Kosten',
      'Regeln der Strategie',
    ],
    options: 'Optionen · gerechnet von der Wert-Engine',
    allocation: (parts: string) => parts,
    allRulesKept: 'alle Regeln eingehalten',
    ebitYear: 'EBIT im Jahr',
    overShould: 'über Soll',
    chips: {
      recommended: 'Empfohlen',
      violated: 'Regel verletzt',
      against: (code: string) => `gegen ${code}`,
      chosen: 'vergeben',
    },
    calculation: 'Rechenweg',
    calcDetail: (volume: string, savings: string) => `${volume} × ${savings} %`,
    total: 'Zusammen, EBIT im Jahr',
    totalDetail: (start: string, year: string, startYear: string) =>
      `ab ${start}, ${year} anteilig ${startYear}`,
    follows: (key: string) => `Was aus ${key} folgt`,
    followAwards: (names: string) => `Zuschläge an ${names}`,
    followAwardsDetail: (owner: string | null) =>
      join('je Lieferant in seiner Akte', owner ? `Entwürfe für ${owner}` : null),
    followRejection: (name: string) => `Absage an ${name}`,
    followInitiative: (title: string) => `Initiative „${title}“ auf R3`,
    followInitiativeDetail: (ebit: string, unit: string, date: string) =>
      `Plan ${ebit} EBIT · Baseline Preis je ${unit} am ${date}`,
    followHypothesis: (code: string) => `Hypothese ${code} bestätigt`,
    followStates: {
      geplant: 'nach der Vergabe',
      entwurf: 'Entwurf',
      gesendet: 'gesendet',
      bestaetigt: 'bestätigt',
    },
    nextSteps: 'So geht es weiter',
    stepOffers: 'Angebote liegen vor',
    stepYou: 'Du vergibst',
    stepNotices: (owner: string | null) =>
      `Zuschläge und Absagen · ${owner ?? 'die verantwortliche Person'} sendet je Akte`,
    stepContract: 'Vertrag · eure Rechtsabteilung',
    checkpoints: 'Prüfpunkte im Vertrag',
    checkpointDetail: 'bei allen Zuschlägen',
    folderPrivate:
      'Optionen, Soll-Kosten und die Bewertung sieht kein Bieter. Jeder erfährt nur seinen Zuschlag oder seine Absage.',
  },
  en: {
    loading: 'Loading the sourcing event …',
    failed: 'The sourcing event could not be loaded.',
    documentTitle: (title: string) => `Sourcing: ${title}`,
    where: (group: string, volume: string, start: string, owner: string | null) =>
      join(
        `Sourcing · ${group}`,
        `${volume} a year from ${start}`,
        owner ? `owner ${owner}` : null,
      ),
    stepsLabel: 'Sourcing steps',
    done: 'done',
    steps: {
      vorbereiten: 'Prepare',
      anfragen: 'Requests',
      angebote: 'Offers',
      verhandeln: 'Negotiate',
      vergeben: 'Award',
    },
    next: 'Next',
    nextDraft: 'Next · draft by Reziproq',
    sendTitle: (count: number) => `Send requests to ${count} suppliers`,
    sendText: (due: string) =>
      `Reziproq prepared the shortlist and the requests. Each request goes separately into the supplier's file, due ${due}; no bidder sees the others.`,
    send: 'Send requests',
    waitTitle: (due: string) => `Offers due ${due}`,
    waitText: (received: number, total: number) =>
      `${received} of ${total} offers are in. A person or a Reziproq draft answers questions, each only in the file it came from.`,
    readyTitle: 'All offers are in',
    readyText:
      'Reziproq prepared the award as a folder for the lead: options with annual EBIT and gap to should cost.',
    openFolder: 'Open folder',
    noticesKicker: 'Next · binds you towards the suppliers',
    noticesTitle: 'Send awards and rejections',
    noticesText:
      "In each supplier's file. A rejection only gives its own reason, never other bidders.",
    sendNotices: 'Send awards and rejections',
    awarded: (option: string, by: string, at: string) => `Awarded: ${option}, by ${by} on ${at}`,
    sendFailed: 'That did not work. Please try again.',
    summaryHeading: 'Summarised by Reziproq',
    summarySources: (offers: number) => [`${offers} offers`, 'Should cost', 'Supplier map'],
    summaryCount: (count: number) =>
      count === 0 ? 'No offers yet.' : `${count} ${count === 1 ? 'offer' : 'offers'}.`,
    summaryBelow: (name: string, capacity: string | null) =>
      capacity
        ? `${name} is below should cost but only has ${capacity} free.`
        : `${name} is below should cost.`,
    summaryAbove: (name: string, percent: string) =>
      `${name} is still ${percent} % above should cost.`,
    offers: 'Offers · structured, against today and against should cost',
    noOffers: 'No offers yet. They appear here once the suppliers answer.',
    offerDetail: (date: string, capacity: string, reserved: string | null, conditions: string[]) =>
      join(
        `Offer ${date}`,
        reserved ? `capacity only ${capacity}, reserved for ${reserved}` : `capacity ${capacity}`,
        ...conditions,
      ),
    vsToday: 'against today',
    vsShould: 'against should cost',
    criteria: (criteria: string, mandatory: string) =>
      `Rated by ${criteria}. Mandatory for all: ${mandatory}.`,
    invites: 'Requests · separately through each file',
    invitesDraft: (count: number) => `${count} requests as drafts`,
    invitesSent: (count: number) => `${count} requests sent`,
    invitesDraftDetail: 'Draft by Reziproq from the parts master and volumes',
    invitesSentDetail: (at: string, by: string | null, due: string | null) =>
      join(`${at}${by ? ` by ${by}` : ''}`, due ? `due ${due}` : null),
    withReziproq: 'with Reziproq',
    inviteStates: { entwurf: 'draft', gesendet: 'sent' },
    outcomes: { zuschlag: 'Award', absage: 'Rejection' },
    shortlist: 'Shortlist · from the supplier map',
    groups: { bestand: 'Incumbent', ausbau: 'Expand', nicht: 'not asked' },
    notAsked: 'no',
    hypothesis: 'Hypothesis behind it',
    hypothesisStates: {
      im_plan: 'on track',
      gefaehrdet: 'at risk',
      bestaetigt: 'confirmed',
      offen: 'open',
      verworfen: 'discarded',
    } as Record<string, string>,
    certainty: (level: string) => `Certainty ${level}`,
    certainties: { hoch: 'high', mittel: 'medium', niedrig: 'low' },
    separateTitle: 'Separate per bidder',
    rule: 'Rule',
    separateText:
      'Each supplier only sees its request, its questions and its offer. No bidder learns names, prices or the rank of another, not even through the agents.',
    privateTitle: 'Only for you',
    privateChip: 'private',
    privateText: 'Should cost, options and the rating stay with you.',
    notices: 'Awards and rejections · per file',
    noticeStates: { geplant: 'planned', entwurf: 'draft', gesendet: 'sent' },
    section: (open: number) => `Sourcing events · ${open} in preparation`,
    sectionDetail: (volume: string, state: string, owner: string | null) =>
      join(volume, state, owner),
    sectionStates: {
      vorbereiten: 'shortlist and requests as drafts',
      anfragen: 'requests sent',
      angebote: 'offers in',
      verhandeln: 'negotiation running',
      vergeben: 'awarded',
      abgeschlossen: 'closed',
    },
    sectionChips: {
      vorbereiten: 'Draft',
      anfragen: 'requested',
      angebote: 'offers in',
      verhandeln: 'negotiation',
      vergeben: 'awarded',
      abgeschlossen: 'closed',
    },
    folderLoading: 'Loading the folder …',
    folderFailed: 'The folder could not be loaded.',
    back: 'Today',
    folderWhere: (lead: string | null, event: string, owner: string | null) =>
      join(
        lead ? `Folder for ${lead}` : null,
        `Sourcing ${event}`,
        owner ? `owner ${owner}` : null,
      ),
    recommendKicker: 'Next · recommended by Reziproq',
    recommendTitle: (key: string, allocation: string) => `${key}: ${allocation}`,
    recommendText: (
      ebit: string,
      percent: string,
      start: string,
      startYear: string,
      hypothesis: string | null,
    ) =>
      `This brings ${ebit} EBIT a year (${percent} %), from ${start} ${startYear}. All rules are kept.${hypothesis ? ` This confirms hypothesis ${hypothesis}.` : ''}`,
    award: (key: string) => `Award ${key}`,
    seeOffers: 'See offers',
    awardFailed: 'The award did not work. Please try again.',
    folderStatement: (offers: number, key: string | null, gap: string | null) =>
      `All ${offers} offers are in.${key && gap ? ` With ${key} the gap to should cost in the lot is ${gap} %.` : ''}`,
    folderSources: (offers: number) => [`${offers} offers`, 'Should cost', 'Strategy rules'],
    options: 'Options · calculated by the value engine',
    allocation: (parts: string) => parts,
    allRulesKept: 'all rules kept',
    ebitYear: 'EBIT a year',
    overShould: 'above should cost',
    chips: {
      recommended: 'Recommended',
      violated: 'Rule broken',
      against: (code: string) => `against ${code}`,
      chosen: 'awarded',
    },
    calculation: 'How it adds up',
    calcDetail: (volume: string, savings: string) => `${volume} × ${savings} %`,
    total: 'Together, EBIT a year',
    totalDetail: (start: string, year: string, startYear: string) =>
      `from ${start}, ${year} pro rata ${startYear}`,
    follows: (key: string) => `What follows from ${key}`,
    followAwards: (names: string) => `Awards to ${names}`,
    followAwardsDetail: (owner: string | null) =>
      join('each in its file', owner ? `drafts for ${owner}` : null),
    followRejection: (name: string) => `Rejection to ${name}`,
    followInitiative: (title: string) => `Initiative “${title}” at R3`,
    followInitiativeDetail: (ebit: string, unit: string, date: string) =>
      `Plan ${ebit} EBIT · baseline price per ${unit} on ${date}`,
    followHypothesis: (code: string) => `Hypothesis ${code} confirmed`,
    followStates: {
      geplant: 'after the award',
      entwurf: 'draft',
      gesendet: 'sent',
      bestaetigt: 'confirmed',
    },
    nextSteps: 'How it continues',
    stepOffers: 'Offers are in',
    stepYou: 'You award',
    stepNotices: (owner: string | null) =>
      `Awards and rejections · ${owner ?? 'the owner'} sends each in its file`,
    stepContract: 'Contract · your legal team',
    checkpoints: 'Checkpoints in the contract',
    checkpointDetail: 'for all awards',
    folderPrivate:
      'No bidder sees the options, should cost or the rating. Each only learns of its award or rejection.',
  },
});
