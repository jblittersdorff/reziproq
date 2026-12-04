import { aiDraft, focusItem, selfAssessment } from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// DM-01 K5 (K5-e.5, LA-01 KN-50, E-K5-24): Halder Maschinenbau bittet Rheintal um die
// Lieferantenselbstauskunft 2027, 34 Fragen in sechs Abschnitten. Der Agent von Rheintal hat 31 aus
// den eigenen Unterlagen vorausgefüllt, je Antwort mit Fundstelle; drei bleiben offen und markiert
// (T5-LA4). Der Entwurf wartet bei Kim Kaiser in Kurz prüfen; gesendet wird nur durch einen
// Menschen. Alles liegt in der Akte Halder; die Akte Hollmann sieht nichts davon (T5-15).
// Unterlagen und Inhalte synthetisch (G-10).

type Person = { id: string; name: string };

export interface SelfAssessmentRefs {
  nid: (n: number) => string;
  /** Beziehung Halder – Rheintal */
  halder: string;
  halderOrgId: string;
  rheintalOrgId: string;
  henrikLang: Person;
  kimKaiser: Person;
}

/** [Abschnitt, Frage, Antwort oder null, Fundstelle] */
const questions: [string, string, string | null, string | null][] = [
  [
    'Unternehmen',
    'Vollständiger Firmenname und Rechtsform',
    'Rheintal Elektronik GmbH',
    'Handelsregisterauszug, Seite 1',
  ],
  [
    'Unternehmen',
    'Anschrift des Hauptsitzes',
    'Rheinallee 12, 55118 Mainz',
    'Handelsregisterauszug, Seite 1',
  ],
  [
    'Unternehmen',
    'Anzahl der Beschäftigten',
    '412 (Stand 30.09.2026)',
    'Geschäftsbericht 2025, Abschnitt 1',
  ],
  [
    'Unternehmen',
    'Umsatz des letzten Geschäftsjahres',
    '118 Mio. € (2025)',
    'Geschäftsbericht 2025, Abschnitt 4',
  ],
  [
    'Unternehmen',
    'Fertigungsstandorte',
    'Mainz (SMT-Linien 1 und 2), Bingen (Baugruppen)',
    'Standortübersicht 2026',
  ],
  [
    'Unternehmen',
    'Ansprechpartner für Einkauf und Qualität',
    'Tom Weber (Key Account), Lea Brandt (Qualität)',
    'Organigramm 2026',
  ],
  [
    'Qualität',
    'Ist Ihr Qualitätsmanagement nach ISO 9001 zertifiziert?',
    'Ja, ISO 9001:2015, gültig bis 14.03.2028',
    'ISO-9001-Zertifikat, Seite 1',
  ],
  [
    'Qualität',
    'Zertifizierung nach IATF 16949',
    'Ja, Standort Mainz, gültig bis 30.06.2027',
    'IATF-16949-Zertifikat, Seite 1',
  ],
  [
    'Qualität',
    'Reklamationsquote der letzten 12 Monate',
    '38 ppm',
    'Qualitätsbericht Q3 2026, Tabelle 2',
  ],
  [
    'Qualität',
    'Liefertreue der letzten 12 Monate',
    '96,4 %',
    'Qualitätsbericht Q3 2026, Tabelle 1',
  ],
  [
    'Qualität',
    'Verfahren für Erstmusterprüfung (PPAP)',
    'PPAP Stufe 3 nach VDA 2',
    'Qualitätshandbuch, Kapitel 7.3',
  ],
  [
    'Qualität',
    'Rückverfolgbarkeit je Baugruppe',
    'Ja, über Seriennummer und Los bis zum Laminat',
    'Qualitätshandbuch, Kapitel 8.5',
  ],
  [
    'Qualität',
    'Prüfmittelüberwachung',
    'Jährlich, extern kalibriert',
    'Qualitätshandbuch, Kapitel 7.1.5',
  ],
  [
    'Qualität',
    'Umgang mit Abweichungen (8D)',
    'Ja, 8D-Bericht innerhalb von 10 Arbeitstagen',
    'Qualitätshandbuch, Kapitel 10.2',
  ],
  [
    'Umwelt und Energie',
    'Zertifizierung nach ISO 14001',
    'Ja, gültig bis 21.09.2027',
    'ISO-14001-Zertifikat, Seite 1',
  ],
  [
    'Umwelt und Energie',
    'Zertifizierung nach ISO 50001',
    'Nein, Energieaudit nach DIN EN 16247',
    'Energieaudit 2025, Seite 2',
  ],
  [
    'Umwelt und Energie',
    'Anteil erneuerbarer Energie',
    '64 % (2025)',
    'Nachhaltigkeitsbericht 2025, Abschnitt 3.2',
  ],
  [
    'Umwelt und Energie',
    'CO2-Emissionen Scope 1 und 2',
    '2.140 t CO2e (2025)',
    'Nachhaltigkeitsbericht 2025, Abschnitt 3.1',
  ],
  [
    'Umwelt und Energie',
    'Konformität mit RoHS und REACH',
    'Ja, Erklärung für alle Baugruppen',
    'RoHS- und REACH-Erklärung 2026',
  ],
  [
    'Umwelt und Energie',
    'Konfliktmineralien (CMRT)',
    'Ja, CMRT 6.4 liegt vor',
    'Conflict Minerals Report 2026',
  ],
  [
    'Lieferkette',
    'Wichtigste Vorlieferanten für Laminat',
    'Zwei Laminatlieferanten in der EU, einer in Asien',
    'Lieferantenliste 2026',
  ],
  [
    'Lieferkette',
    'Vorlauf für knappes Vormaterial',
    'Laminat 5 Monate',
    'Notiz Einkauf, Lea Brandt',
  ],
  [
    'Lieferkette',
    'Notfallplan bei Ausfall eines Vorlieferanten',
    'Ja, zweite Quelle je Werkstoff',
    'Notfallplan Lieferkette, Abschnitt 2',
  ],
  [
    'Lieferkette',
    'Kapazität SMT je Woche',
    '2 Linien, 3 Schichten, rund 1,2 Mio. Bestückungen',
    'Kapazitätsplan SMT-Linie 2',
  ],
  ['Lieferkette', 'Lieferzeit Standard', '8 Wochen ab Auftrag', 'Konditionenblatt 2026'],
  [
    'Lieferkette',
    'Sorgfaltspflichten nach dem Lieferkettengesetz',
    'Ja, Risikoanalyse jährlich',
    'Grundsatzerklärung LkSG 2026',
  ],
  [
    'Informationssicherheit',
    'TISAX-Label',
    'Ja, AL 2, gültig bis 15.05.2027',
    'TISAX-Ergebnis, Seite 1',
  ],
  ['Informationssicherheit', 'Zertifizierung nach ISO 27001', null, null],
  [
    'Informationssicherheit',
    'Benannte Person für Informationssicherheit',
    'Ja, Informationssicherheitsbeauftragte',
    'Organigramm 2026',
  ],
  [
    'Informationssicherheit',
    'Meldung von Sicherheitsvorfällen an Kunden',
    'Innerhalb von 24 Stunden',
    'Richtlinie Informationssicherheit, Abschnitt 5',
  ],
  ['Arbeitssicherheit und Soziales', 'Zertifizierung nach ISO 45001', null, null],
  [
    'Arbeitssicherheit und Soziales',
    'Unfallquote (LTIFR) der letzten 12 Monate',
    '2,1',
    'Arbeitsschutzbericht 2025, Tabelle 1',
  ],
  [
    'Arbeitssicherheit und Soziales',
    'Verhaltenskodex für Lieferanten',
    'Ja, seit 2024',
    'Verhaltenskodex 2024',
  ],
  ['Arbeitssicherheit und Soziales', 'Audit durch Dritte zu Sozialstandards', null, null],
];

