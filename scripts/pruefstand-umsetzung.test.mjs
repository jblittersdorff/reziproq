import { describe, expect, it } from 'vitest';
import { keyOf, parsePlan, progress } from './pruefstand-umsetzung.mjs';

// E-K0-41: Die Seite „Umsetzung“ rechnet den Stand aus Plan und Commits; gebaut wird in der
// Reihenfolge der Tabelle.

const plan = parsePlan(`| Paket | Inhalt |
|---|---|
| **K4-f** | Wertbericht | WB-01 |
| **K5-a** | Räume und Rechte | LP-01 |
| **K5-b** | Lieferantenseite | LP-01 |
| **K5-c** | Deal | DL-01 |

- K5-b: Umfang am 04.12.2026. Schritte:
  - K5-b.1 Daten der Akte
  - K5-b.2 Seite der Akte
  - K5-b.3 Kunden und Heute
- K5-a fertig am 04.12.2026
`);

describe('Stand der Umsetzung', () => {
  it('das Paket des jüngsten Commits läuft, alles davor ist fertig', () => {
    const state = progress(plan, ['K5-b.2 Seite der Akte', 'K5-b.1 Daten', 'K5-a.3 Kontext']);
    expect(state).toMatchObject({ done: 2, total: 4, current: { key: 'K5-b' } });
    expect(state.steps.map((step) => [step.key, step.state])).toEqual([
      ['K5-b.1', 'fertig'],
      ['K5-b.2', 'fertig'],
      ['K5-b.3', 'in Arbeit'],
    ]);
    expect(state.next.map((entry) => entry.key)).toEqual(['K5-c']);
  });

  it('Teilschritte zählen für ihren Schritt; Commits ohne Kennung zählen nicht', () => {
    expect(keyOf('K5-b.3a Kunden')).toEqual({ pkg: 'K5-b', step: 'K5-b.3a' });
    expect(keyOf('Prüfstand schneller')).toBeNull();
    const state = progress(plan, ['Doku', 'K5-b.3a Kunden', 'K5-b.2 Seite', 'K5-b.1 Daten']);
    expect(state.steps.at(-1)).toMatchObject({ key: 'K5-b.3', state: 'fertig' });
  });
});
