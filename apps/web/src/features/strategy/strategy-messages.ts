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
    valueLater: 'Den Wert rechnet die Wert-Engine mit der Freigabe-Mappe.',
    awards: 'Vergaben',
    checks: (list: string) => `Prüffragen: ${list}`,
    mandates: 'Vorschau der Mandat-Änderungen',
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
    valueLater: 'The value engine calculates the value with the approval folder.',
    awards: 'Awards',
    checks: (list: string) => `Checks: ${list}`,
    mandates: 'Preview of mandate changes',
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
