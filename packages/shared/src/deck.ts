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
  /** Punkt der Agenda (K3-e.2: die Folie auf dem Bildschirm bestimmt den Punkt im Termin) */
  agendaItemId: z.uuid().nullable().default(null),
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

/** DK-01 Schritt 3 (K3-d.4): Treffer der Prüfung vor dem Teilen */
export const deckHitKinds = ['euro', 'ziel', 'notiz', 'mandat'] as const;
export const deckHitSchema = z.object({
  key: z.string(),
  position: z.number().int(),
  slideTitle: z.string(),
  kind: z.enum(deckHitKinds),
  /** Fundstelle: die Zeile, der Titel oder die Quelle mit dem Treffer */
  text: z.string(),
});
export type DeckHit = z.infer<typeof deckHitSchema>;

export const deckCheckSchema = z.object({
  hits: z.array(deckHitSchema),
  /** beim Teilen bewusst freigegeben */
  released: z.array(z.string()),
  gaps: z.array(z.object({ position: z.number().int(), title: z.string() })),
  /** Folien mit Quelle von allen mit Inhalt */
  sourced: z.number().int(),
  contentSlides: z.number().int(),
});
export type DeckCheck = z.infer<typeof deckCheckSchema>;

export const deckSharePreviewSchema = z.object({
  token: z.uuid(),
  version: z.number().int(),
  slides: z.number().int(),
  check: deckCheckSchema,
});
export type DeckSharePreview = z.infer<typeof deckSharePreviewSchema>;

/** Teilen mit dem Token eines Menschen; Treffer, die bleiben, gibt er bewusst frei (bindend) */
export const shareDeckSchema = z
  .object({ token: z.uuid(), released: z.array(z.string().max(200)).max(50) })
  .strict();
export type ShareDeck = z.infer<typeof shareDeckSchema>;

/** Treffer entfernen: die Zeile oder Aussage verschwindet aus der Folie */
export const removeDeckHitsSchema = z
  .object({ keys: z.array(z.string().max(200)).min(1).max(50) })
  .strict();
export type RemoveDeckHits = z.infer<typeof removeDeckHitsSchema>;

/** Was der Lieferant sieht (E-K3-25): die geteilte Fassung ohne Sprechernotizen */
export const supplierDeckViewSchema = z.object({
  deck: z
    .object({
      version: z.number().int(),
      sharedAt: z.iso.datetime({ offset: true }),
      slides: z.array(slideViewSchema),
    })
    .nullable(),
});
export type SupplierDeckView = z.infer<typeof supplierDeckViewSchema>;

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
      /** K3-d.4: geteilt am, von wem; danach ist jede Änderung eine neue Fassung */
      sharedAt: z.iso.datetime({ offset: true }).nullable().default(null),
      sharedBy: z.string().nullable().default(null),
      slides: z.array(slideViewSchema),
      /** Prüfung vor dem Teilen: beim Entwurf jetzt, beim Geteilten der Stand beim Teilen */
      check: deckCheckSchema.nullable().default(null),
    })
    .nullable(),
});
export type DeckView = z.infer<typeof deckViewSchema>;
