import { z } from 'zod';
import { moneySchema } from './money.js';
import { teamRoles } from './permissions.js';
import { relationshipStatuses } from './suppliers.js';

// LP-01 (K5-b.1): Akte eines Kunden auf der Seite des Lieferanten unter /kunden/<id>, mit denselben
// drei Sichten wie beim Käufer (AK-01). Gemeinsam und Von <Kunde> nutzen die Schemas aus akte.ts,
// gespiegelt: own ist immer die eigene Seite. Hier stehen der Kopf und Nur für dich (Kundenwert und
// Notizen, lieferantenprivat, E-K5-9).

/** Termin im Kopf: der nächste oder der zuletzt gehaltene geteilte Termin (nicht „Sonstiges“) */
const headMeetingSchema = z.object({
  id: z.uuid(),
  type: z.string(),
  title: z.string(),
  startsAt: z.iso.datetime({ offset: true }),
});

export const customerRatingClasses = ['A', 'B', 'C'] as const;
export type CustomerRatingClass = (typeof customerRatingClasses)[number];

/**
 * Kopf der Akte beim Lieferanten (Vorlage L5-Akte): „euer Kunde · Typ Strategisch, geteilt am
 * 15.10. · Leiterplatten · Ansprechpartner … · JBP am 04.12.“. Typ nur, wenn der Kunde ihn geteilt
 * hat (SEG-10); Produktlinie und Einordnung aus dem eigenen Kundenwert; Ansprechpartner ist der SRO
 * des Kunden, sofern er im Team geteilt ist (E-K5-10).
 */
export const customerAkteHeadSchema = z.object({
  relationshipId: z.uuid(),
  /** Name der Organisation des Kunden */
  name: z.string(),
  status: z.enum(relationshipStatuses),
  relationshipType: z
    .object({ name: z.string(), sharedAt: z.iso.datetime({ offset: true }) })
    .nullable(),
  productLine: z.string().nullable(),
  rating: z.enum(customerRatingClasses).nullable(),
  contact: z.object({ name: z.string(), teamRole: z.enum(teamRoles) }).nullable(),
  nextMeeting: headMeetingSchema.nullable(),
  /** Zuletzt gehaltener Termin, für „JBP am 04.12. erledigt“, wenn keiner geplant ist */
  lastMeeting: headMeetingSchema.nullable(),
});
export type CustomerAkteHead = z.infer<typeof customerAkteHeadSchema>;

/** Kundenwert (Vorlage L5-Akte-Privat): „A-Kunde · 4,2 Mio. € Umsatz 2026 · 38 % eures Umsatzes in Leiterplatten“ */
export const customerRatingSchema = z.object({
  rating: z.enum(customerRatingClasses),
  productLine: z.string().nullable(),
  year: z.number().int().nullable(),
  revenue: moneySchema.nullable(),
  /** Anteil am eigenen Umsatz der Produktlinie in Prozent */
  sharePercent: z.number().int().min(0).max(100).nullable(),
  updatedAt: z.iso.datetime({ offset: true }),
  updatedByName: z.string(),
});
export type CustomerRating = z.infer<typeof customerRatingSchema>;

export const customerRatingResponseSchema = z.object({
  rating: customerRatingSchema.nullable(),
  canEdit: z.boolean(),
});
export type CustomerRatingResponse = z.infer<typeof customerRatingResponseSchema>;

export const saveCustomerRatingSchema = z
  .object({
    rating: z.enum(customerRatingClasses),
    productLine: z.string().trim().min(1).max(100).nullable(),
    year: z.number().int().min(2000).max(2100).nullable(),
    revenue: moneySchema.extend({ amountCents: z.number().int().min(0) }).nullable(),
    sharePercent: z.number().int().min(0).max(100).nullable(),
  })
  .strict()
  // Ein Umsatz gilt immer für ein Jahr
  .refine((value) => value.revenue === null || value.year !== null, {
    message: 'umsatz_ohne_jahr',
    path: ['year'],
  });
export type SaveCustomerRating = z.infer<typeof saveCustomerRatingSchema>;

/** Notiz des Lieferanten zu einem Kunden, neueste zuerst */
export const supplierNoteSchema = z.object({
  id: z.uuid(),
  text: z.string(),
  /** Wofür die Notiz gilt, z. B. „für das Angebot bis 19.12.“ */
  context: z.string().nullable(),
  authorName: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  /** Eigene Notiz: die Person darf sie löschen */
  own: z.boolean(),
});
export type SupplierNote = z.infer<typeof supplierNoteSchema>;

export const supplierNotesSchema = z.object({
  notes: z.array(supplierNoteSchema),
  canEdit: z.boolean(),
});
export type SupplierNotes = z.infer<typeof supplierNotesSchema>;

export const createSupplierNoteSchema = z
  .object({
    text: z.string().trim().min(1).max(2000),
    context: z.string().trim().min(1).max(200).nullable().default(null),
  })
  .strict();
export type CreateSupplierNote = z.infer<typeof createSupplierNoteSchema>;
