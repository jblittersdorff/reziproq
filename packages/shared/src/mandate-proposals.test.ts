import { describe, expect, it } from 'vitest';
import {
  applyMandatePoints,
  deriveMandateProposal,
  type MandatePointChange,
} from './mandate-proposals.js';

// MV-01 (K6-d): Vorschlag je Punkt und Anwenden der übernommenen Punkte, Demo Rheintal

const mandate = {
  goals: [
    { key: 'capacity', text: 'Kapazität 2028 sichern', source: 'plan' },
    { key: 'price', text: 'Stückpreis −3 % bis Ende 2027', source: 'plan' },
  ],
  limits: [
    {
      key: 'price',
      label: 'Preis',
      kind: 'range' as const,
      min: -3,
      max: -1.5,
      unit: 'percent' as const,
      text: 'Zielkorridor −1,5 bis −3 %',
      source: 'plan',
    },
    {
      key: 'volume_guarantee',
      label: 'Nie ohne Sara Ost',
      kind: 'never_without' as const,
      min: null,
      max: null,
      unit: null,
      text: 'Volumengarantie über 70 % des Bedarfs',
      source: 'rules',
    },
  ],
};

const changes: MandatePointChange[] = [
  {
    key: 'ziel',
    proposal: 'dazu: Anteil von 38 auf 52 % bis 2028',
    reason: 'Supplier Map der Strategie',
    apply: {
      goals: [{ key: 'share', text: 'Anteil von 38 auf 52 % bis 2028', source: 'strategy' }],
    },
  },
  {
    key: 'rohstoffe',
    proposal: 'Laminat ab Q3/2027 direkt, Kupferklausel mit Schwelle 5 %',
    reason: 'Hebel „Second-Level Buying“',
    apply: {
      limits: [
        {
          key: 'copper_clause',
          label: 'Kupferklausel',
          kind: 'max',
          min: null,
          max: 5,
          unit: 'percent',
          text: 'Kupferklausel nur mit Basis 10/2026, Schwelle 5 %, in beide Richtungen',
          source: 'strategy',
        },
      ],
    },
  },
];

describe('Mandat-Vorschlag', () => {
  it('nennt je Punkt heute, Vorschlag und Status; was nicht geregelt war, ist neu', () => {
    const points = deriveMandateProposal(mandate, changes, [
      { key: 'preis', reason: 'Preisverbesserung kommt aus der Ausschreibung Mehrlagen' },
    ]);
    expect(points.map((point) => [point.key, point.status])).toEqual([
      ['ziel', 'geaendert'],
      ['menge', 'bleibt'],
      ['rohstoffe', 'neu'],
      ['preis', 'bleibt'],
      ['prognose', 'bleibt'],
      ['laufzeit', 'bleibt'],
      ['selbst', 'bleibt'],
    ]);
    expect(points[1]?.today).toBe('Volumengarantie über 70 % des Bedarfs · Nie ohne Sara Ost');
    expect(points[2]?.today).toBeNull();
    expect(points[3]?.reason).toBe('Preisverbesserung kommt aus der Ausschreibung Mehrlagen');
    expect(points[6]?.today).toBe('wie in Mein Agent');
  });

  it('wendet nur übernommene Punkte an; die Stufen bleiben unberührt', () => {
    const points = deriveMandateProposal(mandate, changes, []).map((point) =>
      point.key === 'ziel' ? { ...point, decision: 'uebernommen' as const } : point,
    );
    const next = applyMandatePoints(mandate, points);
    expect(next.goals.map((goal) => goal.key)).toEqual(['capacity', 'price', 'share']);
    // Rohstoffe nicht übernommen: keine Kupferklausel
    expect(next.limits.map((limit) => limit.key)).toEqual(['price', 'volume_guarantee']);
  });
});
