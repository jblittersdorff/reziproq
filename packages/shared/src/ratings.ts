import { z } from 'zod';
import { userFunctions } from './permissions.js';
import { assignmentStatuses, roundStatuses } from './rounds.js';
import { segmentCriterionSchema, segmentTypeSchema } from './segment.js';

// SEG-04: Bewertung abgeben. Je Zuordnung und Kriterium ein Ist- und ein Soll-Wert (0 bis 100).

const valueSchema = z.number().int().min(0).max(100);

export const saveRatingSchema = z
  .object({
    criterionKey: z.string().min(1).max(60),
    ist: valueSchema.optional(),
    soll: valueSchema.optional(),
    comment: z.string().trim().max(500).nullable().optional(),
  })
  .refine(
    (value) => value.ist !== undefined || value.soll !== undefined || value.comment !== undefined,
  );

const namedSchema = z.object({ id: z.uuid(), name: z.string() });

export const ratingAssignmentSchema = z.object({
  id: z.uuid(),
  roundId: z.uuid(),
  roundName: z.string(),
  roundStatus: z.enum(roundStatuses),
  dueDate: z.iso.date(),
  relationshipId: z.uuid(),
  supplier: z.string(),
  businessUnit: namedSchema,
  materialGroup: namedSchema.nullable(),
  function: z.enum(userFunctions),
  status: z.enum(assignmentStatuses),
  // Den Namen sehen nur SRO und Admin (NF-03).
  raterName: z.string().nullable(),
});

export const ratingAssignmentListSchema = z.object({
  assignments: z.array(ratingAssignmentSchema),
});

export const ratingValueSchema = z.object({
  criterionKey: z.string(),
  ist: valueSchema.nullable(),
  soll: valueSchema.nullable(),
  comment: z.string().nullable(),
});

export const ratingOutcomeSchema = z.object({
  impactScore: z.number(),
  qualityScore: z.number(),
  impactLevel: z.number().int().min(1).max(3),
  qualityLevel: z.number().int().min(1).max(3),
  typeName: z.string(),
});

export const ratingDetailSchema = z.object({
  assignment: ratingAssignmentSchema,
  // Nur die bewertende Person ändert, und nur in einer laufenden Runde.
  editable: z.boolean(),
  model: z.object({
    version: z.number().int().positive(),
    // E-K0-33 (K2-b.1): 2 × 2 oder 3 × 3
    gridSize: z.union([z.literal(2), z.literal(3)]),
    lowMax: z.number().int(),
    midMax: z.number().int(),
    criteria: z.array(segmentCriterionSchema),
    types: z.array(segmentTypeSchema),
  }),
  values: z.array(ratingValueSchema),
  // Erst gefüllt, wenn alle Kriterien beide Werte haben.
  ist: ratingOutcomeSchema.nullable(),
  soll: ratingOutcomeSchema.nullable(),
  /**
   * K2-e.5c (E-K2-31): offener vorausgefüllter Entwurf der bewertenden Person; dann führt die
   * Bewertungsseite in Kurz prüfen (`/kurz-pruefen?entwurf=<id>`)
   */
  prefillDraftId: z.uuid().nullable().default(null),
});

export type SaveRating = z.infer<typeof saveRatingSchema>;
export type RatingAssignment = z.infer<typeof ratingAssignmentSchema>;
export type RatingAssignmentList = z.infer<typeof ratingAssignmentListSchema>;
export type RatingValue = z.infer<typeof ratingValueSchema>;
export type RatingOutcome = z.infer<typeof ratingOutcomeSchema>;
export type RatingDetail = z.infer<typeof ratingDetailSchema>;

// SEG-05: Segmentierung je Lieferant. Mittelwerte der abgegebenen Bewertungen, die der Nutzer sehen darf.

// SEG-06: Konsolidierung. Jede Festlegung ist eine neue Version; frühere bleiben lesbar.

const levelSchema = z.number().int().min(1).max(3);
export const segmentLevelsSchema = z.object({
  impactLevel: levelSchema,
  qualityLevel: levelSchema,
});

const reasonSchema = z.string().trim().min(1).max(1000);

export const consolidateRequestSchema = z.object({
  total: z.object({ ist: segmentLevelsSchema, soll: segmentLevelsSchema, reason: reasonSchema }),
  entries: z
    .array(
      z.object({
        businessUnitId: z.uuid(),
        materialGroupId: z.uuid().nullable(),
        ist: segmentLevelsSchema,
        soll: segmentLevelsSchema,
        reason: reasonSchema,
      }),
    )
    .max(200),
});

const decidedTypeSchema = segmentLevelsSchema.extend({ typeName: z.string() });

export const decisionEntrySchema = z.object({
  scope: z.enum(['total', 'bu_mg']),
  businessUnit: namedSchema.nullable(),
  materialGroup: namedSchema.nullable(),
  ist: decidedTypeSchema,
  soll: decidedTypeSchema,
  reason: z.string(),
});

export const decisionVersionSchema = z.object({
  version: z.number().int().positive(),
  decidedAt: z.iso.datetime({ offset: true }),
  decidedBy: z.object({ userId: z.string(), name: z.string() }),
  modelVersion: z.number().int().positive(),
  entries: z.array(decisionEntrySchema),
});

