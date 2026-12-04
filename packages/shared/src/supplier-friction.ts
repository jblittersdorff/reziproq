import { z } from 'zod';

// LA-01 KN-48 (K5-e.2, E-K5-21): Reibung eines Kunden beim Lieferanten, nur für den Lieferanten.
// Eilabrufe aus den eigenen Fertigungsdaten, je Kostenart mit Quelle, als Spanne; dazu die eigene
// Untergrenze für einen Deal. In die Mitte geht höchstens die Spanne, durch einen Menschen (T5-LA3).

export const supplierFrictionPartKeys = [
  'sonderschichten',
  'expressfracht',
  'ruesten_ausschuss',
] as const;

export const supplierFrictionSchema = z.object({
  periodFrom: z.iso.date(),
  periodTo: z.iso.date(),
  /** Eilabrufe im Zeitraum (Abruf mit weniger als 10 Tagen Vorlauf) */
  events: z.number().int(),
  parts: z.array(
    z.object({
      key: z.enum(supplierFrictionPartKeys),
      lowCents: z.number().int(),
      highCents: z.number().int(),
      source: z.string(),
    }),
  ),
  lowCents: z.number().int(),
  highCents: z.number().int(),
  /** Eigene Untergrenze für einen Deal; null, solange keine festgelegt ist */
  floor: z
    .object({ discountPercent: z.number(), bindingMonths: z.number().int().nullable() })
    .nullable(),
  computedAt: z.iso.datetime({ offset: true }),
});
export type SupplierFriction = z.infer<typeof supplierFrictionSchema>;

export const supplierFrictionResponseSchema = z.object({
  friction: supplierFrictionSchema.nullable(),
});
export type SupplierFrictionResponse = z.infer<typeof supplierFrictionResponseSchema>;
