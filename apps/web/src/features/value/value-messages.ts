import { defineMessages } from '@/lib/i18n';

// WK-01 (K4-b.3, K4-b.4, Vorlagen Uebersicht, A-Uebersicht, W-Initiative): Texte von Ergebnisse und
// Wertkonto. Titel nach E-K2-8: Ergebnisse; Wert bleibt für Wertkonto und Wertart.

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const monthsDe = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];
const shortDe = [
  'Jan.',
  'Feb.',
  'März',
  'Apr.',
  'Mai',
  'Juni',
  'Juli',
  'Aug.',
  'Sep.',
  'Okt.',
  'Nov.',
  'Dez.',
];
const monthsEn = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const shortEn = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const monthOf = (iso: string) => Number(iso.slice(5, 7)) - 1;
const weekdaysDe = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const weekdaysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** „Fr 20.11.“ in Berlin */
const dayDe = (iso: string) => {
  const date = new Date(iso);
  const parts = new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('weekday').replace('.', '')} ${get('day')}.${get('month')}.`;
};
const dayEn = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(iso));
const todayDe = (iso: string) =>
  `${weekdaysDe[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const todayEn = (iso: string) =>
  `${weekdaysEn[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${Number(iso.slice(8, 10))} ${shortEn[monthOf(iso)]}`;

/** Monate „Juli bis September“; derselbe Monat einmal */
const spanDe = (from: string, to: string) =>
  from === to
    ? (monthsDe[monthOf(from)] ?? '')
    : `${monthsDe[monthOf(from)]} bis ${monthsDe[monthOf(to)]}`;
const spanEn = (from: string, to: string) =>
  from === to
    ? (monthsEn[monthOf(from)] ?? '')
    : `${monthsEn[monthOf(from)]} to ${monthsEn[monthOf(to)]}`;
const shortSpanDe = (from: string, to: string) =>
  from === to
    ? (shortDe[monthOf(from)] ?? '')
    : `${shortDe[monthOf(from)]} bis ${shortDe[monthOf(to)]}`;
const shortSpanEn = (from: string, to: string) =>
  from === to
    ? (shortEn[monthOf(from)] ?? '')
    : `${shortEn[monthOf(from)]} to ${shortEn[monthOf(to)]}`;
/** Ein Quartal, wenn die Monate genau eines füllen (Kalenderquartal) */
const quarterOf = (from: string, to: string) => {
  const first = monthOf(from);
  return first % 3 === 0 && monthOf(to) === first + 2 && from.slice(0, 4) === to.slice(0, 4)
    ? `Q${first / 3 + 1}`
    : null;
};
const deviationDe = (pct: number | null) =>
  pct === null || pct === 0 ? '' : `, ${Math.abs(pct)} % ${pct > 0 ? 'über' : 'unter'} Plan`;
const deviationEn = (pct: number | null) =>
  pct === null || pct === 0 ? '' : `, ${Math.abs(pct)}% ${pct > 0 ? 'above' : 'below'} plan`;

/** „01.10.“ in Berlin */
const dayOnlyDe = (iso: string) =>
  new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit' })
    .format(new Date(iso))
    .concat('');
const dayOnlyEn = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    day: 'numeric',
    month: 'short',
  }).format(new Date(iso));

