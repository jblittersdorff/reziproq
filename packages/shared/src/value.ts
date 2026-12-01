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

export const valueAccountSchema = z.object({
  relationshipId: z.uuid(),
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
