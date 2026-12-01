import { describe, expect, it } from 'vitest';
import { meetingPhase } from './meetings.js';

// TE-01 (K3-a, E-K3-9): Die Phase eines Termins kommt aus der Uhr des Mandanten. Vorbereiten bis
// zum Beginn, Im Termin bis 15 Minuten nach dem Ende, danach Danach.
const termin = { startsAt: '2026-12-03T09:00:00.000+01:00', durationMinutes: 120 };
const at = (time: string) => new Date(`2026-12-03T${time}:00.000+01:00`);

describe('meetingPhase', () => {
  it('vor dem Beginn: Vorbereiten', () => {
    expect(meetingPhase(termin, new Date('2026-11-23T07:30:00.000+01:00'))).toBe('vorbereiten');
    expect(meetingPhase(termin, at('08:59'))).toBe('vorbereiten');
  });

  it('ab dem Beginn bis 15 Minuten nach dem Ende: Im Termin', () => {
    expect(meetingPhase(termin, at('09:00'))).toBe('im_termin');
    expect(meetingPhase(termin, at('11:00'))).toBe('im_termin');
    expect(meetingPhase(termin, at('11:14'))).toBe('im_termin');
  });

  it('danach: Danach', () => {
    expect(meetingPhase(termin, at('11:15'))).toBe('danach');
    expect(meetingPhase(termin, new Date('2026-12-10T09:00:00.000+01:00'))).toBe('danach');
  });

  it('ein abgeschlossener Termin ist immer Danach, auch vor dem Ende', () => {
    expect(meetingPhase({ ...termin, status: 'closed' }, at('10:00'))).toBe('danach');
  });

  it('K3-e.3 (E-K3-32): nach „Termin beendet“ ist sofort Danach, vorher noch Im Termin', () => {
    const ended = { ...termin, heldUntil: at('09:40').toISOString() };
    expect(meetingPhase(ended, at('09:39'))).toBe('im_termin');
    expect(meetingPhase(ended, at('09:40'))).toBe('danach');
    expect(meetingPhase({ ...termin, heldUntil: null }, at('09:40'))).toBe('im_termin');
  });

  it('nimmt Datum oder Zeichenkette', () => {
    expect(meetingPhase({ ...termin, startsAt: new Date(termin.startsAt) }, at('09:30'))).toBe(
      'im_termin',
    );
  });
});
