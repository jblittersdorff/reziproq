import { z } from 'zod';
import { type WorkerLevel, workerLevelSchema, workerLevels } from './workers.js';

// MD-01 (K2-g, E-K2-51 bis E-K2-54): Mandat je Beziehung. Ziel, Grenzen und was Reziproq hier selbst
// tut; nur die Käuferseite sieht es. Jede Fassung ist eine Version; es gilt die bestätigte. Bestätigen
// und Ändern binden und laufen nur mit Token (T2-MD1).

/** Art einer Grenze, damit die Prüfung im Code läuft (G-6): Spanne, Höchstwert, nie ohne Lead */
export const mandateLimitKinds = ['range', 'max', 'never_without'] as const;
export type MandateLimitKind = (typeof mandateLimitKinds)[number];

export const mandateStatuses = ['draft', 'confirmed', 'superseded', 'discarded'] as const;
export type MandateStatus = (typeof mandateStatuses)[number];

/** Quelle eines Teils: Lieferantenplan (Version), Spielregeln, Mein Agent */
export const mandateSourceSchema = z.object({
  key: z.string().min(1).max(40),
  // MV-01 (K6-d): eine neue Mandatsversion aus einem Vorschlag nennt die Strategie als Herkunft
  type: z.enum(['supplier_plan', 'rule_set', 'mein_agent', 'strategy']),
  id: z.uuid().nullable(),
  title: z.string().min(1).max(200),
  detail: z.string().max(300).nullable(),
});

export const mandateGoalSchema = z.object({
  key: z.string().min(1).max(40),
  text: z.string().trim().min(1).max(300),
  source: z.string().max(40).nullable(),
});

/**
 * Eine Grenze. Bei range gilt min bis max (Prozent als Zahl, Nachlass negativ, z. B. −3 bis −1,5);
 * bei max höchstens max; bei never_without nur mit dem Lead der Beziehung (Werte leer).
 */
export const mandateLimitSchema = z
  .object({
    key: z.string().min(1).max(40),
    label: z.string().trim().min(1).max(60),
    kind: z.enum(mandateLimitKinds),
    min: z.number().nullable(),
    max: z.number().nullable(),
    unit: z.enum(['percent', 'months', 'years']).nullable(),
    text: z.string().trim().min(1).max(300),
    source: z.string().max(40).nullable(),
  })
  .refine(
    (limit) =>
      limit.kind === 'never_without'
        ? limit.min === null && limit.max === null
        : limit.kind === 'max'
          ? limit.max !== null && limit.unit !== null
          : limit.min !== null &&
            limit.max !== null &&
            limit.min <= limit.max &&
            limit.unit !== null,
    { message: 'grenze_ungueltig' },
  );

/**
 * Aufgaben, deren Stufe ein Mandat für die Beziehung senken kann (E-K2-54). Die Reihenfolge ist die
 * der Seite (Vorlage K2-Mandat).
 */
export const mandateTaskKeys = [
  'inbox',
  'commitment_followup',
  'routine_replies',
  'rating_prefill',
  'feedback',
  'invitation',
] as const;
export type MandateTaskKey = (typeof mandateTaskKeys)[number];

/** Obergrenzen je Aufgabe; fehlt eine, gilt „wie in Mein Agent“ */
export const mandateCapsSchema = z.partialRecord(z.enum(mandateTaskKeys), workerLevelSchema);
export type MandateCaps = z.infer<typeof mandateCapsSchema>;

export const mandateVersionSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
  status: z.enum(mandateStatuses),
  goals: z.array(mandateGoalSchema),
  limits: z.array(mandateLimitSchema),
  caps: mandateCapsSchema,
  sources: z.array(mandateSourceSchema),
  derivedAt: z.iso.datetime({ offset: true }).nullable(),
  createdBy: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  confirmedBy: z.string().nullable(),
  confirmedAt: z.iso.datetime({ offset: true }).nullable(),
});

/** Eine Aufgabe auf der Seite: Stufe aus Mein Agent, Obergrenze im Mandat, was gilt */
export const mandateTaskSchema = z.object({
  key: z.enum(mandateTaskKeys),
  /** Stufe der Person in Mein Agent; null, wenn die Aufgabe aus ist oder es sie noch nicht gibt */
  own: workerLevelSchema.nullable(),
  cap: workerLevelSchema.nullable(),
  effective: workerLevelSchema.nullable(),
  /** Stufen, die das Mandat wählen kann: höchstens die aus Mein Agent (T2-14) */
  choices: z.array(workerLevelSchema),
});

export const mandateViewSchema = z.object({
  relationshipId: z.uuid(),
  supplier: z.string(),
  /** Pflicht für Fokuslieferanten (E-K2-4, E-K0-09) */
  required: z.boolean(),
  /** Lead der Beziehung: Lead der Haupt-Warengruppe (E-K0-07) */
  lead: z.string().nullable(),
  current: mandateVersionSchema.nullable(),
  draft: mandateVersionSchema.nullable(),
  canConfirm: z.boolean(),
  tasks: z.array(mandateTaskSchema),
});

export const mandateTokenRequestSchema = z.object({ versionId: z.uuid() }).strict();
export const mandateTokenSchema = z.object({ confirm: z.uuid() });

/** Bestätigen eines Entwurfs (MD-01 Ablauf 2) */
export const confirmMandateSchema = z.object({ versionId: z.uuid(), token: z.uuid() }).strict();

/** Ändern: eine neue, gleich bestätigte Version auf Basis der geltenden oder des Entwurfs */
export const changeMandateSchema = z
  .object({
    basedOn: z.uuid(),
    goals: z.array(mandateGoalSchema).max(10),
    limits: z.array(mandateLimitSchema).max(20),
    caps: mandateCapsSchema,
    token: z.uuid(),
  })
  .strict();

export type MandateSource = z.infer<typeof mandateSourceSchema>;
export type MandateGoal = z.infer<typeof mandateGoalSchema>;
export type MandateLimit = z.infer<typeof mandateLimitSchema>;
export type MandateVersion = z.infer<typeof mandateVersionSchema>;
export type MandateTask = z.infer<typeof mandateTaskSchema>;
export type MandateView = z.infer<typeof mandateViewSchema>;
export type ConfirmMandate = z.infer<typeof confirmMandateSchema>;
export type ChangeMandate = z.infer<typeof changeMandateSchema>;

/** Rang einer Stufe: Vorschlagen < Vorbereiten < Erledigen */
const rank = (level: WorkerLevel) => workerLevels.indexOf(level);

/** Die niedrigere zweier Stufen; ein Mandat senkt nur (MA-01, T2-14) */
export function lowerLevel(a: WorkerLevel, b: WorkerLevel | null | undefined): WorkerLevel {
  if (!b) return a;
  return rank(b) < rank(a) ? b : a;
}

/** Stufen bis einschließlich der eigenen (Wahl im Mandat) */
export function levelsUpTo(own: WorkerLevel): WorkerLevel[] {
  return workerLevels.filter((level) => rank(level) <= rank(own));
}
