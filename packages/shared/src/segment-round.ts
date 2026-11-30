import { z } from 'zod';
import { moneySchema } from './money.js';

// BZ-01 (K2-e.4, Vorlagen K2-Segmente und Lieferanten, T2-I15, T2-I16): Karte der laufenden
// Bewertungsrunde `GET /api/beziehungen/segmente/runde`. Der Stand zählt alle Aufträge der Runde;
// die Zeilen je Lieferant folgen den Rechten der Runde (SEG-03: Admin alle, SRO die eigenen
// Lieferanten, sonst die mit eigener Einladung) und nennen nur Zahlen und Stand, keine Werte.

/**
 * Gründe, aus denen ein Lieferant in die Runde kam (wie bestätigt, E-K2-27): Fokuslieferant mit
 * Segment älter als 12 Monate, aktiv ohne Bewertung ab 300 T€, Segment älter als 2 Jahre, von Hand
 */
export const roundSelectionReasons = ['focus', 'unrated', 'stale', 'added'] as const;
export type RoundSelectionReason = (typeof roundSelectionReasons)[number];

/**
 * Stand je Lieferant: decided entschieden nach der letzten Abgabe; decide strittig, die Mappe ist
 * offen; agreed alle abgegeben und einig; draft deine Bewertung fehlt, Reziproq hat sie
 * vorausgefüllt; open Bewertungen fehlen noch
 */
export const roundSupplierStates = ['decided', 'decide', 'agreed', 'draft', 'open'] as const;
export type RoundSupplierState = (typeof roundSupplierStates)[number];

export const segmentRoundSchema = z.object({
  /** Laufende Runde des Portfolios; null ohne offene Runde */
  round: z
    .object({
      id: z.uuid(),
      name: z.string(),
      dueDate: z.iso.date(),
      /** Über alle Aufträge der Runde */
      submitted: z.number().int().min(0),
      total: z.number().int().min(0),
      raters: z.number().int().min(0),
      /** „Wie die Runde entstand“ */
      origin: z.object({
        kind: z.enum(['human', 'reziproq']),
        /** Wer die Runde angelegt bzw. den Vorschlag bestätigt hat */
        by: z.string().nullable(),
        reasons: z.array(
          z.object({ key: z.enum(roundSelectionReasons), count: z.number().int().positive() }),
        ),
      }),
    })
    .nullable(),
  /** Sichtbare Lieferanten der Runde, nach Spend absteigend */
  suppliers: z.array(
    z.object({
      relationshipId: z.uuid(),
      name: z.string(),
      spend: moneySchema.nullable(),
      state: z.enum(roundSupplierStates),
      submitted: z.number().int().min(0),
      total: z.number().int().min(0),
      /** Segment der Entscheidung (decided) */
      segment: z.string().nullable(),
      /** Eigener Auftrag der Person bei diesem Lieferanten */
      mine: z.enum(['open', 'submitted']).nullable(),
      /** Offener vorausgefüllter Entwurf der Person; `/kurz-pruefen?entwurf=<draftId>` beginnt bei ihm */
      draftId: z.uuid().nullable(),
      /** Die Person darf die Mappe öffnen und festlegen (SRO oder Admin) */
      canDecide: z.boolean(),
    }),
  ),
  /** K2-e.5c (E-K2-34): angelegte, noch nicht gestartete Runden, nur für Admins */
  drafts: z.array(z.object({ id: z.uuid(), name: z.string(), dueDate: z.iso.date() })).default([]),
  /**
   * Als Nächstes der Linse Segmente: zuerst eine offene Segment-Mappe, die die Person festlegen
   * darf, dann die eigene vorausgefüllte Bewertung; sonst null (dann gilt das Thema der Liste)
   */
  next: z
    .discriminatedUnion('kind', [
      z.object({
        kind: z.literal('decide'),
        relationshipId: z.uuid(),
        name: z.string(),
        criterion: z.string(),
        /** Bewertungen des strittigen Kriteriums, aufsteigend (Skala 1 bis 5) */
        values: z.array(z.number().int().min(1).max(5)),
        /** Empfehlung und je anderem Segment eine Option, mit der Folge */
        options: z.array(
          z.object({
            value: z.number().int().min(1).max(5),
            segment: z.string(),
            stays: z.boolean(),
          }),
        ),
      }),
      z.object({
        kind: z.literal('draft'),
        relationshipId: z.uuid(),
        name: z.string(),
        draftId: z.uuid(),
      }),
    ])
    .nullable(),
});
export type SegmentRound = z.infer<typeof segmentRoundSchema>;
export type SegmentRoundSupplier = SegmentRound['suppliers'][number];
export type SegmentRoundNext = NonNullable<SegmentRound['next']>;
