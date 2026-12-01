import { describe, expect, it } from 'vitest';
import {
  type BookingFact,
  fiscalPosition,
  monthStart,
  periodRange,
  planDeviation,
  totalsOf,
} from './value-figures.js';

// WK-01 (K4-b.2): Zeiträume im Geschäftsjahr und gesichert nach Bestätigung (E-K4-9), ohne Datenbank.
describe('Zeiträume und Summen der Ergebnisse', () => {
  it('Geschäftsjahr ab April: Quartal und Jahr um einen Tag im Februar', () => {
    const calendar = { today: '2027-02-10', startMonth: 4 };
    expect(fiscalPosition(calendar.today, calendar.startMonth)).toEqual({
      fiscalYear: 2026,
      quarter: 4,
    });
    expect(periodRange('jahr', calendar)).toEqual({ from: '2026-04-01', to: '2027-04-01' });
    expect(periodRange('quartal', calendar)).toEqual({ from: '2027-01-01', to: '2027-04-01' });
    expect(periodRange('seit-start', calendar)).toEqual({ from: null, to: '2027-04-01' });
    expect(monthStart(2026, 11, 3)).toBe('2027-02-01');
  });

  it('gesichert zählt am Tag der Bestätigung, nicht im Monat der Wirkung (E-K4-9)', () => {
    const booking = (month: string, confirmedOn: string | null, cents: number): BookingFact => ({
      id: `b-${month}`,
      relationshipId: 'r',
      initiativeId: 'i',
      valueType: 'ebit',
      state: confirmedOn ? 'bestaetigt' : 'in_pruefung',
      month,
      cents,
      closedAt: null,
      confirmedOn,
    });
    const bookings = [
      // Wirkung im Dezember 2025, bestätigt im Januar 2026: zählt in 2026
      booking('2025-12-01', '2026-01-20', 100),
      // Wirkung im Dezember 2026, bestätigt erst 2027: zählt nicht in 2026
      booking('2026-12-01', '2027-01-20', 50),
      booking('2026-09-01', null, 30),
    ];
    const [ebit] = totalsOf(bookings, { from: '2026-01-01', to: '2027-01-01' }, 600);
    expect(ebit).toEqual({
      valueType: 'ebit',
      securedCents: 100,
      inReviewCents: 30,
      initiatives: 1,
      targetCents: 600,
    });
  });

  it('gegen Plan in ganzen Prozent; ohne Plan null', () => {
    const values = [
      { initiativeId: 'i', month: '2026-07-01', kind: 'plan' as const, cents: 1000 },
      { initiativeId: 'i', month: '2026-07-01', kind: 'actual' as const, cents: 1080 },
    ];
    expect(planDeviation(values, 'i', ['2026-07-01'])).toBe(8);
    expect(planDeviation(values, 'i', ['2026-08-01'])).toBeNull();
  });
});
