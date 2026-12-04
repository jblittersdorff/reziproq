import { z } from 'zod';
import type { DealTerm } from './deals.js';

// LA-01 Vorlagen (K5-e.4, E-K5-5, E-K5-23): Der Lieferant verwendet Aufbau und Text eines Vorschlags
// wieder, nie Werte. Speichern ersetzt Zahlen mit Einheit, Daten und Namen des Kunden durch
// Platzhalter und zeigt vorher, was entfernt wird; die Prüfung beim Speichern weist jede Vorlage
// zurück, in der noch Werte, Teilenummern oder Namen von Kunden stehen. Einsetzen füllt nur aus der
// geöffneten Akte (den Namen des Kunden); jeder Vorschlag geht je Akte einzeln (T5-LA2).

const side = z.enum(['buyer', 'supplier']);

export const supplierTemplateSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  terms: z.array(z.object({ side, text: z.string(), from: z.string().nullable() })),
  reason: z.string().nullable(),
  createdByName: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type SupplierTemplate = z.infer<typeof supplierTemplateSchema>;

export const supplierTemplatesSchema = z.object({
  templates: z.array(supplierTemplateSchema),
  canEdit: z.boolean(),
});
export type SupplierTemplates = z.infer<typeof supplierTemplatesSchema>;

export const saveSupplierTemplateSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    terms: z
      .array(
        z.object({
          side,
          text: z.string().trim().min(1).max(200),
          from: z.string().trim().max(60).nullable(),
        }),
      )
      .min(1)
      .max(12),
    reason: z.string().trim().max(2000).nullable(),
  })
  .strict();
export type SaveSupplierTemplate = z.infer<typeof saveSupplierTemplateSchema>;

/** Vorlage vorbereiten: der Vorschlag, wie er im Formular steht */
export const draftSupplierTemplateSchema = z
  .object({
    title: z.string().trim().max(120),
    terms: z.array(
      z.object({
        side,
        text: z.string().max(200),
        from: z.string().max(60).nullable(),
      }),
    ),
    reason: z.string().max(2000).nullable(),
  })
  .strict();
export type DraftSupplierTemplate = z.infer<typeof draftSupplierTemplateSchema>;

/** Vorbereitete Vorlage und was dafür entfernt wurde (der Mensch sieht es vor dem Speichern) */
export const supplierTemplateDraftSchema = z.object({
  template: z.object({
    title: z.string(),
    terms: z.array(z.object({ side, text: z.string(), from: z.string().nullable() })),
    reason: z.string().nullable(),
  }),
  removed: z.array(z.string()),
});
export type SupplierTemplateDraft = z.infer<typeof supplierTemplateDraftSchema>;

/** Platzhalter für Werte; beim Einsetzen bleiben sie zum Ausfüllen stehen */
export const valuePlaceholder = '[Wert]';
export const datePlaceholder = '[Datum]';
/** Platzhalter für den Kunden; beim Einsetzen kommt der Name aus der geöffneten Akte */
export const customerPlaceholder = '[Kunde]';

const unit = String.raw`(?:%|Prozent|Monate?n?|Wochen?|Tage?n?|Jahre?n?|Stück|Stk\.?|T€|Mio\.?\s?€|€|EUR|ppm|kg|t)`;
const numberWithUnit = new RegExp(String.raw`(?:[−–+-]\s?)?\d+(?:[.,]\d+)?\s?${unit}`, 'giu');
const dates =
  /\b\d{1,2}\.\d{1,2}\.(?:\d{2,4})?|\b(?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\bQ[1-4]\s?\d{4}\b/giu;
/** Teilenummern wie „LP-4711“ oder „AB12345“ */
const partNumbers = /\b[A-Z]{1,4}-?\d{3,}\b/gu;
/** Zahlen, die nach dem Entfernen noch stehen (ohne Platzhalter) */
const anyNumber = /\d/u;

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Ersetzt Werte, Daten, Teilenummern und Namen; gibt den Text und das Entfernte zurück */
function strip(text: string, names: string[]): { text: string; removed: string[] } {
  const removed: string[] = [];
  const take = (match: string, placeholder: string) => {
    removed.push(match.trim());
    return placeholder;
  };
  let result = text
    .replace(dates, (match) => take(match, datePlaceholder))
    .replace(numberWithUnit, (match) => take(match, valuePlaceholder))
    .replace(partNumbers, (match) => take(match, valuePlaceholder))
    // Übrige Zahlen ohne Einheit, z. B. „davon 6 verbindlich“
    .replace(/[−–+-]?\b\d+(?:[.,]\d+)?\b/gu, (match) => take(match, valuePlaceholder));
  for (const name of names.filter((entry) => entry.trim().length > 1)) {
    result = result.replace(new RegExp(escapeRegExp(name.trim()), 'giu'), (match) =>
      take(match, customerPlaceholder),
    );
  }
  return { text: result, removed };
}

export interface TemplateDraft {
  title: string;
  terms: DealTerm[];
  reason: string | null;
}

/**
 * Vorlage aus einem Vorschlag: Werte mit Einheit und Teilenummern werden zu [Wert], Daten zu
 * [Datum], Namen von Kunden zu [Kunde]; „ab“ einer Bedingung entfällt ganz. `removed` nennt alles,
 * was entfernt wurde, damit der Mensch es vor dem Speichern sieht.
 */
export function templateFromProposal(
  proposal: TemplateDraft,
  customerNames: string[],
): { template: TemplateDraft; removed: string[] } {
  const removed: string[] = [];
  const clean = (text: string) => {
    const result = strip(text, customerNames);
    removed.push(...result.removed);
    return result.text;
  };
  const title = clean(proposal.title);
  const terms = proposal.terms.map((term) => {
    if (term.from) removed.push(term.from.trim());
    return { side: term.side, text: clean(term.text), from: null };
  });
  const reason = proposal.reason ? clean(proposal.reason) : null;
  return { template: { title, terms, reason }, removed: [...new Set(removed)] };
}

/** Was eine Vorlage noch an Werten oder Namen enthält; leer heißt: darf gespeichert werden */
export function templateProblems(template: TemplateDraft, customerNames: string[]): string[] {
  const texts = [
    template.title,
    template.reason ?? '',
    ...template.terms.flatMap((term) => [term.text, term.from ?? '']),
  ];
  const problems = new Set<string>();
  for (const text of texts) {
    const withoutPlaceholders = text
      .replaceAll(valuePlaceholder, '')
      .replaceAll(datePlaceholder, '')
      .replaceAll(customerPlaceholder, '');
    if (anyNumber.test(withoutPlaceholders)) problems.add('wert');
    if (template.terms.some((term) => term.from)) problems.add('datum');
    for (const name of customerNames.filter((entry) => entry.trim().length > 1)) {
      if (withoutPlaceholders.toLowerCase().includes(name.trim().toLowerCase())) {
        problems.add('kunde');
      }
    }
  }
  return [...problems];
}

/** Vorlage einsetzen: nur der Name des Kunden der geöffneten Akte wird eingesetzt */
export function applyTemplate(template: TemplateDraft, customerName: string): TemplateDraft {
  const fill = (text: string) => text.replaceAll(customerPlaceholder, customerName);
  return {
    title: fill(template.title),
    terms: template.terms.map((term) => ({ ...term, text: fill(term.text) })),
    reason: template.reason ? fill(template.reason) : null,
  };
}
