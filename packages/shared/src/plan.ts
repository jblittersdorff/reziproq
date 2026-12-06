import { z } from 'zod';
import { initiativeStatuses } from './initiatives.js';
import { jbpApprovalViewSchema } from './jbp.js';
import { meetingSides } from './meetings.js';
import { kpiSchema } from './scorecard.js';

// GP-01 (K4-e.2b, Vorlage P-Freigabe): Seite des Gemeinsamen Plans einer Beziehung
// (`/beziehungen/<id>/plan`). Was sich ändert (mit Quelle), Initiativen mit Personen beider Seiten,
// Themen ohne Initiative, Freigabe als Schrittfolge, Scorecard im Plan, geltende Version. Werte der
// Initiativen stehen im Wertkonto, nie hier (Rheintal sieht Ziel, Nutzen, Meilensteine, Zusagen).

export const planChangeKinds = ['neu', 'strenger', 'entfaellt'] as const;

/** Änderung einer Version gegenüber der geltenden, mit Quelle (z. B. Entscheidung im Protokoll) */
export const planChangeSchema = z.object({
  kind: z.enum(planChangeKinds),
  title: z.string(),
  detail: z.string().nullable().default(null),
  source: z.object({
    objectType: z.string(),
    objectId: z.string().nullable().default(null),
    label: z.string(),
  }),
});
export type PlanChangeView = z.infer<typeof planChangeSchema>;

export const planPageSchema = z.object({
  relationshipId: z.uuid(),
  supplier: z.string(),
  hasPlan: z.boolean(),
  /** Jahr und Nummer der laufenden Version */
  year: z.number().int().nullable(),
  version: z.number().int(),
  /** Freigabe nach GP-01: Schritt, Sponsor, Token, Rechte (E-K4-27) */
  approval: jbpApprovalViewSchema,
  /** Wer die laufende Version entworfen hat (Reziproq aus dem Protokoll oder eine Person) */
  draft: z
    .object({
      byReziproq: z.boolean(),
      byName: z.string().nullable(),
      at: z.iso.datetime({ offset: true }).nullable(),
      meeting: z
        .object({ id: z.uuid(), title: z.string(), startsAt: z.iso.datetime({ offset: true }) })
        .nullable(),
    })
    .nullable(),
  changes: z.array(planChangeSchema),
  initiatives: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      buyerName: z.string(),
      supplierName: z.string(),
      status: z.enum(initiativeStatuses),
      /** Neu in der laufenden Version (nicht in der geltenden) */
      isNew: z.boolean(),
      startsOn: z.iso.date(),
      endsOn: z.iso.date(),
      /** Nächster offener Meilenstein */
      next: z.object({ title: z.string(), dueOn: z.iso.date() }).nullable(),
    }),
  ),
  /** Themen ohne Initiative: vorgeschlagen (fürs nächste JBP) oder geparkt */
  topics: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      side: z.enum(meetingSides),
      byName: z.string(),
      status: z.enum(['proposed', 'parked']),
      parkReason: z.string().nullable(),
      /** Z-b (Vorlage P-Freigabe): „geparkt seit Version x“; null bei vorgeschlagenen */
      parkedInVersion: z.number().int().nullable(),
    }),
  ),
  scorecard: z.object({ kpis: z.array(kpiSchema) }).nullable(),
  /** Geltende (eingefrorene) Version mit den Freigaben beider Seiten */
  valid: z
    .object({
      version: z.number().int(),
      year: z.number().int().nullable(),
      approvedAt: z.iso.datetime({ offset: true }),
      buyerName: z.string().nullable(),
      buyerAt: z.iso.datetime({ offset: true }).nullable(),
      supplierName: z.string().nullable(),
    })
    .nullable(),
  /** Wer beim Lieferanten freigibt: zuletzt freigegeben hat */
  supplierContact: z.string().nullable(),
  /**
   * Darf Themen, Initiativen und Versionen bearbeiten (jbp.bearbeiten im Team). Bis der Plan selbst
   * bearbeitet, führt die Seite zu den Seiten dafür (E-K4-30).
   */
  canEdit: z.boolean().default(false),
  today: z.iso.date(),
});
export type PlanPage = z.infer<typeof planPageSchema>;
