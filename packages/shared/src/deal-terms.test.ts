import { describe, expect, it } from 'vitest';
import { checkDealTerms, dealMandateTerms } from './deal-terms.js';
import type { MandateLimit } from './mandate.js';

// DL-01 Ablauf 2 (K5-d.1): Werte aus den Bedingungen eines Deals und die Prüfung gegen das Mandat

const term = (text: string, side: 'buyer' | 'supplier' = 'buyer') => ({ side, text, from: null });

/** Grenzen wie im Mandat für Rheintal (Seed, Vorlage K2-Mandat) */
const limits: MandateLimit[] = [
  {
    key: 'price',
    label: 'Preis',
    kind: 'range',
    min: -3,
    max: -1.5,
    unit: 'percent',
    text: 'Zielkorridor −1,5 bis −3 %',
    source: 'plan',
  },
  {
    key: 'forecast_share',
    label: 'Prognose',
    kind: 'max',
    min: null,
    max: 12,
    unit: 'months',
    text: 'bis 12 Monate teilen',
    source: 'plan',
  },
  {
    key: 'forecast_binding',
    label: 'Prognose',
    kind: 'max',
    min: null,
    max: 3,
    unit: 'months',
    text: 'verbindlich höchstens 3 Monate',
    source: 'plan',
  },
  {
    key: 'volume_guarantee',
    label: 'Nie ohne Sara Ost',
    kind: 'never_without',
    min: null,
    max: null,
    unit: null,
    text: 'Volumengarantie über 70 % des Bedarfs',
    source: 'rules',
  },
];

describe('Werte aus den Bedingungen eines Deals', () => {
  it('liest Preis, Prognose, verbindliche Monate und Laufzeit aus dem Text', () => {
    expect(
      dealMandateTerms([
        term('Preis −1,5 % auf alle Teile', 'supplier'),
        term('Prognose 12 Monate, rollierend, bis zum 5. Werktag, davon 6 Monate verbindlich'),
        term('Lieferzeit 6 statt 8 Wochen', 'supplier'),
        term('Rahmenvertrag über 5 Jahre'),
      ]).map((entry) => [entry.key, entry.value, entry.unit]),
    ).toEqual([
      ['price', -1.5, 'percent'],
      ['forecast_share', 12, 'months'],
      ['forecast_binding', 6, 'months'],
      ['term', 5, 'years'],
    ]);
    expect(dealMandateTerms([term('Laminatbedarf 6 Monate als Vorschau')])).toEqual([]);
  });

  it('prüft gegen das Mandat: verbindlich 6 statt 3 Monate liegt außerhalb, mit Abstand', () => {
    const proposal = checkDealTerms(limits, [
      term('Preis −1,5 % auf alle Teile', 'supplier'),
      term('Prognose 12 Monate, davon 6 verbindlich'),
    ]);
    expect(proposal.checks.map((check) => [check.key, check.status, check.distance])).toEqual([
      ['price', 'inside', null],
      ['forecast_share', 'inside', null],
      ['forecast_binding', 'outside', 3],
    ]);
    expect(proposal).toMatchObject({ outside: true, demands: [] });
    expect(proposal.untouched.map((entry) => entry.key)).toEqual(['volume_guarantee']);
    const answer = checkDealTerms(limits, [term('Prognose 12 Monate, davon 3 verbindlich')]);
    expect(answer.outside).toBe(false);
  });

  it('eine Volumengarantie verlangt den Lead, auch ohne Zahl', () => {
    const result = checkDealTerms(limits, [term('Volumengarantie 80 % des Bedarfs')]);
    expect(result).toMatchObject({
      outside: true,
      demands: [{ key: 'volume_guarantee', text: 'Volumengarantie über 70 % des Bedarfs' }],
    });
  });
});
