import type { DealVariantRow } from './deal-options.js';

// SI-01 KN-36 (K5-g.3, E-K5-30): Probeverhandlung im Blatt „Varianten rechnen“. Der Simulator spielt
// die Person des Lieferanten nach festen Regeln, nur mit dem, was der Lieferant geteilt hat (Spanne,
// Fassungen) und Branchenwerten, nie mit seiner eigenen Seite. Jede Antwort folgt aus der Schätzung
// des Käufers für das Gegenüber (im Plus, kann ins Minus, meist im Minus) und dem Mandat. Nichts wird
// gespeichert oder geteilt; höchstens sechs Züge.

export const practiceMaxTurns = 6;
/** Länge einer Probe in Minuten */
export const practiceMinutes = 5;

type Locale = 'de' | 'en';

export interface PracticeContext {
  locale: Locale;
  /** Wer gespielt wird, z. B. „Kim Kaiser“ */
  counterpart: string;
  /** Spanne, die der Lieferant geteilt hat, z. B. „70 bis 100 T€“; null bei Branchenwerten */
  sharedRange: string | null;
  /** Knappes Vormaterial der Vorschau, z. B. „Laminat“ */
  material: string | null;
  /** Wer allein außerhalb des Mandats senden darf (Lead); null, wenn die Person es selbst darf */
  lead: string | null;
}

export interface PracticeTurn {
  /** Was der Simulator sagt */
  reply: string;
  /** Hinweis von Reziproq an die Person, die übt */
  hint: string;
  /** Damit wären sich beide einig */
  settled: boolean;
}

const number = (value: number, locale: Locale) =>
  new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  }).format(value);

/** Eröffnung des Simulators: sein Vorschlag und sein Grund, so wie er ihn geteilt hat */
export function practiceOpening(
  proposal: DealVariantRow | undefined,
  context: PracticeContext,
): string {
  const de = context.locale === 'de';
  const price = proposal ? `${number(proposal.discountPercent, context.locale)} %` : null;
  const months = proposal?.bindingMonths ?? null;
  const offer = price
    ? de
      ? `${price}${months !== null ? ` gegen ${months} Monate verbindliche Prognose` : ''}`
      : `${price}${months !== null ? ` for a ${months}-month binding forecast` : ''}`
    : de
      ? 'unserem Vorschlag'
      : 'our proposal';
  const reason = context.sharedRange
    ? de
      ? ` Eure Eilabrufe kosten uns ${context.sharedRange} im Jahr, das habe ich euch gezeigt.`
      : ` Your rush call-offs cost us ${context.sharedRange} a year, I showed you that.`
    : '';
  return de ? `Wir bleiben bei ${offer}.${reason}` : `We stay with ${offer}.${reason}`;
}

/**
 * Antwort auf einen Zug: Was der Simulator auf die Variante sagt und was Reziproq dazu rät. Die
 * Regeln kennen nur die Schätzung für das Gegenüber und das Mandat (T5-SI1).
 */
