import { z } from 'zod';
import { commitmentStatuses } from './commitments.js';
import { dealOptionSchema, dealVariantSchema } from './deal-options.js';
import { mandateCheckSchema } from './mandate-check.js';
import { moneySchema } from './money.js';

// DL-01 (K5-c, E-K5-14): Deal zwischen beiden Seiten einer Akte. Jede Seite schreibt nur ihre eigenen
// Fassungen (deal_offer, geteilt, nie überschrieben); der Stand des Deals folgt aus der jüngsten
// Fassung. Jede Fassung trägt ihre Kennzeichnung (AU-01): Mensch, mit Reziproq oder Reziproq.
// Senden ist bindend: nur durch einen Menschen mit dem Token des gezeigten Stands (T5-19).

export const dealOfferKinds = [
  'vorschlag',
  'gegenvorschlag',
  'annahme_mit_bedingung',
  'annahme',
  'bestaetigung',
  'ablehnung',
  'zurueckgezogen',
] as const;
export type DealOfferKind = (typeof dealOfferKinds)[number];

export const dealStatuses = [
  'vorgeschlagen',
  'beantwortet',
  'wartet_auf_zweite_person',
  'gilt',
  'abgelehnt',
  'zurueckgezogen',
] as const;
export type DealStatus = (typeof dealStatuses)[number];

export const authorKinds = ['mensch', 'mit_reziproq', 'reziproq'] as const;
export type AuthorKind = (typeof authorKinds)[number];

const side = z.enum(['buyer', 'supplier']);

/** Eine Bedingung eines Deals: wer was leistet, ab wann */
export const dealTermSchema = z.object({
  side,
  text: z.string().trim().min(1).max(200),
  /** z. B. „ab 01.04.2027“ */
  from: z.string().trim().max(60).nullable().default(null),
});
export type DealTerm = z.infer<typeof dealTermSchema>;

export const dealOfferSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
  side,
  kind: z.enum(dealOfferKinds),
  terms: z.array(dealTermSchema),
  reason: z.string().nullable(),
  /** Wert des Angebots für die Freigaberegel des Lieferanten (E-K5-3); sonst null */
  value: moneySchema.nullable(),
  authorKind: z.enum(authorKinds),
  sentByName: z.string(),
  sentAt: z.iso.datetime({ offset: true }),
  /** Freigaberegel des Lieferanten: zweite Person nötig und wer sie war */
  secondRequired: z.boolean(),
  secondByName: z.string().nullable(),
  secondAt: z.iso.datetime({ offset: true }).nullable(),
});
export type DealOffer = z.infer<typeof dealOfferSchema>;

/**
 * Zusage aus einem geltenden Deal (K5-c.3, T5-DL3): je vereinbarter Bedingung eine, angelegt von der
 * Aufgabe „Folgen aus Deals“ beim Käufer, von beiden Seiten bestätigt (E-K5-15)
 */
export const dealCommitmentSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  side,
  ownerName: z.string(),
  dueOn: z.iso.date(),
  status: z.enum(commitmentStatuses),
});
export type DealCommitment = z.infer<typeof dealCommitmentSchema>;

/**
 * Prüfung einer Fassung gegen das Mandat (K5-d.1, DL-01 Ablauf 2): nur beim Käufer, privat. Nennt
 * die Mandatsversion; nach einer Änderung des Mandats bleibt der Verweis (T5-DL4)
 */
export const dealMandateSchema = z.object({
  /** Version des geltenden Mandats bei der Prüfung; null ohne bestätigtes Mandat */
  version: z.number().int().nullable(),
  /** Fassung, die geprüft wurde */
  offerVersion: z.number().int(),
  checkedAt: z.iso.datetime({ offset: true }),
  checks: z.array(mandateCheckSchema),
  /** Grenzen „nie ohne <Lead>“, die die Fassung verlangt */
  demands: z.array(z.object({ key: z.string(), text: z.string() })),
  /** Grenzen „nie ohne <Lead>“, die die Fassung nicht verlangt */
  untouched: z.array(z.object({ key: z.string(), text: z.string() })),
  outside: z.boolean(),
  /** Lead der Beziehung: entscheidet außerhalb des Mandats (E-K5-2) */
  lead: z.string().nullable(),
});
export type DealMandate = z.infer<typeof dealMandateSchema>;

/**
 * Kostenspanne des Lieferanten am Deal (LA-01 KN-49, K5-e.1): nur die Spanne, beide Seiten sehen
 * sie; zurückgezogen bleibt sie mit Datum stehen (E-K5-4)
 */
export const dealCostRangeSchema = z.object({
  lowCents: z.number().int(),
  highCents: z.number().int(),
  sharedByName: z.string(),
  sharedAt: z.iso.datetime({ offset: true }),
  withdrawnByName: z.string().nullable(),
  withdrawnAt: z.iso.datetime({ offset: true }).nullable(),
});
export type DealCostRange = z.infer<typeof dealCostRangeSchema>;

/** Kostenspanne teilen (Lieferant, nur durch einen Menschen mit dem Token des Stands) */
export const shareCostRangeSchema = z
  .object({
    lowCents: z.number().int().min(0),
    highCents: z.number().int().min(0),
    token: z.string().min(1),
  })
  .strict()
  .refine((value) => value.highCents >= value.lowCents, { message: 'Spanne verkehrt' });
export type ShareCostRange = z.infer<typeof shareCostRangeSchema>;

