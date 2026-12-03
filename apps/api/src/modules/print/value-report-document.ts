import { currentTime } from '@reziproq/db';
import { reportMonthLabel, type ValueReportPage } from '@reziproq/shared';
import { printDocument } from './print-document.js';
import {
  cover,
  footer,
  type PrintLocale,
  paragraph,
  printDate,
  printDateTime,
  privateSection,
  section,
} from './print-parts.js';

// WB-01 (K4-f.2): Wertbericht als PDF, Entwurf oder gesendete Fassung, mit genau dem Text der Seite.
// Kernaussage und Punkte stehen auf Deutsch, wie Reziproq sie aus der Engine schreibt; die
// Beschriftung folgt der Sprache der Oberfläche. Intern, nie an Lieferanten.

const copy = {
  de: {
    eyebrow: (draft: boolean) => (draft ? 'Wertbericht · Entwurf von Reziproq' : 'Wertbericht'),
    title: (period: string) => `Wertbericht ${reportMonthLabel(period)}`,
    sent: (day: string, by: string | null, to: string | null) =>
      `gesendet am ${day}${by ? ` von ${by}` : ''}${to ? ` an ${to}` : ''}`,
    due: (day: string, to: string | null) => `Frist ${day}${to ? ` · für ${to}` : ''}`,
    statement: 'Kernaussage',
    note: 'Werte verschiedener Art stehen nie in einer Summe. Schätzungen sind als solche markiert.',
    internal: 'Intern',
    chip: 'privat',
    internalText:
      'Der Bericht geht nur an eure Seite. Für Lieferanten gibt es keinen Wertbericht mit Zahlen.',
    stamp: (at: string) => `Erstellt mit Reziproq am ${at}`,
  },
  en: {
    eyebrow: (draft: boolean) => (draft ? 'Value report · draft by Reziproq' : 'Value report'),
    title: (period: string) => `Value report ${period.slice(0, 7)}`,
    sent: (day: string, by: string | null, to: string | null) =>
      `sent on ${day}${by ? ` by ${by}` : ''}${to ? ` to ${to}` : ''}`,
    due: (day: string, to: string | null) => `Due ${day}${to ? ` · for ${to}` : ''}`,
    statement: 'Key message',
    note: 'Values of different kinds are never added up. Estimates are marked as such.',
    internal: 'Internal',
    chip: 'private',
    internalText:
      'The report goes only to your side. Suppliers never get a value report with figures.',
    stamp: (at: string) => `Created with Reziproq on ${at}`,
  },
} as const;

export function valueReportHtml(
  report: ValueReportPage,
  locale: PrintLocale,
  now = currentTime(),
): string {
  const t = copy[locale];
  const draft = report.status === 'entwurf';
  const head = cover(t.eyebrow(draft), t.title(report.period), [
    draft
      ? t.due(printDate(locale, report.dueOn), report.recipient?.name ?? null)
      : t.sent(
          printDate(locale, report.sentAt ?? report.updatedAt),
          report.sentByName,
          report.recipient?.name ?? null,
        ),
  ]);
  const points = report.body.points
    .map((point, index) =>
      section(`${index + 1} · ${point.title}`, paragraph(point.text, ''), point.key),
    )
    .join('');
  return printDocument({
    lang: locale,
    title: t.title(report.period),
    body: [
      head,
      section(t.statement, paragraph(report.body.statement, ''), 'statement'),
      points,
      paragraph(t.note, ''),
      privateSection(t.internal, t.chip, paragraph(t.internalText, '')),
      footer(t.stamp(printDateTime(locale, now.toISOString()))),
    ].join(''),
  });
}
