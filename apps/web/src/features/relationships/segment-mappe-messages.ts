import { defineMessages } from '@/lib/i18n';

// BZ-01 (K2-e.3b, Vorlage K2-Segment-Mappe, E-K2-20, E-K2-22): Texte der Segment-Mappe.

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');
const wordsDe = ['keine', 'Eine', 'Zwei', 'Drei', 'Vier', 'Fünf', 'Sechs'];
const wordsEn = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
const listDe = (values: string[]) =>
  values.length <= 1 ? values.join('') : `${values.slice(0, -1).join(', ')} und ${values.at(-1)}`;
const listEn = (values: string[]) =>
  values.length <= 1 ? values.join('') : `${values.slice(0, -1).join(', ')} and ${values.at(-1)}`;

export const segmentMappeMessages = defineMessages({
  de: {
    documentTitle: 'Segment-Mappe',
    title: (name: string, criterion: string) => `${name}: ${criterion} festlegen`,
    titlePlain: (name: string) => `${name}: Segment`,
    where: join,
    due: (date: string) => `Frist ${date}`,
    back: 'Lieferanten',
    loading: 'Die Mappe lädt',
    failed: 'Die Mappe ließ sich nicht laden.',
    retry: 'Erneut versuchen',
    forbidden: 'Die Segment-Mappe sehen die verantwortliche Person (SRO) und Admins.',
    kicker: 'Als Nächstes · Empfehlung von Reziproq',
    recommendTitle: (criterion: string, value: number) => `${criterion} mit ${value} festlegen`,
    decideRecommended: (value: number) => `${value} festlegen`,
    decideOther: 'Anders entscheiden',
    aboutHeading: 'Zusammengefasst von Reziproq',
    aboutStatement: (criterion: string, values: string[]) =>
      `Nur bei ${criterion} liegen die Bewertungen weit auseinander: ${listDe(values)}.`,
    chips: { disputed: 'Strittig', consequence: 'Folge', rules: 'Spielregeln' },
    disputedText: (criterion: string, raters: string[]) => `${criterion}: ${raters.join(', ')}`,
    consequence: (value: number, segment: string) => `mit ${value}: ${segment}`,
    rulesKept: 'bleiben bei jeder Option; sie folgen dem Versorgungsrisiko',
    rulesChange: 'ändern sich mit dem Versorgungsrisiko',
    sources: { ratings: 'Bewertungen', model: 'Segmentmodell' },
    meansLabel: 'Mittel je Kriterium · Skala 1 bis 5',
    mean: (mean: string, span: number, disputed: boolean) =>
      disputed ? `${mean} · Spanne ${span}` : `${mean} · einig`,
    optionsLabel: 'Optionen',
    option: (letter: string, criterion: string, value: number, segment: string, stays: boolean) =>
      `${letter} · ${criterion} ${value}, ${stays ? `bleibt „${segment}“` : `wird „${segment}“`}`,
    optionDetail: (description: string, rulesKept: boolean) =>
      `${description} Spielregeln ${rulesKept ? 'bleiben' : 'ändern sich'}.`,
    recommended: 'Empfohlen',
    decideLabel: 'Festlegen',
    valueLabel: (criterion: string) => `${criterion}, Wert 1 bis 5`,
    outcome: (value: number, name: string, segment: string, stays: boolean, rulesKept: boolean) =>
      `Mit ${value} ${stays ? `bleibt ${name} in „${segment}“` : `wird ${name} „${segment}“`}; die Spielregeln ${
        rulesKept ? 'bleiben' : 'ändern sich'
      }.`,
    reasonLabel: 'Begründung',
    reasonHint: 'Pflicht. Sie steht an der Entscheidung, die anderen Bewertenden sehen sie.',
    reasonMissing: 'Ohne Begründung lässt sich nichts festlegen.',
    submit: (criterion: string, value: number) => `${criterion} ${value} festlegen`,
    bindingHint:
      'Festlegen gilt für euer ganzes Portfolio und bestätigt die Entscheidung mit deinem Namen.',
    decideFailed: 'Das Festlegen ging gerade nicht durch. Bitte noch einmal.',
    evidenceLabel: (count: number) => `Herleitung und Quellen · ${count}`,
    reasonsLabel: (criterion: string) => `Begründungen zu ${criterion}`,
    reasonsDetail: (count: number) => `${count} Bewertungen und das Segmentmodell`,
    rater: (name: string, fn: string, value: number) => `${name}, ${fn} · ${value}`,
    noReason: 'ohne Begründung',
    nextLabel: 'So geht es weiter',
    stepRatings: (count: number) =>
      count === 1 ? 'Eine Bewertung da' : `${wordsDe[count] ?? count} Bewertungen da`,
    stepRatingsDetail: (date: string, round: string) => `${date} · ${round}`,
    stepDecide: (criterion: string) => `Du legst ${criterion} fest`,
    stepDecideDetail: (date: string) => `bis ${date}`,
    stepSegment: 'Segment steht',
    stepRules: 'Spielregeln passen sich an',
    stepRulesDetail: 'nur wenn sich das Versorgungsrisiko ändert',
    privateTitle: 'Nur für euch',
    privateChip: 'privat',
    privateText: (name: string) =>
      `${name} sieht weder Bewertungen noch Segment, nur die Spielregeln, die daraus folgen.`,
    decided: (criterion: string, value: number | null, segment: string) =>
      value === null ? `Festgelegt: ${segment}` : `${criterion} ${value} festgelegt: ${segment}`,
    decidedDetail: (by: string, date: string, reason: string) => `${by} am ${date} · ${reason}`,
    waiting: (submitted: number, total: number) =>
      `Noch nicht alle Bewertungen da: ${submitted} von ${total}. Festlegen geht danach.`,
    agreed: 'Die Bewertungen liegen nah beieinander. Es gibt nichts festzulegen.',
    none: 'Noch keine abgegebene Bewertung in einer Runde.',
    // K2-e.5b (E-K2-32): einig, Segment festlegen; Bewertungen je Kriterium; Verlauf
    settle: {
      kicker: 'Als Nächstes · Segment festlegen',
      title: (segment: string) => `„${segment}“ festlegen`,
      text: (segment: string, stays: boolean, rulesKept: boolean) =>
        `Die Bewertungen liegen nah beieinander. Aus den Mitteln ergibt sich „${segment}“${
          stays ? ', wie bisher' : ''
        }; die Spielregeln ${rulesKept ? 'bleiben' : 'ändern sich'}.`,
      submit: (segment: string) => `„${segment}“ festlegen`,
    },
    ratingsLabel: 'Bewertungen je Kriterium · Skala 1 bis 5',
    ratingsDetail: (entries: string[]) => entries.join(' · '),
    ratingEntry: (rater: string, value: number) => `${rater} ${value}`,
    historyLabel: 'Verlauf der Entscheidungen',
    historyTitle: (version: number, segment: string) => `Version ${version} · ${segment}`,
    historyDetail: (by: string, date: string, reason: string) => `${by} am ${date} · ${reason}`,
    origins: { round: 'Runde', manual: 'von Hand', merged: 'zusammengeführt' },
    // K2-e.4b (E-K2-23, E-K2-24): Vorschlag „Segment vorschlagen“
    proposal: {
      title: (name: string, segment: string) => `${name}: Segment „${segment}“ prüfen`,
      kicker: 'Als Nächstes · Vorschlag von Reziproq',
      nextTitle: (segment: string) => `„${segment}“ festlegen`,
      change: (label: string, from: number, to: number) => `${label} ${to} statt ${from}`,
      commitments: (kept: number, due: number) =>
        `${kept} von ${due} Zusagen in 12 Monaten gehalten`,
      spend: (change: number) => `Spend ${change > 0 ? '+' : ''}${change} % zum Vorjahr`,
      outcome: (name: string, to: string, rulesKept: boolean) =>
        `Damit wird ${name} „${to}“; die Spielregeln ${rulesKept ? 'bleiben' : 'ändern sich'}.`,
      accept: (segment: string) => `„${segment}“ festlegen`,
      keep: (segment: string) => `Bleibt „${segment}“`,
      statement: (name: string, from: string, to: string) =>
        `Die Daten seit der letzten Entscheidung sprechen bei ${name} für „${to}“ statt „${from}“.`,
      chips: { proposal: 'Vorschlag', consequence: 'Folge', rules: 'Spielregeln' },
      rulesKept: 'bleiben; das Versorgungsrisiko ändert sich nicht',
      consequence: (from: string, to: string, description: string) =>
        `„${from}“ wird „${to}“: ${description}`,
      sources: { commitments: 'Zusagen', spend: 'Spend', model: 'Segmentmodell' },
      valuesLabel: 'Werte je Kriterium · Skala 1 bis 5',
      valueChanged: (from: number, to: number, basis: 'commitments' | 'spend') =>
        `${from} → ${to} · aus ${basis === 'commitments' ? 'Zusagen' : 'Spend'}`,
      valueKept: (value: number) => `${value} · wie entschieden`,
      choiceLabel: 'Segment',
      choiceProposed: (segment: string) => `${segment} (Vorschlag)`,
      choiceKeep: (segment: string) => `Bleibt ${segment}`,
      keepOutcome: (name: string, from: string) =>
        `${name} bleibt „${from}“. Reziproq schlägt erst nach der nächsten Entscheidung wieder etwas vor.`,
      submitAccept: (segment: string) => `„${segment}“ festlegen`,
      submitKeep: 'Vorschlag verwerfen',
      keepHint: 'Verwerfen ändert nichts am Segment; die Begründung steht am Vorschlag.',
      evidenceLabel: 'Herleitung und Quellen',
      evidenceCommitments: 'Zusagen des Lieferanten',
      evidenceCommitmentsDetail: (kept: number, due: number) =>
        `${kept} von ${due} gehalten, fällig in den letzten 12 Monaten, beidseitig bestätigt`,
      evidenceSpend: 'Spend zum Vorjahr',
      evidenceRule: 'Regel von Reziproq',
      evidenceRuleDetail:
        'Qualität aus der Zusagequote ab 8 fälligen Zusagen, Wertbeitrag eine Stufe bei ±25 % Spend, sonst die Werte der letzten Entscheidung',
      stepSuggested: 'Reziproq schlägt vor',
      stepSuggestedDetail: (date: string) => `${date} · vierteljährlich`,
      stepDecide: 'Du entscheidest',
      stepDecideDetail: 'festlegen oder verwerfen, mit Begründung',
      stepRulesKept: 'Spielregeln bleiben',
      stepRulesKeptDetail: 'das Versorgungsrisiko ändert sich nicht',
    },
  },
  en: {
    documentTitle: 'Segment folder',
    title: (name: string, criterion: string) => `${name}: set ${criterion}`,
    titlePlain: (name: string) => `${name}: segment`,
    where: join,
    due: (date: string) => `Due ${date}`,
    back: 'Suppliers',
    loading: 'Loading the folder',
    failed: 'The folder could not be loaded.',
    retry: 'Try again',
    forbidden: 'The segment folder is for the responsible person (SRO) and admins.',
    kicker: 'Up next · Recommendation by Reziproq',
    recommendTitle: (criterion: string, value: number) => `Set ${criterion} to ${value}`,
    decideRecommended: (value: number) => `Set ${value}`,
    decideOther: 'Decide differently',
    aboutHeading: 'Summarised by Reziproq',
    aboutStatement: (criterion: string, values: string[]) =>
      `Only for ${criterion} are the ratings far apart: ${listEn(values)}.`,
    chips: { disputed: 'Disputed', consequence: 'Consequence', rules: 'Rules' },
    disputedText: (criterion: string, raters: string[]) => `${criterion}: ${raters.join(', ')}`,
    consequence: (value: number, segment: string) => `with ${value}: ${segment}`,
    rulesKept: 'stay with every option; they follow the supply risk',
    rulesChange: 'change with the supply risk',
    sources: { ratings: 'Ratings', model: 'Segment model' },
    meansLabel: 'Mean per criterion · scale 1 to 5',
    mean: (mean: string, span: number, disputed: boolean) =>
      disputed ? `${mean} · span ${span}` : `${mean} · agreed`,
    optionsLabel: 'Options',
    option: (letter: string, criterion: string, value: number, segment: string, stays: boolean) =>
      `${letter} · ${criterion} ${value}, ${stays ? `stays “${segment}”` : `becomes “${segment}”`}`,
    optionDetail: (description: string, rulesKept: boolean) =>
      `${description} Rules ${rulesKept ? 'stay' : 'change'}.`,
    recommended: 'Recommended',
    decideLabel: 'Decide',
    valueLabel: (criterion: string) => `${criterion}, value 1 to 5`,
    outcome: (value: number, name: string, segment: string, stays: boolean, rulesKept: boolean) =>
      `With ${value} ${name} ${stays ? `stays “${segment}”` : `becomes “${segment}”`}; the rules ${
        rulesKept ? 'stay' : 'change'
      }.`,
    reasonLabel: 'Reason',
    reasonHint: 'Required. It is stored with the decision; the other raters see it.',
    reasonMissing: 'Nothing can be set without a reason.',
    submit: (criterion: string, value: number) => `Set ${criterion} to ${value}`,
    bindingHint: 'Setting applies to your whole portfolio and confirms the decision in your name.',
    decideFailed: 'Setting did not go through just now. Please try again.',
    evidenceLabel: (count: number) => `Derivation and sources · ${count}`,
    reasonsLabel: (criterion: string) => `Reasons for ${criterion}`,
    reasonsDetail: (count: number) => `${count} ratings and the segment model`,
    rater: (name: string, fn: string, value: number) => `${name}, ${fn} · ${value}`,
    noReason: 'no reason given',
    nextLabel: 'What happens next',
    stepRatings: (count: number) =>
      count === 1 ? 'One rating in' : `${wordsEn[count] ?? count} ratings in`,
    stepRatingsDetail: (date: string, round: string) => `${date} · ${round}`,
    stepDecide: (criterion: string) => `You set ${criterion}`,
    stepDecideDetail: (date: string) => `by ${date}`,
    stepSegment: 'Segment is set',
    stepRules: 'Rules adapt',
    stepRulesDetail: 'only if the supply risk changes',
    privateTitle: 'Only for you',
    privateChip: 'private',
    privateText: (name: string) =>
      `${name} sees neither ratings nor segment, only the rules that follow from them.`,
    decided: (criterion: string, value: number | null, segment: string) =>
      value === null ? `Set: ${segment}` : `${criterion} set to ${value}: ${segment}`,
    decidedDetail: (by: string, date: string, reason: string) => `${by} on ${date} · ${reason}`,
    waiting: (submitted: number, total: number) =>
      `Not all ratings are in yet: ${submitted} of ${total}. You can set it afterwards.`,
    agreed: 'The ratings are close together. There is nothing to set.',
    none: 'No submitted rating in a round yet.',
    settle: {
      kicker: 'Up next · Set segment',
      title: (segment: string) => `Set “${segment}”`,
      text: (segment: string, stays: boolean, rulesKept: boolean) =>
        `The ratings are close together. The means give “${segment}”${
          stays ? ', as before' : ''
        }; the rules ${rulesKept ? 'stay' : 'change'}.`,
      submit: (segment: string) => `Set “${segment}”`,
    },
    ratingsLabel: 'Ratings per criterion · scale 1 to 5',
    ratingsDetail: (entries: string[]) => entries.join(' · '),
    ratingEntry: (rater: string, value: number) => `${rater} ${value}`,
    historyLabel: 'Decision history',
    historyTitle: (version: number, segment: string) => `Version ${version} · ${segment}`,
    historyDetail: (by: string, date: string, reason: string) => `${by} on ${date} · ${reason}`,
    origins: { round: 'Round', manual: 'by hand', merged: 'merged' },
    // K2-e.4b (E-K2-23, E-K2-24): proposal "Suggest segment"
    proposal: {
      title: (name: string, segment: string) => `${name}: review segment “${segment}”`,
      kicker: 'Up next · Proposal by Reziproq',
      nextTitle: (segment: string) => `Set “${segment}”`,
      change: (label: string, from: number, to: number) => `${label} ${to} instead of ${from}`,
      commitments: (kept: number, due: number) => `${kept} of ${due} commitments kept in 12 months`,
      spend: (change: number) => `Spend ${change > 0 ? '+' : ''}${change} % on last year`,
      outcome: (name: string, to: string, rulesKept: boolean) =>
        `${name} becomes “${to}”; the rules ${rulesKept ? 'stay' : 'change'}.`,
      accept: (segment: string) => `Set “${segment}”`,
      keep: (segment: string) => `Stays “${segment}”`,
      statement: (name: string, from: string, to: string) =>
        `Since the last decision, the data for ${name} point to “${to}” instead of “${from}”.`,
      chips: { proposal: 'Proposal', consequence: 'Consequence', rules: 'Rules' },
      rulesKept: 'stay; the supply risk does not change',
      consequence: (from: string, to: string, description: string) =>
        `“${from}” becomes “${to}”: ${description}`,
      sources: { commitments: 'Commitments', spend: 'Spend', model: 'Segment model' },
      valuesLabel: 'Values per criterion · scale 1 to 5',
      valueChanged: (from: number, to: number, basis: 'commitments' | 'spend') =>
        `${from} → ${to} · from ${basis === 'commitments' ? 'commitments' : 'spend'}`,
      valueKept: (value: number) => `${value} · as decided`,
      choiceLabel: 'Segment',
      choiceProposed: (segment: string) => `${segment} (proposal)`,
      choiceKeep: (segment: string) => `Stays ${segment}`,
      keepOutcome: (name: string, from: string) =>
        `${name} stays “${from}”. Reziproq only proposes again after the next decision.`,
      submitAccept: (segment: string) => `Set “${segment}”`,
      submitKeep: 'Discard proposal',
      keepHint: 'Discarding leaves the segment as it is; the reason is kept with the proposal.',
      evidenceLabel: 'Derivation and sources',
      evidenceCommitments: 'Supplier commitments',
      evidenceCommitmentsDetail: (kept: number, due: number) =>
        `${kept} of ${due} kept, due in the last 12 months, confirmed by both sides`,
      evidenceSpend: 'Spend on last year',
      evidenceRule: 'Rule used by Reziproq',
      evidenceRuleDetail:
        'Quality from the commitment rate with at least 8 due, value contribution one step at ±25 % spend, otherwise the values of the last decision',
      stepSuggested: 'Reziproq proposes',
      stepSuggestedDetail: (date: string) => `${date} · quarterly`,
      stepDecide: 'You decide',
      stepDecideDetail: 'set or discard, with a reason',
      stepRulesKept: 'Rules stay',
      stepRulesKeptDetail: 'the supply risk does not change',
    },
  },
});
