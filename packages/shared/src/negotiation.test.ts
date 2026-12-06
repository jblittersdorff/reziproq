import { describe, expect, it } from 'vitest';
import {
  buyerProposal,
  type NegotiationFrame,
  negotiationStatusOf,
  type RoundEntry,
  roundLeaks,
  roundText,
  type SupplierNegotiation,
  supplierProposal,
  targetPercent,
} from './negotiation.js';

// VG-01 (K8-e.1, E-K8-21): Runden der Demo Saar Circuits (Vorlagen K8-Verhandlung, L8-Angebot):
// heute 22,20 € je dm², Soll 20,00 €, Ziel höchstens 4 % über Soll, Untergrenze −4,5 % ab 1,2 Mio. €.

const frame: NegotiationFrame = {
  targetGapPercent: 4,
  arguments: ['galvanik', 'ausschuss', 'kupferklausel'],
  volumeLimitCents: 120_000_000,
  exclusivity: false,
  maxRounds: 3,
  program: {
    offer: 'ein gemeinsames Programm gegen Ausschuss',
    name: 'Ausschuss-Programm',
    goal: '3 % bis Q4/2027',
  },
};
const saar: SupplierNegotiation = {
  allowed: true,
  floorPercent: -4.5,
  minVolumeCents: 120_000_000,
  note: 'Galvanik, Ausschuss, Material',
};
const today = 2220;
const should = 2000;

/** Runden wie die Agenten sie spielen, bis der Stand nicht mehr „läuft“ */
function play(limit: number) {
  const rounds: RoundEntry[] = [];
  const texts: string[] = [];
  for (let round = 1; round <= limit; round += 1) {
    const ask = buyerProposal(frame, rounds, today, should);
    texts.push(
      roundText({
        side: 'buyer',
        round,
        proposal: ask,
        arguments: frame.arguments,
        program: frame.program,
        previous: null,
        buyerName: 'Hollmann',
      }),
    );
    rounds.push({ round, side: 'buyer', proposal: ask });
    const previous = rounds.filter((entry) => entry.side === 'supplier').at(-1)?.proposal ?? null;
    const answer = supplierProposal(saar, ask);
    texts.push(
      roundText({
        side: 'supplier',
        round,
        proposal: answer,
        arguments: [],
        program: frame.program,
        previous,
        buyerName: 'Hollmann',
      }),
    );
    rounds.push({ round, side: 'supplier', proposal: answer });
    if (negotiationStatusOf(frame, rounds, today, should, false).status !== 'laeuft') break;
  }
  return { rounds, texts };
}

describe('VG-01 Verhandlung der Agenten', () => {
  it('E-K8-21: die Runden der Vorlage, mit Zahlen aus dem Code', () => {
    expect(targetPercent(frame, today, should)).toBe(-6.3);
    const { rounds, texts } = play(3);
    expect(texts).toEqual([
      '−6 % angefragt; Begründung: Galvanik und Ausschuss liegen über Marktniveau, Kupferklausel in beide Richtungen',
      '−4,5 % möglich, wenn Hollmann mindestens 1,2 Mio. € im Jahr zusagt',
      '−5 % bei 1,2 Mio. €, dazu ein gemeinsames Programm gegen Ausschuss',
      '−4,5 % bleibt; Ausschuss-Programm mit Ziel 3 % bis Q4/2027 angenommen',
    ]);
    // Nach Runde 2 ohne Bewegung wartet die Verhandlung auf einen Menschen
    expect(negotiationStatusOf(frame, rounds, today, should, false)).toEqual({
      status: 'pause',
      completed: 2,
    });
  });

  it('T8-08: höchstens 3 Runden; Stoppen beendet sofort; Ziel erreicht beendet', () => {
    const { rounds } = play(2);
    const ask = buyerProposal(frame, rounds, today, should);
    const third: RoundEntry[] = [
      ...rounds,
      { round: 3, side: 'buyer', proposal: ask },
      { round: 3, side: 'supplier', proposal: supplierProposal(saar, ask) },
    ];
    expect(negotiationStatusOf(frame, third, today, should, false).status).toBe('ende');
    expect(negotiationStatusOf(frame, rounds, today, should, true).status).toBe('gestoppt');
    // Untergrenze −7 %: −6 % angenommen, 4,3 % über Soll; das Ziel ist noch nicht erreicht
    const first = buyerProposal(frame, [], today, should);
    const accepted = supplierProposal({ ...saar, floorPercent: -7 }, first);
    const reached: RoundEntry[] = [
      { round: 1, side: 'buyer', proposal: first },
      { round: 1, side: 'supplier', proposal: accepted },
    ];
    expect(accepted.percent).toBe(-6);
    expect(negotiationStatusOf(frame, reached, today, should, false).status).toBe('laeuft');
    const better: RoundEntry[] = [
      ...reached,
      { round: 2, side: 'buyer', proposal: { ...first, percent: -7 } },
      { round: 2, side: 'supplier', proposal: { ...accepted, percent: -7 } },
    ];
    expect(negotiationStatusOf(frame, better, today, should, false).status).toBe('ziel');
  });

  it('T8-10: der Prüfschritt verwirft Namen, verbotene Zahlen und Vergleiche', () => {
    const forbidden = {
      names: ['Rheintal Elektronik', 'Rheintal', 'Moldau', 'Weser', 'Donau'],
      amounts: ['4 %', '20,00 €', '70 %'],
    };
    for (const text of play(3).texts) expect(roundLeaks(text, forbidden)).toEqual([]);
    expect(roundLeaks('Rheintal bietet mehr', forbidden)).toEqual(['Name: Rheintal']);
    expect(roundLeaks('Unser Ziel sind 4 % über dem Soll von 20,00 €', forbidden)).toEqual([
      'Zahl: 4 %',
      'Zahl: 20,00 €',
    ]);
    expect(roundLeaks('Ihr liegt vorn, macht −1 % mehr', forbidden)).toEqual([
      'Vergleich mit anderen',
    ]);
    expect(roundLeaks('Ihr seid zu teuer im Vergleich', forbidden)).toEqual([
      'Vergleich mit anderen',
    ]);
    expect(roundLeaks('Ziel 3 % bis Q4/2027, −4,5 % bleibt', forbidden)).toEqual([]);
    // Gegen heute mit Vorzeichen ist nie das Ziel über Soll
    expect(roundLeaks('−4 % angefragt', forbidden)).toEqual([]);
  });

  it('E-K8-22: ohne Untergrenze bleibt der Entwurf beim eigenen Angebot', () => {
    const ask = buyerProposal(frame, [], today, should);
    expect(
      supplierProposal(
        { allowed: false, floorPercent: null, minVolumeCents: null, note: null },
        ask,
        -2.1,
      ),
    ).toEqual({ percent: -2.1, volumeCents: null, program: false, needsVolume: false });
  });
});