export async function seedSelfAssessment(tx: TenantTransaction, refs: SelfAssessmentRefs) {
  const assessmentId = refs.nid(2730);
  const draftId = refs.nid(2731);
  const keyed = questions.map(([section, text, answer, source], index) => ({
    key: `q${index + 1}`,
    section,
    text,
    answer,
    source,
  }));
  await tx.insert(selfAssessment).values({
    id: assessmentId,
    relationshipId: refs.halder,
    ownerOrgId: refs.halderOrgId,
    visibility: 'shared',
    title: 'Lieferantenselbstauskunft 2027',
    questions: keyed.map(({ key, section, text }) => ({ key, section, text })),
    requestedByName: refs.henrikLang.name,
    requestedAt: new Date('2026-11-16T09:00:00.000Z'),
    dueOn: '2026-12-11',
  });
  const answers = keyed.map(({ key, answer, source }) => ({ key, value: answer, source }));
  await tx.insert(aiDraft).values({
    id: draftId,
    orgId: refs.rheintalOrgId,
    relationshipId: refs.halder,
    kind: 'self_assessment',
    objectType: 'self_assessment',
    objectId: assessmentId,
    subject: 'Lieferantenselbstauskunft 2027',
    // Fundstelle je Antwort im Inhalt; Aussagen mit Quellen (claims) bleiben Entwürfen des Käufers
    // vorbehalten (KI-03, Policy ai_draft_buyer_claims)
    content: JSON.stringify({ answers }),
    model: 'supplier_forms',
    createdBy: refs.kimKaiser.id,
    createdAt: new Date('2026-11-20T06:00:00.000Z'),
    reviewOrder: 1,
  });
  // Kurz prüfen beim Lieferanten liest Fokus-Themen der Stufe review (wie beim Käufer)
  await tx.insert(focusItem).values({
    id: refs.nid(2732),
    orgId: refs.rheintalOrgId,
    userId: refs.kimKaiser.id,
    level: 'review',
    kind: 'draft',
    title: 'Selbstauskunft für Halder Maschinenbau',
    objectType: 'self_assessment',
    objectId: assessmentId,
    relationshipId: refs.halder,
    sourceType: 'ai_draft',
    sourceId: draftId,
    state: 'open',
  });
}
