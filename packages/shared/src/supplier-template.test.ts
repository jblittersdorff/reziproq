import { describe, expect, it } from 'vitest';
import { applyTemplate, templateFromProposal, templateProblems } from './supplier-template.js';

// LA-01 Vorlagen (K5-e.4, T5-LA2): Aufbau und Text ja, Werte und Bezüge nie

const proposal = {
  title: 'Prognose gegen Preis für Hollmann',
  terms: [
    { side: 'supplier' as const, text: 'Preis −1,5 % auf alle Teile', from: 'ab 01.04.2027' },
    { side: 'supplier' as const, text: 'Lieferzeit 6 statt 8 Wochen', from: 'ab 01.04.2027' },
    { side: 'buyer' as const, text: 'Prognose 12 Monate, davon 6 verbindlich', from: null },
    { side: 'buyer' as const, text: 'Abruf nur für Teil LP-4711 mit Vorlauf', from: null },
  ],
  reason: 'Eilabrufe von Hollmann Antriebe kosten uns 70 bis 100 T€ im Jahr.',
};
const names = ['Hollmann Antriebe', 'Hollmann', 'Halder Maschinenbau'];

describe('Vorlagen des Lieferanten', () => {
  it('ersetzt Werte, Daten, Teilenummern und Kunden und nennt, was entfernt wurde', () => {
    const { template, removed } = templateFromProposal(proposal, names);
    expect(template).toEqual({
      title: 'Prognose gegen Preis für [Kunde]',
      terms: [
        { side: 'supplier', text: 'Preis [Wert] auf alle Teile', from: null },
        { side: 'supplier', text: 'Lieferzeit [Wert] statt [Wert]', from: null },
        { side: 'buyer', text: 'Prognose [Wert], davon [Wert] verbindlich', from: null },
        { side: 'buyer', text: 'Abruf nur für Teil [Wert] mit Vorlauf', from: null },
      ],
      reason: 'Eilabrufe von [Kunde] kosten uns [Wert] bis [Wert] im Jahr.',
    });
    expect(removed).toEqual(
      expect.arrayContaining([
        'ab 01.04.2027',
        '−1,5 %',
        '8 Wochen',
        'LP-4711',
        'Hollmann Antriebe',
      ]),
    );
    expect(templateProblems(template, names)).toEqual([]);
  });

  it('weist eine Vorlage mit Werten, Datum oder Namen zurück', () => {
    expect(templateProblems({ ...proposal, terms: [] }, names)).toEqual(
      expect.arrayContaining(['wert', 'kunde']),
    );
    expect(
      templateProblems(
        {
          title: 'Ohne Werte',
          terms: [{ side: 'supplier', text: 'Preis [Wert]', from: 'ab April' }],
          reason: null,
        },
        names,
      ),
    ).toEqual(['datum']);
  });

  it('setzt in Akte B nur den Namen aus Akte B ein, die Werte bleiben zum Ausfüllen', () => {
    const { template } = templateFromProposal(proposal, names);
    const applied = applyTemplate(template, 'Halder Maschinenbau');
    expect(applied.title).toBe('Prognose gegen Preis für Halder Maschinenbau');
    expect(applied.reason).toBe(
      'Eilabrufe von Halder Maschinenbau kosten uns [Wert] bis [Wert] im Jahr.',
    );
    expect(JSON.stringify(applied)).not.toContain('Hollmann');
  });
});
