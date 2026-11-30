import { z } from 'zod';
import { userFunctions } from './permissions.js';

// BZ-01 (K2-e.4c, E-K2-26 bis E-K2-28, T2-I15): Entwurf „Runde vorschlagen“. Ist keine Runde offen
// oder angelegt und sind mindestens 3 aktive Lieferanten fällig, legt die Aufgabe „Bewertung
// vorausfüllen“ den Entwurf in Kurz prüfen der Admins an. Fällig ist ein Fokuslieferant mit Segment
// älter als 12 Monate, ein aktiver ohne Bewertung ab 300 T€ und jeder andere mit Segment älter als
// 2 Jahre. Bewertende wie im bisherigen Ablauf (SEG-03); wer weniger als 2 hat, bleibt mit Grund
// draußen. Übernehmen startet die Runde, Anpassen legt sie als Entwurf an.

/** Fokuslieferanten: Segment älter als so viele Monate (ZYK-01, Schritt Segment) */
export const roundFocusMonths = 12;
/** Übrige Lieferanten: Segment älter als so viele Monate */
export const roundStaleMonths = 24;
/** Mindestens so viele fällige Lieferanten, damit ein Entwurf entsteht */
export const roundMinSuppliers = 3;
/** Mindestens so viele Bewertende je Lieferant („Regel mindestens 2“, T2-I15) */
export const roundMinRaters = 2;
/** Frist der vorgeschlagenen Runde in Tagen ab dem Vorschlag */
export const roundProposalDays = 42;
/** Nach einem Vorschlag so viele Tage kein neuer, auch nach Verwerfen nicht */
export const roundProposalPauseDays = 30;

const reason = z.enum(['focus', 'unrated', 'stale']);

export const roundProposalContentSchema = z.object({
  name: z.string().min(1).max(120),
  dueDate: z.iso.date(),
  /** Lieferanten der Runde mit Grund und den vorgeschlagenen Bewertenden je Zuordnung */
  suppliers: z.array(
    z.object({
      relationshipId: z.uuid(),
      name: z.string(),
      reason,
      assignments: z.array(
        z.object({
          businessUnitId: z.uuid(),
          materialGroupId: z.uuid().nullable(),
          function: z.enum(userFunctions),
          raterUserId: z.string(),
          raterName: z.string(),
        }),
      ),
    }),
  ),
  /** Fällig, aber mit weniger als 2 Bewertenden: bleibt draußen, mit Grund */
  skipped: z.array(
    z.object({
      relationshipId: z.uuid(),
      name: z.string(),
      reason,
      raters: z.number().int().min(0),
    }),
  ),
});
export type RoundProposalContent = z.infer<typeof roundProposalContentSchema>;
