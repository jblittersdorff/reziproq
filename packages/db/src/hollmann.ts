import { inArray, sql } from 'drizzle-orm';
import type { Database } from './client.js';
import { seedAkte, seedAktePrivate, seedAkteRules } from './hollmann-akte.js';
import { seedShares } from './hollmann-anteile.js';
import { seedRecordings } from './hollmann-aufzeichnungen.js';
import { seedInvitations } from './hollmann-einladung.js';
import { seedFeedback } from './hollmann-feedback.js';
import { seedSupplierAkte } from './hollmann-lieferant.js';
import { seedMandate } from './hollmann-mandat.js';
import { seedMarket } from './hollmann-markt.js';
import { seedMorning } from './hollmann-morgen.js';
import { seedPlanVersions } from './hollmann-plan.js';
import { seedPortfolio } from './hollmann-portfolio.js';
import { seedFriction } from './hollmann-reibung.js';
import { seedSelfAssessment } from './hollmann-selbstauskunft.js';
import { seedShouldCost } from './hollmann-sollkosten.js';
import { seedCategoryStrategies, seedStrategy } from './hollmann-strategie.js';
import { seedJbp } from './hollmann-termin.js';
import { seedValue, valueKeys } from './hollmann-wert.js';
import { seedValueReports } from './hollmann-wertbericht.js';
import { seedValueFinder } from './hollmann-wertfinder.js';
import { seedCommitments } from './hollmann-zusagen.js';
import {
  appUser,
  materialGroup,
  materialGroupMember,
  meeting,
  organization,
  organizationFeature,
  orgSetting,
  relationship,
  relationshipMaterialGroup,
  relationshipMember,
  relationshipSide,
  relationshipSpend,
  supplierContact,
  supplierDomain,
} from './schema/index.js';

// DM-01, E-K0-04, G-10 (K1-b.3): der Demo-Mandant Hollmann Antriebe. Ein eigener Mandant neben den
// Test-Mandanten der automatischen Tests, nur synthetische Personen und Zahlen. Die Zahlen folgen den
// Bildvorlagen (Beziehungen: 16 Beziehungen, 30,1 Mio. € Spend 2026, Rheintal 4,2 Mio. €), damit
// Board und App dasselbe zeigen. Feste IDs und Upserts: pnpm demo:hollmann darf beliebig oft laufen.
// Den Stand der Drehbücher (Erledigt, Kurz prüfen, Mappen, Signale) legt die Demo-Regie an (K1-g).

/** Feste IDs im eigenen Bereich, getrennt von den Test-Mandanten (de300000-…) */
const nid = (n: number) => `4e0a0000-0000-7000-8000-${String(n).padStart(12, '0')}`;

/**
 * Sperre für Tests, die Hollmann in die gemeinsame Testdatenbank spielen (API und E2E): feste IDs,
 * also immer nur eine Datei zur Zeit (pg_advisory_lock mit diesem Schlüssel)
 */
export const hollmannLockKey = 41_011_123;

/** DM-01: Start jeder Vorführung, Mo 23.11.2026, 07:30 in Berlin */
export const hollmannStart = new Date('2026-11-23T06:30:00.000Z');

/**
 * K4-f.4 (E-K4-35, Drehbuch K4 Schritt 4): Monatsabschluss Oktober und November aus dem ERP, den die
 * Regie bei „Monat vorspulen“ über die Anbindung einspielt (Elementart erp_month_close). Oktober ohne
 * neue Werte; November mit den vollen Mengen der drei Preis-Initiativen (am 23.11. stehen nur die
 * ersten Wochen im Seed, hollmann-wert.ts). Die Beträge rechnet die Engine.
 */
export const hollmannMonthClose = [
  { month: '2026-10', lines: [] },
  {
    month: '2026-11',
    lines: [
      // Preis Leiterplatten (Rheintal): (12,34 − 12,03 €) × 24.000 = 7.440 €
      { initiativeId: nid(1911), inputs: { price_new: '1203', quantity: '24000' } },
      // Preis Gussteile 2026 (Nordwerk): (18,40 − 18,00 €) × 10.000 = 4.000 €
      { initiativeId: nid(1914), inputs: { price_new: '1800', quantity: '10000' } },
      // Preis Gussteile Silesia: (16,20 − 15,70 €) × 9.000 = 4.500 €
      { initiativeId: nid(1917), inputs: { price_new: '1570', quantity: '9000' } },
    ],
  },
] satisfies { month: string; lines: { initiativeId: string; inputs: Record<string, string> }[] }[];

/** Die Initiative „Preis Leiterplatten“ (Rheintal), deren Q3 das Controlling bestätigt */
export const hollmannPcbPriceInitiative = nid(1911);
const actor = 'system:hollmann';

export const hollmann = {
  org: { id: nid(1), name: 'Hollmann Antriebe', country: 'DE' },
  halder: { id: nid(2), name: 'Halder Maschinenbau', country: 'DE' },
  /** JBP mit Rheintal am Fr 04.12. (Drehbuch K3), für die Regie „Termin beenden“ */
  jbpMeeting: { id: nid(501) },
  /** Warengruppe Leiterplatten (Drehbuch K6, Stand „nach Freigabe“) */
  leiterplatten: { id: nid(101) },
} as const;

type Role = 'admin' | 'member' | 'viewer';
interface Person {
  id: string;
  name: string;
  givenName: string;
  email: string;
  orgId: string;
  orgRole: Role;
  /** PNL-06: Zusatzrolle Controlling */
  isControlling?: boolean;
}
const person = (
  slug: string,
  name: string,
  givenName: string,
  domain: string,
  orgId: string,
  orgRole: Role = 'member',
): Person => ({
  id: `${domain.split('.')[0]}-${slug}`,
  name,
  givenName,
  email: `${slug}@${domain}`,
  orgId,
  orgRole,
});

