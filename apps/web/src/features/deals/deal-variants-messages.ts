import { defineMessages } from '@/lib/i18n';

// DL-01 „Varianten rechnen“ (K5-d.4, Vorlage K5-Szenarien): Blatt über der Mappe, nur beim Käufer.

export const dealVariantsMessages = defineMessages({
  de: {
    open: 'Varianten rechnen',
    title: 'Varianten rechnen',
    subtitle: (supplier: string) => `Deal ${supplier} · die Wert-Engine rechnet, Reziproq erklärt`,
    close: 'Schließen',
    discount: 'Preisnachlass',
    binding: 'Prognose verbindlich',
    months: (n: number) => `${n} Monate`,
    preview: (material: string | null) =>
      material ? `${material}bedarf als Vorschau` : 'Bedarf als Vorschau',
    previewShort: (material: string | null) =>
      material ? `${material}vorschau` : 'Bedarfsvorschau',
    previewOn: (n: number) => `${n} Monate`,
    previewOff: 'keine',
    computed: 'Gerechnet von der Wert-Engine',
    same: (supplier: string) => `Das ist die Empfehlung: im Mandat und für ${supplier} im Plus.`,
    more: (delta: string, supplier: string, trend: string) =>
      `Bei dieser Variante bekommt ihr ${delta} mehr, ${supplier} ${trend}.`,
    less: (delta: string, supplier: string, trend: string) =>
      `Bei dieser Variante bekommt ihr ${delta} weniger, ${supplier} ${trend}.`,
    equal: (supplier: string, trend: string) =>
      `Bei dieser Variante bekommt ihr gleich viel, ${supplier} ${trend}.`,
    trendSentence: {
      plus: 'bleibt im Plus',
      kann_minus: 'kann aber ins Minus rutschen',
      meist_minus: 'landet meist im Minus',
    } as Record<string, string>,
    outsideSentence: (lead: string) => `Außerhalb des Mandats, nur mit ${lead}.`,
    ownLabel: 'ihr, pro Jahr',
    firstYear: (year: string) => `erstes Jahr: ${year}`,
    theirLabel: (supplier: string) => `${supplier}, netto`,
    volume: (supplier: string) => `Volumen bei ${supplier}`,
    volumeDetail: 'alle Teile, aus dem Spend',
    times: '× Nachlass',
    saving: (supplier: string, months: string) => `Ersparnis ${supplier} bei ${months}`,
    savingFrom: {
      branchenwerte: (low: string, high: string) => `aus Branchenwerten ${low} bis ${high}`,
      spanne: (low: string, high: string) => `aus der geteilten Spanne ${low} bis ${high}`,
    } as Record<string, (low: string, high: string) => string>,
    net: (supplier: string) => `Netto für ${supplier}`,
    netDetail: 'Ersparnis minus Nachlass',
    all: 'Alle Varianten',
    proposal: (supplier: string) => `Vorschlag ${supplier}`,
    recommendation: 'Empfehlung',
    inside: 'im Mandat',
    outside: 'außerhalb des Mandats',
    trend: {
      plus: 'im Plus',
      kann_minus: 'kann ins Minus',
      meist_minus: 'meist im Minus',
    } as Record<string, string>,
    noValue: 'Ohne Spend rechnet die Wert-Engine keine Varianten.',
  },
  en: {
    open: 'Calculate variants',
    title: 'Calculate variants',
    subtitle: (supplier: string) =>
      `${supplier} deal · the value engine calculates, Reziproq explains`,
    close: 'Close',
    discount: 'Price discount',
    binding: 'Binding forecast',
    months: (n: number) => `${n} months`,
    preview: (material: string | null) =>
      material ? `${material} demand as preview` : 'Demand as preview',
    previewShort: (material: string | null) =>
      material ? `${material} preview` : 'Demand preview',
    previewOn: (n: number) => `${n} months`,
    previewOff: 'none',
    computed: 'Calculated by the value engine',
    same: (supplier: string) =>
      `This is the recommendation: within mandate and positive for ${supplier}.`,
    more: (delta: string, supplier: string, trend: string) =>
      `With this variant you get ${delta} more, ${supplier} ${trend}.`,
    less: (delta: string, supplier: string, trend: string) =>
      `With this variant you get ${delta} less, ${supplier} ${trend}.`,
    equal: (supplier: string, trend: string) =>
      `With this variant you get the same, ${supplier} ${trend}.`,
    trendSentence: {
      plus: 'stays positive',
      kann_minus: 'may slip into a loss',
      meist_minus: 'mostly ends in a loss',
    } as Record<string, string>,
    outsideSentence: (lead: string) => `Outside the mandate, only with ${lead}.`,
    ownLabel: 'you, per year',
    firstYear: (year: string) => `first year: ${year}`,
    theirLabel: (supplier: string) => `${supplier}, net`,
    volume: (supplier: string) => `Volume at ${supplier}`,
    volumeDetail: 'all parts, from spend',
    times: '× discount',
    saving: (supplier: string, months: string) => `Savings ${supplier} with ${months}`,
    savingFrom: {
      branchenwerte: (low: string, high: string) => `from industry values ${low} to ${high}`,
      spanne: (low: string, high: string) => `from the shared range ${low} to ${high}`,
    } as Record<string, (low: string, high: string) => string>,
    net: (supplier: string) => `Net for ${supplier}`,
    netDetail: 'savings minus discount',
    all: 'All variants',
    proposal: (supplier: string) => `Proposal ${supplier}`,
    recommendation: 'Recommendation',
    inside: 'within mandate',
    outside: 'outside the mandate',
    trend: {
      plus: 'positive',
      kann_minus: 'may be negative',
      meist_minus: 'mostly negative',
    } as Record<string, string>,
    noValue: 'Without spend the value engine calculates no variants.',
  },
});
