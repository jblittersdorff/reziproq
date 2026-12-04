import { describe, expect, it } from 'vitest';
import { termChanges } from './deal-changes.js';

// DL-01 Vorlage L5-Bestaetigen-Mobil (K5-d.5): „3 statt 6 Monate verbindlich, dafür Laminatbedarf
// für 6 Monate als Vorschau; sonst wie euer Vorschlag“

const supplier = (text: string, from: string | null = 'ab 01.04.2027') => ({
  side: 'supplier' as const,
  text,
  from,
});
const buyer = (text: string) => ({ side: 'buyer' as const, text, from: null });

describe('Was eine Antwort ändert', () => {
  it('erkennt geänderte, neue und gleiche Bedingungen', () => {
    const changes = termChanges(
      [
        supplier('Preis −1,5 % auf alle Teile'),
        supplier('Lieferzeit 6 statt 8 Wochen'),
        buyer('Prognose 12 Monate, davon 6 verbindlich'),
      ],
      [
        supplier('Preis −1,5 % auf alle Teile'),
        supplier('Lieferzeit 6 statt 8 Wochen'),
        buyer('Prognose 12 Monate, davon 3 verbindlich'),
        buyer('Laminatbedarf 6 Monate als Vorschau'),
      ],
    );
    expect(changes.changed).toEqual([
      {
        from: buyer('Prognose 12 Monate, davon 6 verbindlich'),
        to: buyer('Prognose 12 Monate, davon 3 verbindlich'),
        binding: { from: 6, to: 3 },
      },
    ]);
    expect(changes.added.map((term) => term.text)).toEqual(['Laminatbedarf 6 Monate als Vorschau']);
    expect(changes.unchanged.map((term) => term.text)).toEqual([
      'Preis −1,5 % auf alle Teile',
      'Lieferzeit 6 statt 8 Wochen',
    ]);
    expect(changes.removed).toEqual([]);
  });

  it('ein anderer Nachlass ist geändert, eine fehlende Bedingung gestrichen', () => {
    const changes = termChanges(
      [supplier('Preis −1,5 % auf alle Teile'), supplier('Lieferzeit 6 statt 8 Wochen')],
      [supplier('Preis −1,8 % auf alle Teile')],
    );
    expect(changes.changed.map((change) => [change.from.text, change.to.text])).toEqual([
      ['Preis −1,5 % auf alle Teile', 'Preis −1,8 % auf alle Teile'],
    ]);
    expect(changes.changed[0]?.binding).toBeNull();
    expect(changes.removed.map((term) => term.text)).toEqual(['Lieferzeit 6 statt 8 Wochen']);
  });
});
