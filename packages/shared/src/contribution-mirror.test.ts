import { describe, expect, it } from 'vitest';
import { contributionMirror } from './meeting-brief.js';

// BE-01 (K3-c.1): Der Spiegel zählt je Seite, was vorliegt, von allem, was nicht automatisch kommt.
// Seed Hollmann wie in der Vorlage Termin-Briefing: ihr 2 von 3, Rheintal 2 von 4.
describe('contributionMirror', () => {
  it('zählt automatisch nicht mit und je Seite getrennt', () => {
    const items = [
      { side: 'buyer', status: 'automatisch' },
      { side: 'buyer', status: 'automatisch' },
      { side: 'supplier', status: 'liegt_vor' },
      { side: 'buyer', status: 'liegt_vor' },
      { side: 'supplier', status: 'offen' },
      { side: 'buyer', status: 'liegt_vor' },
      { side: 'supplier', status: 'angefragt' },
      { side: 'buyer', status: 'offen' },
      { side: 'supplier', status: 'liegt_vor' },
    ] as const;
    expect(contributionMirror([...items])).toEqual({
      buyer: { done: 2, total: 3 },
      supplier: { done: 2, total: 4 },
    });
  });

  it('ohne Beiträge null von null', () => {
    expect(contributionMirror([])).toEqual({
      buyer: { done: 0, total: 0 },
      supplier: { done: 0, total: 0 },
    });
  });
});