const de = {
  title: 'Ergebnisse',
  where: (org: string, year: number, today: string) =>
    `${org} · ${year} · Stand ${todayDe(today)} · nur vom Controlling bestätigte Werte zählen als gesichert`,
  wherePhone: (year: number, today: string) =>
    `${year} · Stand ${today.slice(8, 10)}.${today.slice(5, 7)}.`,
  loading: 'Ergebnisse werden geladen …',
  failed: 'Die Ergebnisse konnten nicht geladen werden.',
  deniedTitle: 'Kein Zugriff auf Ergebnisse',
  denied: 'Ergebnisse sehen Lead, Admin und wer Wirkung sehen darf.',
  periodLabel: 'Zeitraum',
  periods: { quartal: 'Quartal', jahr: 'Jahr', 'seit-start': 'Seit Start' },
  // Als Nächstes
  nextEyebrow: (since: string) => `Als Nächstes · Controlling wartet seit ${dayDe(since)}`,
  nextTitle: (title: string, from: string, to: string, amount: string, type: string) =>
    `Wirkung „${title}“ für ${spanDe(from, to)} freigeben: ${amount} ${type}`,
  nextTitlePhone: (title: string, from: string, to: string, amount: string) =>
    `Wirkung ${title} ${quarterOf(from, to) ?? shortSpanDe(from, to)} freigeben: ${amount}`,
  nextEyebrowPhone: 'Als Nächstes · Controlling wartet',
  nextText: (from: string, to: string, pct: number | null) =>
    `Die Wert-Engine hat ${spanDe(from, to)} aus Bestellungen und Preisen gerechnet${deviationDe(pct)}. Mit deiner Freigabe geht der Nachweis an das Controlling; erst dann zählt der Wert als gesichert.`,
  // Bis zur Mappe (K4-c) führt die Karte zur Freigabe der Initiative
  nextAction: 'Freigabe öffnen',
  // Das Wichtigste
  summaryHeading: 'Zusammengefasst von Reziproq',
  sources: ['Wertkonto', 'Controlling', 'Wertfinder'],
  statement: (amount: string, pct: number | null, period: 'quartal' | 'jahr' | 'seit-start') =>
    period === 'jahr' && pct !== null
      ? `${amount} EBIT sind gesichert, ${pct} % des Jahresziels.`
      : period === 'quartal'
        ? `${amount} EBIT sind in diesem Quartal gesichert.`
        : `${amount} EBIT sind seit Start gesichert.`,
  mirrorLabel: (own: string) =>
    `Wert für euch: ${own} EBIT. Wert für Lieferanten: noch keine Schätzung.`,
  mirrorOwn: 'Wert für euch, EBIT',
  mirrorCounterpart: 'Wert für Lieferanten, geschätzt',
  noEstimate: 'noch keine Schätzung',
  mirrorNote:
    'Den Wert für die Lieferanten schätzt Reziproq aus Branchenwerten und Angaben der Lieferanten; die Schätzung kommt mit dem Wertfinder. Sie ist nur für euch und nie Abrechnungsgrundlage.',
  statusRunning: 'Läuft',
  statusReview: 'Prüfen',
  statusPotential: 'Potenzial',
  groupPoint: (name: string, amount: string, pct: number) =>
    `${name}: ${amount}, ${pct} % des Ziels`,
  reviewPoint: (title: string, from: string, to: string, amount: string) =>
    `${title} ${quarterOf(from, to) ?? spanDe(from, to)}: ${amount} warten auf das Controlling`,
  potentialPoint: (count: number, range: string) =>
    `Wertfinder: ${count} ${plural(count, 'Potenzial', 'Potenziale')}, ${range} EBIT`,
  phoneLine: (pct: number | null, avoidance: string, cash: string) =>
    `EBIT gesichert${pct === null ? '' : `, ${pct} % des Ziels`} · Kostenvermeidung ${avoidance} und Cash ${cash} getrennt`,
  // Kacheln
  tiles: { ebit: 'EBIT gesichert', cost_avoidance: 'Kostenvermeidung', cash: 'Cash, einmalig' },
  tileEbit: (target: string | null, review: string | null) =>
    [target ? `von ${target} Ziel` : null, review ? `${review} in Prüfung` : null]
      .filter(Boolean)
      .join(' · ') || 'nur bestätigte Werte',
  tileCount: (count: number) => `${count} ${plural(count, 'Initiative', 'Initiativen')}`,
  workingCapital: 'Working Capital',
  neverAdded: 'Die drei Wertarten stehen nebeneinander und werden nie addiert.',
  // Quartale
  quartersTitle: (year: number) => `EBIT gesichert je Quartal · ${year}`,
  quarter: (n: number, current: boolean) => (current ? `Q${n} bis heute` : `Q${n}`),
  quartersSource: 'Gezählt im Quartal der Bestätigung durch das Controlling.',
  // Wertkonto je Beziehung
  accountsLabel: 'Wertkonto je Beziehung',
  forYou: 'Für euch',
  forSupplier: 'Für den Lieferanten',
  rowMeta: (
    group: string | null,
    initiatives: number,
    target: string | null,
    potential: string | null,
    planApproved: boolean,
  ) =>
    [
      group,
      initiatives > 0 ? `${initiatives} ${plural(initiatives, 'Initiative', 'Initiativen')}` : null,
      target ? `Ziel ${target}` : null,
      potential ? `Potenzial ${potential}` : null,
      planApproved ? null : 'Plan nicht freigegeben',
    ]
      .filter(Boolean)
      .join(' · '),
  others: (count: number) => `${count} weitere ${plural(count, 'Beziehung', 'Beziehungen')}`,
  othersSub: (amount: string) => `zusammen ${amount} EBIT gesichert`,
  // Rechts
  bookedLabel: 'Was Reziproq gebucht hat',
  bookedTitle: (from: string) => `${monthsDe[monthOf(from)]} bis heute`,
  bookedSub: (amount: string) => `${amount} EBIT aus Bestellungen und Preisen gerechnet`,
  maturityLabel: 'Initiativen nach Reife',
  maturity: ['R1 Idee', 'R2 Bewertet', 'R3 Beschlossen', 'R4 Umgesetzt', 'R5 Realisiert'],
  maturityNote: 'R5 vergibt das Controlling.',
  emptyTitle: 'Noch nichts gesichert',
  empty:
    'Noch keine Werte. Sobald Initiativen Wirkung haben und das Controlling bestätigt, steht hier, was gesichert ist.',
  // Wertkonto (K4-b.4, Vorlage W-Initiative)
  accountTitle: (name: string) => `Wertkonto ${name}`,
  accountTitleBare: 'Wertkonto',
  accountWhere: (year: number, name: string) =>
    `${year} · nur für euch · ${name} sieht übernommene Themen und Initiativen, nie eure Zahlen`,
  accountLoading: 'Wertkonto wird geladen …',
  accountFailed: 'Das Wertkonto konnte nicht geladen werden.',
  accountDeniedTitle: 'Kein Zugriff auf das Wertkonto',
  accountDenied: 'Das Wertkonto sehen Lead, Admin und wer Wirkung dieser Beziehung sehen darf.',
  accountEmptyTitle: 'Noch keine Werte',
  accountEmpty: (name: string) =>
    `Mit ${name} gibt es noch keine Initiative mit Wirkung und kein Potenzial. Sobald eine Initiative Wirkung hat, bucht die Wert-Engine hier.`,
  accountSources: ['Wert-Engine', 'Wertfinder'],
  accountStatement: (secured: string, target: string | null) =>
    target ? `${secured} von ${target} sind gesichert.` : `${secured} sind gesichert.`,
  accountMirrorLabel: (secured: string, name: string) =>
    `Für euch: ${secured} EBIT. Für ${name}: noch keine Schätzung.`,
  accountMirrorOwn: 'für euch',
  accountMirrorCounterpart: (name: string) => `für ${name}, geschätzt`,
  statusSecured: 'Gesichert',
  accountReviewPoint: (title: string, from: string, to: string, amount: string) =>
    `${title} ${spanDe(from, to)}: ${amount}`,
  confirmed: (from: string, to: string, pct: number | null) =>
    `${shortSpanDe(from, to)} bestätigt${deviationDe(pct)}`,
  bookedGroup: (year: number, type: string) => `Gebucht ${year} · ${type}`,
  valueTypes: { ebit: 'EBIT', cost_avoidance: 'Kostenvermeidung', cash: 'Cash' },
  valueTypeShort: { ebit: 'EBIT', cost_avoidance: 'Kostenvermeidung', cash: 'Cash einmalig' },
  inReview: 'In Prüfung',
  excluded: 'im Savings-Tracking, zählt hier nicht',
  withoutImpact: 'Initiativen ohne Wirkung',
  potentialsGroup: (foundAt: string) =>
    foundAt ? `Potenziale · Wertfinder vom ${dayOnlyDe(foundAt)}` : 'Potenziale',
  confidence: { high: 'Sicherheit hoch', medium: 'Sicherheit mittel', low: 'Sicherheit niedrig' },
  lowConfidence: 'Sicherheit niedrig, nicht in Summen',
  supplierEstimate: (name: string, range: string) => `für ${name} geschätzt ${range}`,
  accountFootnote:
    'EBIT, Kostenvermeidung und Cash werden nie addiert. Potenziale mit niedriger Sicherheit stehen grau und zählen in keiner Summe.',
  seesTitle: (name: string) => `Was ${name} sieht`,
  seesChip: 'nie Zahlen',
  sees: (name: string) =>
    `Übernommene Themen und Initiativen mit Nutzen für beide Seiten. Nie eure Werte, Rechenwege, Spannen oder die Schätzung für ${name}.`,
  span: spanDe,
  shortSpan: shortSpanDe,
  range: (low: string, high: string) => (low === high ? low : `${low} bis ${high}`),
  approx: (value: string) => `≈ ${value}`,
};

