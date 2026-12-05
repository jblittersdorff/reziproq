import { describe, expect, it } from 'vitest';
import {
  type AssumptionRule,
  assumptionStateOf,
  certaintyAfter,
  certaintyCap,
  goalWatchOf,
  type HypothesisEffect,
  hypothesisStateOf,
  type PipelineHypothesis,
  pipelineOf,
  plannedValue,
  raiseProposalOf,
} from './hypotheses.js';

// WT-01 (K8-a): Regeln für Annahmen, Sicherheit, Stand, Zielwächter und Pipeline mit den Zahlen der
// Demo (Strategie Leiterplatten V3, Mo 18.01.2027).

const termin: AssumptionRule = {
  source: 'termin',
  label: 'Termin',
  subject: 'Erstmuster',
  op: '<=',
};
const ppm: AssumptionRule = {
  source: 'kennzahl',
  label: 'Wareneingang',
  subject: 'ppm_vorserie',
  op: '<=',
  value: 30,
};

describe('Annahmen (E-K8-9)', () => {
  it('A1: Erstmuster bis 31.03., verschoben auf 31.05. → verletzt schon am 18.01.', () => {
    expect(
      assumptionStateOf(
        termin,
        '2027-03-31',
        { kind: 'termin', on: '2027-05-31', held: false, title: 'Erstmusterprüfung', from: 'Mail' },
        '2027-01-18',
      ),
    ).toEqual({ state: 'verletzt', reason: 'verschoben' });
    expect(
      assumptionStateOf(
        termin,
        '2027-03-31',
        { kind: 'termin', on: '2027-03-25', held: false, title: 'Erstmusterprüfung' },
        '2027-01-18',
      ).state,
    ).toBe('offen');
  });

  it('ohne Beleg offen bis zur Frist, danach verletzt', () => {
    const rule: AssumptionRule = {
      source: 'lieferantenplan',
      label: 'Lieferantenplan',
      op: 'vorhanden',
    };
    expect(assumptionStateOf(rule, '2027-06-30', null, '2027-01-18').state).toBe('offen');
    expect(assumptionStateOf(rule, '2027-06-30', null, '2027-07-01').state).toBe('verletzt');
  });

  it('A3: Vorserie 24 ppm aus 2 Lieferungen bei höchstens 30 → im Plan; 31 → verletzt', () => {
    expect(
      assumptionStateOf(
        ppm,
        '2027-06-30',
        { kind: 'kennzahl', value: 24, count: 2, on: '2027-01-12' },
        '2027-01-18',
      ).state,
    ).toBe('im_plan');
    expect(
      assumptionStateOf(
        ppm,
        '2027-06-30',
        { kind: 'kennzahl', value: 31, count: 3, on: '2027-01-12' },
        '2027-01-18',
      ).state,
    ).toBe('verletzt');
  });

  it('Zusage gehalten → im Plan, überfällig → verletzt; Initiative ab R3 → im Plan', () => {
    const zusage: AssumptionRule = {
      source: 'zusage',
      label: 'JBP',
      subject: 'Kapazitätsplan',
      op: 'vorhanden',
    };
    expect(
      assumptionStateOf(
        zusage,
        '2027-02-28',
        { kind: 'zusage', status: 'gehalten', title: 'x', on: '2026-12-22' },
        '2027-01-18',
      ).state,
    ).toBe('im_plan');
    expect(
      assumptionStateOf(
        zusage,
        '2027-02-28',
        { kind: 'zusage', status: 'ueberfaellig', title: 'x', on: null },
        '2027-01-18',
      ).state,
    ).toBe('verletzt');
    const initiative: AssumptionRule = {
      source: 'initiative',
      label: 'Wert-Engine',
      op: '>=',
      value: 3,
    };
    expect(
      assumptionStateOf(initiative, '2027-03-31', { kind: 'initiative', level: 3 }, '2027-01-18')
        .state,
    ).toBe('im_plan');
    expect(
      assumptionStateOf(initiative, '2027-03-31', { kind: 'initiative', level: 2 }, '2027-04-01')
        .state,
    ).toBe('verletzt');
  });
});

