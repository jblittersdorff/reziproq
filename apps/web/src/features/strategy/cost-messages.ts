import { defineMessages } from '@/lib/i18n';

// WZ-01 (K8-b.2, Vorlagen K8-Soll-Kosten und K8-Warengruppe): Abstand zu den Soll-Kosten und Blatt
// „Soll-Kosten“. Nur für euch: Soll-Kosten erscheinen nie beim Lieferanten (T8-06).

export const costMessages = defineMessages({
  de: {
    section: 'Abstand zu den Soll-Kosten',
    gap: (value: string) => `${value} %`,
    sectionNote: (family: string, weighted: string | null) =>
      weighted
        ? `Ist-Preis gegen Soll je Lieferant, ${family}. Gewichtet über die Warengruppe ${weighted} %.`
        : `Ist-Preis gegen Soll je Lieferant, ${family}.`,
    open: 'Kostenmodell öffnen',
    title: (family: string) => `Soll-Kosten ${family}`,
    subtitle: (description: string, parts: string, total: string, date: string) =>
      `Teilefamilie ${description} · ${parts} von ${total} Teilen · Stand ${date} · nur für euch`,
    close: 'Schließen',
    loading: 'Soll-Kosten werden geladen',
    failed: 'Die Soll-Kosten ließen sich nicht laden.',
    heading: 'Gerechnet von der Wert-Engine',
    statement: (supplier: string, gap: string, drivers: string | null, weighted: string | null) =>
      `${supplier} liegt ${gap} % über Soll${drivers ? `, vor allem wegen ${drivers}` : ''}.${
        weighted ? ` Über die Warengruppe sind es ${weighted} %.` : ''
      }`,
    and: ' und ',
    barsLabel: (supplier: string, gap: string) => `${supplier}: ${gap} % über Soll`,
    barsNote: 'Ist-Preis gegen Soll, gewichtet mit dem Volumen je Teil.',
    phasedOut: (names: string) => `${names} läuft aus und ist nicht gerechnet.`,
    build: (unit: string) => `Aufbau der Soll-Kosten je ${unit}`,
    blocks: {
      material: 'Material',
      prozess: 'Prozess',
      gemeinkosten: 'Gemeinkosten',
      marge: 'Marge',
    },
    certainty: (level: string) => `Sicherheit ${level}`,
    certainties: { hoch: 'hoch', mittel: 'mittel', niedrig: 'niedrig' },
    drivers: (supplier: string) => `Treiber bei ${supplier}`,
    driverChip: 'Treiber',
    blockDeviation: (value: string) =>
      value.startsWith('-')
        ? `${value.slice(1)} % unter dem Prozessmodell`
        : `${value} % über dem Prozessmodell`,
    scrap: (actual: string, expected: string) =>
      `${actual} % statt ${expected} % · aus Reklamationen und Wareneingang`,
    inFrame: 'im Rahmen',
    basis: 'Datenbasis',
    basisLines: {
      teile: (total: string) => `${total} Teile · Lagen, Fläche, Bohrungen je Teil vorhanden`,
      prozess: (sources: string) =>
        `${sources}; aus öffentlichen Kostentabellen, nicht aus Daten anderer Kunden`,
      preise: 'eure Bestellungen der letzten 12 Monate',
    },
    skipped: (names: string) => `Nicht genutzt (lizenzpflichtig ohne Lizenz): ${names}`,
    ruleTitle: 'Wofür es genutzt wird',
    ruleChip: 'Regel',
    rule: 'Soll-Kosten bleiben bei euch. In Vergaben und Verhandlungen nennt Reziproq nur Treiber, die ein Mensch als Argument freigegeben hat, nie die Zahlen.',
  },
  en: {
    section: 'Gap to should cost',
    gap: (value: string) => `${value} %`,
    sectionNote: (family: string, weighted: string | null) =>
      weighted
        ? `Actual price against should cost per supplier, ${family}. Weighted across the category ${weighted} %.`
        : `Actual price against should cost per supplier, ${family}.`,
    open: 'Open cost model',
    title: (family: string) => `Should cost ${family}`,
    subtitle: (description: string, parts: string, total: string, date: string) =>
      `Part family ${description} · ${parts} of ${total} parts · as of ${date} · only for you`,
    close: 'Close',
    loading: 'Loading should cost',
    failed: 'The should cost could not be loaded.',
    heading: 'Computed by the value engine',
    statement: (supplier: string, gap: string, drivers: string | null, weighted: string | null) =>
      `${supplier} is ${gap} % above should cost${drivers ? `, mainly because of ${drivers}` : ''}.${
        weighted ? ` Across the category it is ${weighted} %.` : ''
      }`,
    and: ' and ',
    barsLabel: (supplier: string, gap: string) => `${supplier}: ${gap} % above should cost`,
    barsNote: 'Actual price against should cost, weighted by volume per part.',
    phasedOut: (names: string) => `${names} is being phased out and not included.`,
    build: (unit: string) => `Should cost build-up per ${unit}`,
    blocks: {
      material: 'Material',
      prozess: 'Process',
      gemeinkosten: 'Overhead',
      marge: 'Margin',
    },
    certainty: (level: string) => `Certainty ${level}`,
    certainties: { hoch: 'high', mittel: 'medium', niedrig: 'low' },
    drivers: (supplier: string) => `Drivers at ${supplier}`,
    driverChip: 'Driver',
    blockDeviation: (value: string) =>
      value.startsWith('-')
        ? `${value.slice(1)} % below the process model`
        : `${value} % above the process model`,
    scrap: (actual: string, expected: string) =>
      `${actual} % instead of ${expected} % · from complaints and goods receipt`,
    inFrame: 'within range',
    basis: 'Data basis',
    basisLines: {
      teile: (total: string) => `${total} parts · layers, area, holes per part available`,
      prozess: (sources: string) =>
        `${sources}; from public cost tables, never other customers' data`,
      preise: 'your orders of the last 12 months',
    },
    skipped: (names: string) => `Not used (licensed source without licence): ${names}`,
    ruleTitle: 'What it is used for',
    ruleChip: 'Rule',
    rule: 'Should cost stays with you. In awards and negotiations Reziproq only names drivers a person released as an argument, never the numbers.',
  },
});
