import { z } from 'zod';
import { sentenceFactSchema } from './sentence.js';

// K2-d.7b (E-K2-16, AK-01): Blatt „Gesprächspunkte“ über der Akte. Warum ein Gespräch statt einer
// dritten Mail, mit wem, und drei Punkte als Entwurf von Reziproq mit Quellen (KI-03).

/** Ein Gesprächspunkt; Quellen wie beim Entwurf in „Schreiben“ */
export const callPointSchema = z.object({
  key: z.string().min(1),
  text: z.string().min(1),
  sources: z.array(z.object({ key: z.string(), label: z.string() })),
});
export type CallPoint = z.infer<typeof callPointSchema>;

export const callPointsSchema = z.object({
  relationship: z.object({ id: z.uuid(), name: z.string() }),
  commitment: z.object({ id: z.uuid(), title: z.string(), dueOn: z.iso.date() }),
  person: z.object({
    name: z.string(),
    /** Funktion beim Lieferanten (Ansprechpartner), z. B. „Qualität“ */
    function: z.string().nullable(),
    /** Adresse für „Doch eine Mail“; null, wenn niemand mit Adresse hinterlegt ist */
    email: z.string().nullable(),
    /** Gibt es im Beziehungsnetz schon ein Gesprächspaar mit dieser Person? */
    direct: z.boolean(),
  }),
  /**
   * Gilt der Vorschlag noch für diese Person (E-K2-16)? false, wenn die Zusage einen neuen Termin
   * hat, erledigt ist oder in ihrem Namen nicht erinnert wurde.
   */
  open: z.boolean(),
  /** Daten der Erinnerungen von Reziproq zur aktuellen Frist, älteste zuerst */
  reminders: z.array(z.iso.date()),
  /** „Warum ein Gespräch“: belegter Satz (G-6) */
  why: z.object({ sentence: z.string(), facts: z.array(sentenceFactSchema) }),
  /** Genau drei Punkte, solange der Vorschlag gilt; sonst keine */
  points: z.array(callPointSchema).max(3),
});
export type CallPoints = z.infer<typeof callPointsSchema>;
