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

/** „20.11.2026“ in Berlin */
const dateDe = (iso: string) =>
  new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));
/** „23 Nov 2026“ in Berlin, für Zeiträume über ein Jahresende */
const dateYearEn = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
const dateEn = (iso: string) =>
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
  nextAction: 'Mappe öffnen',
  // K4-c.6 (AW-01, E-K4-19): Ziel der Beziehung im Wertkonto
  targetLabel: (year: number) => `Ziel ${year}`,
  targetField: (year: number) => `EBIT-Ziel ${year} in Euro`,
  targetSave: 'Vorschlagen',
  targetPropose: 'Ziel vorschlagen',
  targetChange: 'Anders vorschlagen',
  targetApprove: 'Freigeben',
  targetApproved: 'freigegeben, zählt in Ergebnisse und Wertkonto',
  targetProposed: 'vorgeschlagen, wartet auf die Freigabe durch Lead oder Admin',
  targetMissing: 'Noch kein Ziel',
  targetMissingDetail: 'Der SRO schlägt vor, Lead oder Admin geben frei.',
  targetMissingReadOnly: 'Das Ziel schlägt der SRO vor.',
  targetFailed: 'Das Freigeben hat nicht geklappt. Bitte noch einmal versuchen.',
  remind: 'Morgen erinnern',
  reminded: 'Erinnert dich morgen',
  remindFailed: 'Das Erinnern hat nicht geklappt. Bitte noch einmal versuchen.',
  // Das Wichtigste
  summaryHeading: 'Zusammengefasst von Reziproq',
  sources: ['Wertkonto', 'Controlling', 'Wertfinder'],
  statement: (amount: string, pct: number | null, period: 'quartal' | 'jahr' | 'seit-start') =>
    period === 'jahr' && pct !== null
      ? `${amount} EBIT sind gesichert, ${pct} % des Jahresziels.`
      : period === 'quartal'
        ? `${amount} EBIT sind in diesem Quartal gesichert.`
        : `${amount} EBIT sind seit Start gesichert.`,
  mirrorLabel: (own: string, estimate: string | null) =>
    `Wert für euch: ${own} EBIT. Wert für Lieferanten: ${estimate ?? 'noch keine Schätzung'}.`,
  // K4-d.3b (E-K4-10, E-K4-22, Vorlage Uebersicht)
  statementEstimate: (year: number, range: string) =>
    ` Eure Lieferanten haben ${year} geschätzt ${range} Wert von euch bekommen.`,
  mirrorOwn: 'Wert für euch, EBIT',
  mirrorCounterpart: 'Wert für Lieferanten, geschätzt',
  noEstimate: 'noch keine Schätzung',
  mirrorNote:
    'Den Wert für die Lieferanten schätzt Reziproq aus Branchenwerten und Angaben der Lieferanten. Er ist nur für euch und nie Abrechnungsgrundlage.',
  statusRunning: 'Läuft',
  statusReview: 'Prüfen',
  statusPotential: 'Potenzial',
  groupPoint: (name: string, amount: string, pct: number) =>
    `${name}: ${amount}, ${pct} % des Ziels`,
  reviewPoint: (title: string, from: string, to: string, amount: string) =>
    `${title} ${quarterOf(from, to) ?? spanDe(from, to)}: ${amount} warten auf das Controlling`,
  potentialPoint: (
    count: number,
    range: string,
    withoutPlan: { name: string; count: number } | null,
  ) =>
    `Wertfinder: ${count} ${plural(count, 'Potenzial', 'Potenziale')}, ${range} EBIT${
      withoutPlan
        ? `, davon ${withoutPlan.count} bei ${withoutPlan.name} ohne freigegebenen Plan`
        : ''
    }`,
  frictionLabel: 'Reibung',
  frictionLine: (count: number, name: string, range: string) =>
    `${count} ${plural(count, 'Eilabruf', 'Eilabrufe')} bei ${name}, geschätzt ${range} Kosten dort`,
  frictionChip: 'Reibung',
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
  // WB-01 (K4-f.2, Vorlage Uebersicht): Zeile „Wertbericht“
  reportLabel: 'Wertbericht',
  reportTitle: (period: string) =>
    `Wertbericht ${new Intl.DateTimeFormat('de-DE', { month: 'long', timeZone: 'UTC' }).format(new Date(`${period}T12:00:00Z`))}`,
  reportDraft: (recipient: string | null, day: string) =>
    `Entwurf von Reziproq${recipient ? ` für ${recipient}` : ''} · bis ${day}`,
  reportSent: (day: string, recipient: string | null) =>
    `gesendet ${day}${recipient ? ` an ${recipient}` : ''}`,
  reportChip: { entwurf: 'Entwurf', gesendet: 'gesendet' } as Record<
    'entwurf' | 'gesendet',
    string
  >,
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
  // K4-d.3b: Vergleich aus den Zahlen (G-6), nie vom Modell formuliert
  accountComparison: (name: string, year: number, share: number) =>
    share < 0.6
      ? ` Für ${name} ist ${year} deutlich weniger herausgekommen als für euch.`
      : share < 0.9
        ? ` Für ${name} ist ${year} etwas weniger herausgekommen als für euch.`
        : share <= 1.1
          ? ` Für ${name} ist ${year} etwa gleich viel herausgekommen wie für euch.`
          : ` Für ${name} ist ${year} mehr herausgekommen als für euch.`,
  accountMirrorLabel: (secured: string, name: string, estimate: string | null) =>
    `Für euch: ${secured} EBIT. Für ${name}: ${estimate ?? 'noch keine Schätzung'}.`,
  statusCompensation: 'Ausgleich',
  compensationPoint: (title: string, name: string, range: string) =>
    `${title} bringt ${name} geschätzt ${range} netto`,
  frictionHeading: (name: string) => `Reibung · was ${name} Geld kostet`,
  frictionStatement: (count: number, range: string, name: string) =>
    `${count} ${plural(count, 'Eilabruf', 'Eilabrufe')} in 12 Monaten, geschätzt ${range} Kosten bei ${name}.`,
  frictionKinds: {
    eilabruf: 'Eilabruf',
    abrufaenderung: 'Abrufänderung ohne Vorwarnung',
    reklamation: 'Reklamation',
    wartezeit: 'Wartezeit an der Rampe',
  },
  frictionEventDetail: (
    at: string,
    reference: string | null,
    leadDays: number | null,
    source: 'erp_import' | 'verlauf' | 'feedback' | 'regie',
    estimate: string,
    name: string,
  ) =>
    [
      dateDe(at).slice(0, 6),
      reference,
      leadDays === null ? null : `${leadDays} ${plural(leadDays, 'Tag', 'Tage')} Vorlauf`,
      source === 'feedback' ? 'aus dem Feedback' : source === 'verlauf' ? 'aus dem Verlauf' : null,
      `≈ ${estimate} bei ${name}`,
    ]
      .filter(Boolean)
      .join(' · '),
  frictionNote: 'Reibung ist der Hebel für den Ausgleich: Die Prognose ersetzt die Eilabrufe.',
  finderTitle: 'Was der Wertfinder geprüft hat',
  finderLine: (levers: number, signals: number, gaps: number) =>
    `${levers} Hebel · ${signals} ${plural(signals, 'Marktsignal', 'Marktsignale')} · ${gaps} ${plural(gaps, 'Datenlücke', 'Datenlücken')}`,
  finderDetail: (at: string, gaps: string[]) =>
    [`Lauf ${dateDe(at).slice(0, 6)}`, gaps.length > 0 ? `Lücken: ${gaps.join(', ')}` : null]
      .filter(Boolean)
      .join(' · '),
  // Blatt „Potenzial“ (K4-d.3b, T4-04)
  potentialSheetTitle: 'Potenzial',
  potentialSheetSubtitle: (name: string) => `${name} · nur für euch`,
  potentialLoading: 'Potenzial wird geladen …',
  potentialFailed: 'Das Potenzial ließ sich nicht laden.',
  potentialGone: 'Dieses Potenzial ist nicht mehr offen.',
  potentialBenefitLabel: 'Nutzen für beide Seiten',
  potentialForUs: 'Für euch, im Jahr',
  potentialForSupplier: (name: string) => `Für ${name}, geschätzt`,
  potentialEstimateNote: 'aus Branchenwerten und euren Daten, nie Abrechnungsgrundlage',
  potentialCalculation: 'Rechenweg · Wert-Engine',
  potentialGaps: 'Daten, die fehlen',
  potentialGapChip: 'fehlt',
  potentialPrivate: (name: string) =>
    `${name} sieht weder den Rechenweg noch die Spanne noch eure Schätzung.`,
  // K4-f.3 (E-K4-34, Vorlage W-Initiative): Potenzial als Initiative anlegen, Baseline einfrieren
  initiativeKicker: 'Als Nächstes · nur für euch',
  initiativeTitle: (title: string, baseline: boolean) =>
    baseline
      ? `${title} als Initiative anlegen und die Baseline einfrieren`
      : `${title} als Initiative anlegen`,
  initiativeText: (baseline: string | null) =>
    baseline
      ? `Reziproq hat die Initiative mit Rechenregel und Baseline ${baseline} vorbereitet. Erst mit eingefrorener Baseline kann die Wert-Engine messen.`
      : 'Reziproq hat die Initiative mit Rechenregel vorbereitet. Eine passende Baseline gibt es noch nicht; ihr friert sie nach dem Anlegen in der Wirkung ein.',
  initiativeCreate: 'Als Initiative anlegen',
  initiativeChanged: 'Der Vorschlag hat sich inzwischen geändert. Bitte prüft ihn noch einmal.',
  initiativeFailed: 'Die Initiative ließ sich nicht anlegen. Bitte versucht es noch einmal.',
  initiativeDraftHeading: 'Entwurf von Reziproq · Initiative',
  initiativeSources: 'Quellen',
  initiativeSourceFinder: 'Wertfinder',
  initiativeRule: 'Rechenregel',
  initiativeRuleDetail: (effect: string, line: string) => `${effect} · GuV-Zeile ${line}`,
  initiativeBaselineSource: (title: string, version: number, day: string, by: string) =>
    `aus „${title}“, Version ${version}, eingefroren am ${dateDe(day)} von ${by}`,
  initiativeBaselineMissing: 'Baseline',
  initiativeBaselineMissingDetail:
    'in dieser Beziehung noch keine passende; nach dem Anlegen einfrieren',
  initiativeBaselineMissingValue: 'fehlt',
  initiativePeriod: 'Zeitraum',
  initiativePeriodValue: (from: string, to: string) => `${dateDe(from)} bis ${dateDe(to)}`,
  initiativeOwners: 'Verantwortlich',
  initiativeWho: 'Wer sie sieht',
  initiativeInternal: (name: string, year: number | null) =>
    `Nur ihr, bis ihr sie im nächsten Plan teilt. Der Plan${year ? ` ${year}` : ''} bleibt, wie er freigegeben ist; ${name} sieht das Thema ohne Zahl.`,
  initiativeShared: (name: string, year: number | null) =>
    `Geteilt im Entwurf des Plans${year ? ` ${year}` : ''}: ${name} sieht Ziel und Nutzen, nie eure Zahlen.`,
  initiativeWhoCreates: 'Anlegen dürfen der SRO der Beziehung und Admins.',
  initiativeDoneKicker: 'Erledigt',
  initiativeDoneTitle: (frozen: boolean): string =>
    frozen ? 'Initiative angelegt, Baseline eingefroren' : 'Initiative angelegt',
  initiativeDoneText: (name: string, internal: boolean) =>
    internal
      ? `Sie steht im Wertkonto, nur für euch. ${name} sieht das Thema ohne Zahl.`
      : `Sie steht im Gemeinsamen Plan. ${name} sieht sie ohne eure Zahlen.`,
  initiativeOpen: 'Initiative ansehen',
  and: ' und ',
  baselineUnits: {
    price_old: 'je Stück',
    price_requested: 'je Stück',
    cost_per_defect: 'je Fehlerteil',
    unit_cost_before: 'je Einheit',
  } as Record<string, string>,
  close: 'Schließen',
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
  // Mappe „Wirkung freigeben“ (K4-c.3, Vorlage W-Pruefung)
  folderTitle: (data: { initiativeTitle: string; months: { month: string }[]; state: string }) =>
    `Wirkung „${data.initiativeTitle}“ ${spanDe(data.months[0]?.month ?? '', data.months.at(-1)?.month ?? '')} ${
      data.state === 'bestaetigt'
        ? 'bestätigt'
        : data.state === 'freigegeben'
          ? 'beim Controlling'
          : 'freigeben'
    }`,
  folderTitleBare: 'Wirkung freigeben',
  folderWhere: (relationship: string, amount: string, type: string) =>
    `${relationship} · ${amount} ${type} · danach entscheidet das Controlling über R5`,
  folderLoading: 'Mappe wird geladen …',
  folderFailed: 'Die Mappe konnte nicht geladen werden.',
  folderDeniedTitle: 'Kein Zugriff auf diese Mappe',
  folderDenied: 'Die Mappe sehen Lead, Admin, das Team der Beziehung und das Controlling.',
  backToAccount: (relationship: string) => `Wertkonto ${relationship}`,
  releasedStatus: (controlling: string | null) =>
    controlling
      ? `An das Controlling gegeben. ${controlling} bekommt den Link.`
      : 'An das Controlling gegeben.',
  deferredStatus: (owner: string) => `Zurückgestellt. ${owner} bekommt den Grund.`,
  confirmedStatus: 'Bestätigt. Der Wert zählt jetzt als gesichert.',
  declinedStatus: 'Zurück mit Grund. Die Monate stehen wieder in Prüfung.',
  folderActionFailed: 'Das hat nicht geklappt. Bitte lade die Mappe neu.',
  rejectedLine: (by: string, reason: string) => `${by}: Etwas stimmt nicht – ${reason}`,
  recommendationEyebrow: 'Als Nächstes · Empfehlung von Reziproq',
  recommendation: (below: string | null) =>
    below
      ? `Freigeben: Die Rechnung stimmt, der ${monthsDe[monthOf(below)]} liegt knapp unter Plan`
      : 'Freigeben: Die Rechnung stimmt',
  recommendationText: (version: number, evidence: string | null, savingSince: string | null) =>
    [
      `Gerechnet nach Version ${version} der Rechenregel mit eingefrorener Baseline.`,
      evidence ? `Der Nachweis (${evidence}) liegt vor.` : 'Ein Nachweis fehlt noch.',
      savingSince
        ? `Achtung: Die Ersparnis je Stück sinkt seit ${monthsDe[monthOf(savingSince)]}.`
        : null,
    ]
      .filter(Boolean)
      .join(' '),
  optionRelease: 'An das Controlling geben',
  optionDefer: 'Zurückstellen',
  confirmEyebrow: (by: string) =>
    by ? `Als Nächstes · freigegeben von ${by}` : 'Als Nächstes · Controlling',
  confirmTitle: (title: string, quarter: string, amount: string) =>
    `Bestätigen: ${title} ${quarter}, ${amount}`,
  confirmText:
    'Mit deiner Bestätigung zählt der Wert als gesichert. R5 vergibst du nur, wenn die Initiative realisiert ist.',
  realizedLabel: 'Initiative ist realisiert (R5)',
  confirmAction: 'Bestätigen',
  declineAction: 'Etwas stimmt nicht',
  folderState: (data: { state: string; controlling: string | null }) =>
    data.state === 'bestaetigt'
      ? 'Bestätigt'
      : data.state === 'freigegeben'
        ? `Beim Controlling${data.controlling ? ` · ${data.controlling}` : ''}`
        : 'In Prüfung',
  folderStateDetail: (data: {
    state: string;
    release: { byName: string; at: string } | null;
    confirmation: { byName: string; at: string; realized: boolean } | null;
  }) =>
    data.confirmation
      ? `${data.confirmation.byName} am ${dateDe(data.confirmation.at)}${data.confirmation.realized ? ' · R5 realisiert' : ''}`
      : data.release
        ? `freigegeben von ${data.release.byName} am ${dateDe(data.release.at)}`
        : 'Freigeben kann der SRO der Beziehung oder ein Admin.',
  engineHeading: 'Gerechnet von der Wert-Engine, nicht formuliert',
  engineSources: ['Bestellungen', 'Preise', 'Rahmenvertrag'],
  engineStatement: (title: string, quarter: string, amount: string, pct: number | null) =>
    `${title} bringt ${quarter} ${amount}${deviationDe(pct)}.`,
  pointRule: 'Regel',
  pointEvidence: 'Nachweis',
  pointAttention: 'Achtung',
  baselinePrice: (price: string) => `Baseline ${price} je Stück`,
  frozen: (at: string) => `eingefroren ${dateDe(at).slice(0, 6)}`,
  evidenceLine: (text: string, by: string, at: string) =>
    `${text}, ${by}, ${dateDe(at).slice(0, 6)}`,
  savingDrops: (from: string, to: string) => `Ersparnis je Stück sinkt von ${from} auf ${to}`,
  quarterOrSpan: (from: string, to: string) => {
    const quarter = quarterOf(from, to);
    return quarter
      ? `im ${['ersten', 'zweiten', 'dritten', 'vierten'][Number(quarter.slice(1)) - 1]} Quartal`
      : `von ${spanDe(from, to)}`;
  },
  circuitLabel: 'Rechenweg · Monatswerte',
  monthName: (month: string) => monthsDe[monthOf(month)] ?? month,
  priceTimes: (price: string, quantity: string) => `${price} × ${quantity} Stück`,
  plan: (amount: string) => `Plan ${amount}`,
  sum: 'Summe',
  circuitNote:
    'Jede Zahl kommt aus Bestellungen und Preisen im ERP. Reziproq hat nur die Sätze formuliert.',
  optionsLabel: 'Optionen',
  optionReleaseDetail: (amount: string, type: string, line: string | null) =>
    [`${amount} ${type}`, `Wertart ${type}`, line ? `GuV-Zeile ${line}` : null]
      .filter(Boolean)
      .join(', '),
  recommended: 'Empfohlen',
  optionDeferDetail: (owner: string) =>
    `mit Grund, ${owner} bekommt ihn; die Monate bleiben in Prüfung`,
  optionRule: 'Rechenregel ändern',
  optionRuleDetail: (version: number) =>
    `neue Version, alte Monate bleiben nach Version ${version}`,
  deferReason: (owner: string) => `Warum zurückstellen? ${owner} bekommt den Grund.`,
  declineReason: (owner: string) =>
    `Was stimmt nicht? Der Grund geht an ${owner} und an die Person, die freigab.`,
  deferSend: 'Zurückstellen',
  declineSend: 'Grund senden',
  cancel: 'Abbrechen',
  deferralsLabel: 'Zurückgestellt',
  deferralBy: (by: string, at: string) => `${by}, ${dateDe(at)}`,
  nextLabel: 'So geht es weiter',
  stepEngine: 'Wert-Engine rechnet',
  stepEngineDetail: (at: string | null, from: string, to: string) =>
    [at ? dateDe(at).slice(0, 6) : null, spanDe(from, to)].filter(Boolean).join(' · '),
  stepRelease: 'Du gibst frei',
  stepReleaseDetail: 'Nachweis vollständig',
  stepReleaseDone: (by: string, at: string) => `${by}, ${dateDe(at).slice(0, 6)}`,
  stepConfirm: 'Controlling bestätigt',
  stepConfirmDetail: (controlling: string | null) =>
    controlling ? `${controlling}, dann gesichert` : 'dann gesichert',
  stepConfirmDone: (by: string, at: string) => `${by}, ${dateDe(at).slice(0, 6)}`,
  stepAccount: 'Wertkonto und Ergebnisse',
  stepAccountDetail: (now: string, after: string) =>
    now === after ? `${now} EBIT` : `${now} → ${after} EBIT`,
  privateTitle: 'Nur für euch',
  privateChip: 'privat',
  privateText: (relationship: string) =>
    `${relationship} sieht die Initiative und ihren Stand, nie diesen Betrag und nie die Rechnung.`,
  span: spanDe,
  shortSpan: shortSpanDe,
  range: (low: string, high: string) => (low === high ? low : `${low} bis ${high}`),
  // K4-d.3b (Vorlage Uebersicht): „0,6 bis 0,9 Mio. €“
  rangeMillions: (low: string, high: string) =>
    low === high ? `${low} Mio. €` : `${low} bis ${high} Mio. €`,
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
    nextAction: 'Open folder',
    targetLabel: (year: number) => `Goal ${year}`,
    targetField: (year: number) => `EBIT goal ${year} in euros`,
    targetSave: 'Propose',
    targetPropose: 'Propose goal',
    targetChange: 'Propose another',
    targetApprove: 'Approve',
    targetApproved: 'approved, counts in results and the value account',
    targetProposed: 'proposed, waiting for approval by a lead or admin',
    targetMissing: 'No goal yet',
    targetMissingDetail: 'The SRO proposes, a lead or admin approves.',
    targetMissingReadOnly: 'The SRO proposes the goal.',
    targetFailed: 'Approving did not work. Please try again.',
    remind: 'Remind me tomorrow',
    reminded: 'Reminding you tomorrow',
    remindFailed: 'The reminder did not work. Please try again.',
    summaryHeading: 'Summarised by Reziproq',
    sources: ['Value account', 'Controlling', 'Value finder'],
    statement: (amount: string, pct: number | null, period: 'quartal' | 'jahr' | 'seit-start') =>
      period === 'jahr' && pct !== null
        ? `${amount} EBIT secured, ${pct}% of the annual target.`
        : period === 'quartal'
          ? `${amount} EBIT secured this quarter.`
          : `${amount} EBIT secured since the start.`,
    statementEstimate: (year: number, range: string) =>
      ` Your suppliers received an estimated ${range} of value from you in ${year}.`,
    mirrorLabel: (own: string, estimate: string | null) =>
      `Value for you: ${own} EBIT. Value for suppliers: ${estimate ?? 'no estimate yet'}.`,
    mirrorOwn: 'value for you, EBIT',
    mirrorCounterpart: 'value for suppliers, estimated',
    noEstimate: 'no estimate yet',
    mirrorNote:
      'Reziproq estimates the value for suppliers from industry figures and what suppliers tell you. It is for you only and never a basis for invoicing.',
    statusRunning: 'On track',
    statusReview: 'Review',
    statusPotential: 'Potential',
    groupPoint: (name: string, amount: string, pct: number) =>
      `${name}: ${amount}, ${pct}% of target`,
    reviewPoint: (title: string, from: string, to: string, amount: string) =>
      `${title} ${quarterOf(from, to) ?? spanEn(from, to)}: ${amount} waiting for controlling`,
    potentialPoint: (
      count: number,
      range: string,
      withoutPlan: { name: string; count: number } | null,
    ) =>
      `Value finder: ${count} ${plural(count, 'potential', 'potentials')}, ${range} EBIT${
        withoutPlan
          ? `, ${withoutPlan.count} of them at ${withoutPlan.name} without an approved plan`
          : ''
      }`,
    frictionLabel: 'Friction',
    frictionLine: (count: number, name: string, range: string) =>
      `${count} ${plural(count, 'rush order', 'rush orders')} at ${name}, an estimated ${range} of cost there`,
    frictionChip: 'Friction',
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
    reportLabel: 'Value report',
    reportTitle: (period: string) =>
      `Value report ${new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(`${period}T12:00:00Z`))}`,
    reportDraft: (recipient: string | null, day: string) =>
      `Draft by Reziproq${recipient ? ` for ${recipient}` : ''} · by ${day}`,
    reportSent: (day: string, recipient: string | null) =>
      `sent ${day}${recipient ? ` to ${recipient}` : ''}`,
    reportChip: { entwurf: 'Draft', gesendet: 'sent' } as Record<'entwurf' | 'gesendet', string>,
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
    accountComparison: (name: string, year: number, share: number) =>
      share < 0.6
        ? ` ${name} got clearly less out of ${year} than you did.`
        : share < 0.9
          ? ` ${name} got somewhat less out of ${year} than you did.`
          : share <= 1.1
            ? ` ${name} got about as much out of ${year} as you did.`
            : ` ${name} got more out of ${year} than you did.`,
    accountMirrorLabel: (secured: string, name: string, estimate: string | null) =>
      `For you: ${secured} EBIT. For ${name}: ${estimate ?? 'no estimate yet'}.`,
    statusCompensation: 'Balance',
    compensationPoint: (title: string, name: string, range: string) =>
      `${title} brings ${name} an estimated ${range} net`,
    frictionHeading: (name: string) => `Friction · what costs ${name} money`,
    frictionStatement: (count: number, range: string, name: string) =>
      `${count} ${plural(count, 'rush order', 'rush orders')} in 12 months, an estimated ${range} of cost at ${name}.`,
    frictionKinds: {
      eilabruf: 'Rush order',
      abrufaenderung: 'Call-off change without notice',
      reklamation: 'Complaint',
      wartezeit: 'Waiting time at the dock',
    },
    frictionEventDetail: (
      at: string,
      reference: string | null,
      leadDays: number | null,
      source: 'erp_import' | 'verlauf' | 'feedback' | 'regie',
      estimate: string,
      name: string,
    ) =>
      [
        dateEn(at).slice(0, 6),
        reference,
        leadDays === null ? null : `${leadDays} ${plural(leadDays, 'day', 'days')} lead time`,
        source === 'feedback'
          ? 'from the feedback'
          : source === 'verlauf'
            ? 'from the history'
            : null,
        `≈ ${estimate} at ${name}`,
      ]
        .filter(Boolean)
        .join(' · '),
    frictionNote: 'Friction is the lever for the balance: the forecast replaces the rush orders.',
    finderTitle: 'What the value finder checked',
    finderLine: (levers: number, signals: number, gaps: number) =>
      `${levers} levers · ${signals} ${plural(signals, 'market signal', 'market signals')} · ${gaps} ${plural(gaps, 'data gap', 'data gaps')}`,
    finderDetail: (at: string, gaps: string[]) =>
      [`Run ${dateEn(at).slice(0, 6)}`, gaps.length > 0 ? `Gaps: ${gaps.join(', ')}` : null]
        .filter(Boolean)
        .join(' · '),
    potentialSheetTitle: 'Potential',
    potentialSheetSubtitle: (name: string) => `${name} · for you only`,
    potentialLoading: 'Loading potential …',
    potentialFailed: 'The potential could not be loaded.',
    potentialGone: 'This potential is no longer open.',
    potentialBenefitLabel: 'Benefit for both sides',
    potentialForUs: 'For you, per year',
    potentialForSupplier: (name: string) => `For ${name}, estimated`,
    potentialEstimateNote: 'from industry figures and your data, never a basis for invoicing',
    potentialCalculation: 'Calculation · value engine',
    potentialGaps: 'Missing data',
    potentialGapChip: 'missing',
    potentialPrivate: (name: string) =>
      `${name} never sees the calculation, the range or your estimate.`,
    initiativeKicker: 'Next · only for you',
    initiativeTitle: (title: string, baseline: boolean) =>
      baseline
        ? `Create ${title} as an initiative and freeze the baseline`
        : `Create ${title} as an initiative`,
    initiativeText: (baseline: string | null) =>
      baseline
        ? `Reziproq prepared the initiative with its rule and a baseline of ${baseline}. The value engine can only measure once the baseline is frozen.`
        : 'Reziproq prepared the initiative with its rule. There is no matching baseline yet; freeze it in the impact after creating.',
    initiativeCreate: 'Create initiative',
    initiativeChanged: 'The proposal has changed in the meantime. Please check it again.',
    initiativeFailed: 'The initiative could not be created. Please try again.',
    initiativeDraftHeading: 'Draft by Reziproq · initiative',
    initiativeSources: 'Sources',
    initiativeSourceFinder: 'Value finder',
    initiativeRule: 'Rule',
    initiativeRuleDetail: (effect: string, line: string) => `${effect} · P&L line ${line}`,
    initiativeBaselineSource: (title: string, version: number, day: string, by: string) =>
      `from “${title}”, version ${version}, frozen on ${dateYearEn(day)} by ${by}`,
    initiativeBaselineMissing: 'Baseline',
    initiativeBaselineMissingDetail:
      'none matching in this relationship yet; freeze it after creating',
    initiativeBaselineMissingValue: 'missing',
    initiativePeriod: 'Period',
    initiativePeriodValue: (from: string, to: string) => `${dateYearEn(from)} to ${dateYearEn(to)}`,
    initiativeOwners: 'Responsible',
    initiativeWho: 'Who sees it',
    initiativeInternal: (name: string, year: number | null) =>
      `Only you, until you share it in the next plan. The plan${year ? ` ${year}` : ''} stays as approved; ${name} sees the topic without numbers.`,
    initiativeShared: (name: string, year: number | null) =>
      `Shared in the draft of the plan${year ? ` ${year}` : ''}: ${name} sees goal and benefit, never your numbers.`,
    initiativeWhoCreates: 'The SRO of the relationship and admins can create it.',
    initiativeDoneKicker: 'Done',
    initiativeDoneTitle: (frozen: boolean) =>
      frozen ? 'Initiative created, baseline frozen' : 'Initiative created',
    initiativeDoneText: (name: string, internal: boolean) =>
      internal
        ? `It is in the value account, only for you. ${name} sees the topic without numbers.`
        : `It is in the joint plan. ${name} sees it without your numbers.`,
    initiativeOpen: 'View initiative',
    and: ' and ',
    baselineUnits: {
      price_old: 'per piece',
      price_requested: 'per piece',
      cost_per_defect: 'per defective part',
      unit_cost_before: 'per unit',
    } as Record<string, string>,
    close: 'Close',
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
    folderTitle: (data: { initiativeTitle: string; months: { month: string }[]; state: string }) =>
      `${data.state === 'bestaetigt' ? 'Confirmed' : data.state === 'freigegeben' ? 'With controlling' : 'Release'}: impact of “${data.initiativeTitle}” ${spanEn(data.months[0]?.month ?? '', data.months.at(-1)?.month ?? '')}`,
    folderTitleBare: 'Release impact',
    folderWhere: (relationship: string, amount: string, type: string) =>
      `${relationship} · ${amount} ${type} · controlling then decides on R5`,
    folderLoading: 'Loading folder …',
    folderFailed: 'The folder could not be loaded.',
    folderDeniedTitle: 'No access to this folder',
    folderDenied: 'Leads, admins, the relationship team and controlling see this folder.',
    backToAccount: (relationship: string) => `Value account ${relationship}`,
    releasedStatus: (controlling: string | null) =>
      controlling
        ? `Passed to controlling. ${controlling} gets the link.`
        : 'Passed to controlling.',
    deferredStatus: (owner: string) => `Deferred. ${owner} gets the reason.`,
    confirmedStatus: 'Confirmed. The value now counts as secured.',
    declinedStatus: 'Sent back with a reason. The months are in review again.',
    folderActionFailed: 'That did not work. Please reload the folder.',
    rejectedLine: (by: string, reason: string) => `${by}: something is wrong – ${reason}`,
    recommendationEyebrow: 'Next · recommended by Reziproq',
    recommendation: (below: string | null) =>
      below
        ? `Release: the calculation is right, ${monthsEn[monthOf(below)]} is slightly below plan`
        : 'Release: the calculation is right',
    recommendationText: (version: number, evidence: string | null, savingSince: string | null) =>
      [
        `Calculated with version ${version} of the rule and a frozen baseline.`,
        evidence ? `The evidence (${evidence}) is there.` : 'Evidence is still missing.',
        savingSince
          ? `Note: the saving per unit has been falling since ${monthsEn[monthOf(savingSince)]}.`
          : null,
      ]
        .filter(Boolean)
        .join(' '),
    optionRelease: 'Pass to controlling',
    optionDefer: 'Defer',
    confirmEyebrow: (by: string) => (by ? `Next · released by ${by}` : 'Next · controlling'),
    confirmTitle: (title: string, quarter: string, amount: string) =>
      `Confirm: ${title} ${quarter}, ${amount}`,
    confirmText:
      'With your confirmation the value counts as secured. Award R5 only if the initiative is realised.',
    realizedLabel: 'Initiative is realised (R5)',
    confirmAction: 'Confirm',
    declineAction: 'Something is wrong',
    folderState: (data: { state: string; controlling: string | null }) =>
      data.state === 'bestaetigt'
        ? 'Confirmed'
        : data.state === 'freigegeben'
          ? `With controlling${data.controlling ? ` · ${data.controlling}` : ''}`
          : 'In review',
    folderStateDetail: (data: {
      state: string;
      release: { byName: string; at: string } | null;
      confirmation: { byName: string; at: string; realized: boolean } | null;
    }) =>
      data.confirmation
        ? `${data.confirmation.byName} on ${dateEn(data.confirmation.at)}${data.confirmation.realized ? ' · R5 realised' : ''}`
        : data.release
          ? `released by ${data.release.byName} on ${dateEn(data.release.at)}`
          : 'The SRO of the relationship or an admin can release.',
    engineHeading: 'Calculated by the value engine, not written',
    engineSources: ['Orders', 'Prices', 'Framework contract'],
    engineStatement: (title: string, quarter: string, amount: string, pct: number | null) =>
      `${title} brings ${amount} ${quarter}${deviationEn(pct)}.`,
    pointRule: 'Rule',
    pointEvidence: 'Evidence',
    pointAttention: 'Note',
    baselinePrice: (price: string) => `baseline ${price} per unit`,
    frozen: (at: string) => `frozen ${dateEn(at)}`,
    evidenceLine: (text: string, by: string, at: string) => `${text}, ${by}, ${dateEn(at)}`,
    savingDrops: (from: string, to: string) => `Saving per unit falls from ${from} to ${to}`,
    quarterOrSpan: (from: string, to: string) => {
      const quarter = quarterOf(from, to);
      return quarter
        ? `in the ${['first', 'second', 'third', 'fourth'][Number(quarter.slice(1)) - 1]} quarter`
        : `from ${spanEn(from, to)}`;
    },
    circuitLabel: 'Calculation · monthly values',
    monthName: (month: string) => monthsEn[monthOf(month)] ?? month,
    priceTimes: (price: string, quantity: string) => `${price} × ${quantity} units`,
    plan: (amount: string) => `plan ${amount}`,
    sum: 'Total',
    circuitNote:
      'Every figure comes from orders and prices in the ERP. Reziproq only wrote the sentences.',
    optionsLabel: 'Options',
    optionReleaseDetail: (amount: string, type: string, line: string | null) =>
      [`${amount} ${type}`, `value type ${type}`, line ? `P&L line ${line}` : null]
        .filter(Boolean)
        .join(', '),
    recommended: 'Recommended',
    optionDeferDetail: (owner: string) =>
      `with a reason, ${owner} gets it; the months stay in review`,
    optionRule: 'Change the rule',
    optionRuleDetail: (version: number) => `new version, earlier months stay on version ${version}`,
    deferReason: (owner: string) => `Why defer? ${owner} gets the reason.`,
    declineReason: (owner: string) =>
      `What is wrong? The reason goes to ${owner} and to whoever released it.`,
    deferSend: 'Defer',
    declineSend: 'Send reason',
    cancel: 'Cancel',
    deferralsLabel: 'Deferred',
    deferralBy: (by: string, at: string) => `${by}, ${dateEn(at)}`,
    nextLabel: 'What happens next',
    stepEngine: 'Value engine calculates',
    stepEngineDetail: (at: string | null, from: string, to: string) =>
      [at ? dateEn(at) : null, spanEn(from, to)].filter(Boolean).join(' · '),
    stepRelease: 'You release',
    stepReleaseDetail: 'evidence complete',
    stepReleaseDone: (by: string, at: string) => `${by}, ${dateEn(at)}`,
    stepConfirm: 'Controlling confirms',
    stepConfirmDetail: (controlling: string | null) =>
      controlling ? `${controlling}, then secured` : 'then secured',
    stepConfirmDone: (by: string, at: string) => `${by}, ${dateEn(at)}`,
    stepAccount: 'Value account and results',
    stepAccountDetail: (now: string, after: string) =>
      now === after ? `${now} EBIT` : `${now} → ${after} EBIT`,
    privateTitle: 'For you only',
    privateChip: 'private',
    privateText: (relationship: string) =>
      `${relationship} sees the initiative and its status, never this amount and never the calculation.`,
    span: spanEn,
    shortSpan: shortSpanEn,
    range: (low: string, high: string) => (low === high ? low : `${low} to ${high}`),
    rangeMillions: (low: string, high: string) =>
      low === high ? `€${low} million` : `€${low} to ${high} million`,
    approx: (value: string) => `≈ ${value}`,
  } satisfies typeof de,
});