export const decisionHistorySchema = z.object({
  // Neueste Version zuerst
  versions: z.array(decisionVersionSchema),
  // Nur SRO und Admin dürfen konsolidieren
  canConsolidate: z.boolean(),
});

export type ConsolidateRequest = z.infer<typeof consolidateRequestSchema>;
export type DecisionVersion = z.infer<typeof decisionVersionSchema>;
export type DecisionHistory = z.infer<typeof decisionHistorySchema>;

export const segmentationStatuses = ['provisional', 'consolidated'] as const;

export const segmentationGroupSchema = z.object({
  businessUnit: namedSchema,
  materialGroup: namedSchema.nullable(),
  ist: ratingOutcomeSchema.nullable(),
  soll: ratingOutcomeSchema.nullable(),
  count: z.number().int(),
  status: z.enum(segmentationStatuses),
});

export const segmentationRowSchema = z.object({
  assignmentId: z.uuid(),
  businessUnit: namedSchema,
  materialGroup: namedSchema.nullable(),
  function: z.enum(userFunctions),
  values: z.array(ratingValueSchema),
  // Größte Abweichung eines Ist-Werts vom Mittelwert des Kriteriums; danach sortiert die Heatmap.
  deviation: z.number(),
});

export const segmentationCriterionStatSchema = z.object({
  criterionKey: z.string(),
  mean: z.number(),
  min: z.number(),
  max: z.number(),
});

export const segmentationSchema = z.object({
  segmentation: z
    .object({
      roundId: z.uuid(),
      roundName: z.string(),
      status: z.enum(segmentationStatuses),
      model: ratingDetailSchema.shape.model,
      overall: z.object({
        ist: ratingOutcomeSchema.nullable(),
        soll: ratingOutcomeSchema.nullable(),
        count: z.number().int(),
      }),
      // Letzte Konsolidierung (SEG-06); null, solange nichts festgelegt ist
      decision: decisionVersionSchema.nullable(),
      groups: z.array(segmentationGroupSchema),
      rows: z.array(segmentationRowSchema),
      stats: z.array(segmentationCriterionStatSchema),
    })
    .nullable(),
});

export type SegmentationGroup = z.infer<typeof segmentationGroupSchema>;
export type SegmentationRow = z.infer<typeof segmentationRowSchema>;
export type Segmentation = z.infer<typeof segmentationSchema>;

// ——— BZ-01 (K2-e.1): Bewertung vorausfüllen, Skala nach E-K2-19

/** E-K2-19: ein Wert 1 bis 5 je Kriterium; gespeichert 0 bis 100 in Schritten von 25 */
export const ratingScaleMin = 1;
export const ratingScaleMax = 5;
/** 0 → 1, 25 → 2 … 100 → 5; Zwischenwerte älterer Runden runden auf die nächste Stufe */
export const scaleOf = (points: number) => Math.min(5, Math.max(1, Math.round(points / 25) + 1));
export const pointsOf = (value: number) => (value - 1) * 25;
/** Bei 1 oder 5 verlangt die Runde eine Begründung (T2-I17) */
export const needsRationale = (value: number) => value === 1 || value === 5;

const scaleValueSchema = z.number().int().min(ratingScaleMin).max(ratingScaleMax);
const draftSourceSchema = z.object({ key: z.string().min(1), label: z.string().min(1) });

/** Inhalt eines Entwurfs „Bewertung vorausfüllen“ (ai_draft rating_prefill, object rating_assignment) */
export const ratingPrefillContentSchema = z.object({
  assignmentId: z.uuid(),
  criteria: z
    .array(
      z.object({
        key: z.string().min(1).max(60),
        value: scaleValueSchema,
        reason: z.string().trim().max(1000).nullable(),
        sources: z.array(draftSourceSchema),
      }),
    )
    .min(1)
    .max(12),
});
export type RatingPrefillContent = z.infer<typeof ratingPrefillContentSchema>;

/** Karte in Kurz prüfen (Vorlage K2-Bewertung) */
export const reviewRatingSchema = z.object({
  round: z.object({ id: z.uuid(), name: z.string(), dueDate: z.iso.date() }),
  /** Offene Bewertungen der Person in der Runde, diese mitgezählt */
  openCount: z.number().int().min(0),
  supplier: z.object({
    name: z.string(),
    groups: z.array(z.string()),
    country: z.string().nullable(),
    spend: z.object({ amountCents: z.number().int(), currency: z.string() }).nullable(),
  }),
  criteria: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      question: z.string(),
      value: scaleValueSchema,
      reason: z.string().nullable(),
      sources: z.array(z.string()),
    }),
  ),
  /** Deine Bewertungen in der Runde, mit Tag der Abgabe und den Kriterien, die du geändert hast */
  mine: z.array(
    z.object({
      supplier: z.string(),
      state: z.enum(['done', 'draft', 'open']),
      current: z.boolean(),
      submittedOn: z.iso.date().nullable(),
      changed: z.array(z.string()),
    }),
  ),
  /** Warum nicht leer? Vorausgefüllte Bewertungen der Person in dieser Runde, wie viele unverändert */
  prefilled: z.object({ total: z.number().int().min(0), unchanged: z.number().int().min(0) }),
});
export type ReviewRating = z.infer<typeof reviewRatingSchema>;
