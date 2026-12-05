import { z } from 'zod';

// KA-01 Chat (K7-d, Vorlage K7-Teams): Tageslage um 06:30 mit demselben Satz wie Heute und Karten für
// interne Freigaben mit denselben Zahlen und demselben Rechenweg wie die Mappe (T7-07). Freigeben
// läuft mit Anmeldung und Token und steht danach in Erledigt mit Kanal „Chat“ (T7-10).

export const chatValueCardSchema = z.object({
  /** Buchung des ersten Monats, wie in der Mappe /mappe/wert/<id> */
  bookingId: z.uuid(),
  title: z.string(),
  supplier: z.string(),
  valueType: z.string(),
  /** Hebel der Initiative (Rechenregel), z. B. price */
  lever: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  months: z.array(
    z.object({
      month: z.iso.date(),
      cents: z.number().int(),
      planCents: z.number().int().nullable(),
    }),
  ),
  cents: z.number().int(),
  /** Baseline der Regel, z. B. { Stückpreis: '12,34 €' }, und wann sie eingefroren wurde */
  baseline: z.record(z.string(), z.string()),
  frozenAt: z.iso.datetime({ offset: true }).nullable(),
  evidence: z.string().nullable(),
  /** Nach der Freigabe: von wem und wann */
  released: z.object({ byName: z.string(), at: z.iso.datetime({ offset: true }) }).nullable(),
});
export type ChatValueCard = z.infer<typeof chatValueCardSchema>;

export const chatChannelViewSchema = z.object({
  /** Tageslage von 06:30; null, wenn sie für die Person aus ist */
  daily: z.object({ at: z.iso.datetime({ offset: true }), sentence: z.string() }).nullable(),
  cards: z.array(chatValueCardSchema),
  /** Freigabe-Karten sind für die Organisation aus (Admin, E-K7-2) */
  releaseOff: z.boolean(),
});
export type ChatChannelView = z.infer<typeof chatChannelViewSchema>;

/** POST /api/kanaele/chat/freigabe/:id: bindend intern, nur mit Token (value.release) */
export const chatReleaseSchema = z.object({ token: z.string().min(1) }).strict();
export type ChatRelease = z.infer<typeof chatReleaseSchema>;