export function practiceReply(variant: DealVariantRow, context: PracticeContext): PracticeTurn {
  const de = context.locale === 'de';
  const who = context.counterpart;
  const price = `${number(variant.discountPercent, context.locale)} %`;
  const preview = variant.preview
    ? de
      ? `${context.material ? `${context.material}bedarf` : 'Bedarf'} für 6 Monate`
      : `${context.material ? `${context.material.toLowerCase()} ` : ''}demand for 6 months`
    : null;
  const outside = variant.outside
    ? de
      ? ` Außerhalb des Mandats${context.lead ? ` sendet nur ${context.lead}` : ' braucht es den Lead'}.`
      : ` Outside the mandate${context.lead ? ` only ${context.lead} sends` : ' the lead is needed'}.`
    : '';
  if (variant.counterpart.trend === 'meist_minus') {
    return {
      reply: de
        ? `Bei ${price} zahlen wir drauf.${context.sharedRange ? ` Uns kosten eure Eilabrufe ${context.sharedRange}.` : ''}`
        : `At ${price} we lose money.${context.sharedRange ? ` Your rush call-offs cost us ${context.sharedRange}.` : ''}`,
      hint: de
        ? `So rutscht ${who} meist ins Minus. Geh beim Preis zurück oder gib etwas, das die Eilabrufe senkt.${outside}`
        : `This mostly puts ${who} into the red. Step back on price or offer something that reduces rush call-offs.${outside}`,
      settled: false,
    };
  }
  if (variant.counterpart.trend === 'kann_minus') {
    return {
      reply: preview
        ? de
          ? `${price} mit dem ${preview} ist knapp. Ohne sichere Planung wird es für uns eng.`
          : `${price} with ${preview} is tight. Without reliable planning it gets difficult for us.`
        : de
          ? `${price} geht nur, wenn wir besser planen können. Was gebt ihr uns dafür?`
          : `${price} only works if we can plan better. What do you give us in return?`,
      hint: de
        ? `Für ${who} kann es ins Minus gehen. Biete die Vorschau statt mehr Verbindlichkeit, oder bleib beim Preis.${outside}`
        : `${who} may end up in the red. Offer the preview instead of more commitment, or keep the price.${outside}`,
      settled: false,
    };
  }
  return {
    reply: preview
      ? de
        ? `Mit dem ${preview} kommen wir hin. Bei ${price} können wir das so machen.`
        : `With ${preview} we can make it work. At ${price} we can do it this way.`
      : de
        ? `Bei ${price} können wir leben.`
        : `We can live with ${price}.`,
    hint: variant.recommended
      ? de
        ? `Du triffst den Grund von ${who}, nicht nur den Preis. So landet ihr bei der Empfehlung.${outside}`
        : `You address ${who}’s reason, not just the price. That is how you land on the recommendation.${outside}`
      : de
        ? `${who} bleibt im Plus. Vergleiche mit der Empfehlung von Reziproq, was euch das bringt.${outside}`
        : `${who} stays in the black. Compare with Reziproq’s recommendation what this brings you.${outside}`,
    settled: !variant.outside,
  };
}

/** Gesprächsleitfaden: Einstieg, Ziel, Grenze und was zu vermeiden ist, aus den Varianten */
export function practiceGuide(variants: DealVariantRow[], context: PracticeContext): string[] {
  const de = context.locale === 'de';
  const who = context.counterpart;
  const recommended = variants.find((variant) => variant.recommended);
  const limit = variants
    .filter((variant) => !variant.outside && variant.bindingMonths !== null)
    .reduce((max, variant) => Math.max(max, variant.bindingMonths ?? 0), 0);
  const minus = variants
    .filter((variant) => variant.counterpart.trend === 'meist_minus')
    .map((variant) => variant.discountPercent);
  const lines = [
    context.sharedRange
      ? de
        ? `Einstieg: den Grund anerkennen. ${who} hat Kosten der Eilabrufe von ${context.sharedRange} geteilt.`
        : `Opening: acknowledge the reason. ${who} shared rush call-off costs of ${context.sharedRange}.`
      : de
        ? `Einstieg: nach dem Grund fragen; ${who} hat keine Kosten geteilt, Reziproq rechnet mit Branchenwerten.`
        : `Opening: ask for the reason; ${who} shared no costs, Reziproq uses industry values.`,
  ];
  if (recommended) {
    const price = `${number(recommended.discountPercent, context.locale)} %`;
    const months = recommended.bindingMonths;
    lines.push(
      de
        ? `Ziel: ${price}${months !== null ? `, ${months} Monate verbindlich` : ''}${recommended.preview ? ', dazu die Vorschau' : ''} (Empfehlung von Reziproq).`
        : `Goal: ${price}${months !== null ? `, ${months} months binding` : ''}${recommended.preview ? ', plus the preview' : ''} (Reziproq’s recommendation).`,
    );
  }
  if (limit > 0) {
    lines.push(
      de
        ? `Grenze: verbindlich höchstens ${limit} Monate (Mandat).`
        : `Limit: at most ${limit} months binding (mandate).`,
    );
  }
  if (minus.length > 0) {
    const from = `${number(Math.min(...minus), context.locale)} %`;
    lines.push(
      de
        ? `Vermeiden: ab ${from} rutscht ${who} meist ins Minus; dann kippt das Gespräch.`
        : `Avoid: from ${from}, ${who} mostly ends up in the red; then the conversation turns.`,
    );
  }
  return lines;
}
