import { z } from 'zod';

// DK-01 (K3-d.3, E-K3-3, E-K3-24, Vorlage J-Deck): Deck fürs Termin. Reziproq baut es nach der
// Beitragsfrist als Entwurf: Einstieg, Agenda, je Punkt und Seite eine Folie, fehlende Beiträge als
// Lücke, Seiten aus Uploads als Textseiten. Sprechernotizen sind privat.

export const slideKindValues = [
  'title',
  'agenda',
  'point',
  'chart',
  'found',
  'answer',
  'upload',
  'gap',
] as const;
export type SlideKindValue = (typeof slideKindValues)[number];

export const slideChartSchema = z.object({
  type: z.literal('columns'),
  unit: z.string(),
  axisFrom: z.number(),
  target: z.number().nullable(),
  points: z.array(z.object({ label: z.string(), value: z.number() })),
});
export type SlideChartView = z.infer<typeof slideChartSchema>;

export const slideViewSchema = z.object({
  id: z.uuid(),
  position: z.number().int().min(1),
  kind: z.enum(slideKindValues),
  side: z.enum(['buyer', 'supplier']).nullable(),
  agendaPosition: z.number().int().nullable(),
  /** Titel des Agendapunkts („2 · Liefertreue und Qualität“) */
  agendaTitle: z.string().nullable().default(null),
  title: z.string(),
  /** Aussage der Folie (Titel von Reziproq) */
  claim: z.string().nullable(),
  lines: z.array(z.string()),
  sources: z.array(z.object({ title: z.string(), date: z.iso.date().nullable() })),
  chart: slideChartSchema.nullable(),
  gap: z.boolean(),
  gapPerson: z.string().nullable(),
  /** Upload: Datei und ihre Seiten als Text (E-K3-24) */
  upload: z
    .object({
      fileName: z.string(),
      kind: z.enum(['pdf', 'pptx']),
      by: z.string(),
      pages: z.array(
        z.object({
          page: z.number().int(),
          title: z.string().nullable(),
          text: z.string(),
          fontsReplaced: z.array(z.string()),
        }),
      ),
      /** Seiten der Datei mit ausgeblendeten („5 von 6 Folien“) */
      totalPages: z.number().int(),
    })
    .nullable(),
  /** Privat: nur für die eigene Seite */
  speakerNote: z.string().nullable(),
});
export type SlideView = z.infer<typeof slideViewSchema>;

export const deckViewSchema = z.object({
  meeting: z.object({
    id: z.uuid(),
    title: z.string(),
    startsAt: z.iso.datetime({ offset: true }),
    /** Frist der Beiträge; danach baut Reziproq */
    contributionsDue: z.iso.datetime({ offset: true }).nullable(),
    supplier: z.string(),
    relationshipId: z.uuid(),
  }),
  /** Bauen von Hand (Termine bearbeiten) */
  canBuild: z.boolean(),
  deck: z
    .object({
      id: z.uuid(),
      version: z.number().int(),
      status: z.enum(['draft', 'shared']),
      builtAt: z.iso.datetime({ offset: true }),
      /** von Reziproq (Aufgabe „Deck bauen“) oder einer Person */
      builtByReziproq: z.boolean(),
      slideCount: z.number().int(),
      uploadPages: z.number().int(),
      gaps: z.number().int(),
      contributions: z.number().int(),
      slides: z.array(slideViewSchema),
    })
    .nullable(),
});
export type DeckView = z.infer<typeof deckViewSchema>;