/** Personen von Hollmann (DM-01); IDs lesbar, z. B. /demo/als/hollmann-jan-luka */
export const hollmannPeople = {
  janLuka: person(
    'jan-luka',
    'Jan-Luka von Blittersdorff',
    'Jan-Luka',
    'hollmann.example',
    hollmann.org.id,
  ),
  saraOst: person('sara-ost', 'Sara Ost', 'Sara', 'hollmann.example', hollmann.org.id, 'admin'),
  maraWeiss: person('mara-weiss', 'Mara Weiß', 'Mara', 'hollmann.example', hollmann.org.id),
  jonasFeld: person('jonas-feld', 'Jonas Feld', 'Jonas', 'hollmann.example', hollmann.org.id),
  idaRoth: person('ida-roth', 'Ida Roth', 'Ida', 'hollmann.example', hollmann.org.id),
  tomBerg: person('tom-berg', 'Tom Berg', 'Tom', 'hollmann.example', hollmann.org.id),
  paulHahn: person('paul-hahn', 'Paul Hahn', 'Paul', 'hollmann.example', hollmann.org.id),
  maxKlein: person('max-klein', 'Max Klein', 'Max', 'hollmann.example', hollmann.org.id),
  // E-K4-12 (K4-c.1): Controlling; bestätigt Wirkung per Link oder mit Konto (E-K4-15)
  ninaGraf: {
    ...person('nina-graf', 'Nina Graf', 'Nina', 'hollmann.example', hollmann.org.id),
    isControlling: true,
  },
} as const;

const groups = {
  lp: { id: nid(101), code: 'LP', name: 'Leiterplatten', lead: hollmannPeople.saraOst.id },
  gu: { id: nid(102), code: 'GU', name: 'Guss', lead: hollmannPeople.paulHahn.id },
  dt: { id: nid(103), code: 'DT', name: 'Drehteile', lead: hollmannPeople.tomBerg.id },
  el: { id: nid(104), code: 'EL', name: 'Elektronik', lead: hollmannPeople.tomBerg.id },
  ku: { id: nid(105), code: 'KU', name: 'Kunststoff', lead: hollmannPeople.maxKlein.id },
  se: { id: nid(106), code: 'SE', name: 'Sensorik', lead: hollmannPeople.tomBerg.id },
  lo: { id: nid(107), code: 'LO', name: 'Logistik', lead: hollmannPeople.maxKlein.id },
  vp: { id: nid(108), code: 'VP', name: 'Verpackung', lead: hollmannPeople.maxKlein.id },
  ka: { id: nid(109), code: 'KA', name: 'Kabel', lead: hollmannPeople.tomBerg.id },
} as const;
type GroupKey = keyof typeof groups;

interface Supplier {
  key: string;
  id: string;
  relationshipId: string;
  name: string;
  country: string;
  group: GroupKey;
  /** Spend 2026 in Cent (Vorlage Beziehungen) */
  spend2026: number;
  sro: string;
  externalRef: string;
}
const mio = (value: number) => Math.round(value * 100_000_000);
const supplier = (
  n: number,
  key: string,
  name: string,
  country: string,
  group: GroupKey,
  spend: number,
  sro: Person,
): Supplier => ({
  key,
  id: nid(200 + n),
  relationshipId: nid(300 + n),
  name,
  country,
  group,
  spend2026: mio(spend),
  sro: sro.id,
  externalRef: `L-${String(70000 + n * 7)}`,
});

const { janLuka, tomBerg, paulHahn, maxKlein } = hollmannPeople;

/**
 * Die 16 Beziehungen von Hollmann. Acht stehen in der Vorlage Beziehungen mit Warengruppe, Land und
 * Spend; die übrigen acht zusammen mit 7,3 Mio. € (Nordwerk Guss, Baltic Logistics, Hanse Verpackung
 * „und 5 weitere“, aus DM-01 ergänzt). Jan-Luka ist SRO von sechs („Meine · 6“).
 */
export const hollmannSuppliers: readonly Supplier[] = [
  supplier(1, 'rheintal', 'Rheintal Elektronik', 'DE', 'lp', 4.2, janLuka),
  supplier(2, 'silesia', 'Silesia Guss', 'PL', 'gu', 3.15, janLuka),
  supplier(3, 'kessler', 'Kessler Präzision', 'DE', 'dt', 1.6, janLuka),
  supplier(4, 'pearlRiver', 'Pearl River Components', 'CN', 'el', 5.64, tomBerg),
  supplier(5, 'alpenKunststoff', 'Alpen Kunststofftechnik', 'AT', 'ku', 1.3, janLuka),
  supplier(6, 'lombardia', 'Lombardia Fonderie', 'IT', 'gu', 2.71, paulHahn),
  supplier(7, 'alpenSensorik', 'Alpen Sensorik', 'AT', 'se', 2.26, tomBerg),
  supplier(8, 'moravia', 'Moravia Plast', 'CZ', 'ku', 1.94, janLuka),
  supplier(9, 'nordwerk', 'Nordwerk Guss', 'DE', 'gu', 1.6, janLuka),
  supplier(10, 'baltic', 'Baltic Logistics', 'LT', 'lo', 1.1, maxKlein),
  supplier(11, 'hanse', 'Hanse Verpackung', 'DE', 'vp', 0.6, maxKlein),
  supplier(12, 'saar', 'Saar Circuits', 'DE', 'lp', 1.4, paulHahn),
  supplier(13, 'donau', 'Donau Print', 'DE', 'lp', 0.5, paulHahn),
  supplier(14, 'moldau', 'Moldau PCB', 'CZ', 'lp', 0.9, paulHahn),
  supplier(15, 'weser', 'Weser PCB', 'DE', 'lp', 0.7, paulHahn),
  supplier(16, 'elbe', 'Elbe Kabelwerk', 'DE', 'ka', 0.5, tomBerg),
];

