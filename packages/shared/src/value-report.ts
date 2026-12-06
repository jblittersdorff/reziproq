import { z } from 'zod';
import { type SentenceFact, sentenceBacked, sentenceFactSchema } from './sentence.js';
import { roundedThousands } from './strategy-value.js';

// WB-01 (K4-f.1, E-K4-31 bis E-K4-33): Wertbericht für die Geschäftsleitung. Am ersten Montag des
// Monats um 06:00 legt Reziproq den Entwurf für den Vormonat an; bis zum Senden zeigt er den Stand
// der Engine von heute. Gesendet wird eine eingefrorene Fassung. Der Code rechnet und formuliert,
// jede Zahl eines Satzes steht in den Fakten (G-6, T4-WB1); Wertarten stehen nie in einer Summe.

export const valueReportStatuses = ['entwurf', 'gesendet'] as const;
export type ValueReportStatus = (typeof valueReportStatuses)[number];

/** Die fünf Punkte des Berichts in fester Reihenfolge (Vorlage K4-Wertbericht, E-K4-33) */
export const valueReportPointKeys = [
  'gesichert',
  'neu',
  'reibung',
  'entscheidung',
  'gegenseitigkeit',
] as const;
export type ValueReportPointKey = (typeof valueReportPointKeys)[number];

const cents = z.number().int();
const range = z.object({ lowCents: cents, highCents: cents });

