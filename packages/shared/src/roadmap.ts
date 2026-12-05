import { z } from 'zod';

// WZ-01 (K8-b.3, E-K8-13): Roadmap-Anfrage an einen strategischen Lieferanten. Reziproq bereitet den
// Text vor (`roadmap.request`, Vorbereiten), ein Mensch gibt ihn mit Token frei, dann geht der Link
// hinaus. Der Text nennt nie Anteile, Hypothesen oder Soll-Kosten (T8-16).

export const roadmapStatuses = ['entwurf', 'angefragt', 'beantwortet', 'abgelaufen'] as const;
export type RoadmapStatus = (typeof roadmapStatuses)[number];

export const roadmapFieldSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]{1,40}$/),
  label: z.string().trim().min(1).max(80),
  unit: z.string().trim().max(20).nullable(),
});
export type RoadmapField = z.infer<typeof roadmapFieldSchema>;

/** Wörter, die eine Anfrage an den Lieferanten nie enthält (T8-16, WZ-01) */
export const roadmapForbidden = [
  'anteil',
  'hypothese',
  'soll-kosten',
  'sollkosten',
  'soll kosten',
  'annahme',
  'szenario',
];

/** Prüft den freizugebenden Text: leer, wenn er nichts Internes nennt */
export function roadmapLeaks(text: string): string[] {
  const lower = text.toLowerCase();
  return roadmapForbidden.filter((word) => lower.includes(word));
}

export const roadmapRequestSchema = z.object({
  id: z.uuid(),
  relationshipId: z.uuid(),
  supplier: z.string(),
  groupName: z.string(),
  title: z.string(),
  question: z.string(),
  fields: z.array(roadmapFieldSchema),
  status: z.enum(roadmapStatuses),
  dueOn: z.iso.date(),
  personName: z.string().nullable(),
  personEmail: z.string().nullable(),
  answer: z.record(z.string(), z.string()).nullable(),
  answeredAt: z.iso.datetime().nullable(),
  requestedAt: z.iso.datetime().nullable(),
});
export type RoadmapRequest = z.infer<typeof roadmapRequestSchema>;

/** Teil 2 der Strategie: Roadmaps strategischer Lieferanten und wer noch angefragt werden kann */
export const roadmapListSchema = z.object({
  requests: z.array(roadmapRequestSchema),
  /** Strategische Lieferanten der Warengruppe ohne offene oder beantwortete Anfrage */
  candidates: z.array(
    z.object({ relationshipId: z.uuid(), supplier: z.string(), contact: z.string().nullable() }),
  ),
  canRequest: z.boolean(),
});
export type RoadmapList = z.infer<typeof roadmapListSchema>;

export const roadmapPrepareSchema = z.object({ relationshipId: z.uuid() }).strict();

/** Freigeben mit Token: der Text, wie er hinausgeht */
export const roadmapReleaseSchema = z
  .object({
    token: z.string().min(1),
    question: z.string().trim().min(10).max(1000),
    fields: z.array(roadmapFieldSchema).min(1).max(8),
    dueOn: z.iso.date(),
  })
  .strict();
export type RoadmapRelease = z.infer<typeof roadmapReleaseSchema>;

/** Antwort per Link: je Feld ein Text */
export const roadmapAnswerSchema = z
  .object({ answer: z.record(z.string().regex(/^[a-z0-9_]{1,40}$/), z.string().trim().max(1000)) })
  .strict();
export type RoadmapAnswer = z.infer<typeof roadmapAnswerSchema>;

/** Was der Link der Person zeigt: nur der freigegebene Text */
export const roadmapLinkViewSchema = z.object({
  title: z.string(),
  buyer: z.string(),
  question: z.string(),
  fields: z.array(roadmapFieldSchema),
  dueOn: z.iso.date(),
  status: z.enum(roadmapStatuses),
  answer: z.record(z.string(), z.string()).nullable(),
});
export type RoadmapLinkView = z.infer<typeof roadmapLinkViewSchema>;
