import { describe, expect, it } from 'vitest';
import type { DealVariantRow } from './deal-options.js';
import {
  type PracticeContext,
  practiceGuide,
  practiceOpening,
  practiceReply,
} from './deal-practice.js';

// SI-01 KN-36 (K5-g.3, E-K5-30): Regeln der Probeverhandlung. Sie kennen nur die Schätzung des
// Käufers für das Gegenüber, das Mandat und was der Lieferant geteilt hat (T5-SI1).

const variant = (
  discountPercent: number,
  bindingMonths: number,
  preview: boolean,
  trend: DealVariantRow['counterpart']['trend'],
  extra: Partial<DealVariantRow> = {},
): DealVariantRow => ({
  discountPercent,
  bindingMonths,
  preview,
  ownCentsPerYear: 6_300_000,
  ownCentsFirstYear: 4_700_000,
  savingLowCents: 0,
  savingHighCents: 0,
  counterpart: { lowCents: 0, highCents: 0, trend },
  outside: false,
  proposal: false,
  recommended: false,
  ...extra,
});

const context: PracticeContext = {
  locale: 'de',
  counterpart: 'Kim Kaiser',
  sharedRange: '70 bis 100 T€',
  material: 'Laminat',
  lead: 'Sara Ost',
};

describe('Probeverhandlung', () => {
  it('eröffnet mit dem Vorschlag und dem geteilten Grund', () => {
    const proposal = variant(1.5, 6, false, 'plus', { proposal: true, outside: true });
    expect(practiceOpening(proposal, context)).toBe(
      'Wir bleiben bei 1,5 % gegen 6 Monate verbindliche Prognose. Eure Eilabrufe kosten uns 70 bis 100 T€ im Jahr, das habe ich euch gezeigt.',
    );
    // Ohne geteilte Spanne nennt der Simulator keine Zahl, die er nicht geteilt hat
    expect(practiceOpening(proposal, { ...context, sharedRange: null })).toBe(
      'Wir bleiben bei 1,5 % gegen 6 Monate verbindliche Prognose.',
    );
  });

  it('antwortet nach der Schätzung für das Gegenüber', () => {
    expect(practiceReply(variant(2, 3, true, 'meist_minus'), context)).toMatchObject({
      reply: 'Bei 2,0 % zahlen wir drauf. Uns kosten eure Eilabrufe 70 bis 100 T€.',
      settled: false,
    });
    expect(practiceReply(variant(1.8, 3, true, 'kann_minus'), context)).toMatchObject({
      reply:
        '1,8 % mit dem Laminatbedarf für 6 Monate ist knapp. Ohne sichere Planung wird es für uns eng.',
      settled: false,
    });
    expect(practiceReply(variant(1.5, 3, true, 'plus', { recommended: true }), context)).toEqual({
      reply:
        'Mit dem Laminatbedarf für 6 Monate kommen wir hin. Bei 1,5 % können wir das so machen.',
      hint: 'Du triffst den Grund von Kim Kaiser, nicht nur den Preis. So landet ihr bei der Empfehlung.',
      settled: true,
    });
  });

  it('außerhalb des Mandats: nur der Lead sendet, einig ist man in der Probe nicht', () => {
    const turn = practiceReply(variant(1.5, 6, false, 'plus', { outside: true }), context);
    expect(turn.hint).toContain('Außerhalb des Mandats sendet nur Sara Ost.');
    expect(turn.settled).toBe(false);
  });

  it('Gesprächsleitfaden mit Einstieg, Ziel, Grenze und was zu vermeiden ist', () => {
    const variants = [
      variant(1.5, 3, true, 'plus', { recommended: true }),
      variant(1.5, 6, false, 'plus', { outside: true }),
      variant(1.8, 3, true, 'kann_minus'),
      variant(2, 3, true, 'meist_minus'),
    ];
    expect(practiceGuide(variants, context)).toEqual([
      'Einstieg: den Grund anerkennen. Kim Kaiser hat Kosten der Eilabrufe von 70 bis 100 T€ geteilt.',
      'Ziel: 1,5 %, 3 Monate verbindlich, dazu die Vorschau (Empfehlung von Reziproq).',
      'Grenze: verbindlich höchstens 3 Monate (Mandat).',
      'Vermeiden: ab 2,0 % rutscht Kim Kaiser meist ins Minus; dann kippt das Gespräch.',
    ]);
  });

  it('auf Englisch', () => {
    expect(
      practiceReply(variant(2, 3, false, 'meist_minus'), {
        ...context,
        locale: 'en',
        sharedRange: '70 to 100 T€',
      }).reply,
    ).toBe('At 2.0 % we lose money. Your rush call-offs cost us 70 to 100 T€.');
  });
});
