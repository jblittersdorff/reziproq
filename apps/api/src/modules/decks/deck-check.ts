import { and, eq, schema, type TenantTransaction } from '@reziproq/db';
import type { DeckCheck, DeckHit } from '@reziproq/shared';

// DK-01 Schritt 3 (K3-d.4, T3-09): Prüfung vor dem Teilen im Code. Geprüft wird, was das Gegenüber
// sehen würde (Titel, Aussage, Zeilen, Seiten aus Uploads, Quellen), nie die Sprechernotiz. Treffer:
// - euro: Euro-Werte (Spend, Wert, Schätzungen für das Gegenüber),
// - ziel: Ziele des Termins (meeting_goal),
// - notiz: Quellen aus privaten Objekten (Notizen, Wertpotenziale, Hinweise, Mandat),
// - mandat: Ziele und Grenzen des bestätigten Mandats.
// Inhalte, die vom Lieferanten selbst stammen (seine Uploads und Antworten), sind nicht privat für
// den Käufer und werden nicht geprüft. Jeder Treffer muss vor dem Teilen entfernt oder bewusst
// freigegeben sein (bindend, mit Token).

const euro = /(\d[\d.,]*\s*(?:Mio\.?|Mrd\.?|Tsd\.?|T)?\s*€|€\s*\d|\bEUR\b)/u;
const privateSources = new Set(['note', 'meeting_note', 'value_opportunity', 'mandate', 'hint']);

type SlideRow = typeof schema.slide.$inferSelect;

const normalize = (text: string) => text.toLocaleLowerCase('de').replace(/\s+/g, ' ').trim();

/** Prüft die Folien einer Fassung; Lücken und Quellen für „Geprüft vor dem Teilen“ */
export async function checkSlides(
  tx: TenantTransaction,
  input: { meetingId: string; relationshipId: string; slides: SlideRow[]; released?: string[] },
): Promise<DeckCheck> {
  const goals = (
    await tx
      .select({ title: schema.meetingGoal.title })
      .from(schema.meetingGoal)
      .where(eq(schema.meetingGoal.meetingId, input.meetingId))
  )
    .map((row) => normalize(row.title))
    .filter((title) => title.length >= 8);
  const mandates = await tx
    .select({ goals: schema.mandate.goals, limits: schema.mandate.limits })
    .from(schema.mandate)
    .where(
      and(
        eq(schema.mandate.relationshipId, input.relationshipId),
        eq(schema.mandate.status, 'confirmed'),
      ),
    );
  const mandateTexts = mandates
    .flatMap((row) => [
      ...(row.goals as { text?: string }[]),
      ...(row.limits as { text?: string }[]),
    ])
    .map((entry) => normalize((entry.text ?? '').split(' · ')[0] ?? ''))
    .filter((text) => text.length >= 8);

  const hits: DeckHit[] = [];
  const add = (
    slide: SlideRow,
    kind: DeckHit['kind'],
    field: string,
    index: number,
    text: string,
  ) =>
    hits.push({
      key: `${slide.id}:${field}:${index}:${kind}`,
      position: slide.position,
      slideTitle: slide.title,
      kind,
      text: text.slice(0, 200),
    });
  for (const slide of input.slides) {
    // Vom Lieferanten selbst: seine Uploads und Antworten
    if (slide.side === 'supplier' && (slide.kind === 'upload' || slide.kind === 'answer')) continue;
    const texts: [string, number, string][] = [
      ['title', 0, slide.title],
      ...(slide.claim ? ([['claim', 0, slide.claim]] as [string, number, string][]) : []),
      ...slide.lines.map((line, index) => ['line', index, line] as [string, number, string]),
      ...slide.uploadPages.map(
        (page, index) =>
          ['page', index, `${page.title ?? ''} ${page.text}`] as [string, number, string],
      ),
    ];
    for (const [field, index, text] of texts) {
      if (slide.kind === 'title' && field === 'title') continue;
      if (euro.test(text)) add(slide, 'euro', field, index, text);
      const lower = normalize(text);
      if (goals.some((goal) => lower.includes(goal))) add(slide, 'ziel', field, index, text);
      if (mandateTexts.some((entry) => lower.includes(entry)))
        add(slide, 'mandat', field, index, text);
    }
    slide.sources.forEach((source, index) => {
      if (privateSources.has(source.objectType)) add(slide, 'notiz', 'source', index, source.title);
    });
  }
  // „Jede Zahl mit Quelle“ (Vorlage J-Deck): Folien mit Zahlen, Diagramm oder Upload
  const digits = /\d/;
  const content = input.slides.filter(
    (slide) =>
      slide.kind !== 'title' &&
      slide.kind !== 'agenda' &&
      !slide.gap &&
      (slide.kind === 'upload' ||
        slide.chart !== null ||
        digits.test(slide.claim ?? '') ||
        slide.lines.some((line) => digits.test(line))),
  );
  return {
    hits,
    released: input.released ?? [],
    gaps: input.slides
      .filter((slide) => slide.gap)
      .map((slide) => ({ position: slide.position, title: slide.title })),
    sourced: content.filter((slide) => slide.sources.length > 0).length,
    contentSlides: content.length,
  };
}

/** Entfernt die Fundstelle eines Treffers aus der Folie (Zeile, Aussage, Seite oder Quelle) */
export function withoutHit(slide: SlideRow, field: string, index: number): Partial<SlideRow> {
  if (field === 'claim') return { claim: null };
  if (field === 'line') return { lines: slide.lines.filter((_, at) => at !== index) };
  if (field === 'page') return { uploadPages: slide.uploadPages.filter((_, at) => at !== index) };
  if (field === 'source') return { sources: slide.sources.filter((_, at) => at !== index) };
  return {};
}
