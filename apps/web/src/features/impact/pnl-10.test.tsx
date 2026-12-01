import { describe, expect, it } from 'vitest';
import { buildInitiativeBridge } from '@/components/charts/bridge';

// PNL-10: Seit K4-b.5 sind Brücke und Portfolio Wertkonto und Ergebnisse (WK-01, E-K4-11). Es bleibt
// das Diagramm der Brücke (Styleguide): je Initiative ein Schritt nach Reifegrad, am Ende die Summe.

describe('PNL-10 Brücke als Diagramm', () => {
  it('je Initiative ein Schritt nach Reifegrad und am Ende die Summe', () => {
    const steps = buildInitiativeBridge(
      [
        { label: 'Preis', amountCents: 68_00, maturity: 3 },
        { label: 'Qualität', amountCents: 10_00, maturity: 5 },
      ],
      'Summe EBIT',
    );
    expect(
      steps.map((step) => [step.label, step.startCents, step.endCents, step.maturity]),
    ).toEqual([
      ['Preis', 0, 68_00, 3],
      ['Qualität', 68_00, 78_00, 5],
      ['Summe EBIT', 0, 78_00, undefined],
    ]);
  });
});
