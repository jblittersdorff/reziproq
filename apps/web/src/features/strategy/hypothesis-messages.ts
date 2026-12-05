import { defineMessages } from '@/lib/i18n';

// WT-01 (K8-a.3, Vorlagen K8-Warengruppe und K8-Hypothese): Steuerung der Warengruppe nach der
// Freigabe und Hypothese mit Annahmen. Begriffe: Hypothese und Annahme, nie „Wette“ (E-K8-2).

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const hypothesisMessages = defineMessages({
  de: {
    summaryHeading: 'Zusammengefasst von Reziproq',
    statement: (decided: string, total: number, atRisk: number) =>
      atRisk === 0
        ? `Die Strategie läuft: ${decided} EBIT sind beschlossen. Alle ${total} Hypothesen halten.`
        : `Die Strategie läuft: ${decided} EBIT sind beschlossen. ${atRisk === 1 ? 'Eine' : atRisk} von ${total} Hypothesen ${atRisk === 1 ? 'wackelt' : 'wackeln'}.`,
    pipeline: {
      potential: 'Potenzial',
      decided: 'Beschlossen',
      implemented: 'Umgesetzt',
      secured: 'Gesichert',
    },
    pipelineDetail: {
      potential: (version: number) => `Strategie V${version}, Sicherheit hoch und mittel`,
      decided: 'Hypothesen ab R3',
      implemented: 'Hypothesen in R4',
      secured: 'bestätigt vom Controlling (R5)',
    },
    pipelineNote: (year: number) =>
      `Nur EBIT ${year}. Kostenvermeidung, Cash und Versorgung stehen getrennt und werden nie addiert.`,
    valueTypes: {
      ebit: 'EBIT',
      kostenvermeidung: 'Kostenvermeidung',
      cash: 'Cash',
      versorgung: 'Versorgung',
      einzelquelle: 'Einzelquelle',
    },
    otherType: (type: string, potential: string) => `${type}: Potenzial ${potential}`,
    range: (low: string, high: string) => (low === high ? `${low} T€` : `${low} bis ${high} T€`),
    mio: (value: string) => `${value} Mio. €`,
    basisVolume: (volume: string, low: string, high: string) =>
      low === high ? `${volume} × ${low} %` : `${volume} × ${low} bis ${high} %`,
    basisShare: (amount: string, share: string) => `${amount} × ${share} %`,
    hypotheses: (n: number) => `Hypothesen der Strategie · ${n}`,
    hypothesisTitle: (code: string, claim: string) => `${code} · ${claim}`,
    certainty: (level: string) => `Sicherheit ${level}`,
    certainties: { hoch: 'hoch', mittel: 'mittel', niedrig: 'niedrig' },
    states: {
      im_plan: 'im Plan',
      gefaehrdet: 'gefährdet',
      bestaetigt: 'bestätigt',
      offen: 'offen',
      verworfen: 'verworfen',
    },
    assumptionStates: { im_plan: 'im Plan', offen: 'offen', verletzt: 'verletzt' },
    allInPlan: (n: number) =>
      n === 1
        ? '1 Annahme, im Plan'
        : n === 2
          ? '2 Annahmen, beide im Plan'
          : `${n} Annahmen, alle im Plan`,
    critical: (code: string, text: string, state: string) => `Annahme ${code} „${text}“ ${state}`,
    hypothesesNote:
      'Jede Hypothese nennt ihre Annahmen. Reziproq prüft sie jeden Morgen gegen ERP, Mails, Termine und Kennzahlen; kippt eine, kommt sie in den Fokus.',
    goals: (n: number) => `Ziele · Wächter · ${n}`,
    dimensions: {
      lieferkette: 'Lieferkette',
      qualitaet: 'Qualität',
      kosten: 'Kosten',
      technologie: 'Technologie',
      nachhaltigkeit: 'Nachhaltigkeit',
    } as Record<string, string>,
    goalLine: (
      dimension: string | null,
      start: string | null,
      actual: string | null,
      metric: string | null,
      target: string | null,
      year: number,
    ) =>
      [
        dimension,
        [
          start !== null && actual !== null
            ? `${start} → Ist ${actual}`
            : actual !== null
              ? `Ist ${actual}`
              : null,
          metric,
        ]
          .filter(Boolean)
          .join(' '),
        target !== null ? `Ziel ${year} ${target}` : null,
      ]
        .filter((part) => part && part.length > 0)
        .join(' · '),
    goalNoData: 'noch keine Messung',
    goalStates: { im_plan: 'im Plan', gefaehrdet: 'gefährdet', offen: 'offen' },
    nextEyebrow: 'Als Nächstes · Fokus · Annahme verletzt',
    nextTitle: (code: string, claim: string) => `Hypothese ${code} gefährdet: ${claim}`,
    nextOpen: 'Hypothese ansehen',
    // Seite der Hypothese
    back: (group: string) => group,
    where: (code: string, group: string, year: number, version: number, owner: string | null) =>
      [
        `Hypothese ${code}`,
        `Strategie ${group} ${year}, Version ${version}`,
        owner ? `verantwortlich ${owner}` : null,
        'nur für euch',
      ]
        .filter(Boolean)
        .join(' · '),
    loading: 'Hypothese wird geladen',
    failed: 'Die Hypothese ließ sich nicht laden.',
    summary: (violated: number, total: number, from: string | null, to: string) =>
      violated === 0
        ? `Keine von ${total} ${plural(total, 'Annahme', 'Annahmen')} ist verletzt. Die Sicherheit ist ${to}.`
        : `${violated === 1 ? 'Eine' : violated} von ${total} ${plural(total, 'Annahme', 'Annahmen')} ${violated === 1 ? 'ist' : 'sind'} verletzt.${
            from && from !== to
              ? ` Die Sicherheit sinkt von ${from} auf ${to}.`
              : ` Die Sicherheit ist ${to}.`
          }`,
    claimLabel: 'Behauptung',
    effectLabel: 'Wirkung',
    breaksLabel: 'Kippt, wenn',
    noEbit: 'EBIT: keines direkt',
    effectLine: (type: string, value: string) => `${type}: ${value}`,
    assumptions: 'Annahmen · Reziproq prüft täglich um 06:00',
    assumptionTitle: (code: string, text: string) => `${code} · ${text}`,
    due: (date: string) => `fällig ${date}`,
    detected: (when: string) => `erkannt ${when}`,
    notChecked: 'noch nicht geprüft',
    history: 'Verlauf der Sicherheit',
    change: (from: string | null, to: string) => (from ? `${from} → ${to}` : to),
    reasons: {
      freigabe: 'mit der Strategie freigegeben',
    } as Record<string, string>,
    confirmedBy: (name: string) => `bestätigt von ${name}`,
    proposalEyebrow: 'Als Nächstes · Vorschlag von Reziproq',
    proposalTitle: (from: string, to: string) => `Sicherheit von ${from} auf ${to} anheben?`,
    proposalText:
      'Alle Annahmen sind im Plan, und es gibt einen neuen Beleg. Reziproq hebt nur an, wenn du bestätigst.',
    proposalWaiting: (owner: string) => `Vorschlag von Reziproq; ${owner} bestätigt.`,
    confirm: 'Bestätigen',
    reject: 'Verwerfen',
    confirmed: 'Sicherheit angehoben.',
    rejected: 'Vorschlag verworfen.',
    decideFailed: 'Das ließ sich nicht speichern. Bitte noch einmal.',
    linked: 'Hängt daran',
    goalPrefix: (title: string) => `Ziel ${title}`,
    itemKinds: {
      hebel: 'Hebel',
      initiative: 'Initiative',
      swot: 'SWOT',
    } as Record<string, string>,
    sources: 'Woher Reziproq das weiß',
    mailFrom: (from: string, date: string) => `Mail ${from ? `von ${from} ` : ''}vom ${date}`,
    privateTitle: 'Nur für euch',
    privateChip: 'privat',
    privateText:
      'Hypothesen, Annahmen und Ziele sieht kein Lieferant. In der Akte des Lieferanten stehen nur Termine und Zusagen, die ihr teilt.',
  },
  en: {
    summaryHeading: 'Summarised by Reziproq',
    statement: (decided: string, total: number, atRisk: number) =>
      atRisk === 0
        ? `The strategy is on track: ${decided} EBIT decided. All ${total} hypotheses hold.`
        : `The strategy is on track: ${decided} EBIT decided. ${atRisk} of ${total} hypotheses ${atRisk === 1 ? 'is' : 'are'} shaky.`,
    pipeline: {
      potential: 'Potential',
      decided: 'Decided',
      implemented: 'Implemented',
      secured: 'Secured',
    },
    pipelineDetail: {
      potential: (version: number) => `Strategy v${version}, certainty high and medium`,
      decided: 'Hypotheses from R3',
      implemented: 'Hypotheses in R4',
      secured: 'confirmed by controlling (R5)',
    },
    pipelineNote: (year: number) =>
      `EBIT ${year} only. Cost avoidance, cash and supply stand apart and are never added up.`,
    valueTypes: {
      ebit: 'EBIT',
      kostenvermeidung: 'Cost avoidance',
      cash: 'Cash',
      versorgung: 'Supply',
      einzelquelle: 'Single source',
    },
    otherType: (type: string, potential: string) => `${type}: potential ${potential}`,
    range: (low: string, high: string) => (low === high ? `€${low}k` : `€${low}k to €${high}k`),
    mio: (value: string) => `€${value}m`,
    basisVolume: (volume: string, low: string, high: string) =>
      low === high ? `${volume} × ${low} %` : `${volume} × ${low} to ${high} %`,
    basisShare: (amount: string, share: string) => `${amount} × ${share} %`,
    hypotheses: (n: number) => `Hypotheses of the strategy · ${n}`,
    hypothesisTitle: (code: string, claim: string) => `${code} · ${claim}`,
    certainty: (level: string) => `Certainty ${level}`,
    certainties: { hoch: 'high', mittel: 'medium', niedrig: 'low' },
    states: {
      im_plan: 'on track',
      gefaehrdet: 'at risk',
      bestaetigt: 'confirmed',
      offen: 'open',
      verworfen: 'rejected',
    },
    assumptionStates: { im_plan: 'on track', offen: 'open', verletzt: 'broken' },
    allInPlan: (n: number) =>
      n === 1
        ? '1 assumption, on track'
        : n === 2
          ? '2 assumptions, both on track'
          : `${n} assumptions, all on track`,
    critical: (code: string, text: string, state: string) =>
      `Assumption ${code} “${text}” ${state}`,
    hypothesesNote:
      'Every hypothesis names its assumptions. Reziproq checks them every morning against ERP, mail, meetings and KPIs; if one breaks, it comes into focus.',
    goals: (n: number) => `Goals · watch · ${n}`,
    dimensions: {
      lieferkette: 'Supply chain',
      qualitaet: 'Quality',
      kosten: 'Cost',
      technologie: 'Technology',
      nachhaltigkeit: 'Sustainability',
    } as Record<string, string>,
    goalLine: (
      dimension: string | null,
      start: string | null,
      actual: string | null,
      metric: string | null,
      target: string | null,
      year: number,
    ) =>
      [
        dimension,
        [
          start !== null && actual !== null
            ? `${start} → actual ${actual}`
            : actual !== null
              ? `actual ${actual}`
              : null,
          metric,
        ]
          .filter(Boolean)
          .join(' '),
        target !== null ? `goal ${year} ${target}` : null,
      ]
        .filter((part) => part && part.length > 0)
        .join(' · '),
    goalNoData: 'no measurement yet',
    goalStates: { im_plan: 'on track', gefaehrdet: 'at risk', offen: 'open' },
    nextEyebrow: 'Next · focus · assumption broken',
    nextTitle: (code: string, claim: string) => `Hypothesis ${code} at risk: ${claim}`,
    nextOpen: 'View hypothesis',
    back: (group: string) => group,
    where: (code: string, group: string, year: number, version: number, owner: string | null) =>
      [
        `Hypothesis ${code}`,
        `Strategy ${group} ${year}, version ${version}`,
        owner ? `owner ${owner}` : null,
        'only for you',
      ]
        .filter(Boolean)
        .join(' · '),
    loading: 'Loading hypothesis',
    failed: 'The hypothesis could not be loaded.',
    summary: (violated: number, total: number, from: string | null, to: string) =>
      violated === 0
        ? `None of ${total} ${plural(total, 'assumption', 'assumptions')} is broken. Certainty is ${to}.`
        : `${violated} of ${total} ${plural(total, 'assumption', 'assumptions')} ${violated === 1 ? 'is' : 'are'} broken.${
            from && from !== to ? ` Certainty drops from ${from} to ${to}.` : ` Certainty is ${to}.`
          }`,
    claimLabel: 'Claim',
    effectLabel: 'Effect',
    breaksLabel: 'Breaks if',
    noEbit: 'EBIT: none directly',
    effectLine: (type: string, value: string) => `${type}: ${value}`,
    assumptions: 'Assumptions · Reziproq checks daily at 06:00',
    assumptionTitle: (code: string, text: string) => `${code} · ${text}`,
    due: (date: string) => `due ${date}`,
    detected: (when: string) => `detected ${when}`,
    notChecked: 'not checked yet',
    history: 'Certainty history',
    change: (from: string | null, to: string) => (from ? `${from} → ${to}` : to),
    reasons: {
      freigabe: 'released with the strategy',
    } as Record<string, string>,
    confirmedBy: (name: string) => `confirmed by ${name}`,
    proposalEyebrow: 'Next · proposal by Reziproq',
    proposalTitle: (from: string, to: string) => `Raise certainty from ${from} to ${to}?`,
    proposalText:
      'All assumptions are on track and there is new evidence. Reziproq only raises it when you confirm.',
    proposalWaiting: (owner: string) => `Proposal by Reziproq; ${owner} confirms.`,
    confirm: 'Confirm',
    reject: 'Reject',
    confirmed: 'Certainty raised.',
    rejected: 'Proposal rejected.',
    decideFailed: 'That could not be saved. Please try again.',
    linked: 'Depends on it',
    goalPrefix: (title: string) => `Goal ${title}`,
    itemKinds: {
      hebel: 'Lever',
      initiative: 'Initiative',
      swot: 'SWOT',
    } as Record<string, string>,
    sources: 'How Reziproq knows',
    mailFrom: (from: string, date: string) => `Mail ${from ? `from ${from} ` : ''}of ${date}`,
    privateTitle: 'Only for you',
    privateChip: 'private',
    privateText:
      'No supplier sees hypotheses, assumptions or goals. The supplier file only shows meetings and commitments you share.',
  },
});
