// DL-01 Ablauf 3 (K5-d.2, E-K5-17): Bewertung eines Deals je Seite mit der Wert-Engine. Für die
// eigene Seite der Wert im Jahr (EBIT aus dem Nachlass), für das Gegenüber immer eine Spanne „≈“,
// die nur die eigene Seite sieht (T5-17). Jede Zahl steht mit ihrem Beleg im Rechenweg (`calc`);
// ein Satz ohne Beleg wird nicht gezeigt (T5-DL2). Beträge in Cent (E-K0-10).

/** Woher die Kosten des Gegenübers kommen: Branchenwerte oder seine geteilte Spanne (LA-01) */
export type DealValueBasis = 'branchenwerte' | 'spanne';

export interface DealValueInputs {
  /** Jahresvolumen beim Lieferanten (Spend, alle Teile) */
  volumeCents: number;
  /** Kosten der Eilabrufe beim Lieferanten im Jahr, als Spanne */
  supplierCost: { lowCents: number; highCents: number; basis: DealValueBasis };
  /** Monat, ab dem der Nachlass im ersten Jahr gilt (1 bis 12); null: ganzes Jahr */
  startMonth: number | null;
}

export interface DealVariant {
  /** Nachlass in Prozent, z. B. 1,5 */
  discountPercent: number;
  /** Verbindliche Prognose in Monaten; null ohne Angabe */
  bindingMonths: number | null;
  /** Vorschau auf den knappen Vormaterialbedarf (in der Demo: Laminat für 6 Monate) */
  preview: boolean;
}

export interface DealVariantValue {
  /** Wert für die eigene Seite im Jahr */
  ownCentsPerYear: number;
  /** Wert im ersten Jahr ab dem Startmonat; null ohne Startmonat */
  ownCentsFirstYear: number | null;
  /** Ersparnis des Gegenübers aus weniger Eilabrufen, vor dem Nachlass */
  savingLowCents: number;
  savingHighCents: number;
  /** Netto für das Gegenüber: Ersparnis aus weniger Eilabrufen minus Nachlass, als Spanne */
  counterpartLowCents: number;
  counterpartHighCents: number;
  /** im Plus (Untergrenze ab 0), kann ins Minus (Mitte ab 0), meist im Minus (Vorlage K5-Szenarien) */
  counterpartTrend: 'plus' | 'kann_minus' | 'meist_minus';
  /** Rechenweg: je Zahl ein Beleg in Worten */
  calc: string[];
}

/** Monate, die der Lieferant verbindlich braucht, um Eilabrufe zu vermeiden (Branchenwert) */
export const planningHorizonMonths = 6;
/** Weniger Ersparnis je fehlendem verbindlichen Monat (Branchenwert, ≈ 0,67 T€; 3 statt 6 ≈ 2 T€) */
export const restPerMonthCents = 66_700;

const euroK = (cents: number) =>
  `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(Math.round(cents / 100_000))} T€`;

/**
 * Ersparnis des Lieferanten aus weniger Eilabrufen: voll ab dem Planungshorizont; je fehlendem
 * verbindlichen Monat ≈ 0,67 T€ weniger (DL-01: „mit 3 statt 6 Monaten verbindlich ≈ 2 T€ weniger“,
 * Vorlage L5-Deal-Mappe: B ohne Vorschau ebenso). Die Vorschau auf das Vormaterial ändert die Zahl
 * nicht; sie nimmt das Risiko beim Vormaterial (Vorlage: „Laminatrisiko bleibt bei euch“).
 */
function supplierSaving(cost: DealValueInputs['supplierCost'], variant: DealVariant) {
  const missing = Math.max(planningHorizonMonths - (variant.bindingMonths ?? 0), 0);
  const loss = missing * restPerMonthCents;
  return { low: cost.lowCents - loss, high: cost.highCents - loss, lossCents: loss };
}

/** Eine Variante rechnen: Wert für euch, Spanne für das Gegenüber, Rechenweg */
export function valueDealVariant(inputs: DealValueInputs, variant: DealVariant): DealVariantValue {
  const own = Math.round((inputs.volumeCents * variant.discountPercent) / 100);
  const firstYear =
    inputs.startMonth === null ? null : Math.round((own * (13 - inputs.startMonth)) / 12);
  const saving = supplierSaving(inputs.supplierCost, variant);
  const low = saving.low - own;
  const high = saving.high - own;
  const percent = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(
    variant.discountPercent,
  );
  const volume = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(
    inputs.volumeCents / 100_000_000,
  );
  const calc = [
    `${volume} Mio. € × ${percent} % = ${euroK(own)} im Jahr`,
    inputs.supplierCost.basis === 'spanne'
      ? `Spanne des Lieferanten: ${euroK(inputs.supplierCost.lowCents)} bis ${euroK(inputs.supplierCost.highCents)} Kosten der Eilabrufe im Jahr`
      : `Branchenwerte: ${euroK(inputs.supplierCost.lowCents)} bis ${euroK(inputs.supplierCost.highCents)} Kosten der Eilabrufe im Jahr`,
    ...(saving.lossCents > 0
      ? [
          `mit ${variant.bindingMonths ?? 0} statt ${planningHorizonMonths} Monaten verbindlich ≈ ${euroK(saving.lossCents)} weniger Ersparnis`,
        ]
      : []),
    ...(firstYear !== null && inputs.startMonth !== null && inputs.startMonth > 1
      ? [`im ersten Jahr ab Monat ${inputs.startMonth}: ${euroK(firstYear)}`]
      : []),
  ];
  return {
    ownCentsPerYear: own,
    ownCentsFirstYear: firstYear,
    savingLowCents: saving.low,
    savingHighCents: saving.high,
    counterpartLowCents: low,
    counterpartHighCents: high,
    // Vorlage K5-Szenarien: im Plus ab der Untergrenze, sonst nach der Mitte der Spanne
    counterpartTrend: low >= 0 ? 'plus' : low + high >= 0 ? 'kann_minus' : 'meist_minus',
    calc,
  };
}
