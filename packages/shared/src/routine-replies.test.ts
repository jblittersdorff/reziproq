import { describe, expect, it } from 'vitest';
import { autonomyCheck, nextLevel } from './autonomy.js';
import { routineReplyOf } from './routine-replies.js';
import { routineRepliesGoldset, runRoutineRepliesGoldset } from './routine-replies-goldset.js';
import { workerByKey } from './workers.js';

// AU-01 (K5-f.1, E-K5-25 bis E-K5-27): Regel des Angebots, Routineantworten und ihr Goldset

const routine = workerByKey('routine_replies');

describe('Routineantworten', () => {
  it('Goldset: 40 von 40 bestanden', () => {
    expect(routineRepliesGoldset).toHaveLength(40);
    expect(runRoutineRepliesGoldset()).toEqual({ total: 40, passed: 40, failed: [] });
  });

  it('Empfang: Gruß mit Vornamen, Anhang genannt, Unterschrift der Person', () => {
    expect(
      routineReplyOf({
        subject: '8D-Bericht Charge 4711',
        body: 'Hallo Jan-Luka,\nanbei der 8D-Bericht.\nKim',
        fromName: 'Kim Kaiser',
        attachments: ['8D-Bericht.pdf'],
        ownName: 'Jan-Luka',
      }),
    ).toEqual({
      kind: 'routine_receipt',
      subject: 'Re: 8D-Bericht Charge 4711',
      body: 'Hallo Kim,\n\ndanke, ist angekommen „8D-Bericht.pdf“. Wir schauen es uns an und melden uns, falls etwas fehlt.\n\nViele Grüße\nJan-Luka',
      meeting: null,
    });
  });

  it('Termin: genau ein Datum mit Uhrzeit; zwei Daten oder eine Frage bleiben beim Menschen', () => {
    const base = { subject: 'Termin', fromName: 'Tom Weber', attachments: [], ownName: 'Jan-Luka' };
    expect(
      routineReplyOf({ ...base, body: 'Der Termin am 15.12. um 10:00 passt uns.' }),
    ).toMatchObject({
      kind: 'routine_meeting',
      meeting: { day: '15.12.', time: '10:00' },
      body: 'Hallo Tom,\n\ndanke, der Termin am 15.12. um 10:00 Uhr passt. Bis dann.\n\nViele Grüße\nJan-Luka',
    });
    expect(routineReplyOf({ ...base, body: 'Termin am 15.12. oder 16.12. passt.' })).toBeNull();
    expect(routineReplyOf({ ...base, body: 'Passt der Termin am 15.12.?' })).toBeNull();
  });
});

describe('Angebot verdienter Autonomie', () => {
  if (!routine) throw new Error('Aufgabe routine_replies fehlt');
  const base = {
    worker: routine,
    current: 'prepare' as const,
    orgCap: null,
    decided: 46,
    unchanged: 45,
    goldset: { total: 40, passed: 40 },
  };

  it('T5-21: ab 40 Fällen und 95 % unverändert, mit bestandenem Goldset; nächste Stufe Erledigen', () => {
    expect(autonomyCheck(base)).toEqual({ ok: true, toLevel: 'do' });
    expect(autonomyCheck({ ...base, decided: 39, unchanged: 39 })).toEqual({
      ok: false,
      blocker: 'zu_wenige_faelle',
    });
    expect(autonomyCheck({ ...base, decided: 46, unchanged: 43 })).toEqual({
      ok: false,
      blocker: 'quote',
    });
  });

  it('T5-AU1: ohne bestandenes Goldset kein Angebot, auch bei 100 %', () => {
    for (const goldset of [null, { total: 40, passed: 39 }, { total: 0, passed: 0 }]) {
      expect(autonomyCheck({ ...base, decided: 50, unchanged: 50, goldset })).toEqual({
        ok: false,
        blocker: 'goldset',
      });
    }
  });

  it('T5-AU2: nie über die Obergrenze der Organisation', () => {
    expect(nextLevel(routine, 'prepare', 'prepare')).toBeNull();
    expect(autonomyCheck({ ...base, orgCap: 'prepare' })).toEqual({
      ok: false,
      blocker: 'keine_hoehere_stufe',
    });
  });

  it('T5-AU3: Aufgaben mit bindenden Werkzeugen bekommen kein Angebot', () => {
    const binding = {
      ...routine,
      tools: [{ key: 'deal.send', binding: true, bindingScope: 'gegenueber' as const }],
    };
    expect(autonomyCheck({ ...base, worker: binding })).toEqual({ ok: false, blocker: 'bindend' });
  });
});
