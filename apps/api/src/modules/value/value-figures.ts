import {
  type ValueBookingState,
  type ValueInitiative,
  type ValuePeriod,
  type ValueRange,
  type ValueResults,
  type ValueReview,
  type ValueType,
  type ValueTypeTotal,
  valueTypes,
} from '@reziproq/shared';

// WK-01 (K4-b.2): Zahlen für Ergebnisse und Wertkonto aus den Buchungen der Wert-Engine. Hier wird
// nur zusammengezählt, nie gerechnet; Beträge kommen aus value_booking und initiative_value. Gesichert
// zählt im Zeitraum der Bestätigung durch das Controlling (E-K4-9), je Wertart ohne Summe (T4-12).

export interface BookingFact {
  id: string;
  relationshipId: string;
  initiativeId: string;
  valueType: ValueType;
  state: ValueBookingState;
  /** Erster Tag des Monats */
  month: string;
  cents: number;
  closedAt: string | null;
  /** Tag der Bestätigung in Berlin (JJJJ-MM-TT) */
  confirmedOn: string | null;
}

export interface InitiativeFact {
  id: string;
  relationshipId: string;
  title: string;
  goal: string;
  level: number;
  lever: ValueInitiative['lever'];
  valueType: ValueType | null;
  /** Mit Savings-Referenz: zählt nirgends (PNL-10) */
  excluded: boolean;
}

export interface RelationshipFact {
  id: string;
  name: string;
  materialGroup: string | null;
  targetCents: number | null;
  planApproved: boolean;
}

export interface PotentialFact {
  relationshipId: string;
  valueType: ValueType;
  lowCents: number;
  highCents: number;
  confidence: 'high' | 'medium' | 'low';
}

/** Plan- und Ist-Werte je Initiative und Monat aus initiative_value */
export interface MonthValueFact {
  initiativeId: string;
  month: string;
  kind: 'plan' | 'actual';
  cents: number;
}

export interface Calendar {
  today: string;
  /** Erster Monat des Geschäftsjahrs (1 bis 12) */
  startMonth: number;
}

