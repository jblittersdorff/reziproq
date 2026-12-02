import { z } from 'zod';
import { meetingSides } from './meetings.js';

// JBP-01: Vorbereitung des Joint Business Planning. Die Agenda-Punkte tragen ihren Abschnitt, damit
// die Vorbereitung je Punkt zeigt, ob er bereit ist.

export const jbpSections = [
  'buyer_update',
  'supplier_update',
  'topics',
  'initiatives',
  'commitments',
  'scorecard',
] as const;
export type JbpSection = (typeof jbpSections)[number];

export const jbpPreparationSchema = z.object({
  jbp: z
    .object({
      id: z.uuid(),
      version: z.number().int(),
      status: z.enum(['draft', 'in_review', 'approved']),
    })
    .nullable(),
  /** Anlegen: SRO oder Admin beim Käufer, solange es keinen Plan gibt */
  canCreate: z.boolean(),
  /** Termin aus dem Zyklus (ZYK-02), nur beim Käufer */
  suggestedDate: z.iso.date().nullable(),
  meeting: z
    .object({
      id: z.uuid(),
      title: z.string(),
      startsAt: z.iso.datetime({ offset: true }),
      location: z.string().nullable(),
      participants: z.array(z.string()),
    })
    .nullable(),
  agenda: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      side: z.enum(meetingSides),
      section: z.enum(jbpSections).nullable(),
      /** bereit, fehlt, oder null für Punkte ohne Abschnitt */
      ready: z.boolean().nullable(),
    }),
  ),
  /** Live aus ihrem Ort: Spielregeln nur, wenn geteilt (SEG-10); Feedback nur, wenn aufgedeckt (PUL-03) */
  live: z.object({
    rules: z.object({ typeName: z.string(), sharedAt: z.string() }).nullable(),
    /** PUL-03: jüngste aufgedeckte Feedback-Welle mit ihrer größten Lücke */
    feedback: z
      .object({
        waveId: z.uuid(),
        kind: z.enum(['pulse', 'annual']),
        revealedAt: z.string(),
        topGap: z
          .object({
            dimension: z.enum([
              'trust',
              'collaboration',
              'integration',
              'transparency',
              'strategy',
            ]),
            delta: z.number(),
          })
          .nullable(),
      })
      .nullable(),
  }),
  /** WG-20: nur beim Käufer; Warengruppen ohne Strategie im Jahr und offene Widersprüche. Warnt, blockiert nicht. */
  categories: z
    .object({ withoutStrategy: z.array(z.string()), openConflicts: z.number().int() })
    .nullable()
    .optional(),
  updates: z.object({
    buyer: z.object({ text: z.string(), updatedAt: z.string() }).nullable(),
    supplier: z.object({ text: z.string(), updatedAt: z.string() }).nullable(),
  }),
  ownSide: z.enum(meetingSides),
  canEditOwnUpdate: z.boolean(),
  /** Nur beim Käufer: Ist der Lieferantenplan freigegeben? Der Lieferant sieht das nie. */
  buyerHint: z.object({ supplierPlanApproved: z.boolean() }).nullable(),
});
export type JbpPreparation = z.infer<typeof jbpPreparationSchema>;

export const createJbpSchema = z
  .object({
    startsAt: z.iso.datetime({ offset: true }),
    location: z.string().trim().max(300).nullable(),
    locale: z.enum(['de', 'en']).default('de'),
  })
  .strict();
export type CreateJbp = z.infer<typeof createJbpSchema>;

export const saveBusinessUpdateSchema = z.object({ text: z.string().trim().max(10_000) }).strict();
export type SaveBusinessUpdate = z.infer<typeof saveBusinessUpdateSchema>;

// JBP-02: Themen beider Seiten. Der Lieferant sieht nur Titel und teilbare Beschreibung.

export const jbpTopicSchema = z.object({
  id: z.uuid(),
  side: z.enum(meetingSides),
  own: z.boolean(),
  title: z.string(),
  description: z.string(),
  priority: z.number().int(),
  status: z.enum(['proposed', 'merged', 'parked']),
  parkReason: z.string().nullable(),
  /** Nur beim Käufer: aus welchem internen Thema des Lieferantenplans (SPL-06) */
  origin: z.object({ title: z.string() }).nullable(),
});
export type JbpTopic = z.infer<typeof jbpTopicSchema>;

export const jbpTopicsSchema = z.object({
  /** Ohne Gemeinsamen Plan gibt es noch keine Themen */
  hasPlan: z.boolean(),
  ownSide: z.enum(meetingSides),
  buyer: z.array(jbpTopicSchema),
  supplier: z.array(jbpTopicSchema),
  canEditOwn: z.boolean(),
  /** SRO oder Admin beim Käufer: aus dem Lieferantenplan übernehmen */
  canImport: z.boolean(),
});
export type JbpTopics = z.infer<typeof jbpTopicsSchema>;

export const saveJbpTopicSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000),
  })
  .strict();
export type SaveJbpTopic = z.infer<typeof saveJbpTopicSchema>;