const byKey = (key: string) => {
  const found = hollmannSuppliers.find((entry) => entry.key === key);
  if (!found) throw new Error(`Lieferant ${key} fehlt`);
  return found;
};
const rheintal = byKey('rheintal');
const saar = byKey('saar');

/** Ansprechpartner der Lieferanten (DM-01); Rheintal hat fünf, Saar Circuits einen Key Account */
export const supplierPeople = {
  kimKaiser: person('kim-kaiser', 'Kim Kaiser', 'Kim', 'rheintal.example', rheintal.id, 'admin'),
  tomWeber: person('tom-weber', 'Tom Weber', 'Tom', 'rheintal.example', rheintal.id),
  leaBrandt: person('lea-brandt', 'Lea Brandt', 'Lea', 'rheintal.example', rheintal.id),
  miaKuhn: person('mia-kuhn', 'Mia Kuhn', 'Mia', 'rheintal.example', rheintal.id),
  nilsOtt: person('nils-ott', 'Nils Ott', 'Nils', 'rheintal.example', rheintal.id),
  lenaSchuster: person('lena-schuster', 'Lena Schuster', 'Lena', 'saar.example', saar.id, 'admin'),
  henrikLang: person(
    'henrik-lang',
    'Henrik Lang',
    'Henrik',
    'halder.example',
    hollmann.halder.id,
    'admin',
  ),
} as const;

/** Halder Maschinenbau: zweiter Kunde von Rheintal in Reziproq, eigene Akte, kein Querfluss */
const halderRelationshipId = nid(399);

const meetings = [
  {
    id: nid(501),
    relationshipId: rheintal.relationshipId,
    type: 'jbp' as const,
    // TE-01 (K3-b.3, E-K3-11): wie in der Vorlage Termin-Briefing, aus Outlook über das Add-in, in
    // Teams; Beiträge bis Fr 27.11. 12:00 (Drehbuch K3 Schritt 5), Transkript eingeschaltet
    title: 'JBP mit Rheintal Elektronik',
    // Fr 04.12.2026, 10:00 bis 12:00 in Berlin (Drehbuch K3: Präsentation 10:30, Ende 12:05)
    startsAt: new Date('2026-12-04T09:00:00.000Z'),
    durationMinutes: 120,
    location: 'Teams',
    visibility: 'shared' as const,
    source: 'outlook_addin' as const,
    onlineMeetingUrl: 'https://teams.example/hollmann/jbp-rheintal-2027',
    contributionsDue: new Date('2026-11-27T11:00:00.000Z'),
    transcriptOptIn: true,
  },
  {
    id: nid(502),
    relationshipId: rheintal.relationshipId,
    type: 'other' as const,
    title: 'Abstimmung Musterteile Starrflex',
    startsAt: new Date('2026-11-23T13:00:00.000Z'),
    durationMinutes: 30,
    location: null,
    visibility: 'shared' as const,
  },
  {
    id: nid(503),
    relationshipId: byKey('silesia').relationshipId,
    type: 'escalation' as const,
    title: 'Lieferverzug Gussteile',
    startsAt: new Date('2026-11-25T09:00:00.000Z'),
    durationMinutes: 45,
    location: null,
    visibility: 'shared' as const,
  },
  {
    id: nid(504),
    relationshipId: byKey('kessler').relationshipId,
    type: 'quarterly_review' as const,
    title: 'Quartalsgespräch Kessler',
    startsAt: new Date('2026-11-26T08:00:00.000Z'),
    durationMinutes: 60,
    location: null,
    visibility: 'shared' as const,
  },
  {
    // K2-f.2 (E-K2-42, Vorlage K2-Feedback): QBR Q1 2027, Mi 14.04.2027 10:00 in Berlin. Davor
    // bereitet Reziproq ab Mi 03.03.2027 den Puls Frühjahr 2027 vor (E-K2-39)
    id: nid(505),
    relationshipId: rheintal.relationshipId,
    type: 'quarterly_review' as const,
    title: 'QBR Q1 2027',
    startsAt: new Date('2027-04-14T08:00:00.000Z'),
    durationMinutes: 90,
    location: null,
    visibility: 'shared' as const,
  },
  {
    // WT-01 (K8-a.2, Drehbuch K8 Schritt 1): Erstmusterprüfung Starrflex bei Moldau PCB, Do 25.03.2027
    // 10:00 in Berlin; Annahme A1 der Hypothese H2. Die Regie „Erstmuster Moldau verschoben“ legt sie
    // auf Mo 31.05.2027
    id: nid(506),
    relationshipId: byKey('moldau').relationshipId,
    type: 'site_visit' as const,
    title: 'Erstmusterprüfung Starrflex',
    startsAt: new Date('2027-03-25T09:00:00.000Z'),
    durationMinutes: 120,
    location: 'Moldau PCB, Plzeň',
    visibility: 'shared' as const,
  },
];

export interface HollmannResult {
  organizations: number;
  people: number;
  relationships: number;
  spend2026Cents: number;
}

