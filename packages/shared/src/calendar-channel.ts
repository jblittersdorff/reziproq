import { z } from 'zod';

// KA-01 Kalender (K7-c, Vorlage K7-Kalender): Abschnitt „Briefing von Reziproq“ im geöffneten Termin,
// nur für die eigene Organisation (T7-09). Die Einladung an den Lieferanten enthält ihn nie; der
// Bezug steht als Verknüpfung am Termin (`channel_link`), nicht im Text der Einladung.

export const calendarChannelViewSchema = z.object({
  meeting: z.object({
    id: z.uuid(),
    title: z.string(),
    type: z.string(),
    startsAt: z.iso.datetime({ offset: true }),
    durationMinutes: z.number().int(),
    online: z.boolean(),
    participants: z.number().int(),
    relationship: z.object({ id: z.uuid(), name: z.string() }),
  }),
  /** null: für diesen Termin gibt es (noch) kein Briefing */
  briefing: z
    .object({
      preparedAt: z.iso.datetime({ offset: true }).nullable(),
      goals: z.array(
        z.object({
          position: z.number().int(),
          title: z.string(),
          achievedWhen: z.string().nullable(),
          value: z
            .object({
              lowCents: z.number().int(),
              highCents: z.number().int(),
              impactType: z.enum(['ebit', 'cash', 'cost_avoidance']),
            })
            .nullable(),
        }),
      ),
      agendaItems: z.number().int(),
      contributions: z.object({ done: z.number().int(), total: z.number().int() }),
    })
    .nullable(),
  /** Transkript fürs Protokoll eingeschaltet (mit Hinweis in der Einladung, PR-01) */
  transcript: z.boolean(),
});
export type CalendarChannelView = z.infer<typeof calendarChannelViewSchema>;

/** K7-c: Termine eines Tages für die Vorschau des Kalenders in der Regie */
export const calendarChannelDaySchema = z.object({
  date: z.iso.date(),
  meetings: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      startsAt: z.iso.datetime({ offset: true }),
      durationMinutes: z.number().int(),
      online: z.boolean(),
      briefing: z.boolean(),
    }),
  ),
});
export type CalendarChannelDay = z.infer<typeof calendarChannelDaySchema>;
