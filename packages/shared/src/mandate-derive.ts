import { z } from 'zod';
import {
  type MandateGoal,
  type MandateLimit,
  mandateGoalSchema,
  mandateLimitSchema,
} from './mandate.js';

// MD-01 (K2-g.1b, E-K2-52): Reziproq leitet das Mandat aus dem Lieferantenplan und den Spielregeln
// ab. Das Modell liest die Texte und gibt Ziele und Grenzen als Liste zurück, jede mit Quelle; der
// Mensch bestätigt, geprüft wird im Code (G-6). Ohne Modell (Testmodell, Abspielen ohne Aufzeichnung)
// liest diese feste Ableitung dieselben Texte; für Rheintal ergibt sie den Entwurf aus dem Seed.

/** Was das Modell liest: Ziele des Plans und die Einträge der Spielregeln, jeweils mit Quelle */
export const mandateDeriveInputSchema = z.object({
  plan: z.object({
    version: z.number().int().positive(),
    objectives: z.array(z.object({ category: z.string(), text: z.string() })),
  }),
  rules: z.array(z.object({ title: z.string(), description: z.string() })),
  lead: z.string().nullable(),
});
export type MandateDeriveInput = z.infer<typeof mandateDeriveInputSchema>;

/** Was das Modell zurückgibt; Quellen nur „plan“ oder „rules“ */
export const mandateDeriveOutputSchema = z.object({
  goals: z.array(mandateGoalSchema).max(10),
  limits: z.array(mandateLimitSchema).max(20),
});
export type MandateDeriveOutput = z.infer<typeof mandateDeriveOutputSchema>;

const numberWords: Record<string, number> = {
  ein: 1,
  eine: 1,
  einen: 1,
  zwei: 2,
  drei: 3,
  vier: 4,
  fünf: 5,
  sechs: 6,
  zwölf: 12,
};

/** Zahl aus Ziffern oder Wort, mit Komma als Dezimalzeichen und Minus als Strich */
function numberOf(value: string): number {
  const word = numberWords[value.toLocaleLowerCase('de')];
  if (word !== undefined) return word;
  return Number(value.replace('−', '-').replace('–', '-').replace(',', '.'));
}

const num = String.raw`([−–-]?\d+(?:,\d+)?|ein|eine|einen|zwei|drei|vier|fünf|sechs|zwölf)`;

/** Ziele sind die Sätze des Plans ohne Rahmen: der Teil vor „:“ bzw. vor dem ersten Punkt */
function goalText(text: string): string {
  const head = text.split(/:\s|\.\s/u)[0] ?? text;
  return head.trim().replace(/\.$/u, '');
}

const limitLike = /^(prognose|volumengarantie|exklusiv|laufzeit|rahmenvertrag)/iu;

/**
 * Feste Ableitung (Rückfall ohne Modell): Ziele aus den Zielen des Plans, Grenzen nach bekannten
 * Formulierungen: Preisrahmen von bis, Prognose teilen und verbindlich, Laufzeit eines
 * Rahmenvertrags, Volumengarantie und Exklusivität nur mit dem Lead.
 */
export function deriveMandateLocally(input: MandateDeriveInput): MandateDeriveOutput {
  const goals: MandateGoal[] = [];
  const limits: MandateLimit[] = [];
  const lead = input.lead ?? 'Lead';
  const add = (limit: MandateLimit) => {
    if (!limits.some((entry) => entry.key === limit.key)) limits.push(limit);
  };
  for (const objective of input.plan.objectives) {
    const text = objective.text;
    if (!limitLike.test(text.trim())) {
      const goal = goalText(text);
      const key = goal.toLocaleLowerCase('de').includes('preis') ? 'price' : objective.category;
      if (!goals.some((entry) => entry.key === key))
        goals.push({ key, text: goal, source: 'plan' });
    }
    const corridor = new RegExp(
      String.raw`Preisrahmen\s+${num}\s*(?:%\s*)?bis\s+${num}\s*%`,
      'iu',
    ).exec(text);
    if (corridor?.[1] && corridor[2]) {
      const [a, b] = [numberOf(corridor[1]), numberOf(corridor[2])];
      const condition = /Nachlass nur gegen Gegenleistung[^.]*/iu.exec(text)?.[0];
      add({
        key: 'price',
        label: 'Preis',
        kind: 'range',
        min: Math.min(a, b),
        max: Math.max(a, b),
        unit: 'percent',
        text: `Zielkorridor ${corridor[1]} bis ${corridor[2]} %${condition ? ` · ${condition.trim()}` : ''}`,
        source: 'plan',
      });
    }
    const binding = new RegExp(String.raw`verbindlich\s+höchstens\s+${num}\s+Monat`, 'iu').exec(
      text,
    );
    if (binding?.[1]) {
      add({
        key: 'forecast_binding',
        label: 'Prognose',
        kind: 'max',
        min: null,
        max: numberOf(binding[1]),
        unit: 'months',
        text: `verbindlich höchstens ${binding[1]} Monate`,
        source: 'plan',
      });
    }
    if (/Volumengarantie/iu.test(text) && /nur mit|nie ohne/iu.test(text)) {
      const share = /Volumengarantie über\s+(\d+)\s*%\s*des Bedarfs/iu.exec(text);
      add({
        key: 'volume_guarantee',
        label: `Nie ohne ${lead}`,
        kind: 'never_without',
        min: null,
        max: null,
        unit: null,
        text: share ? `Volumengarantie über ${share[1]} % des Bedarfs` : 'Volumengarantie',
        source: 'plan',
      });
    }
    if (/Exklusivität/iu.test(text) && /nur mit|nie ohne/iu.test(text)) {
      add({
        key: 'exclusivity',
        label: `Nie ohne ${lead}`,
        kind: 'never_without',
        min: null,
        max: null,
        unit: null,
        text: 'Exklusivität',
        source: 'plan',
      });
    }
  }
  for (const rule of input.rules) {
    const text = `${rule.title}. ${rule.description}`;
    const share = new RegExp(String.raw`Prognosen?\s+(?:bis\s+)?${num}\s+Monate`, 'iu').exec(text);
    if (share?.[1]) {
      add({
        key: 'forecast_share',
        label: 'Prognose',
        kind: 'max',
        min: null,
        max: numberOf(share[1]),
        unit: 'months',
        text: `bis ${numberOf(share[1])} Monate teilen`,
        source: 'rules',
      });
    }
    const term = new RegExp(String.raw`Rahmenvertrag\s+über\s+${num}\s+Jahre`, 'iu').exec(text);
    if (term?.[1]) {
      add({
        key: 'term',
        label: 'Laufzeit',
        kind: 'max',
        min: null,
        max: numberOf(term[1]),
        unit: 'years',
        text: `Rahmenvertrag höchstens ${numberOf(term[1])} Jahre`,
        source: 'rules',
      });
    }
  }
  const order = [
    'price',
    'forecast_share',
    'forecast_binding',
    'term',
    'volume_guarantee',
    'exclusivity',
  ];
  limits.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return mandateDeriveOutputSchema.parse({ goals, limits });
}
