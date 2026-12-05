import { defineMessages } from '@/lib/i18n';

// SZ-01 (K8-c.2, Vorlagen K8-Anteile und K8-Szenarien): Mappe „Anteile anpassen“ und Blatt
// „Szenarien“. Versorgung, Einzelquelle und EBIT stehen nebeneinander und werden nie verrechnet.

export const shareMessages = defineMessages({
  de: {
    back: 'Heute',
    title: (group: string, year: number) => `Anteile ${group} ${year} anpassen`,
    where: (lead: string | null, trigger: string | null, date: string) =>
      [
        lead ? `Mappe für ${lead} · Lead Warengruppe` : null,
        trigger ? `Anlass: Hypothese ${trigger} gefährdet` : null,
        date,
      ]
        .filter(Boolean)
        .join(' · '),
    loading: 'Mappe wird geladen',
    failed: 'Die Mappe ließ sich nicht laden.',
    nextKicker: 'Als Nächstes · Empfehlung von Reziproq',
    nextTitle: (key: string, title: string, detail: string) => `${key}: ${title}, ${detail}`,
    nextText: (supply: string, ebit: string, single: string, limit: string) =>
      `So bleibt die Versorgung bei ${supply} %. Es kostet ${ebit}; der Anteil mit nur einer Quelle bleibt mit ${single} % unter der Grenze von ${limit} %.`,
    decide: (key: string) => `${key} entscheiden`,
    scenarios: 'Szenarien rechnen',
    decided: (key: string, by: string, date: string) =>
      `Entschieden: ${key}, von ${by} am ${date}.`,
    decideFailed: 'Das ließ sich nicht entscheiden. Bitte noch einmal.',
    summaryHeading: 'Zusammengefasst von Reziproq',
    statement: (gap: string, ways: number, recommended: string | null) =>
      `Ohne Änderung fehlen bis zu ${gap} % Kapazität. ${ways === 1 ? 'Ein Weg hält' : `${ways} Wege halten`} die Regeln der Strategie ein${recommended ? `; ${recommended} schließt die Lücke am sichersten.` : '.'}`,
    sources: ['Hypothese', 'Bedarf', 'Kapazitäten', 'Wert-Engine'],
    trigger: 'Anlass',
    triggerText: (claim: string, assumption: string | null) =>
      assumption ? `${claim} (Annahme „${assumption}“ verletzt)` : claim,
    demand: (year: number) => `Bedarf ${year}`,
    demandText: (amount: string, capacity: string | null) =>
      capacity ? `${amount} · bestätigte Kapazität heute ${capacity} %` : amount,
    rules: 'Regeln',
    options: 'Optionen · gerechnet von der Wert-Engine',
    optionTitle: (key: string, title: string) => `${key} · ${title}`,
    metrics: (supply: string, year: number, single: string, ebit: string) =>
      `${supply} % Versorgung ${year} · ${single} % Einzelquelle · ${ebit}`,
    ebitAnnual: (value: string) => `${value} EBIT im Jahr`,
    ebitOnce: (value: string) => `${value} EBIT einmalig`,
    ebitNone: '0 T€ EBIT im Jahr',
    chips: {
      recommended: 'Empfohlen',
      violated: 'Regel verletzt',
      chosen: 'entschieden',
      certainty: (level: string) => `Sicherheit ${level}`,
    },
    certainties: { hoch: 'hoch', mittel: 'mittel', niedrig: 'niedrig' },
    noScore: 'Versorgung, Einzelquelle und EBIT stehen nebeneinander und werden nie verrechnet.',
    basis: (key: string, basis: string, value: string) => `${key} kostet ${basis} = ${value}.`,
    follows: (key: string, count: number) =>
      `Was aus ${key} folgt · ${count} ${count === 1 ? 'Entwurf' : 'Entwürfe'} für die Zuständigen`,
    cascadeKinds: {
      mandat: 'Mandat',
      plan: 'Lieferantenplan',
      jbp: 'JBP-Thema',
      anfrage: 'Anfrage',
      strategie: 'Strategie, nächste Version',
    },
    cascadeTitle: (kind: string, supplier: string | null, text: string) =>
      supplier ? `${kind} ${supplier}: ${text}` : `${kind}: ${text}`,
    draft: 'Entwurf',
    // K8-c.3: Stand des Entwurfs bei der zuständigen Person
    states: { offen: 'Entwurf offen', uebernommen: 'übernommen', verworfen: 'verworfen' },
    planned: 'nach der Entscheidung',
    nextSteps: 'So geht es weiter',
    steps: {
      detected: 'Annahme verletzt · Reziproq',
      you: 'Du entscheidest',
      drafts: 'Entwürfe an die Zuständigen · Reziproq, gleich danach',
      confirm: 'Mandate und Pläne gelten nach Bestätigung je Person',
    },
    evidence: 'Belege',
    hypothesis: (code: string) => `Hypothese ${code}`,
    privateTitle: 'Nur für euch',
    privateChip: 'privat',
    privateText:
      'Anteile, Optionen und Kosten sieht kein Lieferant. Ein JBP-Thema erfährt der Lieferant erst, wenn ihr es in der gemeinsamen Akte teilt.',
    // Blatt „Szenarien“
    sheetTitle: (year: number) => `Anteile ${year} durchrechnen`,
    sheetSubtitle: (group: string, year: number, demand: string) =>
      `${group} · Bedarf ${year} ${demand} · die Wert-Engine rechnet, Reziproq erklärt`,
    close: 'Schließen',
    ways: 'Wege',
    computed: 'Gerechnet von der Wert-Engine',
    sheetStatement: (key: string, supply: string, single: string, limit: string) =>
      `Mit ${key} ist die Versorgung bei ${supply} %. Nur noch ${single} % des Bedarfs hängen an einer einzigen Quelle, Grenze ${limit} %.`,
    supplyLabel: (year: number) => `Versorgung ${year}`,
    singleLabel: 'Einzelquelle',
    ebitLabel: 'EBIT',
    calculator: (combinations: string, valid: string) =>
      `Anteile-Rechner · ${combinations} Kombinationen, ${valid} halten alle Regeln`,
    stress: (key: string) => `Belastungsprobe für ${key}`,
    stressDetail: (supply: string, ebit: string) => `Versorgung ${supply} % · ${ebit}`,
    verdicts: { haelt: 'hält', knapp: 'knapp' },
    calculatorRule: 'Was der Rechner nicht tut',
    calculatorRuleText:
      'Er entscheidet nicht und ändert keine Anteile. Er nutzt nur eure Daten und frei nutzbare Indizes, nie Daten anderer Kunden.',
    ruleChip: 'Regel',
  },
  en: {
    back: 'Today',
    title: (group: string, year: number) => `Adjust ${group} shares ${year}`,
    where: (lead: string | null, trigger: string | null, date: string) =>
      [
        lead ? `Folder for ${lead} · category lead` : null,
        trigger ? `Trigger: hypothesis ${trigger} at risk` : null,
        date,
      ]
        .filter(Boolean)
        .join(' · '),
    loading: 'Loading folder',
    failed: 'The folder could not be loaded.',
    nextKicker: 'Next · recommendation by Reziproq',
    nextTitle: (key: string, title: string, detail: string) => `${key}: ${title}, ${detail}`,
    nextText: (supply: string, ebit: string, single: string, limit: string) =>
      `Supply stays at ${supply} %. It costs ${ebit}; the share with a single source stays at ${single} %, below the limit of ${limit} %.`,
    decide: (key: string) => `Decide ${key}`,
    scenarios: 'Run scenarios',
    decided: (key: string, by: string, date: string) => `Decided: ${key}, by ${by} on ${date}.`,
    decideFailed: 'That could not be decided. Please try again.',
    summaryHeading: 'Summarised by Reziproq',
    statement: (gap: string, ways: number, recommended: string | null) =>
      `Without a change up to ${gap} % capacity is missing. ${ways} ${ways === 1 ? 'way keeps' : 'ways keep'} the rules of the strategy${recommended ? `; ${recommended} closes the gap most safely.` : '.'}`,
    sources: ['Hypothesis', 'Demand', 'Capacities', 'Value engine'],
    trigger: 'Trigger',
    triggerText: (claim: string, assumption: string | null) =>
      assumption ? `${claim} (assumption “${assumption}” broken)` : claim,
    demand: (year: number) => `Demand ${year}`,
    demandText: (amount: string, capacity: string | null) =>
      capacity ? `${amount} · confirmed capacity today ${capacity} %` : amount,
    rules: 'Rules',
    options: 'Options · computed by the value engine',
    optionTitle: (key: string, title: string) => `${key} · ${title}`,
    metrics: (supply: string, year: number, single: string, ebit: string) =>
      `${supply} % supply ${year} · ${single} % single source · ${ebit}`,
    ebitAnnual: (value: string) => `${value} EBIT per year`,
    ebitOnce: (value: string) => `${value} EBIT one-off`,
    ebitNone: '€0k EBIT per year',
    chips: {
      recommended: 'Recommended',
      violated: 'Rule broken',
      chosen: 'decided',
      certainty: (level: string) => `Certainty ${level}`,
    },
    certainties: { hoch: 'high', mittel: 'medium', niedrig: 'low' },
    noScore: 'Supply, single source and EBIT stand side by side and are never combined.',
    basis: (key: string, basis: string, value: string) => `${key} costs ${basis} = ${value}.`,
    follows: (key: string, count: number) =>
      `What follows from ${key} · ${count} ${count === 1 ? 'draft' : 'drafts'} for the owners`,
    cascadeKinds: {
      mandat: 'Mandate',
      plan: 'Supplier plan',
      jbp: 'JBP topic',
      anfrage: 'Request',
      strategie: 'Strategy, next version',
    },
    cascadeTitle: (kind: string, supplier: string | null, text: string) =>
      supplier ? `${kind} ${supplier}: ${text}` : `${kind}: ${text}`,
    draft: 'Draft',
    states: { offen: 'Draft open', uebernommen: 'accepted', verworfen: 'discarded' },
    planned: 'after the decision',
    nextSteps: 'How it continues',
    steps: {
      detected: 'Assumption broken · Reziproq',
      you: 'You decide',
      drafts: 'Drafts to the owners · Reziproq, right after',
      confirm: 'Mandates and plans apply once each person confirms',
    },
    evidence: 'Evidence',
    hypothesis: (code: string) => `Hypothesis ${code}`,
    privateTitle: 'Only for you',
    privateChip: 'private',
    privateText:
      'No supplier sees shares, options or costs. A supplier only learns of a JBP topic once you share it in the joint file.',
    sheetTitle: (year: number) => `Work through shares ${year}`,
    sheetSubtitle: (group: string, year: number, demand: string) =>
      `${group} · demand ${year} ${demand} · the value engine computes, Reziproq explains`,
    close: 'Close',
    ways: 'Ways',
    computed: 'Computed by the value engine',
    sheetStatement: (key: string, supply: string, single: string, limit: string) =>
      `With ${key} supply is at ${supply} %. Only ${single} % of demand depends on a single source, limit ${limit} %.`,
    supplyLabel: (year: number) => `Supply ${year}`,
    singleLabel: 'Single source',
    ebitLabel: 'EBIT',
    calculator: (combinations: string, valid: string) =>
      `Share calculator · ${combinations} combinations, ${valid} keep all rules`,
    stress: (key: string) => `Stress test for ${key}`,
    stressDetail: (supply: string, ebit: string) => `Supply ${supply} % · ${ebit}`,
    verdicts: { haelt: 'holds', knapp: 'tight' },
    calculatorRule: 'What the calculator does not do',
    calculatorRuleText:
      'It does not decide and changes no shares. It only uses your data and freely usable indices, never data of other customers.',
    ruleChip: 'Rule',
  },
});