/** pnpm demo:hollmann: legt den Demo-Mandanten an oder bringt ihn auf den Stand des Seeds. */
export async function seedHollmann(
  db: Database,
  { nodeEnv }: { nodeEnv: string | undefined },
): Promise<HollmannResult> {
  if (nodeEnv === 'production') {
    throw new Error(
      'demo:hollmann ist nur für Vorführungen und bricht bei NODE_ENV=production ab.',
    );
  }
  return db.transaction(async (tx) => {
    // K1-g.1: Erst alles der Demo leeren (auch, was in Vorführungen entstanden ist), dann frisch
    // einspielen; zum Schluss hält „start“ genau diesen Stand fest, den das Zurücksetzen lädt.
    await tx.execute(sql`select app_demo_leeren(${hollmann.org.id}::uuid)`);
    const supplierOrgs = hollmannSuppliers.map(({ id, name, country }) => ({
      id,
      name,
      country,
    }));
    const orgs = [hollmann.org, hollmann.halder, ...supplierOrgs].map((org) => ({
      ...org,
      isDemo: true,
      demoNow: hollmannStart,
    }));
    await tx
      .insert(organization)
      .values(orgs.map((org) => ({ ...org, aiMode: 'replay' as const })))
      .onConflictDoUpdate({
        target: organization.id,
        set: {
          name: sql`excluded.name`,
          country: sql`excluded.country`,
          isDemo: true,
          demoNow: hollmannStart,
        },
      });
    await tx
      .insert(organizationFeature)
      .values([
        { organizationId: hollmann.org.id, feature: 'buyer' as const },
        { organizationId: hollmann.halder.id, feature: 'buyer' as const },
      ])
      .onConflictDoNothing();

    const people = [...Object.values(hollmannPeople), ...Object.values(supplierPeople)];
    await tx
      .insert(appUser)
      .values(
        people.map((entry) => ({
          id: entry.id,
          name: entry.name,
          givenName: entry.givenName,
          email: entry.email,
          organizationId: entry.orgId,
          orgRole: entry.orgRole,
          isControlling: 'isControlling' in entry ? entry.isControlling : false,
          rolesImportedAt: hollmannStart,
        })),
      )
      .onConflictDoUpdate({
        target: appUser.id,
        set: {
          name: sql`excluded.name`,
          givenName: sql`excluded.given_name`,
          email: sql`excluded.email`,
          organizationId: sql`excluded.organization_id`,
          orgRole: sql`excluded.org_role`,
          isControlling: sql`excluded.is_controlling`,
        },
      });

    const relationships = [
      ...hollmannSuppliers.map((entry) => ({
        id: entry.relationshipId,
        buyerOrgId: hollmann.org.id,
        supplierOrgId: entry.id,
      })),
      { id: halderRelationshipId, buyerOrgId: hollmann.halder.id, supplierOrgId: rheintal.id },
    ];
    await tx
      .insert(relationship)
      .values(relationships.map((entry) => ({ ...entry, status: 'active' as const })))
      .onConflictDoUpdate({ target: relationship.id, set: { status: sql`excluded.status` } });
    await tx
      .insert(relationshipSide)
      .values(
        hollmannSuppliers.map((entry) => ({
          relationshipId: entry.relationshipId,
          orgId: hollmann.org.id,
          externalRef: entry.externalRef,
        })),
      )
      .onConflictDoUpdate({
        target: [relationshipSide.relationshipId, relationshipSide.orgId],
        set: { externalRef: sql`excluded.external_ref` },
      });

    // Spend 2026 wie in der Vorlage, 2025 etwas darunter (Jahresvergleich)
    await tx
      .insert(relationshipSpend)
      .values(
        hollmannSuppliers.flatMap((entry, index) =>
          [
            { year: 2026, amountCents: entry.spend2026 },
            {
              year: 2025,
              amountCents: Math.round((entry.spend2026 * (90 + (index % 7))) / 100),
            },
          ].map((value) => ({
            ...value,
            relationshipId: entry.relationshipId,
            currency: 'EUR',
            source: 'seed' as const,
          })),
        ),
      )
      .onConflictDoUpdate({
        target: [
          relationshipSpend.relationshipId,
          relationshipSpend.year,
          relationshipSpend.kind,
          relationshipSpend.businessUnitId,
          relationshipSpend.materialGroupId,
        ],
        set: { amountCents: sql`excluded.amount_cents`, source: sql`excluded.source` },
      });

    // Teams neu setzen: SRO je Beziehung, Sponsorin Mara Weiß bei den strategischen, Ida Roth
    // (Qualität) und Jonas Feld (Leiterplatten) als Mitglieder; beim Lieferanten Rheintal und Saar.
    // K5-b.1 (E-K5-10): Mit Rheintal teilt Hollmann SRO und Sponsorin (wie die Regel aus PLT-05b);
    // die Akte von Rheintal nennt den SRO als Ansprechpartner.
    const relationshipIds = relationships.map((entry) => entry.id);
    await tx
      .delete(relationshipMember)
      .where(inArray(relationshipMember.relationshipId, relationshipIds));
    const sharedWith = (key: string) =>
      key === 'rheintal' ? { visibility: 'shared' as const } : {};
    const hollmannTeam = hollmannSuppliers.flatMap((entry) => [
      {
        relationshipId: entry.relationshipId,
        orgId: hollmann.org.id,
        userId: entry.sro,
        teamRole: 'sro' as const,
        ...sharedWith(entry.key),
      },
      ...(['rheintal', 'silesia'].includes(entry.key)
        ? [
            {
              relationshipId: entry.relationshipId,
              orgId: hollmann.org.id,
              userId: hollmannPeople.maraWeiss.id,
              teamRole: 'sponsor' as const,
              ...sharedWith(entry.key),
            },
          ]
        : []),
      ...(['rheintal', 'silesia', 'kessler'].includes(entry.key)
        ? [
            {
              relationshipId: entry.relationshipId,
              orgId: hollmann.org.id,
              userId: hollmannPeople.idaRoth.id,
              teamRole: 'member' as const,
            },
          ]
        : []),
      ...(entry.group === 'lp'
        ? [
            {
              relationshipId: entry.relationshipId,
              orgId: hollmann.org.id,
              userId: hollmannPeople.jonasFeld.id,
              teamRole: 'member' as const,
            },
          ]
        : []),
    ]);
    const supplierTeam = [
      {
        relationshipId: rheintal.relationshipId,
        orgId: rheintal.id,
        userId: supplierPeople.kimKaiser.id,
        teamRole: 'sponsor' as const,
        // K2-c.2: Kim Kaiser ist für Hollmann sichtbar („Team beider Seiten“, Vorlage L-Ueberblick)
        visibility: 'shared' as const,
        memberName: supplierPeople.kimKaiser.name,
      },
      {
        relationshipId: rheintal.relationshipId,
        orgId: rheintal.id,
        userId: supplierPeople.tomWeber.id,
        teamRole: 'sro' as const,
      },
      {
        relationshipId: rheintal.relationshipId,
        orgId: rheintal.id,
        userId: supplierPeople.leaBrandt.id,
        teamRole: 'member' as const,
      },
      {
        relationshipId: rheintal.relationshipId,
        orgId: rheintal.id,
        userId: supplierPeople.miaKuhn.id,
        teamRole: 'member' as const,
      },
      {
        relationshipId: rheintal.relationshipId,
        orgId: rheintal.id,
        userId: supplierPeople.nilsOtt.id,
        teamRole: 'member' as const,
      },
      {
        relationshipId: saar.relationshipId,
        orgId: saar.id,
        userId: supplierPeople.lenaSchuster.id,
        teamRole: 'sro' as const,
      },
      {
        relationshipId: halderRelationshipId,
        orgId: hollmann.halder.id,
        userId: supplierPeople.henrikLang.id,
        teamRole: 'sro' as const,
      },
      {
        relationshipId: halderRelationshipId,
        orgId: rheintal.id,
        userId: supplierPeople.tomWeber.id,
        teamRole: 'sro' as const,
      },
    ];
    await tx.insert(relationshipMember).values([...hollmannTeam, ...supplierTeam]);

    // Warengruppen als Kerndaten je Lieferant (CLAUDE.md); Strategien kommen erst mit K6 (G-9)
    await tx
      .insert(materialGroup)
      .values(
        Object.values(groups).map((group) => ({
          id: group.id,
          orgId: hollmann.org.id,
          name: group.name,
          code: group.code,
          leadUserId: group.lead,
          ...(group.code === 'LP' ? { commodityManagerUserId: hollmannPeople.jonasFeld.id } : {}),
        })),
      )
      .onConflictDoUpdate({
        target: materialGroup.id,
        set: {
          name: sql`excluded.name`,
          leadUserId: sql`excluded.lead_user_id`,
          commodityManagerUserId: sql`excluded.commodity_manager_user_id`,
        },
      });
    await tx.delete(materialGroupMember).where(
      inArray(
        materialGroupMember.materialGroupId,
        Object.values(groups).map((group) => group.id),
      ),
    );
    await tx.insert(materialGroupMember).values([
      ...Object.values(groups).map((group, index) => ({
        id: nid(150 + index),
        orgId: hollmann.org.id,
        materialGroupId: group.id,
        userId: group.lead,
        role: 'lead' as const,
      })),
      {
        id: nid(170),
        orgId: hollmann.org.id,
        materialGroupId: groups.lp.id,
        userId: hollmannPeople.jonasFeld.id,
        role: 'commodity_manager' as const,
      },
      {
        id: nid(171),
        orgId: hollmann.org.id,
        materialGroupId: groups.lp.id,
        userId: janLuka.id,
        role: 'buyer' as const,
      },
    ]);
    await tx
      .insert(relationshipMaterialGroup)
      .values(
        hollmannSuppliers.map((entry, index) => ({
          id: nid(400 + index),
          relationshipId: entry.relationshipId,
          materialGroupId: groups[entry.group].id,
          isPrimary: true,
        })),
      )
      .onConflictDoUpdate({
        target: relationshipMaterialGroup.id,
        set: { materialGroupId: sql`excluded.material_group_id`, isPrimary: true },
      });

    // Termine der Woche und der JBP Rheintal (Drehbuch K1 und K3)
    await tx
      .insert(meeting)
      .values(
        meetings.map((entry) => ({
          ...entry,
          ownerOrgId: hollmann.org.id,
          status: 'planned' as const,
          createdBy: janLuka.id,
          createdByName: janLuka.name,
          createdAt: hollmannStart,
        })),
      )
      .onConflictDoUpdate({
        target: meeting.id,
        set: {
          title: sql`excluded.title`,
          startsAt: sql`excluded.starts_at`,
          durationMinutes: sql`excluded.duration_minutes`,
          status: sql`excluded.status`,
          location: sql`excluded.location`,
          source: sql`excluded.source`,
          onlineMeetingUrl: sql`excluded.online_meeting_url`,
          contributionsDue: sql`excluded.contributions_due`,
          transcriptOptIn: sql`excluded.transcript_opt_in`,
        },
      });

    // Im Demo eingeschaltet (DM-01): Termin-Briefing (KI-07), Transkripte mit Betriebsvereinbarung
    const settings = [
      { key: 'ai_workers' as const, value: { meeting_brief: { enabled: true } } },
      { key: 'transcripts_enabled' as const, value: true },
      { key: 'works_agreement_confirmed_at' as const, value: hollmannStart.toISOString() },
      { key: 'works_agreement_confirmed_by' as const, value: hollmannPeople.saraOst.id },
    ];
    await tx
      .insert(orgSetting)
      .values(settings.map((entry) => ({ ...entry, orgId: hollmann.org.id, updatedBy: actor })))
      .onConflictDoUpdate({
        target: [orgSetting.orgId, orgSetting.key],
        set: { value: sql`excluded.value`, updatedBy: actor },
      });

    // Domains der Lieferanten (IN-03, K1-g.4): Mails und Einladungen finden darüber ihre Beziehung,
    // etwa das Signal „Mail von Kim Kaiser“ der Regie
    const domains: [string, string][] = [
      ['rheintal', 'rheintal.example'],
      ['silesia', 'silesia.example'],
      ['kessler', 'kessler.example'],
      ['nordwerk', 'nordwerk.example'],
      ['moravia', 'moravia.example'],
      ['alpenKunststoff', 'alpen-kunststoff.example'],
      ['saar', 'saar.example'],
    ];
    await tx.insert(supplierDomain).values(
      domains.map(([key, domain], index) => ({
        id: nid(700 + index),
        orgId: hollmann.org.id,
        relationshipId: byKey(key).relationshipId,
        domain,
        source: 'manual' as const,
      })),
    );

    // Ansprechpartner der Lieferanten aus Sicht von Hollmann (DM-01): Rheintal und Saar Circuits
    const contacts: [string, { name: string; email: string }, string | null][] = [
      ['rheintal', supplierPeople.kimKaiser, 'Geschäftsführerin'],
      ['rheintal', supplierPeople.tomWeber, 'Key Account'],
      ['rheintal', supplierPeople.leaBrandt, null],
      ['rheintal', supplierPeople.miaKuhn, null],
      ['rheintal', supplierPeople.nilsOtt, 'Qualität'],
      ['saar', supplierPeople.lenaSchuster, 'Key Account'],
    ];
    await tx.insert(supplierContact).values(
      contacts.map(([key, entry, role], index) => ({
        id: nid(720 + index),
        relationshipId: byKey(key).relationshipId,
        name: entry.name,
        email: entry.email,
        function: role,
      })),
    );

    // Drehbuch K1 „Morgen mit Reziproq“ (K1-g.3): Fokus, Erledigt und Kurz prüfen von Jan-Luka
    const contact = (entry: { id: string; name: string; email: string }) => ({
      id: entry.id,
      name: entry.name,
      email: entry.email,
    });
    await seedMorning(tx, {
      nid,
      orgId: hollmann.org.id,
      janLuka: { id: janLuka.id, name: janLuka.name },
      supplier: (key) => {
        const found = byKey(key);
        return { orgId: found.id, relationshipId: found.relationshipId, name: found.name };
      },
      rheintalPeople: {
        nilsOtt: contact(supplierPeople.nilsOtt),
        tomWeber: contact(supplierPeople.tomWeber),
        leaBrandt: contact(supplierPeople.leaBrandt),
        miaKuhn: contact(supplierPeople.miaKuhn),
      },
      jbpMeetingId: nid(501),
    });
    // Zusagen 2026 zwischen Hollmann und Rheintal (K2-a.5): Quote 90 zu 78 %, sechs offene
    const person = (entry: { id: string; name: string }) => ({ id: entry.id, name: entry.name });
    await seedCommitments(tx, {
      nid,
      hollmannOrgId: hollmann.org.id,
      rheintal: { orgId: rheintal.id, relationshipId: rheintal.relationshipId },
      janLuka: person(janLuka),
      hollmann: {
        idaRoth: person(hollmannPeople.idaRoth),
        jonasFeld: person(hollmannPeople.jonasFeld),
        saraOst: person(hollmannPeople.saraOst),
      },
      rheintalPeople: {
        kimKaiser: person(supplierPeople.kimKaiser),
        tomWeber: person(supplierPeople.tomWeber),
        nilsOtt: person(supplierPeople.nilsOtt),
        leaBrandt: person(supplierPeople.leaBrandt),
        miaKuhn: person(supplierPeople.miaKuhn),
      },
    });
    // Akte Rheintal, Sicht Gemeinsam (K2-c.1): Scorecard am Plan 2026 nach L-Ueberblick
    await seedAkte(tx, {
      nid,
      hollmannOrgId: hollmann.org.id,
      hollmannName: hollmann.org.name,
      rheintal: {
        orgId: rheintal.id,
        relationshipId: rheintal.relationshipId,
        name: rheintal.name,
      },
      plan2026: nid(850),
      janLuka: person(janLuka),
      idaRoth: person(hollmannPeople.idaRoth),
      kimKaiser: person(supplierPeople.kimKaiser),
      tomWeber: person(supplierPeople.tomWeber),
    });
    // Akte Rheintal, Sicht Nur für dich (K2-c.3): Gesprächspaare und Notizen nach K2-Akte-Privat
    await seedAktePrivate(tx, {
      nid,
      hollmannOrgId: hollmann.org.id,
      relationshipId: rheintal.relationshipId,
      janLuka: person(janLuka),
      saraOst: person(hollmannPeople.saraOst),
      jonasFeld: person(hollmannPeople.jonasFeld),
      idaRoth: person(hollmannPeople.idaRoth),
      tomBerg: person(hollmannPeople.tomBerg),
      // Ansprechpartner von Rheintal wie oben unter supplier_contact (nid 721 bis 723)
      contacts: {
        tomWeber: { id: nid(721), name: supplierPeople.tomWeber.name },
        leaBrandt: { id: nid(722), name: supplierPeople.leaBrandt.name },
        miaKuhn: { id: nid(723), name: supplierPeople.miaKuhn.name },
      },
    });
    // Akte Rheintal, Spielregeln „Strategisch“ geteilt (K2-c.5): Blatt Spielregeln, Pflichten in
    // Von Rheintal, Plan und Spielregeln in Gemeinsam
    await seedAkteRules(tx, {
      nid,
      hollmannOrgId: hollmann.org.id,
      relationshipId: rheintal.relationshipId,
      saraOst: person(hollmannPeople.saraOst),
      typeDescription:
        'Hohes Versorgungsrisiko und hoher Wertbeitrag: gemeinsam planen und entwickeln.',
    });
    // Portfolio für die Seite Lieferanten (K2-b.2): Segmentmodell 2 × 2, 46 Lieferanten,
    // Segmente, Fokus, Runde 2027 (K2-e.1), Zusagequoten und offene Zusagen
    await seedPortfolio(tx, {
      nid,
      hollmannOrgId: hollmann.org.id,
      people: {
        janLuka: person(janLuka),
        saraOst: person(hollmannPeople.saraOst),
        idaRoth: person(hollmannPeople.idaRoth),
        jonasFeld: person(hollmannPeople.jonasFeld),
        tomBerg: person(hollmannPeople.tomBerg),
        maxKlein: person(hollmannPeople.maxKlein),
        paulHahn: person(hollmannPeople.paulHahn),
      },
      supplier: (key) => {
        const found = byKey(key);
        return {
          orgId: found.id,
          relationshipId: found.relationshipId,
          name: found.name,
          sro: found.sro,
        };
      },
    });
    // Feedback mit Rheintal (K2-f.1, E-K2-36): drei Wellen, Zusage und Thema aus der Lücke
    const invitee = (entry: { id: string; name: string; email: string }) => ({
      id: entry.id,
      name: entry.name,
      email: entry.email,
    });
    await seedFeedback(tx, {
      nid,
      hollmannOrgId: hollmann.org.id,
      rheintal: { orgId: rheintal.id, relationshipId: rheintal.relationshipId },
      forecastCommitmentId: nid(842),
      plan2026: nid(850),
      janLuka: invitee(janLuka),
      saraOst: invitee(hollmannPeople.saraOst),
      kimKaiser: invitee(supplierPeople.kimKaiser),
      hollmann: [
        hollmannPeople.saraOst,
        hollmannPeople.tomBerg,
        janLuka,
        hollmannPeople.idaRoth,
        hollmannPeople.jonasFeld,
        hollmannPeople.maraWeiss,
        hollmannPeople.paulHahn,
        hollmannPeople.maxKlein,
      ].map(invitee),
      rheintalPeople: [
        supplierPeople.kimKaiser,
        supplierPeople.nilsOtt,
        supplierPeople.tomWeber,
        supplierPeople.leaBrandt,
        supplierPeople.miaKuhn,
      ].map(invitee),
    });
    // Lieferantenplan 2027 und Mandat Rheintal als Entwurf (K2-g.1, E-K2-52, Vorlage K2-Mandat)
    await seedMandate(tx, {
      nid,
      hollmannOrgId: hollmann.org.id,
      rheintal: { relationshipId: rheintal.relationshipId },
      materialGroupId: groups.lp.id,
      ruleSetId: nid(1740),
      saraOst: person(hollmannPeople.saraOst),
      janLuka: person(janLuka),
      maraWeiss: person(hollmannPeople.maraWeiss),
    });
    // Rheintal in Reziproq (K2-f.4, E-K2-50): Einladung von Lea Brandt, Entwurf für Nils Ott
    await seedInvitations(tx, {
      nid,
      hollmannOrgId: hollmann.org.id,
      rheintal: { relationshipId: rheintal.relationshipId, name: rheintal.name },
      janLuka: { id: janLuka.id, name: janLuka.name },
      // Ansprechpartner wie oben unter supplier_contact (nid 722 und 724)
      leaBrandt: {
        id: nid(722),
        name: supplierPeople.leaBrandt.name,
        email: supplierPeople.leaBrandt.email,
        function: null,
      },
      nilsOtt: {
        id: nid(724),
        name: supplierPeople.nilsOtt.name,
        email: supplierPeople.nilsOtt.email,
        function: 'Qualität',
      },
      commitment: {
        id: nid(840),
        title: '8D-Bericht Charge 4711',
        dueDate: '2026-11-05',
        reminders: 2,
      },
    });
    // JBP mit Rheintal nach Vorlage Termin-Briefing (K3-b.3, E-K3-11, E-K3-15)
    const named = (entry: { id: string; name: string }) => ({ id: entry.id, name: entry.name });
    await seedJbp(tx, {
      nid,
      orgId: hollmann.org.id,
      jbpMeetingId: nid(501),
      rheintal: { orgId: rheintal.id, relationshipId: rheintal.relationshipId },
      buyer: {
        janLuka: named(janLuka),
        saraOst: named(hollmannPeople.saraOst),
        idaRoth: named(hollmannPeople.idaRoth),
        jonasFeld: named(hollmannPeople.jonasFeld),
      },
      supplier: {
        tomWeber: { id: supplierPeople.tomWeber.id, name: supplierPeople.tomWeber.name },
        leaBrandt: { name: supplierPeople.leaBrandt.name },
        miaKuhn: { name: supplierPeople.miaKuhn.name },
      },
      briefRun: nid(693),
      briefAt: new Date('2026-11-20T14:10:00+01:00'),
      commitments: { eightD: nid(840) },
      // Liefertreue Oktober von Tom Weber (hollmann-akte.ts, nid 1709), Prognose Q4 und
      // Kapazitätsmeldung Q4 (hollmann-zusagen.ts, nid 808 und 828), Notiz von Jonas Feld (nid 1731)
      found: {
        deliveryOctober: nid(1709),
        forecastQ4: nid(808),
        copperNote: nid(1731),
        capacityQ4: nid(828),
      },
    });
    // WK-01 (K4-a.3, K4-b.1): Wertzahlen der Vorlagen und des Drehbuchs K4, gerechnet von der Engine
    await seedValue(tx, {
      nid,
      orgId: hollmann.org.id,
      janLuka: named(janLuka),
      saraOst: named(hollmannPeople.saraOst),
      controlling: hollmannPeople.ninaGraf,
      relationships: Object.fromEntries(valueKeys.map((key) => [key, byKey(key)])) as Record<
        (typeof valueKeys)[number],
        Supplier
      >,
      plans: { rheintal: nid(850), silesia: nid(1600) },
    });
    // WK-01 (K4-d.1): Reibung, 23 Eilabrufe bei Rheintal in 12 Monaten (E-K4-3, E-K4-20)
    await seedFriction(tx, { nid, orgId: hollmann.org.id, rheintal: byKey('rheintal') });
    // WK-01 (K4-d.2): Wertfinder, Monatslauf am 23.11. 06:10, 11 Potenziale (E-K4-21)
    await seedValueFinder(tx, {
      nid,
      orgId: hollmann.org.id,
      janLuka: { id: janLuka.id },
      supplier: (key) => byKey(key),
    });
    // LP-01 (K5-b.1, E-K5-9): Nur für dich bei Rheintal, Kundenwert und Notizen je Kunde
    await seedSupplierAkte(tx, {
      nid,
      hollmann: byKey('rheintal').relationshipId,
      halder: halderRelationshipId,
      kimKaiser: named(supplierPeople.kimKaiser),
      tomWeber: named(supplierPeople.tomWeber),
      leaBrandt: named(supplierPeople.leaBrandt),
      miaKuhn: named(supplierPeople.miaKuhn),
    });
    // K5-e.5 (LA-01 KN-50): Selbstauskunft von Halder, bei Rheintal vorausgefüllt in Kurz prüfen
    await seedSelfAssessment(tx, {
      nid,
      halder: halderRelationshipId,
      halderOrgId: hollmann.halder.id,
      rheintalOrgId: rheintal.id,
      henrikLang: named(supplierPeople.henrikLang),
      kimKaiser: named(supplierPeople.kimKaiser),
    });
    // WB-01 (K4-f.1, E-K4-31, E-K0-34): Bericht September gesendet am 05.10. an Mara Weiß, Bericht
    // Oktober als Entwurf (Frist Mo 30.11.)
    await seedValueReports(tx, {
      nid,
      orgId: hollmann.org.id,
      sender: named(hollmannPeople.saraOst),
      recipient: named(hollmannPeople.maraWeiss),
    });
    // E-K3-38 (K3-f.3): Aufzeichnungen der KI; sie bleiben beim Zurücksetzen (DM-01)
    // GP-01 (K4-e.1, E-K4-28): Gemeinsamer Plan Rheintal 2026 gilt als Version 2, freigegeben von
    // Mara Weiß (intern) und Kim Kaiser (Rheintal); Version 1 eingefroren
    await seedPlanVersions(tx, {
      hollmannOrgId: hollmann.org.id,
      rheintal: { orgId: byKey('rheintal').id, relationshipId: byKey('rheintal').relationshipId },
      plan: nid(850),
      sponsor: named(hollmannPeople.maraWeiss),
      supplierLead: named(supplierPeople.kimKaiser),
    });
    // ST-01 (K6-a, E-K6-7): Strategie Leiterplatten 2027, Version 2 gilt, Version 3 im Entwurf
    await seedStrategy(tx, {
      nid,
      orgId: hollmann.org.id,
      materialGroupId: groups.lp.id,
      saraOst: hollmannPeople.saraOst.id,
      jonasFeld: hollmannPeople.jonasFeld.id,
    });
    // ST-01 (K6-f, E-K0-18): Ziele je Warengruppe, Strategien Guss (gilt) und Kunststoff (Entwurf)
    await seedCategoryStrategies(tx, {
      nid,
      orgId: hollmann.org.id,
      groups: { lp: groups.lp.id, gu: groups.gu.id, ku: groups.ku.id, lo: groups.lo.id },
      people: {
        paulHahn: hollmannPeople.paulHahn.id,
        maxKlein: hollmannPeople.maxKlein.id,
        idaRoth: hollmannPeople.idaRoth.id,
        tomBerg: hollmannPeople.tomBerg.id,
        jonasFeld: hollmannPeople.jonasFeld.id,
      },
    });
    // MS-01 (K6-e, E-K6-16): Kupferindex (Demo-Daten), Kostenstruktur, Vertragsangaben, zwei Signale
    await seedMarket(tx, {
      nid,
      orgId: hollmann.org.id,
      materialGroupId: groups.lp.id,
      owner: hollmannPeople.jonasFeld.id,
      relationships: {
        rheintal: rheintal.relationshipId,
        saar: saar.relationshipId,
        moldau: byKey('moldau').relationshipId,
        donau: byKey('donau').relationshipId,
      },
    });
    // SZ-01 (K8-c.1): Modell der Anteile Leiterplatten 2028
    await seedShares(tx, {
      nid,
      orgId: hollmann.org.id,
      materialGroupId: groups.lp.id,
      relationships: {
        rheintal: rheintal.relationshipId,
        saar: saar.relationshipId,
        moldau: byKey('moldau').relationshipId,
        weser: byKey('weser').relationshipId,
      },
    });
    // WZ-01 (K8-b.1): Kostenmodell Mehrlagen und Ist je Lieferant
    await seedShouldCost(tx, {
      nid,
      orgId: hollmann.org.id,
      materialGroupId: groups.lp.id,
      owner: hollmannPeople.jonasFeld.id,
      relationships: {
        rheintal: rheintal.relationshipId,
        saar: saar.relationshipId,
        moldau: byKey('moldau').relationshipId,
        weser: byKey('weser').relationshipId,
      },
    });
    await seedRecordings(tx);
    await tx.execute(sql`select app_demo_schnappschuss(${hollmann.org.id}::uuid, 'start')`);
    return {
      organizations: orgs.length,
      people: people.length,
      relationships: relationships.length,
      spend2026Cents: hollmannSuppliers.reduce((total, entry) => total + entry.spend2026, 0),
    };
  });
}