export const valueMessages = defineMessages({
  de,
  en: {
    title: 'Results',
    where: (org: string, year: number, today: string) =>
      `${org} · ${year} · as of ${todayEn(today)} · only values confirmed by controlling count as secured`,
    wherePhone: (year: number, today: string) => `${year} · as of ${todayEn(today)}`,
    loading: 'Loading results …',
    failed: 'The results could not be loaded.',
    deniedTitle: 'No access to results',
    denied: 'Results are for leads, admins and anyone who may see impact.',
    periodLabel: 'Period',
    periods: { quartal: 'Quarter', jahr: 'Year', 'seit-start': 'Since start' },
    nextEyebrow: (since: string) => `Next · controlling waiting since ${dayEn(since)}`,
    nextTitle: (title: string, from: string, to: string, amount: string, type: string) =>
      `Release the impact of “${title}” for ${spanEn(from, to)}: ${amount} ${type}`,
    nextTitlePhone: (title: string, from: string, to: string, amount: string) =>
      `Release ${title} ${quarterOf(from, to) ?? shortSpanEn(from, to)}: ${amount}`,
    nextEyebrowPhone: 'Next · controlling waiting',
    nextText: (from: string, to: string, pct: number | null) =>
      `The value engine calculated ${spanEn(from, to)} from orders and prices${deviationEn(pct)}. With your release the evidence goes to controlling; only then does the value count as secured.`,
    nextAction: 'Open release',
    summaryHeading: 'Summarised by Reziproq',
    sources: ['Value account', 'Controlling', 'Value finder'],
    statement: (amount: string, pct: number | null, period: 'quartal' | 'jahr' | 'seit-start') =>
      period === 'jahr' && pct !== null
        ? `${amount} EBIT secured, ${pct}% of the annual target.`
        : period === 'quartal'
          ? `${amount} EBIT secured this quarter.`
          : `${amount} EBIT secured since the start.`,
    mirrorLabel: (own: string) =>
      `Value for you: ${own} EBIT. Value for suppliers: no estimate yet.`,
    mirrorOwn: 'value for you, EBIT',
    mirrorCounterpart: 'value for suppliers, estimated',
    noEstimate: 'no estimate yet',
    mirrorNote:
      'Reziproq estimates the value for suppliers from industry figures and what suppliers tell you; the estimate comes with the value finder. It is for you only and never a basis for invoicing.',
    statusRunning: 'On track',
    statusReview: 'Review',
    statusPotential: 'Potential',
    groupPoint: (name: string, amount: string, pct: number) =>
      `${name}: ${amount}, ${pct}% of target`,
    reviewPoint: (title: string, from: string, to: string, amount: string) =>
      `${title} ${quarterOf(from, to) ?? spanEn(from, to)}: ${amount} waiting for controlling`,
    potentialPoint: (count: number, range: string) =>
      `Value finder: ${count} ${plural(count, 'potential', 'potentials')}, ${range} EBIT`,
    phoneLine: (pct: number | null, avoidance: string, cash: string) =>
      `EBIT secured${pct === null ? '' : `, ${pct}% of target`} · cost avoidance ${avoidance} and cash ${cash} kept apart`,
    tiles: { ebit: 'EBIT secured', cost_avoidance: 'Cost avoidance', cash: 'Cash, one-off' },
    tileEbit: (target: string | null, review: string | null) =>
      [target ? `of ${target} target` : null, review ? `${review} in review` : null]
        .filter(Boolean)
        .join(' · ') || 'confirmed values only',
    tileCount: (count: number) => `${count} ${plural(count, 'initiative', 'initiatives')}`,
    workingCapital: 'working capital',
    neverAdded: 'The three value types stand side by side and are never added up.',
    quartersTitle: (year: number) => `EBIT secured per quarter · ${year}`,
    quarter: (n: number, current: boolean) => (current ? `Q${n} to date` : `Q${n}`),
    quartersSource: 'Counted in the quarter controlling confirmed it.',
    accountsLabel: 'Value account per relationship',
    forYou: 'For you',
    forSupplier: 'For the supplier',
    rowMeta: (
      group: string | null,
      initiatives: number,
      target: string | null,
      potential: string | null,
      planApproved: boolean,
    ) =>
      [
        group,
        initiatives > 0
          ? `${initiatives} ${plural(initiatives, 'initiative', 'initiatives')}`
          : null,
        target ? `target ${target}` : null,
        potential ? `potential ${potential}` : null,
        planApproved ? null : 'plan not approved',
      ]
        .filter(Boolean)
        .join(' · '),
    others: (count: number) => `${count} more ${plural(count, 'relationship', 'relationships')}`,
    othersSub: (amount: string) => `${amount} EBIT secured together`,
    bookedLabel: 'What Reziproq booked',
    bookedTitle: (from: string) => `${monthsEn[monthOf(from)]} to date`,
    bookedSub: (amount: string) => `${amount} EBIT calculated from orders and prices`,
    maturityLabel: 'Initiatives by maturity',
    maturity: ['R1 idea', 'R2 assessed', 'R3 decided', 'R4 implemented', 'R5 realised'],
    maturityNote: 'Controlling awards R5.',
    emptyTitle: 'Nothing secured yet',
    empty:
      'No values yet. Once initiatives have impact and controlling confirms it, you see here what is secured.',
    accountTitle: (name: string) => `Value account ${name}`,
    accountTitleBare: 'Value account',
    accountWhere: (year: number, name: string) =>
      `${year} · for you only · ${name} sees adopted topics and initiatives, never your figures`,
    accountLoading: 'Loading value account …',
    accountFailed: 'The value account could not be loaded.',
    accountDeniedTitle: 'No access to the value account',
    accountDenied:
      'The value account is for leads, admins and anyone who may see impact for this relationship.',
    accountEmptyTitle: 'No values yet',
    accountEmpty: (name: string) =>
      `There is no initiative with impact and no potential with ${name} yet. As soon as an initiative has impact, the value engine books it here.`,
    accountSources: ['Value engine', 'Value finder'],
    accountStatement: (secured: string, target: string | null) =>
      target ? `${secured} of ${target} secured.` : `${secured} secured.`,
    accountMirrorLabel: (secured: string, name: string) =>
      `For you: ${secured} EBIT. For ${name}: no estimate yet.`,
    accountMirrorOwn: 'for you',
    accountMirrorCounterpart: (name: string) => `for ${name}, estimated`,
    statusSecured: 'Secured',
    accountReviewPoint: (title: string, from: string, to: string, amount: string) =>
      `${title} ${spanEn(from, to)}: ${amount}`,
    confirmed: (from: string, to: string, pct: number | null) =>
      `${shortSpanEn(from, to)} confirmed${deviationEn(pct)}`,
    bookedGroup: (year: number, type: string) => `Booked ${year} · ${type}`,
    valueTypes: { ebit: 'EBIT', cost_avoidance: 'cost avoidance', cash: 'cash' },
    valueTypeShort: { ebit: 'EBIT', cost_avoidance: 'cost avoidance', cash: 'cash one-off' },
    inReview: 'In review',
    excluded: 'in savings tracking, not counted here',
    withoutImpact: 'Initiatives without impact',
    potentialsGroup: (foundAt: string) =>
      foundAt ? `Potentials · value finder of ${dayOnlyEn(foundAt)}` : 'Potentials',
    confidence: { high: 'high certainty', medium: 'medium certainty', low: 'low certainty' },
    lowConfidence: 'low certainty, not in any total',
    supplierEstimate: (name: string, range: string) => `estimated ${range} for ${name}`,
    accountFootnote:
      'EBIT, cost avoidance and cash are never added up. Potentials with low certainty are grey and count in no total.',
    seesTitle: (name: string) => `What ${name} sees`,
    seesChip: 'never figures',
    sees: (name: string) =>
      `Adopted topics and initiatives with the benefit for both sides. Never your values, calculations, ranges or the estimate for ${name}.`,
    span: spanEn,
    shortSpan: shortSpanEn,
    range: (low: string, high: string) => (low === high ? low : `${low} to ${high}`),
    approx: (value: string) => `≈ ${value}`,
  } satisfies typeof de,
});
