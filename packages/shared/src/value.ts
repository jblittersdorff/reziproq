import { z } from 'zod';
import { levers } from './levers.js';

// WK-01, E-K4-6, E-K4-7 (K4-a.1): Buchungen der Wert-Engine je Initiative und Monat. Wertarten
// stehen nebeneinander und werden nie addiert (G-3, T4-12); strategisch wird nie gebucht (E-K0-11).
// Gesichert ist nur, was das Controlling bestätigt hat (T4-13).

export const valueTypes = ['ebit', 'cost_avoidance', 'cash'] as const;
export type ValueType = (typeof valueTypes)[number];

export const valueBookingStates = ['gebucht', 'in_pruefung', 'freigegeben', 'bestaetigt'] as const;
export type ValueBookingState = (typeof valueBookingStates)[number];

/** Fassung der Rechenregel: Vorlage des Hebels mit Version und Version der eingefrorenen Baseline */
export const valueRuleRefSchema = z.object({
  lever: z.enum(levers),
  templateVersion: z.number().int().positive(),
  baselineVersion: z.number().int().positive(),
});
export type ValueRuleRef = z.infer<typeof valueRuleRefSchema>;

export const valueBookingSchema = z.object({
  id: z.uuid(),
  initiativeId: z.uuid(),
  initiativeTitle: z.string(),
  /** Erster Tag des Monats */
  month: z.iso.date(),
  valueType: z.enum(valueTypes),
  valueCents: z.number().int(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  state: z.enum(valueBookingStates),
  rule: valueRuleRefSchema,
  inputs: z.record(z.string(), z.unknown()),
  closedAt: z.iso.datetime({ offset: true }).nullable(),
  releasedAt: z.iso.datetime({ offset: true }).nullable(),
  confirmedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type ValueBooking = z.infer<typeof valueBookingSchema>;

/** Je Wertart und Zustand; „gesichert“ ist bestätigt. Keine Zeile, kein Feld über alle Wertarten */
export const valueAccountLineSchema = z.object({
  valueType: z.enum(valueTypes),
  currency: z.string().regex(/^[A-Z]{3}$/),
  gebuchtCents: z.number().int(),
  inPruefungCents: z.number().int(),
  freigegebenCents: z.number().int(),
  gesichertCents: z.number().int(),
});
export type ValueAccountLine = z.infer<typeof valueAccountLineSchema>;

// WK-01 (K4-b.2): Seite Ergebnisse und Wertkonto je Beziehung. Gesichert zählt im Zeitraum der
// Bestätigung durch das Controlling (E-K4-9), je Wertart ohne Summe. Schätzungen für das Gegenüber
// (Wert für den Lieferanten, Beziehungsrendite, Reibung) kommen mit K4-d (E-K4-10).

export const valuePeriods = ['quartal', 'jahr', 'seit-start'] as const;
export type ValuePeriod = (typeof valuePeriods)[number];

const cents = z.number().int();
const currencyCode = z.string().regex(/^[A-Z]{3}$/);

/** Monate einer Initiative in Prüfung: Mappe „Wirkung freigeben“ (K4-c) */
export const valueReviewSchema = z.object({
  relationshipId: z.uuid(),
  relationshipName: z.string(),
  initiativeId: z.uuid(),
  initiativeTitle: z.string(),
  valueType: z.enum(valueTypes),
  /** Erster und letzter Monat, je erster Tag */
  from: z.iso.date(),
  to: z.iso.date(),
  cents,
  /** Abweichung gegen den Plan derselben Monate in ganzen Prozent; null ohne Plan */
  planDeviationPct: z.number().int().nullable(),
  /** Abschluss des letzten Monats: seitdem wartet das Controlling auf die Freigabe */
  waitingSince: z.iso.datetime({ offset: true }),
});
export type ValueReview = z.infer<typeof valueReviewSchema>;

/** Je Wertart im Zeitraum; nur EBIT hat ein Ziel */
export const valueTypeTotalSchema = z.object({
  valueType: z.enum(valueTypes),
  securedCents: cents,
  inReviewCents: cents,
  /** Initiativen mit gesichertem Wert dieser Wertart im Zeitraum */
  initiatives: z.number().int(),
  targetCents: cents.nullable(),
});
export type ValueTypeTotal = z.infer<typeof valueTypeTotalSchema>;

export const valueRangeSchema = z.object({ lowCents: cents, highCents: cents });
export type ValueRange = z.infer<typeof valueRangeSchema>;

export const valueRelationshipRowSchema = z.object({
  relationshipId: z.uuid(),
  name: z.string(),
  materialGroup: z.string().nullable(),
  initiatives: z.number().int(),
  targetCents: cents.nullable(),
  /** EBIT gesichert im Zeitraum */
  securedCents: cents,
  /** Potenziale EBIT aus dem Wertfinder, ohne Sicherheit „niedrig“ */
  potential: valueRangeSchema.nullable(),
  planApproved: z.boolean(),
  /** Wert für den Lieferanten, geschätzt: folgt mit K4-d (E-K4-10) */
  supplierEstimate: valueRangeSchema.nullable(),
});
export type ValueRelationshipRow = z.infer<typeof valueRelationshipRowSchema>;

export const valueResultsSchema = z.object({
  period: z.enum(valuePeriods),
  /** Startjahr des Geschäftsjahrs, in dem heute liegt */
  fiscalYear: z.number().int(),
  /** Quartal im Geschäftsjahr, in dem heute liegt (1 bis 4) */
  quarter: z.number().int().min(1).max(4),
  today: z.iso.date(),
  currency: currencyCode,
  organizationName: z.string(),
  /** Als Nächstes: die größte Mappe in Prüfung */
  next: valueReviewSchema.nullable(),
  /** Immer EBIT, Kostenvermeidung, Cash; nie eine Summe darüber (T4-12) */
  totals: z.array(valueTypeTotalSchema),
  /** Warengruppen mit EBIT-Ziel: gesichert gegen Ziel */
  groups: z.array(z.object({ name: z.string(), securedCents: cents, targetCents: cents })),
  reviews: z.array(valueReviewSchema),
  potentials: z.object({ count: z.number().int(), lowCents: cents, highCents: cents }),
  /** EBIT gesichert je Quartal des Geschäftsjahrs, nach Bestätigung (E-K4-9) */
  quarters: z.array(
    z.object({
      quarter: z.number().int().min(1).max(4),
      securedCents: cents,
      current: z.boolean(),
    }),
  ),
  /** Beziehungen mit EBIT-Ziel, nach gesichert */
  relationships: z.array(valueRelationshipRowSchema),
  /** Übrige Beziehungen mit gesichertem EBIT */
  others: z.object({ count: z.number().int(), securedCents: cents }),
  /** Gebucht in offenen Monaten (EBIT): „Oktober bis heute“ */
  booked: z.object({ from: z.iso.date(), cents }).nullable(),
  /** Initiativen nach Reife R1 bis R5 */
  maturity: z.array(z.object({ level: z.number().int().min(1).max(5), count: z.number().int() })),
});
export type ValueResults = z.infer<typeof valueResultsSchema>;

export const valueInitiativeSchema = z.object({
  initiativeId: z.uuid(),
  title: z.string(),
  goal: z.string(),
  level: z.number().int().min(1).max(5),
  lever: z.enum(levers).nullable(),
  valueType: z.enum(valueTypes).nullable(),
  /** Gesichert im Geschäftsjahr (Bestätigung, E-K4-9) */
  securedCents: cents,
  /** Monate der bestätigten Buchungen */
  confirmedFrom: z.iso.date().nullable(),
  confirmedTo: z.iso.date().nullable(),
  /** Bestätigte Monate gegen den Plan in ganzen Prozent */
  planDeviationPct: z.number().int().nullable(),
  /** Gebucht in offenen Monaten */
  bookedCents: cents,
  /** Mit Savings-Referenz: zählt nirgends (PNL-10) */
  excluded: z.boolean(),
});
export type ValueInitiative = z.infer<typeof valueInitiativeSchema>;

export const valuePotentialSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  reason: z.string(),
  valueType: z.enum(valueTypes),
  lowCents: cents,
  highCents: cents,
  confidence: z.enum(['high', 'medium', 'low']),
  foundAt: z.iso.datetime({ offset: true }),
  /** Für den Lieferanten geschätzt (KI-11); die Regel je Hebel folgt mit K4-d */
  supplier: valueRangeSchema.nullable(),
});
export type ValuePotential = z.infer<typeof valuePotentialSchema>;

/** Wertkonto je Beziehung (K4-a.1, Seite mit K4-b.2): nur Käufer, nur für ihn */
export const valueAccountSchema = z.object({
  relationshipId: z.uuid(),
  name: z.string(),
  fiscalYear: z.number().int(),
  today: z.iso.date(),
  currency: currencyCode,
  /** EBIT-Ziel des Geschäftsjahrs */
  targetCents: cents.nullable(),
  planApproved: z.boolean(),
  /** Je Wertart im Geschäftsjahr, gesichert nach Bestätigung (E-K4-9) */
  totals: z.array(valueTypeTotalSchema),
  initiatives: z.array(valueInitiativeSchema),
  reviews: z.array(valueReviewSchema),
  potentials: z.array(valuePotentialSchema),
  lines: z.array(valueAccountLineSchema),
  bookings: z.array(valueBookingSchema),
});
export type ValueAccount = z.infer<typeof valueAccountSchema>;

/** E-K4-7: Monatsabschluss von Hand (der Import des abgeschlossenen Monats folgt mit K4-f) */
export const closeValueMonthSchema = z
  .object({ month: z.iso.date().refine((value) => value.endsWith('-01'), 'erster_tag') })
  .strict();
export type CloseValueMonth = z.infer<typeof closeValueMonthSchema>;

export const valueMonthClosedSchema = z.object({
  month: z.iso.date(),
  /** Buchungen, die damit in Prüfung gingen */
  moved: z.number().int(),
});
export type ValueMonthClosed = z.infer<typeof valueMonthClosedSchema>;