export const parkJbpTopicSchema = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
export type ParkJbpTopic = z.infer<typeof parkJbpTopicSchema>;

export const jbpTopicOrderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(100) }).strict();
export type JbpTopicOrder = z.infer<typeof jbpTopicOrderSchema>;

/** Interne Themen des Lieferantenplans, die noch nicht übernommen sind (nur Käufer). */
export const jbpTopicCandidatesSchema = z.object({
  candidates: z.array(z.object({ id: z.uuid(), title: z.string(), reason: z.string() })),
});
export type JbpTopicCandidates = z.infer<typeof jbpTopicCandidatesSchema>;

export const importJbpTopicsSchema = z
  .object({
    items: z
      .array(
        z.object({
          strategicTopicId: z.uuid(),
          /** Die teilbare Beschreibung; die Begründung bleibt intern */
          description: z.string().trim().max(2000),
        }),
      )
      .min(1)
      .max(20),
  })
  .strict();
export type ImportJbpTopics = z.infer<typeof importJbpTopicsSchema>;

// JBP-06: Freigabe und Versionen des Gemeinsamen Plans.

export const jbpPlanStatuses = ['draft', 'in_review', 'approved'] as const;

/** Eingefrorener Inhalt einer freigegebenen Version; Grundlage für den Vergleich. */
export const jbpContentSchema = z.object({
  topics: z.array(z.object({ title: z.string(), side: z.enum(meetingSides), status: z.string() })),
  initiatives: z.array(
    z.object({
      title: z.string(),
      goal: z.string(),
      benefitBuyer: z.string(),
      benefitSupplier: z.string(),
      ownerBuyerName: z.string(),
      ownerSupplierName: z.string(),
      startsOn: z.string(),
      endsOn: z.string(),
    }),
  ),
  commitments: z.array(
    z.object({
      title: z.string(),
      side: z.enum(meetingSides),
      ownerName: z.string(),
      dueOn: z.string(),
    }),
  ),
});
export type JbpContent = z.infer<typeof jbpContentSchema>;

export const jbpDecisionSchema = z.object({
  id: z.uuid(),
  version: z.number().int(),
  side: z.enum(meetingSides),
  userName: z.string(),
  decision: z.enum(['approved', 'returned']),
  comment: z.string().nullable(),
  decidedAt: z.string(),
});
export type JbpDecision = z.infer<typeof jbpDecisionSchema>;

export const jbpApprovalViewSchema = z.object({
  hasPlan: z.boolean(),
  ownSide: z.enum(meetingSides),
  status: z.enum(jbpPlanStatuses),
  version: z.number().int(),
  /** Entscheidungen der laufenden Version, neueste zuerst */
  decisions: z.array(jbpDecisionSchema),
  /** Freigegeben von beiden am …; nur bei status approved */
  approvedAt: z.string().nullable(),
  canSubmit: z.boolean(),
  canDecide: z.boolean(),
  canNewVersion: z.boolean(),
  /**
   * GP-01 (K4-e.2a, E-K4-27): Schritt der Freigabe. Entwurf, beim Sponsor (interne Freigabe), beim
   * Lieferanten, gilt. Ohne Sponsor zählt die Anfrage des SRO als interne Freigabe.
   */
  step: z.enum(['draft', 'sponsor', 'supplier', 'approved']).default('draft'),
  /** Sponsor der Beziehung, der intern freigibt (nur beim Käufer) */
  sponsorName: z.string().nullable().default(null),
  /** Wann der SRO die Version zur Freigabe gegeben hat */
  requestedAt: z.string().nullable().default(null),
  /** Stand der Version; Freigaben gelten nur für diesen Stand */
  token: z.string().default(''),
  canRelease: z.boolean().default(false),
  canReturn: z.boolean().default(false),
});
export type JbpApprovalView = z.infer<typeof jbpApprovalViewSchema>;

/** GP-01 (K4-e.2a): interne Freigabe mit dem Stand, den die Person gesehen hat */
export const releaseJbpSchema = z.object({ token: z.string().min(1) }).strict();
export type ReleaseJbp = z.infer<typeof releaseJbpSchema>;

/** GP-01 (K4-e.2a): interne Rückgabe mit Grund */
export const returnJbpSchema = z.object({ comment: z.string().trim().min(1).max(2000) }).strict();
export type ReturnJbp = z.infer<typeof returnJbpSchema>;

export const decideJbpSchema = z
  .object({
    decision: z.enum(['approved', 'returned']),
    comment: z.string().trim().max(2000).nullable(),
  })
  .strict()
  .refine((value) => value.decision === 'approved' || (value.comment ?? '').length > 0, {
    path: ['comment'],
    message: 'begruendung_fehlt',
  });
export type DecideJbp = z.infer<typeof decideJbpSchema>;

export const jbpVersionsSchema = z.object({
  versions: z.array(
    z.object({ version: z.number().int(), approvedAt: z.string(), content: jbpContentSchema }),
  ),
});
export type JbpVersions = z.infer<typeof jbpVersionsSchema>;
