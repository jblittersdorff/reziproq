import { describe, expect, it } from 'vitest';
import { agreedTerms, dealStatus, dueOf } from './deal-state.js';

// DL-01 (K5-c): Stand aus der jüngsten Fassung (E-K5-14) und Frist der Zusagen aus einem Deal (K5-c.3)

const term = (text: string) => ({ side: 'supplier' as const, text, from: null });

describe('Stand eines Deals', () => {
  it('folgt der jüngsten Fassung; mit offener zweiter Person wartet er', () => {
    const at = (kind: Parameters<typeof dealStatus>[0][number]['kind'], secondPending = false) => ({
      kind,
      secondPending,
    });
    expect(dealStatus([])).toBe('vorgeschlagen');
    expect(dealStatus([at('vorschlag'), at('annahme_mit_bedingung')])).toBe('beantwortet');
    expect(dealStatus([at('vorschlag'), at('annahme')])).toBe('gilt');
    expect(dealStatus([at('vorschlag'), at('gegenvorschlag'), at('bestaetigung', true)])).toBe(
      'wartet_auf_zweite_person',
    );
    expect(dealStatus([at('vorschlag'), at('ablehnung')])).toBe('abgelehnt');
  });

  it('vereinbart sind die Bedingungen der angenommenen Fassung, vorher nichts', () => {
    const proposal = { kind: 'vorschlag' as const, terms: [term('Preis −1,5 %')] };
    const condition = {
      kind: 'annahme_mit_bedingung' as const,
      terms: [term('Prognose 3 Monate')],
    };
    expect(agreedTerms([proposal, condition])).toEqual([]);
    expect(agreedTerms([proposal, condition, { kind: 'bestaetigung', terms: [] }])).toEqual(
      condition.terms,
    );
  });
});

describe('Frist einer Zusage aus dem Deal (K5-c.3)', () => {
  it('nimmt ein Datum aus „ab“, sonst den Monatsersten, sonst 14 Tage nach heute', () => {
    expect(dueOf('ab 01.04.2027', '2026-12-11')).toBe('2027-04-01');
    expect(dueOf('ab Januar 2027', '2026-12-11')).toBe('2027-01-01');
    expect(dueOf('from March 2027', '2026-12-11')).toBe('2027-03-01');
    expect(dueOf(null, '2026-12-11')).toBe('2026-12-25');
    expect(dueOf('sofort', '2026-12-30')).toBe('2027-01-13');
    // Ein unmögliches Datum zählt nicht
    expect(dueOf('ab 31.02.2027', '2026-12-11')).toBe('2026-12-25');
  });
});
