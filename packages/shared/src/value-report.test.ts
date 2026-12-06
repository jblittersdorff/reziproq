import { describe, expect, it } from 'vitest';
import { sentenceBacked } from './sentence.js';
import {
  draftDayOf,
  reportDueOn,
  reportMonthLabel,
  reportPeriodOn,
  type ValueReportFigures,
  valueReportBody,
} from './value-report.js';

// WB-01 (K4-f.1, E-K4-31, E-K4-33): Berichtsmonat, Frist und Inhalt aus den Zahlen der Engine. Jede
// Zahl eines Satzes steht in den Fakten (G-6, T4-WB1); Wertarten stehen nie in einer Summe.

const hollmann: ValueReportFigures = {
  period: '2026-10-01',
  fiscalYear: 2026,
  currency: 'EUR',
  securedEbitCents: 41_200_000,
  reviewEbitCents: 2_399_000,
  costAvoidanceCents: 8_500_000,
  cashCents: 12_000_000,
  targetCents: 60_000_000,
  previous: { period: '2026-09-01', sentOn: '2026-10-05', securedEbitCents: 30_300_000 },
  review: {
    initiativeTitle: 'Preis Leiterplatten',
    relationshipName: 'Rheintal Elektronik',
    cents: 2_399_000,
  },
  potentials: [
    {
      title: 'Prognose gegen Preis und Lieferzeit',
      relationshipName: 'Rheintal Elektronik',
      lowCents: 6_300_000,
      highCents: 6_300_000,
    },
  ],
  friction: {
    name: 'Rheintal Elektronik',
    rushOrders: 23,
    lowCents: 7_000_000,
    highCents: 10_000_000,
    replacedBy: 'Prognose gegen Preis und Lieferzeit',
  },
  supplierEstimate: { lowCents: 12_000_000, highCents: 18_000_000 },
  strategy: { groupName: 'Leiterplatten', lowCents: 21_040_000, highCents: 30_960_000 },
};

describe('WB-01 Wertbericht', () => {
  it('Berichtsmonat: ab dem ersten Montag der Vormonat, davor der Monat davor (E-K4-31)', () => {
    expect(reportPeriodOn('2026-11-23')).toBe('2026-10-01');
    expect(reportPeriodOn('2026-11-02')).toBe('2026-10-01');
    expect(reportPeriodOn('2026-11-01')).toBe('2026-09-01');
    expect(reportPeriodOn('2026-12-03')).toBe('2026-10-01');
    expect(reportPeriodOn('2026-12-21')).toBe('2026-11-01');
    expect(reportPeriodOn('2027-01-04')).toBe('2026-12-01');
    expect(draftDayOf('2026-10-01')).toBe('2026-11-02');
    expect(draftDayOf('2026-11-01')).toBe('2026-12-07');
    expect(draftDayOf('2026-08-01')).toBe('2026-09-07');
    // E-K0-34: Oktober hat die Frist Mo 30.11.
    expect(reportDueOn('2026-10-01')).toBe('2026-11-30');
    expect(reportMonthLabel('2026-10-01')).toBe('Oktober 2026');
  });

  it('Hollmann am 23.11.: Kernaussage und fünf Punkte nach Vorlage, jede Zahl in den Fakten (T4-WB1, T4-10)', () => {
    const { body, facts } = valueReportBody(hollmann);
    expect(body.statement).toBe(
      '69 % des Jahresziels gesichert. Bis zum Jahresende fehlen 188 T€; 24 T€ sind in Prüfung.',
    );
    expect(body.points.map((point) => [point.title, point.text])).toEqual([
      [
        'Gesichert',
        '412 T€ EBIT, 109 T€ mehr als im Bericht September; 24 T€ in Prüfung · Kostenvermeidung 85 T€ · Cash 120 T€ einmalig, getrennt',
      ],
      [
        'Neu seit dem Bericht September',
        'Wertfinder: Prognose gegen Preis und Lieferzeit bei Rheintal Elektronik, 63 T€ EBIT im Jahr',
      ],
      [
        'Reibung',
        '23 Eilabrufe kosten Rheintal Elektronik geschätzt 70 bis 100 T€; „Prognose gegen Preis und Lieferzeit“ ersetzt sie',
      ],
      ['Entscheidung nötig', 'Strategie Leiterplatten freigeben, 210 bis 310 T€ EBIT hängen daran'],
      ['Gegenseitigkeit', 'Lieferanten haben 2026 geschätzt 120 bis 180 T€ von euch bekommen'],
    ]);
    for (const text of [body.statement, ...body.points.map((point) => point.text)]) {
      expect(sentenceBacked(text, facts), text).toBe(true);
    }
    // Wertarten nie in einer Summe: 412 + 85 + 120 = 617 steht nirgends
    expect(JSON.stringify(body)).not.toContain('617');
  });

  it('nach dem Vorspulen: 436 T€, 73 %; ohne Daten fehlt ein Punkt, ohne Ziel keine Quote', () => {
    const { body } = valueReportBody({
      ...hollmann,
      period: '2026-11-01',
      securedEbitCents: 43_599_000,
      reviewEbitCents: 0,
      review: null,
      potentials: [],
      supplierEstimate: null,
      strategy: null,
    });
    expect(body.statement).toBe(
      '73 % des Jahresziels gesichert. Bis zum Jahresende fehlen 164 T€.',
    );
    expect(body.points.map((point) => point.key)).toEqual(['gesichert', 'reibung']);
    expect(valueReportBody({ ...hollmann, targetCents: null }).body.statement).toBe(
      '412 T€ EBIT gesichert, 24 T€ in Prüfung.',
    );
    // Ohne offene Strategie ist die größte Mappe „Wirkung freigeben“ die Entscheidung
    expect(
      valueReportBody({ ...hollmann, strategy: null }).body.points.find(
        (point) => point.key === 'entscheidung',
      )?.text,
    ).toBe(
      'Wirkung „Preis Leiterplatten“ bei Rheintal Elektronik freigeben, 24 T€ EBIT warten darauf',
    );
  });
});
