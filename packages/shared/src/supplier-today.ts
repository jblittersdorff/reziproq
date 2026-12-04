import { z } from 'zod';

// LP-01 (K5-b.3b, nach Vorlage L5-Heute): Heute beim Lieferanten. Der Fokus entsteht je Kunde in
// dessen Kontext aus der Akte (Gemeinsam); zwischen den Akten fließt nichts. Bindend ist nur das
// Bestätigen von Zusagen, mit Token über den Stand (T5-01).

const base = {
  relationshipId: z.uuid(),
  /** Name des Kunden */
  customer: z.string(),
};

export const supplierFocusItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('confirm'),
    ...base,
    /** Zusagen, die der Kunde eingetragen hat und die auf eure Bestätigung warten */
    commitments: z.array(
      z.object({ id: z.uuid(), title: z.string(), ownerName: z.string(), dueOn: z.iso.date() }),
    ),
    /** Stand der Zusagen; das Bestätigen gilt nur für diesen Stand */
    token: z.string(),
  }),
  z.object({
    kind: z.literal('plan'),
    ...base,
    year: z.number().int().nullable(),
    version: z.number().int(),
  }),
  z.object({ kind: z.literal('scorecard'), ...base, year: z.number().int().nullable() }),
  z.object({
    kind: z.literal('overdue'),
    ...base,
    commitmentId: z.uuid(),
    title: z.string(),
    dueOn: z.iso.date(),
  }),
  // Offener Fragebogen einer Feedback-Welle (PUL-02b, bisher auf dem Start des Lieferanten)
  z.object({
    kind: z.literal('feedback'),
    customer: z.string(),
    participantId: z.uuid(),
    dueDate: z.iso.date().nullable(),
    href: z.string(),
  }),
  z.object({
    kind: z.literal('meeting'),
    ...base,
    meetingId: z.uuid(),
    title: z.string(),
    startsAt: z.iso.datetime({ offset: true }),
  }),
]);
export type SupplierFocusItem = z.infer<typeof supplierFocusItemSchema>;

export const supplierWeekItemSchema = z.object({
  ...base,
  kind: z.enum(['meeting', 'commitment']),
  id: z.uuid(),
  /** Tag (JJJJ-MM-TT) */
  date: z.iso.date(),
  title: z.string(),
  /** Bei Terminen der Beginn */
  startsAt: z.iso.datetime({ offset: true }).nullable(),
  /** Bei Fristen: eigene Zusage oder die des Kunden */
  side: z.enum(['buyer', 'supplier']).nullable(),
});
export type SupplierWeekItem = z.infer<typeof supplierWeekItemSchema>;

export const supplierTodaySchema = z.object({
  /** Fachtag (Demo-Uhr), JJJJ-MM-TT */
  today: z.iso.date(),
  /** Fokus, das Dringendste zuerst: Bestätigen, Freigabe, Unterschrift, Feedback, Überfälliges, Termin */
  focus: z.array(supplierFocusItemSchema),
  /** Termine und Fristen der nächsten sieben Tage über alle Kunden */
  week: z.array(supplierWeekItemSchema),
});
export type SupplierToday = z.infer<typeof supplierTodaySchema>;

export const confirmCommitmentsSchema = z
  .object({ ids: z.array(z.uuid()).min(1).max(50), token: z.string().min(1) })
  .strict();
export type ConfirmCommitments = z.infer<typeof confirmCommitmentsSchema>;
