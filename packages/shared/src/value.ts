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
  /** Buchung des ersten Monats: Adresse der Mappe /mappe/wert/<bookingId> (K4-c.3) */
  bookingId: z.uuid(),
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
  /**
   * K4-c.5: Die Person hat „Wirkung freigeben“ in Heute (SRO, ohne SRO Admin, E-K4-16); dann gibt es
   * „Morgen erinnern“ wie in der Vorlage Uebersicht
   */
  remind: z.boolean().default(false),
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
  /** Wert für den Lieferanten im Geschäftsjahr, geschätzt (K4-d.3a, E-K4-10); nur für euch */
  supplierEstimate: valueRangeSchema.nullable(),
});
export type ValueRelationshipRow = z.infer<typeof valueRelationshipRowSchema>;

/** WK-01 (K4-d.3a, KN-16): ein Ereignis der Reibung mit der Spanne beim Lieferanten */
export const valueFrictionEventSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['eilabruf', 'abrufaenderung', 'reklamation', 'wartezeit']),
  occurredAt: z.iso.datetime({ offset: true }),
  source: z.enum(['erp_import', 'verlauf', 'feedback', 'regie']),
  leadDays: z.number().int().nullable(),
  reference: z.string().nullable(),
  lowCents: cents,
  highCents: cents,
});
export type ValueFrictionEvent = z.infer<typeof valueFrictionEventSchema>;

/** Reibung einer Beziehung in den 12 Monaten bis heute: Eilabrufe und was sie dort kosten */
export const valueFrictionSchema = z.object({
  rushOrders: z.number().int(),
  lowCents: cents,
  highCents: cents,
  /** Die jüngsten Ereignisse jeder Art */
  events: z.array(valueFrictionEventSchema),
});
export type ValueFriction = z.infer<typeof valueFrictionSchema>;

/** Was der Wertfinder zuletzt geprüft hat (Vorlage W-Initiative) */
export const valueFinderSchema = z.object({
  runAt: z.iso.datetime({ offset: true }),
  levers: z.number().int(),
  signals: z.number().int(),
  /** Offene Datenlücken in Worten, z. B. „Herkunft des Laminats“ */
  gaps: z.array(z.string()),
});
export type ValueFinder = z.infer<typeof valueFinderSchema>;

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
  /**
   * Potenziale des Wertfinders: count und Spanne nur EBIT mit Sicherheit hoch oder mittel; found
   * alle offenen (K4-d.3a); withoutPlan die Beziehung ohne freigegebenen Plan mit den meisten
   */
  potentials: z.object({
    count: z.number().int(),
    lowCents: cents,
    highCents: cents,
    found: z.number().int().default(0),
    withoutPlan: z.object({ name: z.string(), count: z.number().int() }).nullable().default(null),
  }),
  /** Wert für Lieferanten im Geschäftsjahr, geschätzt, über alle Beziehungen (E-K4-10) */
  supplierEstimate: valueRangeSchema.nullable().default(null),
  /** Reibung der Beziehung mit den meisten Eilabrufen in 12 Monaten (Vorlage Uebersicht) */
  friction: z
    .object({
      relationshipId: z.uuid(),
      name: z.string(),
      rushOrders: z.number().int(),
      lowCents: cents,
      highCents: cents,
    })
    .nullable()
    .default(null),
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
  /** WB-01 (K4-f.2, Vorlage Uebersicht): der neueste Wertbericht, Entwurf oder gesendet */
  report: z
    .object({
      period: z.iso.date(),
      status: z.enum(['entwurf', 'gesendet']),
      dueOn: z.iso.date(),
      recipientName: z.string().nullable(),
      sentAt: z.iso.datetime({ offset: true }).nullable(),
    })
    .nullable()
    .default(null),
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
  /** K4-d.3a (E-K4-10): Wert für den Lieferanten im Geschäftsjahr, geschätzt */
  supplierEstimate: valueRangeSchema.nullable().default(null),
  friction: valueFrictionSchema.nullable().default(null),
  finder: valueFinderSchema.nullable().default(null),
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

// WK-01 (K4-c.2, Vorlage W-Pruefung): Mappe „Wirkung freigeben“ je Initiative und Monaten in
// Prüfung. Jede Zahl kommt aus der Engine; Reziproq formuliert nur die Sätze (G-6). An das
// Controlling geben mit Token, Zurückstellen mit Grund (E-K4-13), Bestätigen mit Konto oder Link,
// R5 nur auf Angabe (E-K4-14, E-K4-15).

export const valueFolderStates = ['in_pruefung', 'freigegeben', 'bestaetigt'] as const;
export type ValueFolderState = (typeof valueFolderStates)[number];

export const valueFolderMonthSchema = z.object({
  month: z.iso.date(),
  cents: z.number().int(),
  /** Plan desselben Monats, null ohne Plan */
  planCents: z.number().int().nullable(),
  /** Eingaben der Rechenregel, z. B. price_new und quantity */
  inputs: z.record(z.string(), z.string()),
});
export type ValueFolderMonth = z.infer<typeof valueFolderMonthSchema>;

/** Achtung-Hinweise aus den Zahlen der Engine */
export const valueFolderAttentionSchema = z.discriminatedUnion('kind', [
  // Ersparnis je Stück sinkt (Preis): erster und letzter Monat in Cent je Stück
  z.object({
    kind: z.literal('saving_drops'),
    fromCents: z.number().int(),
    toCents: z.number().int(),
    since: z.iso.date(),
  }),
  // Ein Monat liegt unter Plan
  z.object({ kind: z.literal('below_plan'), month: z.iso.date() }),
]);
export type ValueFolderAttention = z.infer<typeof valueFolderAttentionSchema>;