describe('Sicherheit (WT-01 Regel, T8-WT1)', () => {
  const since = '2026-12-09';
  it('eine verletzte Annahme senkt auf niedrig', () => {
    const cap = certaintyCap(
      [
        { state: 'verletzt', dueOn: '2027-03-31', since },
        { state: 'offen', dueOn: '2027-06-30', since },
        { state: 'im_plan', dueOn: '2027-06-30', since },
      ],
      '2027-01-18',
    );
    expect(cap).toBe('niedrig');
    expect(certaintyAfter('mittel', cap)).toBe('niedrig');
  });

  it('zwei offene nach der halben Frist → höchstens mittel; vorher keine Grenze', () => {
    const open = [
      { state: 'offen' as const, dueOn: '2027-02-28', since },
      { state: 'offen' as const, dueOn: '2027-02-28', since },
    ];
    expect(certaintyCap(open, '2027-01-10')).toBe(null);
    expect(certaintyCap(open, '2027-01-25')).toBe('mittel');
    expect(certaintyAfter('hoch', 'mittel')).toBe('mittel');
  });

  it('nie höher ohne Bestätigung: der Lauf hebt nicht an, er schlägt nur vor', () => {
    expect(certaintyAfter('niedrig', null)).toBe('niedrig');
    expect(certaintyAfter('niedrig', 'mittel')).toBe('niedrig');
    const inPlan = [{ state: 'im_plan' as const, dueOn: '2027-03-31', since }];
    expect(raiseProposalOf('mittel', inPlan, true)).toBe('hoch');
    expect(raiseProposalOf('mittel', inPlan, false)).toBe(null);
    expect(raiseProposalOf('hoch', inPlan, true)).toBe(null);
    expect(
      raiseProposalOf('niedrig', [...inPlan, { state: 'offen', dueOn: '2027-06-30', since }], true),
    ).toBe(null);
  });
});

describe('Stand der Hypothesen (Demo 18.01.2027)', () => {
  it('H1 bis H6 wie in der Vorlage', () => {
    expect(hypothesisStateOf({ certainty: 'mittel', states: ['im_plan', 'im_plan'] })).toBe(
      'im_plan',
    );
    expect(
      hypothesisStateOf({ certainty: 'niedrig', states: ['verletzt', 'offen', 'im_plan'] }),
    ).toBe('gefaehrdet');
    expect(hypothesisStateOf({ certainty: 'mittel', states: ['offen'] })).toBe('im_plan');
    expect(hypothesisStateOf({ certainty: 'hoch', states: ['im_plan'] })).toBe('bestaetigt');
    expect(hypothesisStateOf({ certainty: 'niedrig', states: ['offen'] })).toBe('offen');
    expect(hypothesisStateOf({ certainty: 'hoch', states: ['im_plan'], rejected: true })).toBe(
      'verworfen',
    );
  });
});

describe('Zielwächter (E-K8-11)', () => {
  const base = { startOn: '2026-12-09', targetOn: '2027-12-31', today: '2027-01-18' };
  it('gefährdet, wenn eine verknüpfte Hypothese gefährdet ist', () => {
    expect(
      goalWatchOf({
        ...base,
        start: 82,
        target: 90,
        actual: 82,
        linked: [{ state: 'gefaehrdet', acting: true }],
      }).state,
    ).toBe('gefaehrdet');
  });
  it('offen, wenn kein Hebel greift; im Plan, wenn das Ist vor dem Pfad liegt', () => {
    expect(
      goalWatchOf({
        ...base,
        start: 9,
        target: 7,
        actual: 9,
        linked: [{ state: 'im_plan', acting: false }],
      }).state,
    ).toBe('offen');
    expect(goalWatchOf({ ...base, start: 42, target: 30, actual: 38, linked: [] }).state).toBe(
      'im_plan',
    );
    expect(goalWatchOf({ ...base, start: 71, target: 80, actual: 74, linked: [] }).state).toBe(
      'im_plan',
    );
  });
  it('gefährdet, wenn das Ist mehr als 10 % des Abstands hinter dem Pfad liegt; ohne Daten offen', () => {
    const late = { ...base, today: '2027-07-01' };
    expect(plannedValue({ ...late, start: 88, target: 95 })).toBeGreaterThan(91);
    expect(goalWatchOf({ ...late, start: 88, target: 95, actual: 89, linked: [] }).state).toBe(
      'gefaehrdet',
    );
    expect(goalWatchOf({ ...base, start: 88, target: 95, actual: null, linked: [] }).reason).toBe(
      'keine_daten',
    );
  });
  it('„im Jahr“ beginnt am 1. Januar bei 0: 0,8 % am 18.01. liegt vor dem Pfad zu 3,5 %', () => {
    expect(plannedValue({ ...base, start: 3, target: 3.5, accumulates: true })).toBeLessThan(0.2);
    expect(
      goalWatchOf({ ...base, start: 3, target: 3.5, accumulates: true, actual: 0.8, linked: [] })
        .state,
    ).toBe('im_plan');
  });
});

