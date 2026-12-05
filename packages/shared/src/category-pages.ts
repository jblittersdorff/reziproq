import { z } from 'zod';
import { marketSignalItemSchema } from './market-signals.js';
import { categoryLabelSchema } from './material-groups.js';
import { strategyDimensions, strategyRelations, strategyTargetTypes } from './strategy-parts.js';

// ST-01 (K6-f, Vorlagen WG-Uebersicht und WG-Start): Warengruppen und Warengruppe. Stand der
// Strategie als Chip, Wert je Warengruppe gegen ihr Ziel (nur EBIT, E-K0-18), Termine.

const cents = z.number().int();
const isoDate = z.iso.date();

/** Stand der Strategie einer Warengruppe (Chip in der Liste, Kopf der Warengruppe) */
export const categoryStrategyStateSchema = z.object({
  kind: z.enum(['freigabe', 'gilt', 'entwurf', 'keine']),
  year: z.number().int().nullable(),
  version: z.number().int().nullable(),
  releasePlannedOn: isoDate.nullable(),
  reviewOn: isoDate.nullable(),
  /** Offene Vorschläge von Reziproq in der offenen Version */
  openSuggestions: z.number().int(),
  /** Offene Fragen an das Team */
  questions: z.number().int(),
  /** Der Entwurf stammt von Reziproq (niemand hat ihn angelegt) */
  draftByReziproq: z.boolean(),
});
export type CategoryStrategyState = z.infer<typeof categoryStrategyStateSchema>;

/** Was als Nächstes an einer Strategie zu tun ist: vorgeschlagene Hebel prüfen */
export const categoryNextSchema = z.object({
  groupId: z.uuid(),
  groupName: z.string(),
  levers: z.array(z.string()),
  partsDueOn: isoDate.nullable(),
  releasePlannedOn: isoDate.nullable(),
});
export type CategoryNext = z.infer<typeof categoryNextSchema>;

export const categoryDateSchema = z.object({
  date: isoDate,
  /** Freigabe einer Strategie im Gremium oder Review der geltenden */
  kind: z.enum(['freigabe', 'review']),
  groupName: z.string(),
  href: z.string(),
});
export type CategoryDate = z.infer<typeof categoryDateSchema>;

/** Wert je Warengruppe: gesichertes EBIT im Jahr gegen das Ziel */
export const categoryValueSchema = z.object({ securedCents: cents, targetCents: cents });
export type CategoryValue = z.infer<typeof categoryValueSchema>;

/** GET /api/warengruppen-stand: Liste der Warengruppen (Vorlage WG-Uebersicht) */
export const categoryBoardSchema = z.object({
  /** Bezeichnung der Organisation, z. B. „Werkstoffgruppen“ (WG-01) */
  label: categoryLabelSchema,
  /** Anlegen, Import und Bezeichnung in den Einstellungen (Stammdaten) */
  canManage: z.boolean(),
  year: z.number().int(),
  currency: z.string(),
  totals: z.object({
    groups: z.number().int(),
    spendCents: cents,
    securedCents: cents,
    targetCents: cents,
  }),
  groups: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      code: z.string(),
      lead: z.object({ id: z.string(), name: z.string() }).nullable(),
      spendCents: cents,
      suppliers: z.number().int(),
      strategy: categoryStrategyStateSchema,
      value: categoryValueSchema.nullable(),
    }),
  ),
  next: categoryNextSchema.nullable(),
  dates: z.array(categoryDateSchema),
  /** MS-01 (K6-e): Marktsignale der letzten Wochen über alle Warengruppen */
  signals: z.array(marketSignalItemSchema),
});
export type CategoryBoard = z.infer<typeof categoryBoardSchema>;

/** GET /api/warengruppen/:id/ueberblick: eine Warengruppe (Vorlage WG-Start) */
export const categoryOverviewSchema = z.object({
  label: categoryLabelSchema,
  year: z.number().int(),
  currency: z.string(),
  group: z.object({
    id: z.uuid(),
    name: z.string(),
    code: z.string(),
    lead: z.object({ id: z.string(), name: z.string() }).nullable(),
  }),
  spendCents: cents,
  suppliers: z.number().int(),
  strategy: categoryStrategyStateSchema,
  next: categoryNextSchema.nullable(),
  /** Supplier Map der neuesten Version: Anteil Ist und Soll je Lieferant */
  map: z
    .object({
      version: z.number().int(),
      targetYear: z.number().int(),
      rows: z.array(
        z.object({
          name: z.string(),
          code: z.string().nullable(),
          relationshipId: z.uuid().nullable(),
          shareNow: z.number(),
          shareTarget: z.number(),
          targetType: z.enum(strategyTargetTypes).nullable(),
          relation: z.enum(strategyRelations).nullable(),
          mandate: z.enum(['gilt', 'entwurf', 'keins']).nullable(),
        }),
      ),
    })
    .nullable(),
  /** Lieferanten der Warengruppe mit Spend im Jahr */
  supplierRows: z.array(
    z.object({
      relationshipId: z.uuid(),
      name: z.string(),
      spendCents: cents,
      mandate: z.enum(['gilt', 'entwurf', 'keins']),
    }),
  ),
  goals: z.array(
    z.object({
      title: z.string(),
      dimension: z.enum(strategyDimensions).nullable(),
      metric: z.string().nullable(),
      values: z.string(),
      due: isoDate.nullable(),
    }),
  ),
  value: categoryValueSchema.nullable(),
  team: z.array(z.object({ userId: z.string(), name: z.string(), role: z.string() })),
  dates: z.array(categoryDateSchema),
  /** MS-01 (K6-e): neue Marktsignale der Warengruppe */
  signals: z.array(marketSignalItemSchema),
});
export type CategoryOverview = z.infer<typeof categoryOverviewSchema>;
