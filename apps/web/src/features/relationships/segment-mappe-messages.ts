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
  },
});