export const dealSchema = z.object({
  id: z.uuid(),
  relationshipId: z.uuid(),
  title: z.string(),
  status: z.enum(dealStatuses),
  proposedBySide: side,
  answerDue: z.iso.date().nullable(),
  /** Seit wann der Deal gilt (beide Seiten bestätigt) */
  validFrom: z.iso.datetime({ offset: true }).nullable(),
  /** Vereinbart: Bedingungen der zuletzt bestätigten oder angenommenen Fassung */
  agreed: z.array(dealTermSchema),
  /** Alle Fassungen, älteste zuerst (T5-DL1) */
  offers: z.array(dealOfferSchema),
  /** Zusagen aus dem Deal, sobald er gilt (K5-c.3) */
  commitments: z.array(dealCommitmentSchema),
  /**
   * „Nur für euch“ am geltenden Deal (K5-d.4, DL-01 Deal als Objekt): Wert für euch und Schätzung
   * für das Gegenüber aus den vereinbarten Bedingungen; nur beim Käufer, sonst null
   */
  worth: z
    .object({
      ownCentsPerYear: z.number().int(),
      ownCentsFirstYear: z.number().int().nullable(),
      counterpart: z.object({
        lowCents: z.number().int(),
        highCents: z.number().int(),
        trend: z.enum(['plus', 'kann_minus', 'meist_minus']),
      }),
      basis: z.enum(['branchenwerte', 'spanne']),
      calc: z.array(z.string()),
    })
    .nullable(),
  /** Jüngste Kostenspanne des Lieferanten zu diesem Deal; null, wenn keine geteilt wurde */
  costRange: dealCostRangeSchema.nullable(),
  /** Mandat-Prüfung der jüngsten Fassung; nur beim Käufer, beim Lieferanten immer null (K5-d.1) */
  mandate: dealMandateSchema.nullable(),
  /**
   * Optionen auf die jüngste Fassung des Gegenübers, gerechnet von der Wert-Engine (K5-d.2): nur beim
   * Käufer, solange er am Zug ist; beim Lieferanten immer null. Der Wert des Gegenübers steht nur hier
   * und nie in geteilten Daten (T5-17)
   */
  valuation: z
    .object({
      basis: z.enum(['branchenwerte', 'spanne']),
      options: z.array(dealOptionSchema),
      /** Varianten für das Blatt „Varianten rechnen“ (K5-d.4) */
      variants: z.array(dealVariantSchema),
      /** Eingaben der Wert-Engine für den Rechenweg; null ohne Spend */
      inputs: z
        .object({
          volumeCents: z.number().int(),
          supplierCostLowCents: z.number().int(),
          supplierCostHighCents: z.number().int(),
          startMonth: z.number().int().nullable(),
        })
        .nullable(),
      /** Knappes Vormaterial für die Vorschau, z. B. „Laminat“; null ohne Angabe im Grund */
      previewLabel: z.string().nullable(),
      /** Die Spanne des Lieferanten wurde zurückgezogen: gerechnet wird wieder mit Branchenwerten */
      rangeWithdrawnAt: z.iso.datetime({ offset: true }).nullable(),
    })
    .nullable(),
  /** Was die eigene Seite jetzt tun kann */
  next: z.object({
    canAnswer: z.boolean(),
    canConfirm: z.boolean(),
    canSecond: z.boolean(),
    canWithdraw: z.boolean(),
    /** K5-e.1: Lieferant darf eine Kostenspanne teilen oder zurückziehen */
    canShareRange: z.boolean(),
    /**
     * Annehmen liegt außerhalb des Mandats: Name des Leads, der allein senden darf; null, wenn die
     * Person es selbst darf oder nichts außerhalb liegt (E-K5-2, T5-16)
     */
    onlyLead: z.string().nullable(),
  }),
  /** Stand für das Token beim Senden (T5-19): gilt nur für den gezeigten Stand */
  token: z.string(),
});
export type Deal = z.infer<typeof dealSchema>;

export const dealListSchema = z.object({
  deals: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      status: z.enum(dealStatuses),
      proposedBySide: side,
      answerDue: z.iso.date().nullable(),
      updatedAt: z.iso.datetime({ offset: true }),
    }),
  ),
  /** Darf die Person Deals vorschlagen (Lieferant: Sponsor oder Admin, E-K5-3) */
  canPropose: z.boolean(),
});
export type DealList = z.infer<typeof dealListSchema>;

/** Neuer Deal mit erster Fassung (Vorschlag) */
export const proposeDealSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    terms: z.array(dealTermSchema).min(1).max(12),
    reason: z.string().trim().max(2000).nullable().default(null),
    answerDue: z.iso.date().nullable().default(null),
    value: moneySchema
      .extend({ amountCents: z.number().int().min(0) })
      .nullable()
      .default(null),
    authorKind: z.enum(['mensch', 'mit_reziproq']).default('mensch'),
  })
  .strict();
export type ProposeDeal = z.infer<typeof proposeDealSchema>;

/** Antwort oder Bestätigung auf einen Deal; Token über den gezeigten Stand */
export const answerDealSchema = z
  .object({
    kind: z.enum([
      'gegenvorschlag',
      'annahme_mit_bedingung',
      'annahme',
      'bestaetigung',
      'ablehnung',
      'zurueckgezogen',
    ]),
    terms: z.array(dealTermSchema).max(12).default([]),
    reason: z.string().trim().max(2000).nullable().default(null),
    value: moneySchema
      .extend({ amountCents: z.number().int().min(0) })
      .nullable()
      .default(null),
    authorKind: z.enum(['mensch', 'mit_reziproq']).default('mensch'),
    token: z.string().min(1),
  })
  .strict();
export type AnswerDeal = z.infer<typeof answerDealSchema>;

/** Freigaberegel des Lieferanten (E-K5-3): ab einem Wert bestätigt eine zweite Person */
export const supplierApprovalRuleSchema = z.object({
  secondPersonFrom: moneySchema.nullable(),
  canEdit: z.boolean(),
});
export type SupplierApprovalRule = z.infer<typeof supplierApprovalRuleSchema>;