const pad = (value: number) => String(value).padStart(2, '0');
/** Erster Tag des Monats `offset` Monate nach Jahr und Monat */
export function monthStart(year: number, month: number, offset = 0): string {
  const index = year * 12 + (month - 1) + offset;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}-01`;
}

/** Geschäftsjahr (Startjahr) und Quartal im Geschäftsjahr, in dem ein Tag liegt */
export function fiscalPosition(date: string, startMonth: number) {
  const [year = 0, month = 1] = date.split('-').map(Number);
  const fiscalYear = month >= startMonth ? year : year - 1;
  const quarter = Math.floor(((month - startMonth + 12) % 12) / 3) + 1;
  return { fiscalYear, quarter };
}

/** Zeitraum als [von, bis) in Tagen; seit Start ohne Anfang */
export function periodRange(
  period: ValuePeriod,
  calendar: Calendar,
): { from: string | null; to: string } {
  const { fiscalYear, quarter } = fiscalPosition(calendar.today, calendar.startMonth);
  if (period === 'quartal') {
    return {
      from: monthStart(fiscalYear, calendar.startMonth, (quarter - 1) * 3),
      to: monthStart(fiscalYear, calendar.startMonth, quarter * 3),
    };
  }
  if (period === 'jahr') {
    return {
      from: monthStart(fiscalYear, calendar.startMonth),
      to: monthStart(fiscalYear, calendar.startMonth, 12),
    };
  }
  return { from: null, to: monthStart(fiscalYear, calendar.startMonth, 12) };
}

const within = (date: string | null, range: { from: string | null; to: string }) =>
  date !== null && (range.from === null || date >= range.from) && date < range.to;

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const waiting = (state: ValueBookingState) => state === 'in_pruefung' || state === 'freigegeben';

/** Abweichung des Ist gegen den Plan derselben Monate in ganzen Prozent; null ohne Plan */
export function planDeviation(
  values: MonthValueFact[],
  initiativeId: string,
  months: string[],
): number | null {
  const of = (kind: 'plan' | 'actual') =>
    sum(
      values
        .filter(
          (value) =>
            value.initiativeId === initiativeId &&
            value.kind === kind &&
            months.includes(value.month),
        )
        .map((value) => value.cents),
    );
  const plan = of('plan');
  if (months.length === 0 || plan === 0) return null;
  return Math.round((of('actual') / plan - 1) * 100);
}

/** Je Initiative die Monate in Prüfung (Mappe „Wirkung freigeben“), größte zuerst */
export function reviewsOf(
  bookings: BookingFact[],
  initiatives: InitiativeFact[],
  relationships: { id: string; name: string }[],
  values: MonthValueFact[],
): ValueReview[] {
  const reviews: ValueReview[] = [];
  for (const initiative of initiatives) {
    const open = bookings
      .filter((row) => row.initiativeId === initiative.id && row.state === 'in_pruefung')
      .sort((a, b) => a.month.localeCompare(b.month));
    const first = open[0];
    const last = open.at(-1);
    if (!first || !last) continue;
    reviews.push({
      bookingId: first.id,
      relationshipId: initiative.relationshipId,
      relationshipName:
        relationships.find((entry) => entry.id === initiative.relationshipId)?.name ?? '',
      initiativeId: initiative.id,
      initiativeTitle: initiative.title,
      valueType: first.valueType,
      from: first.month,
      to: last.month,
      cents: sum(open.map((row) => row.cents)),
      planDeviationPct: planDeviation(
        values,
        initiative.id,
        open.map((row) => row.month),
      ),
      waitingSince:
        open
          .map((row) => row.closedAt)
          .filter((value): value is string => value !== null)
          .sort()
          .at(-1) ?? new Date(0).toISOString(),
      // Wer freigibt, steht erst im Dienst fest (releaserOf)
      remind: false,
    });
  }
  return reviews.sort((a, b) => b.cents - a.cents);
}

/** Je Wertart: gesichert im Zeitraum, in Prüfung (heute), Initiativen; Ziel nur für EBIT im Jahr */
export function totalsOf(
  bookings: BookingFact[],
  range: { from: string | null; to: string },
  targetCents: number | null,
): ValueTypeTotal[] {
  return valueTypes.map((valueType) => {
    const own = bookings.filter((row) => row.valueType === valueType);
    const secured = own.filter(
      (row) => row.state === 'bestaetigt' && within(row.confirmedOn, range),
    );
    return {
      valueType,
      securedCents: sum(secured.map((row) => row.cents)),
      inReviewCents: sum(own.filter((row) => waiting(row.state)).map((row) => row.cents)),
      initiatives: new Set(secured.map((row) => row.initiativeId)).size,
      targetCents: valueType === 'ebit' ? targetCents : null,
    };
  });
}

const securedEbit = (bookings: BookingFact[], range: { from: string | null; to: string }) =>
  sum(
    bookings
      .filter(
        (row) =>
          row.valueType === 'ebit' && row.state === 'bestaetigt' && within(row.confirmedOn, range),
      )
      .map((row) => row.cents),
  );

function potentialOf(potentials: PotentialFact[]): ValueRange | null {
  const counted = potentials.filter(
    (entry) => entry.valueType === 'ebit' && entry.confidence !== 'low',
  );
  if (counted.length === 0) return null;
  return {
    lowCents: sum(counted.map((entry) => entry.lowCents)),
    highCents: sum(counted.map((entry) => entry.highCents)),
  };
}

export function resultsOf(input: {
  period: ValuePeriod;
  calendar: Calendar;
  currency: string;
  organizationName: string;
  /** Jahresziel der Organisation (AW-01); ohne Ziel zählen die Ziele je Beziehung */
  annualGoalCents: number | null;
  relationships: RelationshipFact[];
  initiatives: InitiativeFact[];
  bookings: BookingFact[];
  potentials: PotentialFact[];
  values: MonthValueFact[];
  /** K4-d.3a (E-K4-10): Wert für Lieferanten im Geschäftsjahr, geschätzt, je Beziehung */
  supplierEstimates?: Map<string, { lowCents: number; highCents: number }>;
  /** K4-d.3a (KN-16): Eilabrufe je Beziehung in den 12 Monaten bis heute */
  rushOrders?: Map<string, { rushOrders: number; lowCents: number; highCents: number }>;
}): ValueResults {
  const { period, calendar, bookings, relationships, initiatives } = input;
  const range = periodRange(period, calendar);
  const { fiscalYear, quarter } = fiscalPosition(calendar.today, calendar.startMonth);
  const targeted = relationships.filter((entry) => entry.targetCents !== null);
  const targetCents =
    period !== 'jahr'
      ? null
      : (input.annualGoalCents ??
        (targeted.length > 0 ? sum(targeted.map((entry) => entry.targetCents ?? 0)) : null));
  const reviews = reviewsOf(bookings, initiatives, relationships, input.values);
  const of = (relationshipId: string) =>
    bookings.filter((row) => row.relationshipId === relationshipId);

  // Warengruppen mit Ziel: gesichert im Jahr gegen das Ziel (Zeile „Läuft“)
  const groups = new Map<string, { securedCents: number; targetCents: number }>();
  if (period === 'jahr') {
    for (const entry of targeted) {
      if (!entry.materialGroup) continue;
      const group = groups.get(entry.materialGroup) ?? { securedCents: 0, targetCents: 0 };
      group.securedCents += securedEbit(of(entry.id), range);
      group.targetCents += entry.targetCents ?? 0;
      groups.set(entry.materialGroup, group);
    }
  }

  const rows = targeted
    .map((entry) => ({
      relationshipId: entry.id,
      name: entry.name,
      materialGroup: entry.materialGroup,
      initiatives: initiatives.filter((item) => item.relationshipId === entry.id).length,
      targetCents: entry.targetCents,
      securedCents: securedEbit(of(entry.id), range),
      potential: potentialOf(input.potentials.filter((item) => item.relationshipId === entry.id)),
      planApproved: entry.planApproved,
      supplierEstimate: input.supplierEstimates?.get(entry.id) ?? null,
    }))
    .sort((a, b) => b.securedCents - a.securedCents || a.name.localeCompare(b.name));
  const others = relationships
    .filter((entry) => entry.targetCents === null)
    .map((entry) => securedEbit(of(entry.id), range))
    .filter((cents) => cents > 0);

  const counted = input.potentials.filter(
    (entry) => entry.valueType === 'ebit' && entry.confidence !== 'low',
  );
  // Vorlage Uebersicht: „davon 4 bei Kessler ohne freigegebenen Plan“
  const withoutPlan = relationships
    .filter((entry) => !entry.planApproved)
    .map((entry) => ({
      name: entry.name,
      count: input.potentials.filter((item) => item.relationshipId === entry.id).length,
    }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0];
  const estimates = [...(input.supplierEstimates?.values() ?? [])];
  const friction = relationships
    .flatMap((entry) => {
      const found = input.rushOrders?.get(entry.id);
      return found ? [{ relationshipId: entry.id, name: entry.name, ...found }] : [];
    })
    .sort((a, b) => b.rushOrders - a.rushOrders || a.name.localeCompare(b.name))[0];
  const booked = bookings
    .filter((row) => row.valueType === 'ebit' && row.state === 'gebucht')
    .sort((a, b) => a.month.localeCompare(b.month));

  return {
    period,
    fiscalYear,
    quarter,
    today: calendar.today,
    currency: input.currency,
    organizationName: input.organizationName,
    // WB-01 (K4-f.2): setzt der Dienst aus value_report
    report: null,
    next: reviews[0] ?? null,
    totals: totalsOf(bookings, range, targetCents),
    groups: [...groups.entries()]
      .map(([name, group]) => ({ name, ...group }))
      .filter((group) => group.targetCents > 0)
      .sort((a, b) => b.securedCents / b.targetCents - a.securedCents / a.targetCents),
    reviews,
    potentials: {
      count: counted.length,
      lowCents: sum(counted.map((entry) => entry.lowCents)),
      highCents: sum(counted.map((entry) => entry.highCents)),
      found: input.potentials.length,
      withoutPlan: withoutPlan ?? null,
    },
    supplierEstimate:
      estimates.length === 0
        ? null
        : {
            lowCents: sum(estimates.map((entry) => entry.lowCents)),
            highCents: sum(estimates.map((entry) => entry.highCents)),
          },
    friction: friction ?? null,
    quarters: [1, 2, 3, 4]
      .filter((number) => number <= quarter)
      .map((number) => ({
        quarter: number,
        securedCents: securedEbit(bookings, {
          from: monthStart(fiscalYear, calendar.startMonth, (number - 1) * 3),
          to: monthStart(fiscalYear, calendar.startMonth, number * 3),
        }),
        current: number === quarter,
      })),
    relationships: rows,
    others: { count: others.length, securedCents: sum(others) },
    booked: booked[0]
      ? { from: booked[0].month, cents: sum(booked.map((row) => row.cents)) }
      : null,
    maturity: [1, 2, 3, 4, 5].map((level) => ({
      level,
      count: initiatives.filter((item) => item.level === level).length,
    })),
  };
}

/** Initiativen des Wertkontos: gesichert im Jahr, bestätigte Monate, gegen Plan, gebucht */
export function accountInitiatives(
  initiatives: InitiativeFact[],
  bookings: BookingFact[],
  values: MonthValueFact[],
  calendar: Calendar,
): ValueInitiative[] {
  const year = periodRange('jahr', calendar);
  return initiatives
    .map((item) => {
      const own = bookings.filter((row) => row.initiativeId === item.id);
      const confirmed = own
        .filter((row) => row.state === 'bestaetigt' && within(row.confirmedOn, year))
        .sort((a, b) => a.month.localeCompare(b.month));
      const months = confirmed.map((row) => row.month);
      return {
        initiativeId: item.id,
        title: item.title,
        goal: item.goal,
        level: item.level,
        lever: item.lever,
        valueType: item.valueType,
        securedCents: sum(confirmed.map((row) => row.cents)),
        confirmedFrom: months[0] ?? null,
        confirmedTo: months.at(-1) ?? null,
        planDeviationPct: planDeviation(values, item.id, months),
        bookedCents: sum(own.filter((row) => row.state === 'gebucht').map((row) => row.cents)),
        excluded: item.excluded,
      };
    })
    .sort((a, b) => b.securedCents - a.securedCents || a.title.localeCompare(b.title));
}