/** Zahlen aus der Engine, aus denen der Bericht entsteht; alles in Cent (EBIT, wenn nicht anders) */
export const valueReportFiguresSchema = z.object({
  /** Erster Tag des Berichtsmonats */
  period: z.iso.date(),
  fiscalYear: z.number().int(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  securedEbitCents: cents,
  /** EBIT in Mappen „Wirkung freigeben“, noch nicht bestätigt */
  reviewEbitCents: cents,
  costAvoidanceCents: cents,
  cashCents: cents,
  /** Jahresziel EBIT; null ohne Ziel */
  targetCents: cents.nullable(),
  /** Zuletzt gesendeter Bericht: für die Veränderung */
  previous: z
    .object({ period: z.iso.date(), sentOn: z.iso.date(), securedEbitCents: cents })
    .nullable(),
  /** Größte Mappe in Prüfung: die Entscheidung, die nötig ist, wenn keine Strategie offen ist */
  review: z.object({ initiativeTitle: z.string(), relationshipName: z.string(), cents }).nullable(),
  /**
   * Offene Strategie einer Warengruppe mit dem größten EBIT (Mappe „Strategie freigeben“, K6-c):
   * die Entscheidung, die nötig ist (Vorlage K4-Wertbericht, E-K4-33). Ältere Berichte haben keine.
   */
  strategy: z
    .object({ groupName: z.string(), ...range.shape })
    .nullable()
    .default(null),
  /** Potenziale des Wertfinders seit dem letzten Bericht, größte zuerst */
  potentials: z.array(
    z.object({ title: z.string(), relationshipName: z.string(), ...range.shape }),
  ),
  /** Beziehung mit den meisten Eilabrufen in zwölf Monaten; replacedBy: Potenzial, das sie ersetzt */
  friction: z
    .object({
      name: z.string(),
      rushOrders: z.number().int(),
      ...range.shape,
      replacedBy: z.string().nullable(),
    })
    .nullable(),
  /** Wert für Lieferanten im Geschäftsjahr, geschätzt (E-K4-10) */
  supplierEstimate: range.nullable(),
});
export type ValueReportFigures = z.infer<typeof valueReportFiguresSchema>;

export const valueReportBodySchema = z.object({
  statement: z.string(),
  points: z.array(
    z.object({ key: z.enum(valueReportPointKeys), title: z.string(), text: z.string() }),
  ),
  figures: valueReportFiguresSchema,
});
export type ValueReportBody = z.infer<typeof valueReportBodySchema>;

/** Seite eines Berichts (`GET /api/wert/bericht/<jahr-monat>`) */
export const valueReportPageSchema = z.object({
  period: z.iso.date(),
  status: z.enum(valueReportStatuses),
  draftedAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  dueOn: z.iso.date(),
  body: valueReportBodySchema,
  facts: z.array(sentenceFactSchema),
  /** Empfänger aus den Einstellungen (Entwurf) bzw. beim Senden (Fassung) */
  recipient: z.object({ userId: z.string(), name: z.string() }).nullable(),
  sentAt: z.iso.datetime({ offset: true }).nullable(),
  sentByName: z.string().nullable(),
  /** Senden dürfen Admin und Lead einer Warengruppe (E-K4-32) */
  canSend: z.boolean(),
  /** Wer den Bericht verantwortet (Admins), für alle anderen: „Sara Ost sendet …“ (E-K4-32) */
  senders: z.array(z.string()),
  /** Stand des Entwurfs; Senden gilt nur für genau diesen Stand */
  token: z.string().nullable(),
  /** Frühere Berichte, neueste zuerst */
  earlier: z.array(
    z.object({
      period: z.iso.date(),
      status: z.enum(valueReportStatuses),
      sentAt: z.iso.datetime({ offset: true }).nullable(),
      recipientName: z.string().nullable(),
    }),
  ),
  today: z.iso.date(),
});
export type ValueReportPage = z.infer<typeof valueReportPageSchema>;

/** Einstellungen „Wert“: Empfänger des Wertberichts, eine Person der Organisation (E-K4-32) */
export const valueReportSettingSchema = z.object({
  recipient: z.object({ userId: z.string(), name: z.string() }).nullable(),
  people: z.array(z.object({ userId: z.string(), name: z.string() })),
  /** Ändern dürfen Admins (einstellungen.verwalten), wie beim Empfänger Controlling */
  canEdit: z.boolean(),
});
export type ValueReportSetting = z.infer<typeof valueReportSettingSchema>;

export const setValueReportRecipientSchema = z
  .object({ userId: z.string().min(1).max(200).nullable() })
  .strict();
export type SetValueReportRecipient = z.infer<typeof setValueReportRecipientSchema>;

export const sendValueReportSchema = z.object({ token: z.string().min(1).max(200) });
export type SendValueReport = z.infer<typeof sendValueReportSchema>;

/** `2026-10-01` → `2026-10` (Adresse der Seite) und zurück */
export const reportSlug = (period: string) => period.slice(0, 7);
export const reportPeriodOf = (slug: string) => `${slug}-01`;

const dayMs = 86_400_000;
const iso = (date: Date) => date.toISOString().slice(0, 10);

/** Erster Montag eines Monats (`YYYY-MM-01`) */
export function firstMonday(monthStart: string): string {
  const date = new Date(`${monthStart}T12:00:00Z`);
  const shift = (8 - date.getUTCDay()) % 7;
  return iso(new Date(date.getTime() + shift * dayMs));
}

/**
 * Berichtsmonat an einem Tag: am oder nach dem ersten Montag des Monats der Vormonat, davor der
 * Monat davor (E-K4-31)
 */
export function reportPeriodOn(day: string): string {
  const monthStart = `${day.slice(0, 7)}-01`;
  const back = (start: string, months: number) => {
    const date = new Date(`${start}T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - months);
    return `${iso(date).slice(0, 7)}-01`;
  };
  return day >= firstMonday(monthStart) ? back(monthStart, 1) : back(monthStart, 2);
}

/** Tag, an dem der Entwurf eines Berichtsmonats entsteht: erster Montag des Folgemonats */
export function draftDayOf(period: string): string {
  const date = new Date(`${period}T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return firstMonday(`${iso(date).slice(0, 7)}-01`);
}

/** Frist: vier Wochen nach dem Entwurf (Oktober: Mo 02.11. → Mo 30.11., E-K0-34) */
export const reportDueOn = (period: string) =>
  iso(new Date(new Date(`${draftDayOf(period)}T12:00:00Z`).getTime() + 28 * dayMs));

const monthName = (period: string) =>
  new Intl.DateTimeFormat('de-DE', { month: 'long', timeZone: 'UTC' }).format(
    new Date(`${period}T12:00:00Z`),
  );
/** „Oktober 2026“ */
export const reportMonthLabel = (period: string) => `${monthName(period)} ${period.slice(0, 4)}`;

const thousand = (value: number) => Math.round(value / 100_000);
const number = (value: number) => new Intl.NumberFormat('de-DE').format(value);

/**
 * WB-01 (K4-f.1): Kernaussage, fünf Punkte und Fakten aus den Zahlen der Engine. Ein Punkt ohne Daten
 * fehlt. Jeder Satz wird gegen die Fakten geprüft; ein Satz mit unbelegter Zahl ist ein Fehler im
 * Code (T4-WB1).
 */
export function valueReportBody(figures: ValueReportFigures): {
  body: ValueReportBody;
  facts: SentenceFact[];
} {
  const facts: SentenceFact[] = [];
  const fact = (key: string, value: number | string, label: string, unit?: string) => {
    facts.push({
      key,
      value,
      ...(unit ? { unit } : {}),
      source: { objectType: 'value_report', label },
    });
    return typeof value === 'number' ? number(value) : value;
  };
  const kilo = (key: string, valueCents: number, label: string) =>
    `${fact(key, thousand(valueCents), label, 'T€')} T€`;

  const ebit = kilo('ebit_gesichert', figures.securedEbitCents, 'Wertkonto, bestätigt');
  const review =
    figures.reviewEbitCents > 0
      ? kilo('ebit_in_pruefung', figures.reviewEbitCents, 'Mappen in Prüfung')
      : null;
  let statement: string;
  if (figures.targetCents && figures.targetCents > 0) {
    const percent = fact(
      'anteil_ziel',
      Math.round((figures.securedEbitCents / figures.targetCents) * 100),
      'gesichert gegen Jahresziel',
      '%',
    );
    const gapCents = figures.targetCents - figures.securedEbitCents;
    statement =
      gapCents > 0
        ? `${percent} % des Jahresziels gesichert. Bis zum Jahresende fehlen ${kilo('ebit_luecke', gapCents, 'Jahresziel minus gesichert')}${review ? `; ${review} sind in Prüfung` : ''}.`
        : `Das Jahresziel ist erreicht: ${ebit} EBIT gesichert, ${percent} % des Ziels.`;
  } else {
    statement = `${ebit} EBIT gesichert${review ? `, ${review} in Prüfung` : ''}.`;
  }

  const points: ValueReportBody['points'] = [];
  // 1 · Gesichert: Wertarten nebeneinander, nie in einer Summe; Veränderung seit dem letzten Bericht
  const change = figures.previous
    ? figures.securedEbitCents - figures.previous.securedEbitCents
    : null;
  const since =
    figures.previous && change !== null && change !== 0
      ? `, ${kilo('ebit_veraenderung', Math.abs(change), 'seit dem letzten Bericht')} ${change > 0 ? 'mehr' : 'weniger'} als im Bericht ${monthName(figures.previous.period)}`
      : '';
  points.push({
    key: 'gesichert',
    title: 'Gesichert',
    text: [
      `${ebit} EBIT${since}${review ? `; ${review} in Prüfung` : ''}`,
      `Kostenvermeidung ${kilo('kostenvermeidung', figures.costAvoidanceCents, 'Wertkonto, bestätigt')}`,
      `Cash ${kilo('cash', figures.cashCents, 'Wertkonto, bestätigt')} einmalig, getrennt`,
    ].join(' · '),
  });
  // 2 · Neu seit dem letzten Bericht: Potenziale des Wertfinders
  const [first, ...more] = figures.potentials;
  if (first) {
    const span =
      thousand(first.lowCents) === thousand(first.highCents)
        ? kilo('potenzial', first.highCents, 'Wertfinder')
        : `${fact('potenzial_von', thousand(first.lowCents), 'Wertfinder', 'T€')} bis ${kilo('potenzial_bis', first.highCents, 'Wertfinder')}`;
    points.push({
      key: 'neu',
      title: figures.previous
        ? `Neu seit dem Bericht ${monthName(figures.previous.period)}`
        : 'Neu im Wertfinder',
      text: `Wertfinder: ${first.title} bei ${first.relationshipName}, ${span} EBIT im Jahr${more.length === 1 ? '; dazu ein weiteres' : more.length > 1 ? `; dazu ${fact('potenziale_weitere', more.length, 'Wertfinder')} weitere` : ''}`,
    });
  }
  // 3 · Reibung: was die eigene Seite dem Lieferanten kostet, geschätzt
  if (figures.friction) {
    const { friction } = figures;
    points.push({
      key: 'reibung',
      title: 'Reibung',
      text: `${fact('eilabrufe', friction.rushOrders, 'Reibung, zwölf Monate')} Eilabrufe kosten ${friction.name} geschätzt ${fact('reibung_von', thousand(friction.lowCents), 'Reibung', 'T€')} bis ${kilo('reibung_bis', friction.highCents, 'Reibung')}${friction.replacedBy ? `; „${friction.replacedBy}“ ersetzt sie` : ''}`,
    });
  }
  // 4 · Entscheidung nötig: die offene Strategie (Vorlage, seit Z), sonst die größte Mappe „Wirkung
  // freigeben“ (E-K4-33); Werte der Strategie gerundet wie in ihrer Mappe
  if (figures.strategy) {
    const { strategy } = figures;
    points.push({
      key: 'entscheidung',
      title: 'Entscheidung nötig',
      text: `Strategie ${strategy.groupName} freigeben, ${fact('strategie_von', roundedThousands(strategy.lowCents), `Strategie ${strategy.groupName}`, 'T€')} bis ${fact('strategie_bis', roundedThousands(strategy.highCents), `Strategie ${strategy.groupName}`, 'T€')} T€ EBIT hängen daran`,
    });
  } else if (figures.review) {
    points.push({
      key: 'entscheidung',
      title: 'Entscheidung nötig',
      text: `Wirkung „${figures.review.initiativeTitle}“ bei ${figures.review.relationshipName} freigeben, ${kilo('mappe', figures.review.cents, 'Mappe in Prüfung')} EBIT warten darauf`,
    });
  }
  // 5 · Gegenseitigkeit: Wert für Lieferanten, geschätzt (E-K4-10)
  if (figures.supplierEstimate) {
    points.push({
      key: 'gegenseitigkeit',
      title: 'Gegenseitigkeit',
      text: `Lieferanten haben ${fact('jahr', String(figures.fiscalYear), 'Geschäftsjahr')} geschätzt ${fact('lieferanten_von', thousand(figures.supplierEstimate.lowCents), 'Wert für Lieferanten', 'T€')} bis ${kilo('lieferanten_bis', figures.supplierEstimate.highCents, 'Wert für Lieferanten')} von euch bekommen`,
    });
  }
  for (const text of [statement, ...points.map((point) => point.text)]) {
    if (!sentenceBacked(text, facts)) throw new Error(`Satz ohne belegte Zahl: ${text}`);
  }
  return { body: { statement, points, figures }, facts };
}
