import { defineMessages } from '@/lib/i18n';

// VG-01 (K8-e): Blatt „Verhandlung der Agenten“ beim Käufer (Vorlage K8-Verhandlung) und die
// Anfrage beim Lieferanten (Vorlage L8-Angebot)

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');

export const negotiationMessages = defineMessages({
  de: {
    title: (supplier: string) => `Verhandlung der Agenten · ${supplier}`,
    subtitle: (round: number, max: number, supplier: string) =>
      join(
        'unverbindlich',
        round > 0 ? `Runde ${round} von ${max}` : `höchstens ${max} Runden`,
        `jede Nachricht steht auch in der Akte von ${supplier}`,
      ),
    close: 'Schließen',
    // Kennzeichnung jeder Runde (AU-01)
    reziproqChip: 'Reziproq',
    loading: 'Die Verhandlung wird geladen …',
    failed: 'Die Verhandlung konnte nicht geladen werden.',
    summaryHeading: 'Zusammengefasst von Reziproq',
    sources: (supplier: string) => ['Rahmen', 'Soll-Kosten', `Angebot ${supplier}`],
    statement: (
      round: number,
      percent: string,
      volume: string | null,
      program: string | null,
      target: string,
      reached: boolean,
      supplier: string,
      gap: string,
    ) =>
      `Stand nach Runde ${round}: ${percent}${volume ? ` bei ${volume}` : ''}${program ? ` und ${program}` : ''}. Euer Ziel (höchstens ${target} % über Soll) ist ${reached ? 'erreicht' : 'nicht erreicht'}; ${supplier} liegt bei ${gap} %.`,
    statementDraft: (supplier: string) =>
      `Reziproq hat den Rahmen für ${supplier} vorbereitet. Erst mit deiner Freigabe verhandeln die Agenten.`,
    history: 'Verlauf · gekennzeichnet auf beiden Seiten gleich',
    noRounds: 'Noch keine Runde. Die erste beginnt, sobald der Rahmen frei ist.',
    roundTitle: (round: number, when: string | null) =>
      when ? `Runde ${round} · ${when}` : `Runde ${round}`,
    by: (org: string, human: boolean) =>
      human ? `mit Reziproq für ${org}` : `Reziproq für ${org}`,
    frameReleased: (by: string, at: string) => `Rahmen · freigegeben von ${by}, ${at}`,
    frameDraft: 'Rahmen · Entwurf von Reziproq',
    private: 'privat',
    target: 'Ziel',
    targetText: (value: string) => `höchstens ${value} % über Soll`,
    arguments: 'Argumente',
    argumentsText: (names: string) => `${names} · ohne Zahlen der Soll-Kosten`,
    argumentNames: {
      galvanik: 'Galvanik',
      ausschuss: 'Ausschuss',
      material: 'Material',
      kupferklausel: 'Kupferklausel',
      lieferzeit: 'Lieferzeit',
    },
    limits: 'Grenzen',
    limitsText: (volume: string, rounds: number) =>
      `Mengenzusage höchstens ${volume} im Jahr · keine Exklusivität · höchstens ${rounds} Runden`,
    program: 'Gegenleistung',
    programText: (offer: string, goal: string) => `${offer} · Ziel ${goal}`,
    never: 'Was kein Agent je sagt',
    neverChip: 'nie',
    neverItems: (supplier: string) => [
      [
        'Preise, Namen oder Rang anderer Bieter',
        'auch nicht „ihr liegt vorn“ oder „ihr seid zu teuer im Vergleich“',
      ],
      ['Ziel, Mandat und Soll-Kosten in Zahlen', 'nur freigegebene Argumente'],
      [
        'Etwas Bindendes',
        `Angebot bestätigt ein Mensch bei ${supplier}, vergeben wird nur in der Mappe`,
      ],
    ],
    release: 'Rahmen freigeben',
    continue: (round: number) => `Runde ${round} freigeben`,
    stop: 'Verhandlung stoppen',
    // VG-01 „Rahmen ändern“
    editFrame: 'Rahmen ändern',
    editHeading: 'Rahmen ändern',
    editNote:
      'Ändern hält die Verhandlung an. Erst wenn du den geänderten Rahmen mit Token freigibst, verhandeln die Agenten weiter.',
    fieldTarget: 'Ziel: höchstens so viel % über Soll',
    fieldArguments: 'Argumente',
    fieldVolume: 'Mengenzusage höchstens, Mio. € im Jahr',
    fieldRounds: 'Runden höchstens',
    saveFrame: 'Rahmen speichern',
    cancelEdit: 'Abbrechen',
    frameSaved: 'Rahmen geändert. Die Agenten warten, bis du ihn mit Token freigibst.',
    frameInvalid:
      'Bitte ein Ziel zwischen 0 und 50 %, mindestens ein Argument und eine Menge angeben.',
    frameSaveFailed: 'Der Rahmen ließ sich nicht speichern. Bitte noch einmal versuchen.',
    stopNote: 'Stoppen beendet die Runden sofort; das letzte bestätigte Angebot gilt weiter.',
    agentAllowed: (supplier: string) =>
      `${supplier} hat Verhandlungen durch Agenten in seinen Einstellungen zugelassen.`,
    agentHuman: (supplier: string) =>
      `${supplier} beantwortet die Runden selbst; Reziproq bereitet die Antwort dort vor.`,
    actionFailed: 'Das hat nicht geklappt. Bitte noch einmal versuchen.',
    statuses: {
      entwurf: 'Rahmen als Entwurf',
      laeuft: 'läuft',
      pause: 'wartet auf deine Freigabe',
      wartet: 'Antwort liegt beim Lieferanten',
      ziel: 'Ziel erreicht',
      ende: 'Runden ausgeschöpft',
      gestoppt: 'gestoppt',
    } as Record<string, string>,
    confirmed: (supplier: string) => `${supplier} hat das Angebot bestätigt.`,
    // Seite Vergabe
    nextFrameKicker: 'Als Nächstes · Rahmen von Reziproq vorbereitet',
    nextFrameTitle: (supplier: string) => `Verhandlung mit ${supplier} freigeben`,
    nextFrameText: (supplier: string) =>
      `Die Agenten verhandeln unverbindlich, höchstens 3 Runden, nur im Rahmen. Bindend wird erst das Angebot, das ${supplier} bestätigt.`,
    nextRunningKicker: 'Als Nächstes · Verhandlung läuft · unverbindlich',
    nextRunningTitle: (supplier: string, round: number, max: number) =>
      `${supplier}: Runde ${round} von ${max} zwischen den Agenten`,
    nextRunningText: (supplier: string) =>
      `Euer Agent verhandelt im freigegebenen Rahmen. Nach der letzten Runde bestätigt ${supplier} sein Angebot selbst; dann legt Reziproq die Vergabe als Mappe vor.`,
    seeFrame: 'Rahmen ansehen',
    seeNegotiation: 'Verhandlung ansehen',
    prepareAward: 'Vergabe vorbereiten',
    offerNegotiation: (round: number, max: number) =>
      `Verhandlung der Agenten, Runde ${round} von ${max}`,
  },
  en: {
    title: (supplier: string) => `Agent negotiation · ${supplier}`,
    subtitle: (round: number, max: number, supplier: string) =>
      join(
        'non-binding',
        round > 0 ? `round ${round} of ${max}` : `at most ${max} rounds`,
        `every message is also in the ${supplier} file`,
      ),
    close: 'Close',
    reziproqChip: 'Reziproq',
    loading: 'Loading the negotiation …',
    failed: 'The negotiation could not be loaded.',
    summaryHeading: 'Summarised by Reziproq',
    sources: (supplier: string) => ['Frame', 'Should cost', `Offer ${supplier}`],
    statement: (
      round: number,
      percent: string,
      volume: string | null,
      program: string | null,
      target: string,
      reached: boolean,
      supplier: string,
      gap: string,
    ) =>
      `After round ${round}: ${percent}${volume ? ` at ${volume}` : ''}${program ? ` and ${program}` : ''}. Your target (at most ${target} % above should cost) is ${reached ? 'reached' : 'not reached'}; ${supplier} is at ${gap} %.`,
    statementDraft: (supplier: string) =>
      `Reziproq prepared the frame for ${supplier}. The agents only negotiate once you release it.`,
    history: 'History · labelled the same on both sides',
    noRounds: 'No round yet. The first starts once the frame is released.',
    roundTitle: (round: number, when: string | null) =>
      when ? `Round ${round} · ${when}` : `Round ${round}`,
    by: (org: string, human: boolean) =>
      human ? `with Reziproq for ${org}` : `Reziproq for ${org}`,
    frameReleased: (by: string, at: string) => `Frame · released by ${by}, ${at}`,
    frameDraft: 'Frame · draft by Reziproq',
    private: 'private',
    target: 'Target',
    targetText: (value: string) => `at most ${value} % above should cost`,
    arguments: 'Arguments',
    argumentsText: (names: string) => `${names} · without should cost figures`,
    argumentNames: {
      galvanik: 'Plating',
      ausschuss: 'Scrap',
      material: 'Material',
      kupferklausel: 'Copper clause',
      lieferzeit: 'Lead time',
    },
    limits: 'Limits',
    limitsText: (volume: string, rounds: number) =>
      `Volume commitment at most ${volume} a year · no exclusivity · at most ${rounds} rounds`,
    program: 'In return',
    programText: (offer: string, goal: string) => `${offer} · target ${goal}`,
    never: 'What no agent ever says',
    neverChip: 'never',
    neverItems: (supplier: string) => [
      [
        'Prices, names or rank of other bidders',
        'not even “you are ahead” or “too expensive by comparison”',
      ],
      ['Target, mandate and should cost in figures', 'only released arguments'],
      [
        'Anything binding',
        `A person at ${supplier} confirms the offer; the award only happens in the folder`,
      ],
    ],
    release: 'Release frame',
    continue: (round: number) => `Release round ${round}`,
    stop: 'Stop negotiation',
    editFrame: 'Change frame',
    editHeading: 'Change frame',
    editNote:
      'Changing pauses the negotiation. The agents continue only after you release the changed frame with a token.',
    fieldTarget: 'Target: at most this many % above should cost',
    fieldArguments: 'Arguments',
    fieldVolume: 'Volume commitment at most, € m per year',
    fieldRounds: 'Rounds at most',
    saveFrame: 'Save frame',
    cancelEdit: 'Cancel',
    frameSaved: 'Frame changed. The agents wait until you release it with a token.',
    frameInvalid: 'Please enter a target between 0 and 50 %, at least one argument and a volume.',
    frameSaveFailed: 'The frame could not be saved. Please try again.',
    stopNote: 'Stopping ends the rounds at once; the last confirmed offer still applies.',
    agentAllowed: (supplier: string) =>
      `${supplier} allowed negotiation by agents in its settings.`,
    agentHuman: (supplier: string) =>
      `${supplier} answers the rounds itself; Reziproq prepares the answer there.`,
    actionFailed: 'That did not work. Please try again.',
    statuses: {
      entwurf: 'frame as draft',
      laeuft: 'running',
      pause: 'waiting for your release',
      wartet: 'answer is with the supplier',
      ziel: 'target reached',
      ende: 'rounds used up',
      gestoppt: 'stopped',
    } as Record<string, string>,
    confirmed: (supplier: string) => `${supplier} confirmed the offer.`,
    nextFrameKicker: 'Next · frame prepared by Reziproq',
    nextFrameTitle: (supplier: string) => `Release the negotiation with ${supplier}`,
    nextFrameText: (supplier: string) =>
      `The agents negotiate without binding anyone, at most 3 rounds, only within the frame. Only the offer ${supplier} confirms is binding.`,
    nextRunningKicker: 'Next · negotiation running · non-binding',
    nextRunningTitle: (supplier: string, round: number, max: number) =>
      `${supplier}: round ${round} of ${max} between the agents`,
    nextRunningText: (supplier: string) =>
      `Your agent negotiates within the released frame. After the last round ${supplier} confirms its offer itself; then Reziproq prepares the award folder.`,
    seeFrame: 'See frame',
    seeNegotiation: 'See negotiation',
    prepareAward: 'Prepare award',
    offerNegotiation: (round: number, max: number) => `Agent negotiation, round ${round} of ${max}`,
  },
});

