import type { CategoryOverview } from '@reziproq/shared';
import { defineMessages } from '@/lib/i18n';

// ST-01 (K6-f, Vorlagen WG-Uebersicht und WG-Start): Texte von Warengruppen und Warengruppe.

type Role = CategoryOverview['team'][number]['role'];

const deCount = (count: number) =>
  ['Keinen', 'Einen', 'Zwei', 'Drei', 'Vier', 'Fünf'][count] ?? String(count);
/** Zahlwort klein im Nominativ: „zwei Hebel offen“ */
const deWord = (count: number) =>
  ['kein', 'ein', 'zwei', 'drei', 'vier', 'fünf'][count] ?? String(count);
const enCount = (count: number) =>
  ['No', 'One', 'Two', 'Three', 'Four', 'Five'][count] ?? String(count);

export const categoryMessages = defineMessages({
  de: {
    loading: 'Wird geladen',
    failed: 'Die Seite konnte nicht geladen werden.',
    head: (count: number, plural: string, spend: string, year: number) =>
      `${count} ${plural} · ${spend} Spend ${year}`,
    secured: (secured: string, target: string) => `${secured} von ${target} EBIT gesichert`,
    next: {
      kicker: (group: string, due: string | null) =>
        `Als Nächstes · ${group} · Team${due ? ` · bis ${due}` : ''}`,
      title: (count: number, release: string | null) =>
        `${deCount(count)} Hebel prüfen${release ? `, dann geht die Strategie am ${release} ins Gremium` : ''}`,
      text: (levers: string) =>
        `Reziproq schlägt ${levers} vor, mit Initiativen im Entwurf. Erst mit der Freigabe zählt die Strategie.`,
      open: 'Strategie öffnen',
      review: 'Vorschläge prüfen',
      group: 'Zur Warengruppe',
    },
    summaryLabel: 'Zusammengefasst von Reziproq',
    summary: (best: string, bestPercent: number, worst: string, worstPercent: number) =>
      `${best} liegt bei ${bestPercent} % des Ziels, ${worst} bei ${worstPercent} %.`,
    summaryOne: (group: string, percent: number) => `${group} liegt bei ${percent} % des Ziels.`,
    closesGap: (group: string) => `Den Abstand schließt erst die neue Strategie für ${group}.`,
    valueOf: (secured: string, target: string) => `${secured} von ${target}`,
    valueNote: (year: number) =>
      `EBIT gesichert gegen Ziel ${year}. Kostenvermeidung und Cash stehen im Wert, getrennt.`,
    groups: (plural: string, count: number) => `${plural} · ${count}`,
    chips: {
      freigabe: (date: string) => `Freigabe ${date}`,
      gilt: 'gilt',
      entwurf: 'Entwurf',
      keine: 'keine Strategie',
    },
    state: {
      freigabe: (version: number, open: number, date: string) =>
        `Strategie Version ${version}: ${open > 0 ? `${deWord(open)} Hebel offen, ` : ''}Freigabe ${date}`,
      gilt: (review: string | null) => `Strategie gilt${review ? ` · Review ${review}` : ''}`,
      entwurf: (byReziproq: boolean, questions: number) =>
        `${byReziproq ? 'Entwurf von Reziproq' : 'Strategie im Entwurf'}${questions > 0 ? `, ${questions} Fragen ans Team` : ''}`,
      keine: 'noch keine Strategie',
    },
    noLead: 'ohne Lead',
    rule: 'Strategien schreibt Reziproq fort, sobald sich Daten oder Markt ändern. Gültig wird eine Strategie nur mit Freigabe; danach leitet Reziproq die Mandate je Beziehung als Vorschlag ab.',
    manage: 'In den Einstellungen verwalten',
    dates: 'Termine',
    noDates: 'Keine Termine',
    dateTitle: {
      freigabe: (group: string) => `Freigabe ${group}`,
      review: (group: string) => `Review ${group}`,
    },
    dateSub: { freigabe: 'Freigabe der Strategie', review: 'Review der Strategie' },
    // Warengruppe
    groupHead: (suppliers: number, spend: string, year: number, lead: string | null) =>
      `${suppliers} Lieferanten · ${spend} Spend ${year}${lead ? ` · Lead ${lead}` : ''}`,
    strategyHead: {
      freigabe: (year: number, version: number) =>
        `Strategie ${year} Version ${version} im Entwurf`,
      gilt: (year: number, version: number) => `Strategie ${year} Version ${version} gilt`,
      entwurf: (year: number, version: number) => `Strategie ${year} Version ${version} im Entwurf`,
      keine: 'noch keine Strategie',
    },
    strategy: 'Strategie',
    shares: (version: number) =>
      `Anteil am Umsatz der Warengruppe laut Supplier Map der Strategie, Version ${version}.`,
    sharesNow: 'Ist',
    sharesTarget: (year: number) => `${year} Soll`,
    sharesLabel: (year: string, list: string) => `${year}: ${list}`,
    sharesHeading: 'Anteile',
    suppliers: (count: number) => `Lieferanten · ${count}`,
    share: (now: number, target: number) => `${now} % → ${target} %`,
    targetTypes: {
      hoch: 'Hoher Impact',
      mittel: 'Mittlerer Impact',
      niedrig: 'Niedriger Impact',
      beenden: 'Ausstieg',
    },
    relations: { stark: 'stark', ausbaufaehig: 'ausbaufähig', schwach: 'schwach' },
    mandate: { gilt: 'Mandat', entwurf: 'Mandat im Entwurf', keins: 'ohne Mandat' },
    spend: (value: string) => `${value} Spend`,
    goals: (count: number) => `Ziele · ${count} · Ist → nächstes Jahr → Ziel`,
    dimensions: {
      lieferkette: 'Lieferkette',
      qualitaet: 'Qualität',
      kosten: 'Kosten',
      technologie: 'Technologie',
      nachhaltigkeit: 'Nachhaltigkeit',
    },
    value: 'Wert',
    valueRow: (secured: string, target: string) => `${secured} von ${target} EBIT`,
    valueSub: (year: number, percent: number) => `gesichert ${year} · ${percent} % des Ziels`,
    noValue: 'Noch kein Ziel für diese Warengruppe',
    team: (count: number) => `Team · ${count}`,
    roles: {
      lead: 'Lead',
      commodity_manager: 'Commodity Manager',
      buyer: 'Einkauf',
      function: 'Fachbereich',
    } satisfies Record<Role, string>,
    maintain: 'Team und Produktgruppen pflegen',
  },
  en: {
    loading: 'Loading',
    failed: 'The page could not be loaded.',
    head: (count: number, plural: string, spend: string, year: number) =>
      `${count} ${plural} · ${spend} spend ${year}`,
    secured: (secured: string, target: string) => `${secured} of ${target} EBIT secured`,
    next: {
      kicker: (group: string, due: string | null) =>
        `Next · ${group} · team${due ? ` · by ${due}` : ''}`,
      title: (count: number, release: string | null) =>
        `Review ${enCount(count).toLowerCase()} ${count === 1 ? 'lever' : 'levers'}${release ? `, then the strategy goes to the board on ${release}` : ''}`,
      text: (levers: string) =>
        `Reziproq suggests ${levers}, with draft initiatives. The strategy only counts once approved.`,
      open: 'Open strategy',
      review: 'Review suggestions',
      group: 'To the category',
    },
    summaryLabel: 'Summarised by Reziproq',
    summary: (best: string, bestPercent: number, worst: string, worstPercent: number) =>
      `${best} is at ${bestPercent} % of target, ${worst} at ${worstPercent} %.`,
    summaryOne: (group: string, percent: number) => `${group} is at ${percent} % of target.`,
    closesGap: (group: string) => `Only the new strategy for ${group} closes the gap.`,
    valueOf: (secured: string, target: string) => `${secured} of ${target}`,
    valueNote: (year: number) =>
      `EBIT secured against target ${year}. Cost avoidance and cash are shown separately under value.`,
    groups: (plural: string, count: number) => `${plural} · ${count}`,
    chips: {
      freigabe: (date: string) => `Approval ${date}`,
      gilt: 'valid',
      entwurf: 'Draft',
      keine: 'no strategy',
    },
    state: {
      freigabe: (version: number, open: number, date: string) =>
        `Strategy version ${version}: ${open > 0 ? `${open} levers open, ` : ''}approval ${date}`,
      gilt: (review: string | null) => `Strategy valid${review ? ` · review ${review}` : ''}`,
      entwurf: (byReziproq: boolean, questions: number) =>
        `${byReziproq ? 'Draft by Reziproq' : 'Strategy in draft'}${questions > 0 ? `, ${questions} questions for the team` : ''}`,
      keine: 'no strategy yet',
    },
    noLead: 'no lead',
    rule: 'Reziproq keeps strategies up to date when data or market change. A strategy only becomes valid with approval; then Reziproq derives the mandates per relationship as suggestions.',
    manage: 'Manage in settings',
    dates: 'Dates',
    noDates: 'No dates',
    dateTitle: {
      freigabe: (group: string) => `Approval ${group}`,
      review: (group: string) => `Review ${group}`,
    },
    dateSub: { freigabe: 'Approval of the strategy', review: 'Review of the strategy' },
    groupHead: (suppliers: number, spend: string, year: number, lead: string | null) =>
      `${suppliers} suppliers · ${spend} spend ${year}${lead ? ` · lead ${lead}` : ''}`,
    strategyHead: {
      freigabe: (year: number, version: number) => `Strategy ${year} version ${version} in draft`,
      gilt: (year: number, version: number) => `Strategy ${year} version ${version} valid`,
      entwurf: (year: number, version: number) => `Strategy ${year} version ${version} in draft`,
      keine: 'no strategy yet',
    },
    strategy: 'Strategy',
    shares: (version: number) =>
      `Share of the category's revenue per the strategy's supplier map, version ${version}.`,
    sharesNow: 'Actual',
    sharesTarget: (year: number) => `${year} target`,
    sharesLabel: (year: string, list: string) => `${year}: ${list}`,
    sharesHeading: 'Shares',
    suppliers: (count: number) => `Suppliers · ${count}`,
    share: (now: number, target: number) => `${now} % → ${target} %`,
    targetTypes: {
      hoch: 'High impact',
      mittel: 'Medium impact',
      niedrig: 'Low impact',
      beenden: 'Exit',
    },
    relations: { stark: 'strong', ausbaufaehig: 'can grow', schwach: 'weak' },
    mandate: { gilt: 'Mandate', entwurf: 'Mandate in draft', keins: 'no mandate' },
    spend: (value: string) => `${value} spend`,
    goals: (count: number) => `Goals · ${count} · actual → next year → target`,
    dimensions: {
      lieferkette: 'Supply chain',
      qualitaet: 'Quality',
      kosten: 'Cost',
      technologie: 'Technology',
      nachhaltigkeit: 'Sustainability',
    },
    value: 'Value',
    valueRow: (secured: string, target: string) => `${secured} of ${target} EBIT`,
    valueSub: (year: number, percent: number) => `secured ${year} · ${percent} % of target`,
    noValue: 'No target for this category yet',
    team: (count: number) => `Team · ${count}`,
    roles: {
      lead: 'Lead',
      commodity_manager: 'Commodity manager',
      buyer: 'Purchasing',
      function: 'Function',
    } satisfies Record<Role, string>,
    maintain: 'Maintain team and product groups',
  },
});