describe('Wert-Pipeline (E-K8-10, T8-03)', () => {
  const ebit = (low: number, high: number): HypothesisEffect => ({
    kind: 'ebit',
    lowCents: low * 100_000,
    highCents: high * 100_000,
  });
  const demo: PipelineHypothesis[] = [
    { certainty: 'mittel', maturity: 2, state: 'im_plan', effects: [ebit(27, 63)] },
    {
      certainty: 'niedrig',
      maturity: 2,
      state: 'gefaehrdet',
      effects: [
        { kind: 'versorgung', text: '1,9 Mio. € Bedarf 2028' },
        { kind: 'einzelquelle', text: 'sinkt von 31 auf 12 %', from: 31, to: 12 },
      ],
    },
    {
      certainty: 'mittel',
      maturity: 2,
      state: 'im_plan',
      effects: [{ kind: 'versorgung', text: 'Kapazität 2028' }],
    },
    { certainty: 'mittel', maturity: 2, state: 'im_plan', effects: [ebit(72, 108)] },
    { certainty: 'hoch', maturity: 3, state: 'bestaetigt', effects: [ebit(60, 90)] },
    { certainty: 'niedrig', maturity: 2, state: 'offen', effects: [ebit(20, 30)] },
    {
      certainty: 'hoch',
      maturity: 3,
      state: 'im_plan',
      effects: [{ kind: 'ebit', lowCents: 4_662_000, highCents: 4_662_000 }],
    },
  ];

  it('Potenzial nur aus Sicherheit hoch und mittel, beschlossen ab R3; nur EBIT, keine Versorgung', () => {
    const rows = pipelineOf(demo);
    expect(rows.map((row) => row.valueType)).toEqual(['ebit']);
    expect(rows[0]?.potential).toEqual({ lowCents: 20_562_000, highCents: 30_762_000 });
    expect(rows[0]?.decided).toEqual({ lowCents: 10_662_000, highCents: 13_662_000 });
    expect(rows[0]?.implemented).toEqual({ lowCents: 0, highCents: 0 });
    expect(rows[0]?.secured).toEqual({ lowCents: 0, highCents: 0 });
    expect(JSON.stringify(rows)).not.toMatch(/versorgung|einzelquelle/);
  });

  it('Wertarten bleiben getrennt; verworfene zählen nie', () => {
    const rows = pipelineOf([
      {
        certainty: 'hoch',
        maturity: 3,
        state: 'im_plan',
        effects: [ebit(100, 100), { kind: 'cash', lowCents: 500, highCents: 900 }],
      },
      { certainty: 'hoch', maturity: 3, state: 'verworfen', effects: [ebit(50, 50)] },
    ]);
    expect(rows.map((row) => [row.valueType, row.potential.lowCents])).toEqual([
      ['ebit', 10_000_000],
      ['cash', 500],
    ]);
  });

  it('T8-WT2: gleiche Daten ergeben denselben Stand', () => {
    const run = () => ({
      pipeline: pipelineOf(demo),
      a1: assumptionStateOf(
        termin,
        '2027-03-31',
        { kind: 'termin', on: '2027-05-31', held: false, title: 'x' },
        '2027-01-18',
      ),
      goal: goalWatchOf({
        startOn: '2026-12-09',
        targetOn: '2027-12-31',
        today: '2027-01-18',
        start: 2,
        target: 3,
        actual: 2,
        linked: [],
      }),
    });
    expect(run()).toEqual(run());
  });
});
