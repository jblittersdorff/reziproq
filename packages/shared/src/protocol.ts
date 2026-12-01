import { z } from 'zod';
import { meetingPointSchema } from './meeting-live.js';

// PR-01 (K3-e.3, Vorlage Termin-Ergebnisse): Danach. Festgehaltenes und Ergänzungen des
// Protokoll-Workers (aus dem Transkript mit Zitat und Uhrzeit, aus Notizen mit Fundstelle), der
// Ziel-Abgleich nur für den Käufer, Transkript mit Löschdatum und die Zustimmung je Person.

export const goalCheckStatusValues = ['reached', 'partly', 'not_reached'] as const;
export type GoalCheckStatus = (typeof goalCheckStatusValues)[number];

export const consentPersonSchema = z.object({
  name: z.string(),
  side: z.enum(['buyer', 'supplier']),
  consent: z
    .object({
      source: z.enum(['einladung', 'termin']),
      givenAt: z.iso.datetime({ offset: true }),
      recordedByName: z.string(),
    })
    .nullable(),
});
export type ConsentPerson = z.infer<typeof consentPersonSchema>;

export const consentViewSchema = z.object({
  people: z.array(consentPersonSchema),
  missing: z.number().int().min(0),
  canRecord: z.boolean(),
});
export type ConsentView = z.infer<typeof consentViewSchema>;

/** Im Termin nachtragen, wer zugestimmt hat (E-K3-31) */
export const recordConsentSchema = z
  .object({
    people: z
      .array(
        z.object({ name: z.string().trim().min(1).max(200), side: z.enum(['buyer', 'supplier']) }),
      )
      .min(1)
      .max(30),
  })
  .strict();
export type RecordConsent = z.infer<typeof recordConsentSchema>;

/** Notizen als Quelle für Ergänzungen (E-K3-29) */
export const protocolNotesSchema = z
  .object({ text: z.string().trim().min(1).max(20_000) })
  .strict();
export type ProtocolNotes = z.infer<typeof protocolNotesSchema>;

export const danachViewSchema = z.object({
  meetingId: z.uuid(),
  title: z.string(),
  supplier: z.string(),
  startsAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.number().int(),
  heldFrom: z.iso.datetime({ offset: true }).nullable(),
  heldUntil: z.iso.datetime({ offset: true }).nullable(),
  /** Danach hat begonnen (Ende gesetzt oder 15 Minuten nach dem Plan) */
  after: z.boolean(),
  /** Festgehaltenes und Ergänzungen (ohne verworfene), nach der Zeit */
  points: z.array(meetingPointSchema),
  counts: z.object({
    captured: z.number().int(),
    supplements: z.number().int(),
    open: z.number().int(),
    internal: z.number().int(),
    privateNotes: z.number().int(),
  }),
  goals: z.array(
    z.object({
      id: z.uuid(),
      position: z.number().int(),
      title: z.string(),
      status: z.enum(goalCheckStatusValues).nullable(),
      reason: z.string().nullable(),
    }),
  ),
  transcript: z.object({
    status: z.enum(['none', 'pending', 'fetched', 'unavailable', 'deleted']),
    /** Warum es kein Transkript gibt (Code aus IN-05, z. B. zustimmung_fehlt) */
    blocked: z.string().nullable(),
    fetchedAt: z.iso.datetime({ offset: true }).nullable(),
    deleteAfter: z.iso.datetime({ offset: true }).nullable(),
    durationS: z.number().int().nullable(),
  }),
  consent: z.object({ total: z.number().int(), missing: z.array(z.string()) }),
  /** Teilnehmende; bestätigen werden die des Lieferanten (E-K3-30) */
  participants: z.array(z.object({ name: z.string(), side: z.enum(['buyer', 'supplier']) })),
  /** Wann der Worker den Entwurf zuletzt geschrieben hat */
  draftAt: z.iso.datetime({ offset: true }).nullable(),
  /** Zuletzt ausgewertete Notizen (E-K3-29) */
  notes: z.string().nullable(),
  canDecide: z.boolean(),
  /** K3-e.4: das geteilte Protokoll und die Links (nach dem Teilen) */
  protocol: z
    .lazy(() => sharedProtocolSchema)
    .nullable()
    .default(null),
  links: z.array(z.lazy(() => protocolRecipientSchema)).default([]),
});
export type DanachView = z.infer<typeof danachViewSchema>;

