import { defineMessages } from '@/lib/i18n';

// LA-01 KN-48 (K5-e.2): Reibung eines Kunden aus den eigenen Daten, nur für den Lieferanten.

export const supplierFrictionMessages = defineMessages({
  de: {
    label: (customer: string) => `Reibung mit ${customer} · aus euren Daten`,
    total: (events: number, low: string, high: string) =>
      `${events} Eilabrufe · ≈ ${low} bis ${high} T€ im Jahr`,
    period: (from: string, to: string) =>
      `Zeitraum ${from} bis ${to}, Abruf mit weniger als 10 Tagen Vorlauf`,
    range: (low: string, high: string) => `${low} bis ${high} T€`,
    parts: {
      sonderschichten: 'Sonderschichten',
      expressfracht: 'Expressfracht',
      ruesten_ausschuss: 'Rüsten und Ausschuss',
    } as Record<string, string>,
    source: (source: string) => `Quelle: ${source}`,
    floor: (discount: string, months: number | null) =>
      months === null
        ? `Eure Untergrenze: ${discount} % Nachlass`
        : `Eure Untergrenze: ${discount} % gegen ${months} Monate verbindliche Prognose`,
    floorDetail: 'Darunter rechnet sich ein Deal für euch nicht.',
    footnote: (customer: string) =>
      `${customer} sieht davon nichts. Am Deal könnt ihr freiwillig nur die Spanne teilen; Herleitung und Untergrenze bleiben bei euch.`,
  },
  en: {
    label: (customer: string) => `Friction with ${customer} · from your data`,
    total: (events: number, low: string, high: string) =>
      `${events} rush orders · ≈ ${low} to ${high} k€ per year`,
    period: (from: string, to: string) =>
      `Period ${from} to ${to}, call-offs with less than 10 days lead time`,
    range: (low: string, high: string) => `${low} to ${high} k€`,
    parts: {
      sonderschichten: 'Extra shifts',
      expressfracht: 'Express freight',
      ruesten_ausschuss: 'Set-up and scrap',
    } as Record<string, string>,
    source: (source: string) => `Source: ${source}`,
    floor: (discount: string, months: number | null) =>
      months === null
        ? `Your floor: ${discount} % discount`
        : `Your floor: ${discount} % against ${months} months binding forecast`,
    floorDetail: 'Below that a deal does not pay off for you.',
    footnote: (customer: string) =>
      `${customer} sees none of this. On the deal you can voluntarily share only the range; derivation and floor stay with you.`,
  },
});
