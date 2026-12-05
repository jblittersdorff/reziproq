import { shareModel } from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// SZ-01 (K8-c.1, E-K8-14, Vorlagen K8-Anteile und K8-Szenarien): Modell der Anteile Leiterplatten
// 2028. Bedarf 9,4 Mio. €; drei Lösungswege nach der Verschiebung bei Moldau (Erstmuster 31.05.
// statt 31.03.): A abwarten, B Rheintal überbrückt (56 % befristet bis 31.12.2028), C Weser PCB als
// zweite Quelle für Starrflex. Kapazitäten aus Kapazitätsplänen und Lieferantenplänen so gesetzt,
// dass die Optionen der Vorlage entstehen (A 86/21/0, B 97/14/−19 T€ im Jahr, C 99/9/−25 T€
// einmalig). Belastungsprobe für B wie in der Vorlage.

export interface ShareRefs {
  nid: (n: number) => string;
  orgId: string;
  materialGroupId: string;
  relationships: { rheintal: string; saar: string; moldau: string; weser: string };
}

const families = (starrflexSingle: number, weser: boolean, hdiBridge: boolean) => [
  { key: 'mehrlagen', share: 60, sources: ['re', 'sc', 'mp', 'kl'] },
  { key: 'einfach', share: 19, sources: ['sc', 'kl'] },
  { key: 'starrflex', share: starrflexSingle, sources: ['re'] },
  ...(weser
    ? [{ key: 'starrflex_weser', share: 14 - starrflexSingle, sources: ['re', 'we'] }]
    : []),
  { key: 'hdi', share: 7, sources: hdiBridge ? ['re', 'sc'] : ['re'] },
];

export const sharePaths = [
  {
    key: 'A',
    title: 'Abwarten',
    detail: 'Moldau 20 % ab Q3/2028 statt Q1',
    ranges: {
      re: { min: 50, max: 54 },
      sc: { min: 21, max: 25 },
      mp: { min: 18, max: 22 },
      we: { min: 0, max: 0 },
      kl: { min: 3, max: 7 },
    },
    preferred: { re: 52, sc: 23, mp: 20, kl: 5 },
    capacity: { re: 52, sc: 23, mp: 6, kl: 5 },
    families: families(14, false, false),
    ebit: { annualCents: 0, oneTimeCents: 0, basis: null },
    certainty: 'hoch',
    qualificationWeeks: null,
    cascade: [
      { kind: 'plan', supplier: 'mp', text: 'Erstmuster 31.05., Anteil 2028 20 % ab Q3' },
      { kind: 'strategie', supplier: null, text: 'H2 angepasst' },
    ],
    validUntil: null,
  },
  {
    key: 'B',
    title: 'Rheintal überbrückt',
    detail: 'Rheintal 52 → 56 % befristet bis 31.12.2028, Moldau 16 %, Weser PCB prüfen',
    ranges: {
      re: { min: 52, max: 58 },
      sc: { min: 21, max: 25 },
      mp: { min: 14, max: 20 },
      we: { min: 0, max: 0 },
      kl: { min: 3, max: 7 },
    },
    preferred: { re: 56, sc: 23, mp: 16, kl: 5 },
    capacity: { re: 56, sc: 23, mp: 13, kl: 5 },
    families: families(14, false, true),
    ebit: {
      annualCents: -1_880_000,
      oneTimeCents: 0,
      basis: '0,376 Mio. € × 5 % Aufpreis bei Rheintal für Starrflex',
    },
    certainty: 'hoch',
    qualificationWeeks: null,
    cascade: [
      { kind: 'mandat', supplier: 're', text: 'Menge bis 56 % befristet bis 31.12.2028' },
      { kind: 'plan', supplier: 'mp', text: 'Erstmuster 31.05., Anteil 2028 16 %' },
      { kind: 'jbp', supplier: 're', text: 'Kapazität 2028 plus 4 %' },
      { kind: 'anfrage', supplier: 'we', text: 'Erstmuster Starrflex' },
      { kind: 'strategie', supplier: null, text: 'H2 angepasst' },
    ],
    validUntil: '2028-12-31',
  },
  {
    key: 'C',
    title: 'Weser PCB als zweite Quelle',
    detail: 'Moldau 16 %, Weser 4 % Starrflex · Erstmuster Weser bis 30.04.',
    ranges: {
      re: { min: 50, max: 54 },
      sc: { min: 21, max: 25 },
      mp: { min: 14, max: 18 },
      we: { min: 2, max: 6 },
      kl: { min: 3, max: 7 },
    },
    preferred: { re: 52, sc: 23, mp: 16, we: 4, kl: 5 },
    capacity: { re: 52, sc: 23, mp: 15, we: 4, kl: 5 },
    families: families(9, true, true),
    ebit: { annualCents: 0, oneTimeCents: -2_500_000, basis: 'Qualifizierung Weser PCB' },
    certainty: 'mittel',
    qualificationWeeks: 14,
    cascade: [
      { kind: 'plan', supplier: 'mp', text: 'Erstmuster 31.05., Anteil 2028 16 %' },
      { kind: 'anfrage', supplier: 'we', text: 'Erstmuster Starrflex bis 30.04.' },
      { kind: 'strategie', supplier: null, text: 'H2 angepasst, Weser als zweite Quelle' },
    ],
    validUntil: null,
  },
];

export async function seedShares(tx: TenantTransaction, refs: ShareRefs) {
  const { nid, orgId, materialGroupId, relationships } = refs;
  await tx.insert(shareModel).values({
    id: nid(3900),
    orgId,
    materialGroupId,
    year: 2028,
    demandCents: 940_000_000,
    suppliers: [
      { key: 're', name: 'Rheintal Elektronik', relationshipId: relationships.rheintal },
      { key: 'sc', name: 'Saar Circuits', relationshipId: relationships.saar },
      { key: 'mp', name: 'Moldau PCB', relationshipId: relationships.moldau },
      { key: 'we', name: 'Weser PCB', relationshipId: relationships.weser },
      { key: 'kl', name: 'Drei kleinere', relationshipId: null },
    ],
    paths: sharePaths,
    stress: [
      { path: 'B', title: 'Donau Print fällt schon Q3/2027 aus', supplyDelta: -4 },
      {
        path: 'B',
        title: 'Kupfer +15 % statt +8 %',
        supplyDelta: 0,
        ebitAnnualCents: -3_100_000,
      },
      { path: 'B', title: 'Bedarf 2028 +10 %', supplyDelta: -8, note: 'dann zusätzlich C nötig' },
    ],
    sources: ['Bedarf 2028', 'Kapazitätspläne', 'Preise', 'Regeln der Strategie'],
  });
}