export const endMeetingResultSchema = z.object({
  heldUntil: z.iso.datetime({ offset: true }),
  /** null, wenn ein Transkript kommt oder schon da ist */
  transcriptBlocked: z.string().nullable(),
});
export type EndMeetingResult = z.infer<typeof endMeetingResultSchema>;

// PR-01 (K3-e.4, T3-12, T3-13, E-K3-34 bis E-K3-36): Protokoll teilen. Geteilt werden nur
// übernommene, nicht interne Punkte, ohne Zitate, Uhrzeiten der Zitate, Fundstellen und Notizen.
// Mit dem Teilen entstehen die Zusagen in der Mitte, Änderungen werden gebucht, und jede Person des
// Lieferanten im Termin mit Zusagen bekommt einen Link; der Termin ist danach abgeschlossen.

const protocolPersonSchema = z.object({
  name: z.string(),
  side: z.enum(['buyer', 'supplier']),
});

export const protocolItemSchema = z.object({
  kind: z.enum(['zusage', 'entscheidung', 'frage', 'aenderung']),
  text: z.string(),
  people: z.array(protocolPersonSchema),
  side: z.enum(['buyer', 'supplier', 'both']).nullable(),
  dueOn: z.iso.date().nullable(),
  dueFrom: z.boolean(),
  agendaPosition: z.number().int().nullable(),
  agendaTitle: z.string().nullable(),
  change: z
    .union([
      z.object({ title: z.string(), status: z.literal('kept') }),
      z.object({ title: z.string(), dueOn: z.iso.date() }),
    ])
    .nullable(),
  related: z.string().nullable(),
  origin: z.enum(['festgehalten', 'ergaenzt']),
});
export type ProtocolItemView = z.infer<typeof protocolItemSchema>;

export const sharedProtocolSchema = z.object({
  version: z.number().int(),
  sharedAt: z.iso.datetime({ offset: true }),
  sharedByName: z.string(),
  heldFrom: z.iso.datetime({ offset: true }).nullable(),
  heldUntil: z.iso.datetime({ offset: true }).nullable(),
  items: z.array(protocolItemSchema),
  participants: z.array(protocolPersonSchema),
});
export type SharedProtocol = z.infer<typeof sharedProtocolSchema>;

export const protocolRecipientSchema = z.object({
  name: z.string(),
  /** Zusagen in seinem Link */
  count: z.number().int(),
  /** Nach dem Teilen: bestätigt, abgelehnt oder offen */
  result: z.enum(['confirmed', 'declined']).nullable().default(null),
});
export type ProtocolRecipient = z.infer<typeof protocolRecipientSchema>;

/** „So teilen“: Inhalt, Empfänger und Token; blockiert, solange Ergänzungen offen sind */
export const protocolSharePreviewSchema = z.object({
  token: z.uuid().nullable(),
  supplier: z.string(),
  items: z.array(protocolItemSchema),
  recipients: z.array(protocolRecipientSchema),
  /** Personen mit Zusagen ohne Adresse (kein Link) */
  withoutAddress: z.array(z.string()),
  /** Was das Teilen sperrt (E-K3-34): offene Ergänzungen, Zusagen ohne Frist */
  blocked: z.enum(['ergaenzungen_offen', 'frist_fehlt']).nullable(),
  missingDue: z.array(z.string()),
  /** Gebucht wird mit dem Teilen (E-K3-35): erledigt (ohne Datum) oder neues Datum */
  changes: z.array(z.object({ title: z.string(), dueOn: z.iso.date().nullable() })),
  internal: z.number().int(),
});
export type ProtocolSharePreview = z.infer<typeof protocolSharePreviewSchema>;

/**
 * K3-f.3b (E-K3-34): Übernehmen einer Ergänzung; eine Zusage ohne Frist braucht hier ihre Frist,
 * sonst sperrt sie das Teilen
 */
export const acceptPointSchema = z.object({ dueOn: z.iso.date().optional() }).strict();
export type AcceptPoint = z.infer<typeof acceptPointSchema>;

export const shareProtocolSchema = z.object({ token: z.uuid() }).strict();
export type ShareProtocol = z.infer<typeof shareProtocolSchema>;

/** Beim Lieferanten auf seiner Terminseite, nur lesen (wie das Deck, E-K3-25) */
export const supplierProtocolViewSchema = z.object({
  protocol: sharedProtocolSchema.nullable(),
});
export type SupplierProtocolView = z.infer<typeof supplierProtocolViewSchema>;
