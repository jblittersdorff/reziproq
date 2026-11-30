import { z } from 'zod';
import { localizedTextSchema } from './playbook.js';

// AK-01 (K2-f.3, E-K2-43 bis E-K2-46, T2-I27): Änderungen an den Spielregeln teilen. Speichert der
// SRO eine neue Fassung, legt Reziproq den Entwurf „Änderungen teilen“ in Kurz prüfen an; Übernehmen
// gibt die Fassung intern frei. Geteilt wird im Blatt Spielregeln mit Token (E-K2-44).

/** Eine Änderung gegenüber der geteilten Fassung (oder der vorigen, wenn nie geteilt wurde) */
export const ruleChangeSchema = z.object({
  change: z.enum(['added', 'removed', 'changed']),
  // wie ruleSetItemKinds (rule-sets.ts), ohne Kreis-Import
  kind: z.enum(['right', 'obligation', 'format']),
  title: localizedTextSchema(200),
  /** Bei „changed“: was sich ändert, z. B. Takt vorher und nachher (Schlüssel aus den Katalogen) */
  cadence: z
    .object({ before: z.string().nullable(), after: z.string().nullable() })
    .nullable(),
  description: z.boolean(),
});
export type RuleChange = z.infer<typeof ruleChangeSchema>;

export const rulesShareContentSchema = z.object({
  ruleSetId: z.uuid(),
  version: z.number().int().positive(),
  /** Fassung, die der Lieferant gerade sieht; null vor dem ersten Teilen */
  sharedVersion: z.number().int().positive().nullable(),
  changes: z.array(ruleChangeSchema),
});
export type RulesShareContent = z.infer<typeof rulesShareContentSchema>;

/** Stand des Teilens im Blatt (E-K2-44) */
export const ruleSetShareStateSchema = z.object({
  /** Freigegeben (übernommen) und noch nicht geteilt: „So sieht <Lieferant> es“ */
  ready: z.boolean(),
  /** Entwurf „Änderungen teilen“ der Person in Kurz prüfen */
  review: z.string().nullable(),
  /** Entwurf ohne offenen Entwurf in Kurz prüfen (z. B. verworfen): zur Prüfung geben */
  canRequestReview: z.boolean(),
  /** SRO oder Admin und bereit */
  canShare: z.boolean(),
  /** Was sich gegenüber der geteilten Fassung ändert */
  changes: z.array(ruleChangeSchema),
  /** Typ und Beschreibung, wie der Lieferant sie sehen wird */
  typeName: z.string(),
  typeDescription: z.string(),
});
export type RuleSetShareState = z.infer<typeof ruleSetShareStateSchema>;

/** E-K2-46: Kommentare des Lieferanten zu den Spielregeln als Vorschläge */
export const ruleSetProposalCommentSchema = z.object({
  id: z.uuid(),
  authorName: z.string(),
  body: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  version: z.number().int().positive(),
});
export type RuleSetProposalComment = z.infer<typeof ruleSetProposalCommentSchema>;

export const ruleSetShareTokenSchema = z.object({ share: z.uuid() });
export type RuleSetShareToken = z.infer<typeof ruleSetShareTokenSchema>;
export const shareRuleSetSchema = z.object({ token: z.uuid() }).strict();
export type ShareRuleSet = z.infer<typeof shareRuleSetSchema>;
export const ruleSetReviewSchema = z.object({ draftId: z.uuid() });