export const valueFolderSchema = z.object({
  /** Buchung des ersten Monats; Adresse /mappe/wert/<id> */
  id: z.uuid(),
  relationshipId: z.uuid(),
  relationshipName: z.string(),
  initiativeId: z.uuid(),
  initiativeTitle: z.string(),
  valueType: z.enum(valueTypes),
  lever: z.enum(levers),
  pnlLine: z.string().nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  state: z.enum(valueFolderStates),
  months: z.array(valueFolderMonthSchema),
  cents: z.number().int(),
  planCents: z.number().int().nullable(),
  planDeviationPct: z.number().int().nullable(),
  rule: z.object({
    templateVersion: z.number().int(),
    baselineVersion: z.number().int(),
    baseline: z.record(z.string(), z.string()),
    frozenAt: z.iso.datetime({ offset: true }).nullable(),
  }),
  /** Nachweis der Stufe Umgesetzt (R4) */
  evidence: z
    .object({ text: z.string(), byName: z.string(), at: z.iso.datetime({ offset: true }) })
    .nullable(),
  attention: z.array(valueFolderAttentionSchema),
  /** Wann die Engine die Monate gerechnet hat (letzte Ist-Eingabe) */
  computedAt: z.iso.datetime({ offset: true }).nullable(),
  release: z.object({ byName: z.string(), at: z.iso.datetime({ offset: true }) }).nullable(),
  confirmation: z
    .object({ byName: z.string(), at: z.iso.datetime({ offset: true }), realized: z.boolean() })
    .nullable(),
  deferrals: z.array(
    z.object({ reason: z.string(), byName: z.string(), at: z.iso.datetime({ offset: true }) }),
  ),
  /** Zurückgewiesen vom Controlling (Etwas stimmt nicht), mit Grund */
  rejection: z
    .object({ reason: z.string(), byName: z.string(), at: z.iso.datetime({ offset: true }) })
    .nullable(),
  /** EBIT gesichert im Geschäftsjahr heute und nach der Bestätigung (Ergebnisse) */
  securedNowCents: z.number().int(),
  securedAfterCents: z.number().int(),
  owner: z.string(),
  controlling: z.string().nullable(),
  /** Token für „An das Controlling geben“: gilt nur für genau diesen Stand */
  token: z.string(),
  can: z.object({
    release: z.boolean(),
    defer: z.boolean(),
    confirm: z.boolean(),
  }),
});
export type ValueFolder = z.infer<typeof valueFolderSchema>;

export const releaseValueSchema = z.object({ token: z.string().min(1).max(200) }).strict();
export type ReleaseValue = z.infer<typeof releaseValueSchema>;

export const deferValueSchema = z.object({ reason: z.string().trim().min(1).max(1000) }).strict();
export type DeferValue = z.infer<typeof deferValueSchema>;

/** Controlling: bestätigen (R5 nur auf Angabe, E-K4-14) oder „Etwas stimmt nicht“ mit Grund */
export const confirmValueSchema = z.discriminatedUnion('result', [
  z.object({ result: z.literal('confirmed'), realized: z.boolean() }).strict(),
  z.object({ result: z.literal('declined'), reason: z.string().trim().min(1).max(1000) }).strict(),
]);
export type ConfirmValue = z.infer<typeof confirmValueSchema>;

/**
 * WK-01 (K4-c.6, E-K4-12, E-K4-19): Empfänger Controlling aus den Einstellungen. Er bekommt den Link
 * „Wirkung bestätigen“; ein Konto braucht er nicht.
 */
export const controllingContactSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    email: z.string().trim().max(254).pipe(z.email()),
  })
  .strict();
export type ControllingContact = z.infer<typeof controllingContactSchema>;

export const controllingSettingSchema = z.object({
  contact: controllingContactSchema.nullable(),
  /** Ändern dürfen Admins (einstellungen.verwalten) */
  canEdit: z.boolean(),
});
export type ControllingSetting = z.infer<typeof controllingSettingSchema>;

/** PUT /api/einstellungen/wert/controlling: null entfernt den Empfänger */
export const setControllingSchema = z
  .object({ contact: controllingContactSchema.nullable() })
  .strict();
export type SetControlling = z.infer<typeof setControllingSchema>;

/** WK-01 (K4-d.3a, E-K4-3): Kostensatz der Reibung je Ereignisart, neueste Version */
export const frictionRateSchema = z.object({
  kind: z.enum(['eilabruf', 'abrufaenderung', 'reklamation', 'wartezeit']),
  version: z.number().int(),
  lowCents: cents,
  highCents: cents,
  source: z.string(),
  changedByName: z.string(),
  changedAt: z.iso.datetime({ offset: true }),
});
export type FrictionRate = z.infer<typeof frictionRateSchema>;

export const frictionRatesSchema = z.object({
  rates: z.array(frictionRateSchema),
  /** Ändern dürfen Lead und Admin; jede Änderung ist eine neue Version (E-K4-3) */
  canEdit: z.boolean(),
});
export type FrictionRates = z.infer<typeof frictionRatesSchema>;

export const setFrictionRateSchema = z
  .object({
    kind: z.enum(['eilabruf', 'abrufaenderung', 'reklamation', 'wartezeit']),
    lowCents: z.number().int().min(0).max(100_000_000),
    highCents: z.number().int().min(0).max(100_000_000),
    source: z.string().trim().min(1).max(200),
  })
  .strict()
  .refine((value) => value.lowCents <= value.highCents, { message: 'spanne' });
export type SetFrictionRate = z.infer<typeof setFrictionRateSchema>;