export const inquiryMessages = defineMessages({
  de: {
    loading: 'Die Anfrage wird geladen …',
    failed: 'Die Anfrage konnte nicht geladen werden.',
    title: (title: string) => `Anfrage ${title}`,
    where: (customer: string, sent: string | null, offered: string | null) =>
      join(
        customer,
        sent ? `Anfrage vom ${sent}` : null,
        offered ? `euer Angebot vom ${offered}` : null,
      ),
    back: 'Kunden',
    confirmKicker: 'Als Nächstes · bindend für euch',
    confirmTitle: (percent: string, volume: string | null, program: string | null) =>
      `Angebot bestätigen: ${percent}${volume ? ` bei ${volume} im Jahr` : ''}${program ? `, mit ${program}` : ''}`,
    confirmText: (rounds: number, aboveFloor: boolean) =>
      `Euer Agent hat in ${rounds} ${rounds === 1 ? 'Runde' : 'Runden'} ${aboveFloor ? 'innerhalb eurer Untergrenze verhandelt' : 'verhandelt; das Ergebnis liegt unter eurer Untergrenze'}. Erst deine Bestätigung macht das Angebot verbindlich.`,
    confirm: 'Angebot bestätigen',
    confirmFailed: 'Das Bestätigen hat nicht geklappt. Bitte noch einmal versuchen.',
    outcome: (kind: 'zuschlag' | 'absage', text: string) =>
      `${kind === 'zuschlag' ? 'Zuschlag' : 'Absage'}: ${text}`,
    summaryHeading: 'Zusammengefasst von Reziproq',
    sources: (customer: string) => [`Anfrage ${customer}`, 'eure Kalkulation', 'Verlauf'],
    statement: (aboveFloor: boolean): string =>
      aboveFloor
        ? 'Das Ergebnis der Agenten liegt innerhalb eurer Untergrenze.'
        : 'Das Ergebnis der Agenten liegt unter eurer Untergrenze.',
    statementNone: 'Noch keine Verhandlung. Euer Angebot gilt, wie ihr es gesendet habt.',
    history: (customer: string) => `Verlauf mit ${customer} · gekennzeichnet`,
    noRounds: 'Noch keine Runde.',
    roundTitle: (round: number, when: string | null) =>
      when ? `Runde ${round} · ${when}` : `Runde ${round}`,
    by: (org: string, human: boolean) =>
      human ? `mit Reziproq für ${org}` : `Reziproq für ${org}`,
    draftChip: 'Entwurf von Reziproq',
    reziproqChip: 'Reziproq',
    send: 'Senden',
    sendFailed: 'Das Senden hat nicht geklappt.',
    requested: (customer: string) => `Was ${customer} angefragt hat`,
    requestTitle: (family: string, start: string) => `${family} ab ${start}`,
    mandatory: 'Pflicht',
    offers: 'Eure Angebote',
    offerTitle: (version: number, date: string) => `Fassung ${version} · ${date}`,
    offerDetail: (price: string, unit: string, capacity: string) =>
      `${price} je ${unit} · Kapazität ${capacity}`,
    offerStates: { confirmed: 'bestätigt', open: 'nicht bestätigt' },
    agent: 'Euer Agent in dieser Anfrage',
    agentTitle: 'Verhandlung durch euren Agenten',
    agentDetail: 'unverbindlich, höchstens 3 Runden, nur in dieser Akte',
    privateTitle: 'Nur für euch',
    privateChip: 'privat',
    floor: 'Untergrenze gegen heute in %',
    minVolume: 'gilt ab Menge im Jahr, Mio. €',
    note: 'Kalkulation',
    save: 'Speichern',
    saved: 'Gespeichert.',
    saveFailed: 'Das Speichern hat nicht geklappt.',
    hidden: (customer: string) =>
      `Der Agent von ${customer} sieht weder Untergrenze noch Kalkulation.`,
    neverTitle: 'Was ihr nie erfahrt',
    rule: 'Regel',
    neverText: (customer: string) =>
      `Andere Bieter, ihre Preise oder euren Rang. Und nichts aus der eigenen Seite von ${customer}: Ziel, Mandat, Soll-Kosten.`,
    section: (customer: string) => `Anfragen von ${customer}`,
    sectionDetail: (due: string | null, offered: boolean) =>
      join(due ? `Frist ${due}` : null, offered ? 'Angebot gesendet' : 'noch ohne Angebot'),
    outcomes: { zuschlag: 'Zuschlag', absage: 'Absage' },
  },
  en: {
    loading: 'Loading the request …',
    failed: 'The request could not be loaded.',
    title: (title: string) => `Request ${title}`,
    where: (customer: string, sent: string | null, offered: string | null) =>
      join(
        customer,
        sent ? `request of ${sent}` : null,
        offered ? `your offer of ${offered}` : null,
      ),
    back: 'Customers',
    confirmKicker: 'Next · binding for you',
    confirmTitle: (percent: string, volume: string | null, program: string | null) =>
      `Confirm offer: ${percent}${volume ? ` at ${volume} a year` : ''}${program ? `, with ${program}` : ''}`,
    confirmText: (rounds: number, aboveFloor: boolean) =>
      `Your agent negotiated in ${rounds} ${rounds === 1 ? 'round' : 'rounds'}${aboveFloor ? ' within your floor' : '; the result is below your floor'}. Only your confirmation makes the offer binding.`,
    confirm: 'Confirm offer',
    confirmFailed: 'Confirming did not work. Please try again.',
    outcome: (kind: 'zuschlag' | 'absage', text: string) =>
      `${kind === 'zuschlag' ? 'Award' : 'Rejection'}: ${text}`,
    summaryHeading: 'Summarised by Reziproq',
    sources: (customer: string) => [`Request ${customer}`, 'your calculation', 'History'],
    statement: (aboveFloor: boolean) =>
      aboveFloor
        ? 'The agents’ result is within your floor.'
        : 'The agents’ result is below your floor.',
    statementNone: 'No negotiation yet. Your offer stands as you sent it.',
    history: (customer: string) => `History with ${customer} · labelled`,
    noRounds: 'No round yet.',
    roundTitle: (round: number, when: string | null) =>
      when ? `Round ${round} · ${when}` : `Round ${round}`,
    by: (org: string, human: boolean) =>
      human ? `with Reziproq for ${org}` : `Reziproq for ${org}`,
    draftChip: 'Draft by Reziproq',
    reziproqChip: 'Reziproq',
    send: 'Send',
    sendFailed: 'Sending did not work.',
    requested: (customer: string) => `What ${customer} asked for`,
    requestTitle: (family: string, start: string) => `${family} from ${start}`,
    mandatory: 'Mandatory',
    offers: 'Your offers',
    offerTitle: (version: number, date: string) => `Version ${version} · ${date}`,
    offerDetail: (price: string, unit: string, capacity: string) =>
      `${price} per ${unit} · capacity ${capacity}`,
    offerStates: { confirmed: 'confirmed', open: 'not confirmed' },
    agent: 'Your agent in this request',
    agentTitle: 'Negotiation by your agent',
    agentDetail: 'non-binding, at most 3 rounds, only in this file',
    privateTitle: 'Only for you',
    privateChip: 'private',
    floor: 'Floor against today in %',
    minVolume: 'applies from volume a year, €m',
    note: 'Calculation',
    save: 'Save',
    saved: 'Saved.',
    saveFailed: 'Saving did not work.',
    hidden: (customer: string) => `${customer}’s agent sees neither floor nor calculation.`,
    neverTitle: 'What you never learn',
    rule: 'Rule',
    neverText: (customer: string) =>
      `Other bidders, their prices or your rank. And nothing from ${customer}’s own side: target, mandate, should cost.`,
    section: (customer: string) => `Requests from ${customer}`,
    sectionDetail: (due: string | null, offered: boolean) =>
      join(due ? `due ${due}` : null, offered ? 'offer sent' : 'no offer yet'),
    outcomes: { zuschlag: 'Award', absage: 'Rejection' },
  },
});
