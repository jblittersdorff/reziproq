import type { StrategyItemBody, StrategyVersionStatus } from '@reziproq/shared';
import { defineMessages } from '@/lib/i18n';

// ST-01 (K6-a, Vorlage K6-Strategie): Texte der Seite Strategie in vier Teilen.

type Dimension = NonNullable<StrategyItemBody['dimension']>;
type TargetType = NonNullable<StrategyItemBody['targetType']>;
type Relation = NonNullable<StrategyItemBody['relation']>;

const deCount = (count: number) =>
  ['Keine', 'Einen', 'Zwei', 'Drei', 'Vier', 'Fünf'][count] ?? String(count);
const enCount = (count: number) =>
  ['No', 'One', 'Two', 'Three', 'Four', 'Five'][count] ?? String(count);

export const strategyMessages = defineMessages({
  de: {
    title: (group: string, year: number) => `Strategie ${group} ${year}`,
    titleLoading: 'Strategie',
    loading: 'Strategie wird geladen',
    failed: 'Die Strategie konnte nicht geladen werden.',
    retryFailed: 'Hat nicht geklappt. Bitte noch einmal.',
    statuses: {
      entwurf: 'Entwurf',
      vorgelegt: 'vorgelegt',
      freigegeben: 'gilt',
      wiedervorlage: 'Wiedervorlage',
      abgeloest: 'abgelöst',
    } satisfies Record<StrategyVersionStatus, string>,
    version: (number: number) => `Version ${number}`,
    from: (version: number, date: string) => `fortgeschrieben aus Version ${version} vom ${date}`,
    release: (date: string) => `Freigabe ${date}`,
    released: (date: string) => `freigegeben am ${date}`,
    newer: (version: number) => `Zur aktuellen Version ${version}`,
    partsLabel: 'Teile der Strategie',
    partNow: 'jetzt',
    partDone: 'bestätigt',
    parts: ['Rahmen und Ziele', 'Lage', 'Richtung', 'Umsetzung'],
    partHeading: (part: number, name: string) => `${part} · ${name}`,
    richtungLong: 'Stärken, Schwächen, Chancen, Risiken',
    partStates: {
      confirmed: (date: string) => `bestätigt ${date}`,
      jetzt: 'jetzt',
      entwurf: 'Entwurf',
    },
    summary: {
      frame: (team: number, groups: number, goals: number, dims: number, deferred: number) =>
        `Team ${team}, ${groups} ${groups === 1 ? 'Produktgruppe' : 'Produktgruppen'}, ${goals} ${goals === 1 ? 'Ziel' : 'Ziele'} in ${dims} ${dims === 1 ? 'Dimension' : 'Dimensionen'}, ${deferred} zurückgestellt`,
      situation: (publicSources: number) =>
        `Intern, Lieferanten, Markt · aus euren Daten und ${publicSources} öffentlichen Quellen`,
      direction: (entries: number, levers: number, open: number) =>
        `${entries} ${entries === 1 ? 'Eintrag' : 'Einträge'} in Stärken, Schwächen, Chancen, Risiken, ${levers} Hebel${open > 0 ? `, ${open} offen` : ''}, Supplier Map`,
      execution: (initiatives: number, awards: number, mandates: number, draft: boolean) =>
        `${initiatives} ${initiatives === 1 ? 'Initiative' : 'Initiativen'}, ${awards} ${awards === 1 ? 'Vergabe' : 'Vergaben'}, Mandat-Änderungen für ${mandates} Lieferanten${draft ? ' · alles Entwurf von Reziproq' : ''}`,
      empty: 'Noch keine Aussagen',
    },
    open: (part: number) => `Teil ${part} öffnen`,
    next: {
      kicker: (due: string | null) => `Als Nächstes · Team${due ? ` · bis ${due}` : ''}`,
      suggestions: (count: number, levers: boolean) =>
        levers
          ? `${deCount(count)} ${count === 1 ? 'vorgeschlagenen Hebel' : 'vorgeschlagene Hebel'} prüfen`
          : `${deCount(count)} ${count === 1 ? 'Vorschlag' : 'Vorschläge'} prüfen`,
      suggestionsText: (pairs: string | null, part: number) =>
        `${pairs ? `Für ${pairs} hat Reziproq Hebel und Initiativen entworfen. ` : ''}Danach ist Teil ${part} fertig${part < 4 ? ` und Teil ${part + 1} kann bestätigt werden` : ''}.`,
      review: 'Vorschläge prüfen',
      questions: (count: number) => `Fragen an das Team · ${count}`,
      confirmTitle: (part: number, name: string) => `Teil ${part} „${name}“ bestätigen`,
      confirmText:
        'Alle Vorschläge sind entschieden. Mit der Bestätigung zählt der Teil für die Freigabe.',
      confirm: 'Bestätigen',
      waitTitle: (part: number, name: string) => `Teil ${part} „${name}“ wartet auf Bestätigung`,
      waitText: 'Bestätigen können der Lead der Warengruppe und der Commodity Manager.',
      look: 'Teil ansehen',
    },
    confirmed: (part: number) => `Teil ${part} bestätigt.`,
    decided: {
      uebernehmen: (title: string) => `„${title}“ übernommen.`,
      verwerfen: (title: string) => `„${title}“ verworfen.`,
    },
    take: 'Übernehmen',
    discard: 'Verwerfen',
    takeLabel: (title: string) => `„${title}“ übernehmen`,
    discardLabel: (title: string) => `„${title}“ verwerfen`,
    itemStates: {
      vorschlag: 'Vorschlag',
      gewaehlt: 'gewählt',
      bestaetigt: 'bestätigt',
      verworfen: 'verworfen',
    },
    fromReziproq: 'Entwurf von Reziproq',
    sources: (labels: string) => `Quellen: ${labels}`,
    guide: (part: number) => `Leitfragen zu Teil ${part}`,
    guideTitle: 'Leitfragen',
    // Teil 1
    team: 'Team',
    productGroups: 'Produktgruppen',
    milestones: 'Meilensteine',
    goals: 'Ziele · Ist → nächstes Jahr → Ziel',
    deferred: 'Zurückgestellt',
    reason: 'Begründung der Auswahl',
    dimensions: {
      lieferkette: 'Lieferkette',
      qualitaet: 'Qualität',
      kosten: 'Kosten',
      technologie: 'Technologie',
      nachhaltigkeit: 'Nachhaltigkeit',
    } satisfies Record<Dimension, string>,
    goal: (metric: string | null, values: string, due: string | null) =>
      `${metric ? `${metric} · ` : ''}${values}${due ? ` · bis ${due}` : ''}`,
    deferredBecause: (reason: string) => `zurückgestellt: ${reason}`,
    // Teil 2
    sections: { intern: 'Intern', lieferanten: 'Lieferanten', markt: 'Markt' },
    force: (today: string, future: string) => `heute ${today} · in 3 bis 5 Jahren ${future}`,
    // Teil 3
    quadrants: {
      s: { label: 'S · Stärken', intro: 'intern · hilft euren Zielen', name: 'Stärke' },
      w: { label: 'W · Schwächen', intro: 'intern · bremst eure Ziele', name: 'Schwäche' },
      o: { label: 'O · Chancen', intro: 'extern', name: 'Chance' },
      t: { label: 'T · Risiken', intro: 'extern', name: 'Risiko' },
    },
    levers: (count: number) => `Hebel · ${count}`,
    lowCertainty: 'Sicherheit niedrig',
    pairingNote:
      'Eine Paarung verbindet eine Stärke oder Schwäche mit einer Chance oder einem Risiko. Vorschläge von Reziproq zählen erst, wenn das Team sie übernimmt.',
    map: (year: number) => `Supplier Map · Anteil und Soll-Typ bis ${year}`,
    targetTypes: {
      hoch: 'Hoher Impact',
      mittel: 'Mittlerer Impact',
      niedrig: 'Niedriger Impact',
      beenden: 'beenden',
    } satisfies Record<TargetType, string>,
    relations: {
      stark: 'Beziehung stark',
      ausbaufaehig: 'Beziehung ausbaufähig',
      schwach: 'Beziehung schwach',
    } satisfies Record<Relation, string>,
    share: (now: number, target: number) => `Anteil ${now} → ${target} %`,
    ended: (year: number) => `beendet bis ${year}`,
    trendUp: 'steigt',
    trendOut: 'aus',
    // Teil 4
    initiatives: 'Initiativen',
    valueLabel: 'Wert der Strategie · gerechnet von der Wert-Engine',
    range: (low: string, high: string) => (low === high ? low : `${low} bis ${high}`),
    basisVolume: (volume: string, low: string, high: string) =>
      `${volume} × ${low === high ? low : `${low} bis ${high}`} %`,
    basisShare: (amount: string, percent: string, of: string) => `${amount} × ${percent} % ${of}`,
    total: (type: string) => `Zusammen, ${type} · gerundet`,
    valueTypes: {
      ebit: 'EBIT',
      kostenvermeidung: 'Kostenvermeidung',
      cash: 'Cash',
      versorgung: 'Versorgung',
    },
    uncounted: (titles: string) =>
      `${titles} mit Sicherheit niedrig ${titles.includes(',') ? 'stehen' : 'steht'} nicht in der Summe.`,
    approx: (text: string) => `≈ ${text}`,
    awards: 'Vergaben',
    checks: (list: string) => `Prüffragen: ${list}`,
    mandates: 'Vorschau der Mandat-Änderungen',
    shareRules: 'Regeln für Anteile',
    // Rechte Spalte
    changes: (version: number, count: number) => `Seit Version ${version} geändert · ${count}`,
    noChanges: 'Nichts geändert',
    viewVersion: (version: number) => `Version ${version} ansehen`,
    change: {
      newItem: 'neu',
      fromSignal: 'aus dem Marktsignal',
    },
    changeTitle: {
      hebel: (name: string) => `Hebel „${name}“`,
      initiative: (name: string) => `Initiative „${name}“`,
      swot: (quadrant: string, code: string, name: string) => `${quadrant} ${code} ${name}`,
    },
    questions: (count: number) => `Fragen an das Team · ${count}`,
    questionTo: (name: string, topic: string | null) =>
      `an ${name}${topic ? ` · für ${topic}` : ''}`,
    answer: (text: string) => `Antwort: ${text}`,
    unknown: 'Weiß ich nicht · offen',
    answerLabel: (question: string) => `Antwort auf „${question}“`,
    send: 'Antworten',
    dontKnow: 'Weiß ich nicht',
    answered: 'Antwort gespeichert.',
    answeredBy: (name: string) => `beantwortet von ${name}`,
    continueKicker: 'Als Nächstes · Lead der Warengruppe',
    continueTitle: (version: number) => `Aus Version ${version} einen Entwurf fortschreiben`,
    continueText:
      'Der Entwurf übernimmt alle Aussagen dieser Version. Reziproq ergänzt, was sich seit der Freigabe geändert hat; gültig wird er erst mit der nächsten Freigabe.',
    continueAction: 'Entwurf fortschreiben',
    draftCreated: (version: number) => `Version ${version} als Entwurf angelegt.`,
    unknownNote:
      '„Weiß ich nicht“ ist eine gültige Antwort. Reziproq markiert die Stelle dann als offen.',
    folder: {
      title: (group: string) => `Strategie ${group} freigeben`,
      where: (
        board: string | null,
        date: string | null,
        version: number,
        presenter: string | null,
      ) =>
        [board, date, `Version ${version}`, presenter ? `Vorlage von ${presenter}` : null]
          .filter(Boolean)
          .join(' · '),
      kicker: 'Als Nächstes · Beschluss festhalten',
      title2: (version: number) =>
        `Das Gremium hat zugestimmt: Version ${version} als freigegeben festhalten`,
      text: (count: number) =>
        `Mit deinem Klick gilt die Strategie. Reziproq leitet danach Mandat-Vorschläge für ${count} Lieferanten ab; die zuständigen Personen bestätigen sie einzeln.`,
      release: 'Freigegeben festhalten',
      conditionsAction: 'Mit Auflagen festhalten',
      resubmitAction: 'Wiedervorlage festhalten',
      decision: 'Beschluss',
      board: 'Gremium',
      boardDefault: 'Leitungsgremium Einkauf',
      date: 'Datum',
      time: 'Uhrzeit',
      note: 'Notiz (optional)',
      conditions: 'Auflagen, eine je Zeile',
      resubmitOn: 'Wiedervorlage am',
      notReady: 'Erst wenn alle vier Teile bestätigt sind, lässt sich die Freigabe festhalten.',
      toStrategy: 'Zur Strategie',
      onlyLead: (lead: string) => `Den Beschluss hält ${lead} fest, der Lead der Warengruppe.`,
      released: (date: string, board: string | null) =>
        `Freigegeben am ${date}${board ? ` · ${board}` : ''}`,
      withConditions: (list: string) => `Mit Auflagen: ${list}`,
      resubmit: (date: string) => `Wiedervorlage am ${date}`,
      core: 'Entwurf von Reziproq · aus euren bestätigten Teilen, ohne neue Inhalte',
      today: 'Heute',
      goal: 'Ziel',
      way: 'Weg',
      signoffs: 'Unterschriften',
      confirmedPart: (part: string, date: string) => `bestätigt ${part} · ${date}`,
      after: 'Was danach passiert',
      afterRows: {
        release: ['Freigabe festhalten', 'du, jetzt'],
        mandates: (count: number) => [
          `Mandat-Vorschläge für ${count} Lieferanten`,
          'Reziproq, gleich danach',
        ],
        plans: ['Lieferantenpläne und Vergaben', 'folgen der Strategie'],
        review: (date: string | null) => ['Quartals-Review', date ?? 'Termin folgt'],
      },
      mandates: 'Mandat-Vorschläge · Vorschau',
      guardrail: 'Leitplanke',
      guardrailChip: 'Regel',
      guardrailText:
        'Die Freigabe ist bindend und braucht deine Bestätigung. Mandate entstehen nur als Vorschläge; gültig werden sie erst mit der Bestätigung der zuständigen Person.',
      done: {
        freigegeben: 'Strategie freigegeben. Sie gilt ab jetzt.',
        auflagen: 'Mit Auflagen freigegeben.',
        wiedervorlage: 'Wiedervorlage festgehalten.',
      },
      failed: 'Hat nicht geklappt. Bitte noch einmal.',
    },
    openFolder: 'Mappe öffnen',
    folderLead: 'Der Lead der Warengruppe',
    folderKicker: (date: string | null) => `Als Nächstes · Freigabe${date ? ` ${date}` : ''}`,
    folderTitle: 'Alle vier Teile bestätigt: Strategie freigeben',
    folderText: (lead: string) =>
      `${lead} hält den Beschluss in der Mappe fest; erst dann gilt die Strategie.`,
    author: {
      emptyTitle: (group: string) => `Für ${group} gibt es noch keine Strategie`,
      emptyText:
        'Reziproq schreibt aus euren Daten einen ersten Entwurf aller vier Teile. Euer Team prüft, übernimmt und bestätigt.',
      open: 'Entwurf erstellen lassen',
      title: (group: string) => `Strategie für ${group} entwerfen lassen`,
      subtitle:
        'Reziproq schreibt einen ersten Entwurf aller vier Teile. Nichts zählt, bis euer Team bestätigt.',
      close: 'Schließen',
      data: 'Welche Daten bereitliegen',
      present: 'vorhanden',
      missing: 'fehlt',
      items: {
        spend: (year: number) => `Spend ${year - 1} und ${year}`,
        rating: 'Bewertungsrunde der Warengruppe',
        parent: (year: number) => `Einkaufsstrategie ${year}`,
        costs: 'Kostenaufschlüsselung',
        roadmap: 'Technologie- und Standortplanung',
      },
      details: {
        spend: (spend: string, suppliers: number) => `${spend} · ${suppliers} Lieferanten`,
        spendMissing: 'Ohne Spend der letzten zwei Jahre startet der Entwurf nicht',
        rating: 'Grundlage für die Segmente',
        ratingMissing: 'Reziproq fragt das Team; bis dahin bleiben die Segmente leer',
        parentMissing: (lead: string) => `Reziproq fragt ${lead}; die Ziele bleiben offen`,
        costsMissing: 'Reziproq fragt das Team; ohne sie bleibt die Kostensicht unsicher',
        roadmapMissing: (lead: string) => `Reziproq fragt ${lead}`,
      },
      perPart: 'Was Reziproq je Teil tut',
      parts: [
        'Team und Produktgruppen übernehmen; Ziele fragt Reziproq beim Lead an',
        'intern und Lieferanten aus euren Daten, jede Aussage mit Quelle',
        'Supplier Map mit den Anteilen von heute als Vorschlag',
        'Initiativen aus euren Beziehungen als Vorschlag',
      ],
      rule: 'Segmente, Soll-Typ, Verantwortliche und die Freigabe. Was nicht in euren Daten steht, fragt Reziproq; „Weiß ich nicht“ ist eine gültige Antwort.',
      duration: 'Dauer',
      durationText: 'wenige Sekunden · der Entwurf steht danach auf dieser Seite',
      team: 'Team',
      teamText: (lead: string | null, others: number) =>
        `${lead ? `${lead} (Lead)` : 'Das Team'}${others > 0 ? ` und ${others} weitere` : ''} sehen den Entwurf in der Warengruppe`,
      start: 'Entwurf starten',
      later: 'Später',
      blocked: {
        entwurf_offen: 'Für dieses Jahr gibt es schon eine Version.',
        spend_fehlt: 'Ohne Spend der letzten zwei Jahre startet der Entwurf nicht.',
        keine_berechtigung: 'Starten können Lead und Commodity Manager der Warengruppe.',
      },
      created: 'Entwurf von Reziproq angelegt. Prüft die Vorschläge Teil für Teil.',
      someone: 'den Lead',
    },
    rule: 'Was Reziproq nicht entscheidet',
    ruleChip: 'Regel',
    ruleText:
      'Segmente kommen aus eurer Bewertungsrunde. Soll-Typ, Verantwortliche und Freigabe schlägt Reziproq nur vor.',
    run: 'Lauf',
    continued: (date: string) => `Fortgeschrieben ${date}`,
    notContinued: 'Noch nicht fortgeschrieben',
    runDetail: (note: string | null, sources: number) =>
      `${note ? `${note} · ` : ''}${sources} Quellen`,
  },
  en: {
    title: (group: string, year: number) => `Strategy ${group} ${year}`,
    titleLoading: 'Strategy',
    loading: 'Loading strategy',
    failed: 'The strategy could not be loaded.',
    retryFailed: 'That did not work. Please try again.',
    statuses: {
      entwurf: 'Draft',
      vorgelegt: 'submitted',
      freigegeben: 'valid',
      wiedervorlage: 'resubmission',
      abgeloest: 'superseded',
    } satisfies Record<StrategyVersionStatus, string>,
    version: (number: number) => `Version ${number}`,
    from: (version: number, date: string) => `continued from version ${version} of ${date}`,
    release: (date: string) => `Approval ${date}`,
    released: (date: string) => `approved on ${date}`,
    newer: (version: number) => `To the current version ${version}`,
    partsLabel: 'Parts of the strategy',
    partNow: 'now',
    partDone: 'confirmed',
    parts: ['Frame and goals', 'Situation', 'Direction', 'Execution'],
    partHeading: (part: number, name: string) => `${part} · ${name}`,
    richtungLong: 'Strengths, weaknesses, opportunities, threats',
    partStates: {
      confirmed: (date: string) => `confirmed ${date}`,
      jetzt: 'now',
      entwurf: 'Draft',
    },
    summary: {
      frame: (team: number, groups: number, goals: number, dims: number, deferred: number) =>
        `Team ${team}, ${groups} product groups, ${goals} goals in ${dims} dimensions, ${deferred} deferred`,
      situation: (publicSources: number) =>
        `Internal, suppliers, market · from your data and ${publicSources} public sources`,
      direction: (entries: number, levers: number, open: number) =>
        `${entries} entries in strengths, weaknesses, opportunities, threats, ${levers} levers${open > 0 ? `, ${open} open` : ''}, supplier map`,
      execution: (initiatives: number, awards: number, mandates: number, draft: boolean) =>
        `${initiatives} initiatives, ${awards} awards, mandate changes for ${mandates} suppliers${draft ? ' · all drafted by Reziproq' : ''}`,
      empty: 'No statements yet',
    },
    open: (part: number) => `Open part ${part}`,
    next: {
      kicker: (due: string | null) => `Next · team${due ? ` · by ${due}` : ''}`,
      suggestions: (count: number, levers: boolean) =>
        levers
          ? `Review ${enCount(count).toLowerCase()} suggested ${count === 1 ? 'lever' : 'levers'}`
          : `Review ${enCount(count).toLowerCase()} ${count === 1 ? 'suggestion' : 'suggestions'}`,
      suggestionsText: (pairs: string | null, part: number) =>
        `${pairs ? `For ${pairs} Reziproq drafted levers and initiatives. ` : ''}After that part ${part} is done${part < 4 ? ` and part ${part + 1} can be confirmed` : ''}.`,
      review: 'Review suggestions',
      questions: (count: number) => `Questions for the team · ${count}`,
      confirmTitle: (part: number, name: string) => `Confirm part ${part} “${name}”`,
      confirmText: 'All suggestions are decided. Once confirmed, the part counts for the approval.',
      confirm: 'Confirm',
      waitTitle: (part: number, name: string) => `Part ${part} “${name}” awaits confirmation`,
      waitText: 'The lead of the category and the commodity manager can confirm it.',
      look: 'View part',
    },
    confirmed: (part: number) => `Part ${part} confirmed.`,
    decided: {
      uebernehmen: (title: string) => `“${title}” adopted.`,
      verwerfen: (title: string) => `“${title}” discarded.`,
    },
    take: 'Adopt',
    discard: 'Discard',
    takeLabel: (title: string) => `Adopt “${title}”`,
    discardLabel: (title: string) => `Discard “${title}”`,
    itemStates: {
      vorschlag: 'Suggestion',
      gewaehlt: 'chosen',
      bestaetigt: 'confirmed',
      verworfen: 'discarded',
    },
    fromReziproq: 'Draft by Reziproq',
    sources: (labels: string) => `Sources: ${labels}`,
    guide: (part: number) => `Guiding questions for part ${part}`,
    guideTitle: 'Guiding questions',
    team: 'Team',
    productGroups: 'Product groups',
    milestones: 'Milestones',
    goals: 'Goals · actual → next year → target',
    deferred: 'Deferred',
    reason: 'Why these goals',
    dimensions: {
      lieferkette: 'Supply chain',
      qualitaet: 'Quality',
      kosten: 'Cost',
      technologie: 'Technology',
      nachhaltigkeit: 'Sustainability',
    } satisfies Record<Dimension, string>,
    goal: (metric: string | null, values: string, due: string | null) =>
      `${metric ? `${metric} · ` : ''}${values}${due ? ` · by ${due}` : ''}`,
    deferredBecause: (reason: string) => `deferred: ${reason}`,
    sections: { intern: 'Internal', lieferanten: 'Suppliers', markt: 'Market' },
    force: (today: string, future: string) => `today ${today} · in 3 to 5 years ${future}`,
    quadrants: {
      s: { label: 'S · Strengths', intro: 'internal · helps your goals', name: 'Strength' },
      w: { label: 'W · Weaknesses', intro: 'internal · slows your goals', name: 'Weakness' },
      o: { label: 'O · Opportunities', intro: 'external', name: 'Opportunity' },
      t: { label: 'T · Threats', intro: 'external', name: 'Threat' },
    },
    levers: (count: number) => `Levers · ${count}`,
    lowCertainty: 'low certainty',
    pairingNote:
      'A pairing links a strength or weakness with an opportunity or threat. Suggestions by Reziproq only count once the team adopts them.',
    map: (year: number) => `Supplier map · share and target type until ${year}`,
    targetTypes: {
      hoch: 'High impact',
      mittel: 'Medium impact',
      niedrig: 'Low impact',
      beenden: 'phase out',
    } satisfies Record<TargetType, string>,
    relations: {
      stark: 'relationship strong',
      ausbaufaehig: 'relationship can grow',
      schwach: 'relationship weak',
    } satisfies Record<Relation, string>,
    share: (now: number, target: number) => `Share ${now} → ${target} %`,
    ended: (year: number) => `phased out by ${year}`,
    trendUp: 'rises',
    trendOut: 'out',
    initiatives: 'Initiatives',
    valueLabel: 'Value of the strategy · calculated by the value engine',
    range: (low: string, high: string) => (low === high ? low : `${low} to ${high}`),
    basisVolume: (volume: string, low: string, high: string) =>
      `${volume} × ${low === high ? low : `${low} to ${high}`} %`,
    basisShare: (amount: string, percent: string, of: string) => `${amount} × ${percent} % ${of}`,
    total: (type: string) => `Together, ${type} · rounded`,
    valueTypes: {
      ebit: 'EBIT',
      kostenvermeidung: 'Cost avoidance',
      cash: 'Cash',
      versorgung: 'Supply',
    },
    uncounted: (titles: string) =>
      `${titles} with low certainty ${titles.includes(',') ? 'are' : 'is'} not in the sum.`,
    approx: (text: string) => `≈ ${text}`,
    awards: 'Awards',
    checks: (list: string) => `Checks: ${list}`,
    mandates: 'Preview of mandate changes',
    shareRules: 'Rules for shares',
    changes: (version: number, count: number) => `Changed since version ${version} · ${count}`,
    noChanges: 'Nothing changed',
    viewVersion: (version: number) => `View version ${version}`,
    change: {
      newItem: 'new',
      fromSignal: 'from the market signal',
    },
    changeTitle: {
      hebel: (name: string) => `Lever “${name}”`,
      initiative: (name: string) => `Initiative “${name}”`,
      swot: (quadrant: string, code: string, name: string) => `${quadrant} ${code} ${name}`,
    },
    questions: (count: number) => `Questions for the team · ${count}`,
    questionTo: (name: string, topic: string | null) =>
      `to ${name}${topic ? ` · for ${topic}` : ''}`,
    answer: (text: string) => `Answer: ${text}`,
    unknown: 'Don’t know · open',
    answerLabel: (question: string) => `Answer to “${question}”`,
    send: 'Answer',
    dontKnow: 'Don’t know',
    answered: 'Answer saved.',
    answeredBy: (name: string) => `answered by ${name}`,
    continueKicker: 'Next · lead of the category',
    continueTitle: (version: number) => `Continue a draft from version ${version}`,
    continueText:
      'The draft takes over all statements of this version. Reziproq adds what changed since approval; it only becomes valid with the next approval.',
    continueAction: 'Continue draft',
    draftCreated: (version: number) => `Version ${version} created as draft.`,
    unknownNote: '“Don’t know” is a valid answer. Reziproq then marks the spot as open.',
    folder: {
      title: (group: string) => `Approve strategy ${group}`,
      where: (
        board: string | null,
        date: string | null,
        version: number,
        presenter: string | null,
      ) =>
        [board, date, `Version ${version}`, presenter ? `submitted by ${presenter}` : null]
          .filter(Boolean)
          .join(' · '),
      kicker: 'Next · record the decision',
      title2: (version: number) => `The board agreed: record version ${version} as approved`,
      text: (count: number) =>
        `With your click the strategy is valid. Reziproq then derives mandate suggestions for ${count} suppliers; the people responsible confirm them one by one.`,
      release: 'Record approval',
      conditionsAction: 'Record with conditions',
      resubmitAction: 'Record resubmission',
      decision: 'Decision',
      board: 'Board',
      boardDefault: 'Purchasing leadership board',
      date: 'Date',
      time: 'Time',
      note: 'Note (optional)',
      conditions: 'Conditions, one per line',
      resubmitOn: 'Resubmit on',
      notReady: 'The approval can only be recorded once all four parts are confirmed.',
      toStrategy: 'To the strategy',
      onlyLead: (lead: string) => `${lead}, the lead of the category, records the decision.`,
      released: (date: string, board: string | null) =>
        `Approved on ${date}${board ? ` · ${board}` : ''}`,
      withConditions: (list: string) => `With conditions: ${list}`,
      resubmit: (date: string) => `Resubmission on ${date}`,
      core: 'Draft by Reziproq · from your confirmed parts, no new content',
      today: 'Today',
      goal: 'Goal',
      way: 'Way',
      signoffs: 'Sign-offs',
      confirmedPart: (part: string, date: string) => `confirmed ${part} · ${date}`,
      after: 'What happens next',
      afterRows: {
        release: ['Record approval', 'you, now'],
        mandates: (count: number) => [
          `Mandate suggestions for ${count} suppliers`,
          'Reziproq, right after',
        ],
        plans: ['Supplier plans and awards', 'follow the strategy'],
        review: (date: string | null) => ['Quarterly review', date ?? 'date follows'],
      },
      mandates: 'Mandate suggestions · preview',
      guardrail: 'Guardrail',
      guardrailChip: 'Rule',
      guardrailText:
        'The approval is binding and needs your confirmation. Mandates only arise as suggestions; they become valid once the person responsible confirms them.',
      done: {
        freigegeben: 'Strategy approved. It is valid from now on.',
        auflagen: 'Approved with conditions.',
        wiedervorlage: 'Resubmission recorded.',
      },
      failed: 'That did not work. Please try again.',
    },
    openFolder: 'Open folder',
    folderLead: 'The lead of the category',
    folderKicker: (date: string | null) => `Next · approval${date ? ` ${date}` : ''}`,
    folderTitle: 'All four parts confirmed: approve the strategy',
    folderText: (lead: string) =>
      `${lead} records the decision in the folder; only then is the strategy valid.`,
    author: {
      emptyTitle: (group: string) => `There is no strategy for ${group} yet`,
      emptyText:
        'Reziproq writes a first draft of all four parts from your data. Your team reviews, adopts and confirms.',
      open: 'Have a draft written',
      title: (group: string) => `Have the strategy for ${group} drafted`,
      subtitle:
        'Reziproq writes a first draft of all four parts. Nothing counts until your team confirms.',
      close: 'Close',
      data: 'Which data is available',
      present: 'available',
      missing: 'missing',
      items: {
        spend: (year: number) => `Spend ${year - 1} and ${year}`,
        rating: 'Rating round of the category',
        parent: (year: number) => `Purchasing strategy ${year}`,
        costs: 'Cost breakdown',
        roadmap: 'Technology and site planning',
      },
      details: {
        spend: (spend: string, suppliers: number) => `${spend} · ${suppliers} suppliers`,
        spendMissing: 'Without spend for the last two years the draft does not start',
        rating: 'Basis for the segments',
        ratingMissing: 'Reziproq asks the team; until then the segments stay empty',
        parentMissing: (lead: string) => `Reziproq asks ${lead}; the goals stay open`,
        costsMissing: 'Reziproq asks the team; without it the cost view stays uncertain',
        roadmapMissing: (lead: string) => `Reziproq asks ${lead}`,
      },
      perPart: 'What Reziproq does per part',
      parts: [
        'Take over team and product groups; Reziproq asks the lead for goals',
        'Internal and suppliers from your data, every statement with a source',
        'Supplier map with today’s shares as a suggestion',
        'Initiatives from your relationships as suggestions',
      ],
      rule: 'Segments, target type, owners and approval. What is not in your data, Reziproq asks; “don’t know” is a valid answer.',
      duration: 'Duration',
      durationText: 'a few seconds · the draft then appears on this page',
      team: 'Team',
      teamText: (lead: string | null, others: number) =>
        `${lead ? `${lead} (lead)` : 'The team'}${others > 0 ? ` and ${others} more` : ''} see the draft in the category`,
      start: 'Start draft',
      later: 'Later',
      blocked: {
        entwurf_offen: 'There is already a version for this year.',
        spend_fehlt: 'Without spend for the last two years the draft does not start.',
        keine_berechtigung: 'The lead and commodity manager of the category can start it.',
      },
      created: 'Draft by Reziproq created. Review the suggestions part by part.',
      someone: 'the lead',
    },
    rule: 'What Reziproq does not decide',
    ruleChip: 'Rule',
    ruleText:
      'Segments come from your rating round. Reziproq only suggests target type, owners and approval.',
    run: 'Run',
    continued: (date: string) => `Continued ${date}`,
    notContinued: 'Not continued yet',
    runDetail: (note: string | null, sources: number) =>
      `${note ? `${note} · ` : ''}${sources} sources`,
  },
});
