import { and, eq, sql } from 'drizzle-orm';
import {
  aiDraft,
  aiSource,
  businessUnit,
  commitment,
  hint,
  jbp,
  kpiValue,
  organization,
  rating,
  ratingAssignment,
  relationship,
  relationshipBusinessUnit,
  relationshipSide,
  relationshipSpend,
  scorecard,
  scorecardKpi,
  segmentationRound,
  segmentCriterion,
  segmentDecision,
  segmentModel,
  segmentType,
} from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// DM-01, BZ-01 (K2-b.2): Portfolio von Hollmann für die Seite Lieferanten (Vorlagen Lieferanten
// und K2-Segmente).
// - Segmentmodell 2 × 2 „Versorgungsrisiko × Wertbeitrag“ (E-K0-33): Strategisch, Entwickeln,
//   Absichern, Hebeln.
// - 46 Lieferanten im Portfolio: 16 aktive Beziehungen und 30 importierte ohne Anbindung (Entwurf,
//   E-K2-10). 38 bewertet: Strategisch 8 (18,4 Mio. €), Entwickeln 9 (4,3), Hebeln 9 (9,1),
//   Absichern 12 (6,2); ohne Bewertung 8, darunter Pearl River.
// - Kessler ist strittig: In der offenen Runde 2027 liegen seine drei Bewertungen bei Qualität bei
//   2, 4 und 5 (25, 75 und 100 Punkte), nach der letzten Entscheidung (SEG-07).
// - Acht Fokuslieferanten (E-K0-09), Zusagequoten wie in der Vorlage, offene Zusagen bei 11
//   Beziehungen. Alle Namen sind ausgedacht (G-10).
// - K2-b.3: Hinweis Silesia „Liefertreue 86 %“, belegt aus der Scorecard des Plans 2026; die
//   Segmente aus der Runde 2026 mit Bewertungen, Fokus mit Begründung. Ein Lauf der Regeln legt
//   keine offenen Hinweise an (Heute bleibt wie im Drehbuch K1).

type Person = { id: string; name: string };
type GroupKey = 'lp' | 'gu' | 'dt' | 'el' | 'ku' | 'se' | 'lo' | 'vp' | 'ka';
type Segment = 'strategisch' | 'entwickeln' | 'absichern' | 'hebeln';

export interface PortfolioRefs {
  nid: (n: number) => string;
  hollmannOrgId: string;
  people: Record<
    'janLuka' | 'saraOst' | 'idaRoth' | 'jonasFeld' | 'tomBerg' | 'maxKlein' | 'paulHahn',
    Person
  >;
  /** Organisation, Beziehung und SRO eines der 16 aktiven Lieferanten */
  supplier: (key: string) => { orgId: string; relationshipId: string; name: string; sro: string };
}

const mio = (value: number) => Math.round(value * 100_000_000);
const day = (date: string) => new Date(`${date}T11:00:00.000Z`);

/** Feld der Matrix: Zeile Versorgungsrisiko (impact), Spalte Wertbeitrag (quality) */
const cells: Record<Segment, { impact: number; quality: number }> = {
  strategisch: { impact: 2, quality: 2 },
  entwickeln: { impact: 2, quality: 1 },
  absichern: { impact: 1, quality: 2 },
  hebeln: { impact: 1, quality: 1 },
};

/** Segmente der 15 bewerteten aktiven Beziehungen; Pearl River ist ohne Bewertung */
const activeSegments: Record<string, Segment> = {
  rheintal: 'strategisch',
  silesia: 'strategisch',
  nordwerk: 'strategisch',
  saar: 'strategisch',
  alpenKunststoff: 'entwickeln',
  kessler: 'entwickeln',
  lombardia: 'hebeln',
  moravia: 'hebeln',
  moldau: 'hebeln',
  weser: 'hebeln',
  alpenSensorik: 'absichern',
  baltic: 'absichern',
  hanse: 'absichern',
  donau: 'absichern',
  elbe: 'absichern',
};

/**
 * Fokuslieferanten (E-K0-09), „Strategisch · 8“ in der Liste, mit Begründung: Ohne sie meldet die
 * Regel „Großlieferant automatisch Fokus“ (FS-01) jeden als Hinweis.
 */
const focusReasons: Record<string, string> = {
  rheintal: 'Einziger Lieferant der Mehrlagen-Leiterplatten für die Baureihe 2027',
  silesia: 'Gussgehäuse für alle Antriebe; ein Wechsel dauert mehr als ein Jahr',
  kessler: 'Präzisionswellen der neuen Baureihe, gemeinsam entwickelt',
  nordwerk: 'Zweite Quelle für Guss, sichert die Mengen bei Engpässen',
  saar: 'Leiterplatten der Steuerungen; ein Wechsel braucht die Freigabe des Kunden',
  pearlRiver: 'Elektronik für alle Steuergeräte, größter Lieferant',
  lombardia: 'Großguss für Getriebegehäuse, kaum andere Quellen in Europa',
  alpenSensorik: 'Sensoren mit eigener Zulassung; ein Wechsel verlangt eine neue Prüfung',
};
const focusKeys = Object.keys(focusReasons);

/** 30 importierte Lieferanten ohne Anbindung: Name, Land, Warengruppe, Spend 2026, Segment */
const imported: [string, string, GroupKey, number, Segment | null][] = [
  ['Ostwald Getriebe', 'DE', 'dt', 2.4, 'strategisch'],
  ['Brenner Elektromotoren', 'AT', 'el', 2.2, 'strategisch'],
  ['Tatra Schmiede', 'CZ', 'gu', 1.95, 'strategisch'],
  ['Wisła Odlewnia', 'PL', 'gu', 1.5, 'strategisch'],
  ['Vogel Federn', 'DE', 'dt', 0.3, 'entwickeln'],
  ['Lumen Optik', 'DE', 'se', 0.25, 'entwickeln'],
  ['Inntal Kunststoff', 'AT', 'ku', 0.2, 'entwickeln'],
  ['Brno Formenbau', 'CZ', 'ku', 0.2, 'entwickeln'],
  ['Pavia Componenti', 'IT', 'dt', 0.15, 'entwickeln'],
  ['Main Sensortechnik', 'DE', 'se', 0.15, 'entwickeln'],
  ['Donaudraht', 'HU', 'ka', 0.15, 'entwickeln'],
  ['Ruhr Stahlguss', 'DE', 'gu', 0.85, 'hebeln'],
  ['Rhône Usinage', 'FR', 'dt', 0.6, 'hebeln'],
  ['Tisza Kábel', 'HU', 'ka', 0.5, 'hebeln'],
  ['Ostsee Schaltungen', 'DE', 'lp', 0.5, 'hebeln'],
  ['Murtal Präzision', 'AT', 'dt', 0.4, 'hebeln'],
  ['Harz Etiketten', 'DE', 'vp', 0.24, 'absichern'],
  ['Lech Transport', 'DE', 'lo', 0.2, 'absichern'],
  ['Masuren Kühlteile', 'PL', 'ku', 0.18, 'absichern'],
  ['Isar Normteile', 'DE', 'dt', 0.17, 'absichern'],
  ['Sava Logistika', 'SI', 'lo', 0.16, 'absichern'],
  ['Neckar Lacke', 'DE', 'ku', 0.15, 'absichern'],
  ['Mosel Schrauben', 'DE', 'dt', 0.14, 'absichern'],
  ['Altmühl Elektronik', 'DE', 'el', 0.35, null],
  ['Weichsel Plast', 'PL', 'ku', 0.3, null],
  ['Etsch Fusioni', 'IT', 'gu', 0.28, null],
  ['Oder Verpackung', 'DE', 'vp', 0.12, null],
  ['Saale Kabel', 'DE', 'ka', 0.1, null],
  ['Drau Sensorik', 'AT', 'se', 0.09, null],
  ['Wiener Spedition', 'AT', 'lo', 0.08, null],
];

/** Zusagequoten 2026 je Seite wie in der Vorlage: [gehalten, fällig] */
const quotas: Record<
  string,
  { buyer: [number, number]; supplier: [number, number]; contact: string }
> = {
  silesia: { buyer: [5, 5], supplier: [3, 5], contact: 'Ewa Nowak' },
  kessler: { buyer: [7, 8], supplier: [4, 5], contact: 'Uwe Kessler' },
  alpenKunststoff: { buyer: [4, 4], supplier: [11, 12], contact: 'Lena Huber' },
  lombardia: { buyer: [5, 6], supplier: [6, 7], contact: 'Marco Ricci' },
  alpenSensorik: { buyer: [3, 3], supplier: [4, 4], contact: 'Paul Gruber' },
  moravia: { buyer: [3, 4], supplier: [2, 3], contact: 'Petra Dvořák' },
};

const buyerTitles = [
  'Forecast für das Quartal teilen',
  'Zeichnungsstand freigeben',
  'Rahmenmengen bestätigen',
  'Rückmeldung zu den Musterteilen',
  'Prüfplan abstimmen',
  'Abrufplan für sechs Monate senden',
  'Lieferantentag ausrichten',
  'Änderungsantrag entscheiden',
];
const supplierTitles = [
  'Kapazitätsmeldung abgeben',
  'Lieferavis 48 Stunden vor Versand',
  'Musterteile liefern',
  '8D-Bericht vorlegen',
  'Ersatzlieferung stellen',
  'Prüfbericht senden',
  'Preisblatt für 2027 vorlegen',
  'Liefertermine bestätigen',
  'Verpackungsvorschrift umsetzen',
  'Erstbemusterung abschließen',
  'Zertifikat erneuern',
  'Notfallplan aktualisieren',
];

/** Offene Zusagen bei 11 Beziehungen (Rheintal hat seine sechs aus K2-a.5), alle nach dem 7.12. */
const openCommitments: [string, 'buyer' | 'supplier', string, string][] = [
  ['silesia', 'supplier', 'Ursachenanalyse Liefertreue vorlegen', '2026-12-11'],
  ['kessler', 'buyer', 'Zeichnungen für die Baureihe 2027 freigeben', '2026-12-18'],
  ['alpenKunststoff', 'supplier', 'Werkzeugplan für die neue Baureihe', '2026-12-15'],
  ['lombardia', 'supplier', 'Kapazitätsmeldung Q1 2027', '2027-01-15'],
  ['moravia', 'buyer', 'Feedback-Welle starten', '2026-12-10'],
  ['nordwerk', 'supplier', 'Scorecard-Werte Oktober bestätigen', '2026-12-09'],
  ['baltic', 'supplier', 'Transportplan Winter vorlegen', '2026-12-14'],
  ['saar', 'buyer', 'Bedarfsvorschau 2027 teilen', '2027-01-20'],
  ['moldau', 'supplier', 'Prüfbericht Lagenaufbau senden', '2026-12-17'],
  ['weser', 'supplier', 'Angebot Mehrlagen-Leiterplatten', '2027-01-29'],
];

/** Ansprechpartner der übrigen Lieferanten mit offener Zusage */
const otherContacts: Record<string, string> = {
  nordwerk: 'Jens Peters',
  baltic: 'Tomas Vaitkus',
  moldau: 'Jana Svobodová',
  weser: 'Ole Hansen',
};

export async function seedPortfolio(tx: TenantTransaction, refs: PortfolioRefs) {
  const { nid, hollmannOrgId, people } = refs;

  // ——— Segmentmodell 2 × 2 (E-K0-33), aktiv seit der Runde 2026
  const modelId = nid(1200);
  await tx.insert(segmentModel).values({
    id: modelId,
    orgId: hollmannOrgId,
    version: 1,
    status: 'active',
    gridSize: 2,
    impactLabel: 'Versorgungsrisiko',
    qualityLabel: 'Wertbeitrag',
    lowMax: 50,
    midMax: 100,
    createdAt: day('2026-01-12'),
    activatedAt: day('2026-01-15'),
  });
  await tx.insert(segmentCriterion).values([
    {
      modelId,
      axis: 'impact',
      key: 'versorgungsrisiko',
      name: 'Versorgungsrisiko',
      description:
        'Wie schwer sich Ausfall, Engpass oder Wechsel des Lieferanten auffangen lassen.',
      weight: 100,
      position: 1,
    },
    {
      modelId,
      axis: 'quality',
      key: 'wertbeitrag',
      name: 'Wertbeitrag',
      description: 'Beitrag zu Kosten, Produkt und Ergebnis von Hollmann.',
      weight: 35.71,
      position: 1,
    },
    {
      modelId,
      axis: 'quality',
      key: 'qualitaet',
      name: 'Qualität',
      description: 'Liefertreue, Fehlerquote und Reaktion auf Reklamationen.',
      weight: 35.71,
      position: 2,
    },
    {
      modelId,
      axis: 'quality',
      key: 'innovation',
      name: 'Innovation',
      description: 'Beitrag zu neuen Baureihen, Verfahren und Werkstoffen.',
      weight: 28.58,
      position: 3,
    },
  ]);
  await tx.insert(segmentType).values([
    {
      modelId,
      impactLevel: cells.strategisch.impact,
      qualityLevel: cells.strategisch.quality,
      name: 'Strategisch',
      description:
        'Hohes Versorgungsrisiko und hoher Wertbeitrag: gemeinsam planen und entwickeln.',
      triageWeight: 2,
    },
    {
      modelId,
      impactLevel: cells.entwickeln.impact,
      qualityLevel: cells.entwickeln.quality,
      name: 'Entwickeln',
      description:
        'Hohes Versorgungsrisiko, noch geringer Wertbeitrag: den Lieferanten gezielt entwickeln.',
      triageWeight: 1,
    },
    {
      modelId,
      impactLevel: cells.absichern.impact,
      qualityLevel: cells.absichern.quality,
      name: 'Absichern',
      description:
        'Geringes Versorgungsrisiko, hoher Wertbeitrag: Leistung sichern und Abhängigkeit vermeiden.',
      triageWeight: 1,
    },
    {
      modelId,
      impactLevel: cells.hebeln.impact,
      qualityLevel: cells.hebeln.quality,
      name: 'Hebeln',
      description:
        'Geringes Versorgungsrisiko und geringer Wertbeitrag: Mengen bündeln und Konditionen hebeln.',
      triageWeight: 1,
    },
  ]);

  // ——— Business Unit für Bewertungen (Pflicht je Zuteilung)
  const unitId = nid(1210);
  await tx
    .insert(businessUnit)
    .values({ id: unitId, orgId: hollmannOrgId, name: 'Antriebstechnik', code: 'AT' });

  // ——— 30 importierte Lieferanten ohne Anbindung (Entwurf)
  const portfolio = imported.map(([name, country, group, spend, segment], index) => ({
    orgId: nid(1000 + index),
    relationshipId: nid(1100 + index),
    name,
    country,
    group,
    spend,
    segment,
  }));
  // Organisationen bleiben beim Leeren der Demo stehen (app_demo_leeren); der Seed läuft beliebig oft
  await tx
    .insert(organization)
    .values(
      portfolio.map((entry) => ({
        id: entry.orgId,
        name: entry.name,
        country: entry.country,
        isDemo: true,
      })),
    )
    .onConflictDoUpdate({
      target: organization.id,
      set: { name: sql`excluded.name`, country: sql`excluded.country`, isDemo: true },
    });
  await tx.insert(relationship).values(
    portfolio.map((entry) => ({
      id: entry.relationshipId,
      buyerOrgId: hollmannOrgId,
      supplierOrgId: entry.orgId,
      status: 'draft' as const,
      createdAt: day('2026-01-20'),
    })),
  );
  await tx.insert(relationshipSide).values(
    portfolio.map((entry, index) => ({
      relationshipId: entry.relationshipId,
      orgId: hollmannOrgId,
      externalRef: `L-${String(71000 + index * 7)}`,
    })),
  );
  await tx.insert(relationshipSpend).values(
    portfolio.flatMap((entry) => [
      {
        relationshipId: entry.relationshipId,
        year: 2026,
        amountCents: mio(entry.spend),
        currency: 'EUR',
        source: 'seed' as const,
      },
      {
        relationshipId: entry.relationshipId,
        year: 2025,
        amountCents: Math.round(mio(entry.spend) * 0.94),
        currency: 'EUR',
        source: 'seed' as const,
      },
    ]),
  );
  // Ohne Warengruppe: Die Zahlen der Warengruppen-Seiten bleiben wie in DM-01 (G-9, erst ab K6)

  // ——— Business Unit für alle 46, Fokus für acht der aktiven
  const activeKeys = [...Object.keys(activeSegments), 'pearlRiver'];
  const allRelationships = [
    ...activeKeys.map((key) => refs.supplier(key).relationshipId),
    ...portfolio.map((entry) => entry.relationshipId),
  ];
  await tx
    .insert(relationshipBusinessUnit)
    .values(allRelationships.map((relationshipId) => ({ relationshipId, businessUnitId: unitId })));
  for (const key of focusKeys) {
    await tx
      .update(relationshipSide)
      .set({ isFocus: true, focusReason: focusReasons[key] ?? null })
      .where(
        and(
          eq(relationshipSide.relationshipId, refs.supplier(key).relationshipId),
          eq(relationshipSide.orgId, hollmannOrgId),
        ),
      );
  }

  // ——— Segmente aus der Runde 2026 (38 bewertet)
  const decided = [
    ...Object.entries(activeSegments).map(([key, segment]) => ({
      relationshipId: refs.supplier(key).relationshipId,
      segment,
    })),
    ...portfolio.flatMap((entry) =>
      entry.segment ? [{ relationshipId: entry.relationshipId, segment: entry.segment }] : [],
    ),
  ];
  await tx.insert(segmentDecision).values(
    decided.map((entry, index) => ({
      id: nid(1300 + index),
      relationshipId: entry.relationshipId,
      scope: 'total' as const,
      istImpactLevel: cells[entry.segment].impact,
      istQualityLevel: cells[entry.segment].quality,
      sollImpactLevel: cells[entry.segment].impact,
      sollQualityLevel: cells[entry.segment].quality,
      reason: 'Bewertungsrunde 2026',
      modelVersion: 1,
      decidedBy: people.saraOst.id,
      decidedAt: day('2026-03-20'),
      version: 1,
      origin: 'round' as const,
    })),
  );

  await seedRound2026(tx, refs, unitId);

  await seedRound2027(tx, refs, unitId);

  await seedSegmentProposal(tx, refs);

  // ——— Zusagen 2026 je Seite (Quoten der Vorlage) und offene Zusagen bei 11 Beziehungen
  let next = 1500;
  const rows: (typeof commitment.$inferInsert)[] = [];
  for (const [key, quota] of Object.entries(quotas)) {
    const found = refs.supplier(key);
    for (const side of ['buyer', 'supplier'] as const) {
      const [kept, due] = quota[side];
      for (let n = 0; n < due; n += 1) {
        const dueOn = `2026-${String(1 + Math.floor((n * 10) / due)).padStart(2, '0')}-${String(10 + (n % 15)).padStart(2, '0')}`;
        const isKept = n < kept;
        const byBuyer = side === 'buyer';
        const owner = byBuyer ? people.jonasFeld : { id: null, name: quota.contact };
        rows.push({
          id: nid(next++),
          relationshipId: found.relationshipId,
          ownerOrgId: byBuyer ? hollmannOrgId : found.orgId,
          visibility: 'shared',
          side,
          title:
            (byBuyer ? buyerTitles : supplierTitles)[
              n % (byBuyer ? buyerTitles.length : supplierTitles.length)
            ] ?? 'Zusage',
          ownerUserId: owner.id,
          ownerName: owner.name,
          dueOn,
          status: isKept ? 'kept' : 'missed',
          fulfilledEvidence: isKept
            ? {
                kind: byBuyer ? 'confirmation' : 'goods_receipt',
                byName: byBuyer ? quota.contact : people.janLuka.name,
                at: day(dueOn).toISOString(),
              }
            : null,
          doneAt: day(dueOn),
          sourceType: 'manual',
          confirmState: 'both_confirmed',
          createdBy: people.janLuka.id,
          createdByName: people.janLuka.name,
          createdAt: day('2026-01-08'),
        });
      }
    }
  }
  for (const [key, side, title, dueOn] of openCommitments) {
    const found = refs.supplier(key);
    const contact = quotas[key]?.contact ?? otherContacts[key] ?? 'Key Account';
    rows.push({
      id: nid(next++),
      relationshipId: found.relationshipId,
      ownerOrgId: side === 'buyer' ? hollmannOrgId : found.orgId,
      visibility: 'shared',
      side,
      title,
      ownerUserId: side === 'buyer' ? people.idaRoth.id : null,
      ownerName: side === 'buyer' ? people.idaRoth.name : contact,
      dueOn,
      status: 'open',
      sourceType: 'manual',
      confirmState: 'both_confirmed',
      createdBy: people.janLuka.id,
      createdByName: people.janLuka.name,
      createdAt: day('2026-11-10'),
    });
  }
  await tx.insert(commitment).values(rows);

  await seedSilesiaHint(tx, refs);
  await seedTakenHints(tx, refs);
}

/** Werte je Segment, die das Modell genau in dieses Feld rechnet (Grenze 50 Punkte) */
const values2026: Record<Segment, Record<string, number>> = {
  strategisch: { versorgungsrisiko: 75, wertbeitrag: 75, qualitaet: 75, innovation: 75 },
  entwickeln: { versorgungsrisiko: 75, wertbeitrag: 25, qualitaet: 50, innovation: 25 },
  absichern: { versorgungsrisiko: 25, wertbeitrag: 75, qualitaet: 75, innovation: 50 },
  hebeln: { versorgungsrisiko: 25, wertbeitrag: 25, qualitaet: 50, innovation: 25 },
};

type Values = Record<'versorgungsrisiko' | 'wertbeitrag' | 'qualitaet' | 'innovation', number>;
type Rater = keyof PortfolioRefs['people'];
type UserFunction =
  | 'purchasing'
  | 'quality'
  | 'engineering'
  | 'logistics'
  | 'programs'
  | 'after_sales';

/**
 * K2-e.1 (BZ-01, DM-01, Vorlagen K2-Segmente, K2-Bewertung, K2-Segment-Mappe): offene Runde 2027,
 * 18 Bewertungen bei sieben Lieferanten, 12 abgegeben. Kessler mit Qualität 2, 4 und 5 von Ida
 * Roth, Sara Ost und Tom Berg (strittig, E-K2-20). Jan-Luka hat Rheintal, Silesia, Nordwerk und
 * Lombardia aus vorausgefüllten Entwürfen abgegeben (drei unverändert, bei Nordwerk die Qualität); für
 * Baltic liegt seine vorausgefüllte Bewertung in Kurz prüfen (E-K2-21). Werte 1 bis 5 als 0 bis
 * 100 in Schritten von 25 (E-K2-19). Außer Kessler ist kein Lieferant strittig.
 */
async function seedRound2027(tx: TenantTransaction, refs: PortfolioRefs, unitId: string) {
  const { nid, hollmannOrgId, people } = refs;
  const roundId = nid(1400);
  await tx.insert(segmentationRound).values({
    id: roundId,
    orgId: hollmannOrgId,
    name: 'Bewertungsrunde 2027',
    dueDate: '2026-12-19',
    status: 'open',
    scope: 'portfolio',
    modelVersion: 1,
    createdBy: people.saraOst.id,
    createdAt: day('2026-11-02'),
    startedAt: day('2026-11-02'),
    // K2-e.4 (T2-I15): von Reziproq vorgeschlagen, von Sara Ost bestätigt; fünf Fokuslieferanten,
    // Baltic und Hanse hat sie von Hand ergänzt
    origin: 'reziproq',
    selection: (
      [
        ['rheintal', 'focus'],
        ['silesia', 'focus'],
        ['kessler', 'focus'],
        ['nordwerk', 'focus'],
        ['lombardia', 'focus'],
        ['baltic', 'added'],
        ['hanse', 'added'],
      ] as const
    ).map(([key, reason]) => ({ relationshipId: refs.supplier(key).relationshipId, reason })),
  });
  const strategic = values2026.strategisch as Values;
  const secure = values2026.absichern as Values;
  const entries: {
    id: string;
    supplier: string;
    rater: Rater;
    fn: UserFunction;
    values?: Values;
    submitted?: string;
    /** Aus einem vorausgefüllten Entwurf übernommen; mit Grund, wenn angepasst */
    prefilled?: { adjusted?: { key: keyof Values; reason: string } };
    /** Begründung zu Qualität (Kessler, K2-e.3) */
    qualityReason?: string;
  }[] = [
    // Kessler: weit auseinander bei Qualität (2, 4, 5), sonst einig
    // Begründungen zu Qualität wie in der Vorlage K2-Segment-Mappe
    ...(
      [
        [
          'idaRoth',
          'quality',
          25,
          '2026-11-12',
          'Reklamationen 2026 doppelt so hoch wie das Ziel, zwei 8D-Berichte überfällig.',
        ],
        ['saraOst', 'purchasing', 75, '2026-11-16', 'Reagiert schnell, wenn es ein Problem gibt.'],
        [
          'tomBerg',
          'engineering',
          100,
          '2026-11-19',
          'Bei Neuteilen kaum Ausfälle, sehr gute Muster.',
        ],
      ] as const
    ).map(([rater, fn, quality, submitted, reason], index) => ({
      id: nid(1410 + index),
      supplier: 'kessler',
      rater,
      fn,
      values: { versorgungsrisiko: 75, wertbeitrag: 50, qualitaet: quality, innovation: 50 },
      submitted,
      qualityReason: reason,
    })),
    // Rheintal: vier von vier, einig
    {
      id: nid(1450),
      supplier: 'rheintal',
      rater: 'janLuka',
      fn: 'purchasing',
      values: strategic,
      submitted: '2026-11-09',
      prefilled: {},
    },
    {
      id: nid(1451),
      supplier: 'rheintal',
      rater: 'saraOst',
      fn: 'programs',
      values: strategic,
      submitted: '2026-11-10',
    },
    {
      id: nid(1452),
      supplier: 'rheintal',
      rater: 'idaRoth',
      fn: 'quality',
      values: strategic,
      submitted: '2026-11-11',
    },
    {
      id: nid(1453),
      supplier: 'rheintal',
      rater: 'tomBerg',
      fn: 'engineering',
      values: strategic,
      submitted: '2026-11-13',
    },
    // Silesia, Nordwerk, Lombardia: Jan-Luka fertig, Paul Hahn offen
    {
      id: nid(1454),
      supplier: 'silesia',
      rater: 'janLuka',
      fn: 'purchasing',
      values: strategic,
      submitted: '2026-11-18',
      prefilled: {},
    },
    { id: nid(1455), supplier: 'silesia', rater: 'paulHahn', fn: 'programs' },
    {
      id: nid(1456),
      supplier: 'nordwerk',
      rater: 'janLuka',
      fn: 'purchasing',
      values: strategic,
      submitted: '2026-11-18',
      prefilled: {
        adjusted: {
          key: 'qualitaet',
          reason: 'Nordwerk hat die Gussfehler seit dem Sommer im Griff.',
        },
      },
    },
    { id: nid(1457), supplier: 'nordwerk', rater: 'paulHahn', fn: 'programs' },
    {
      id: nid(1458),
      supplier: 'lombardia',
      rater: 'janLuka',
      fn: 'purchasing',
      values: { versorgungsrisiko: 25, wertbeitrag: 25, qualitaet: 50, innovation: 25 },
      submitted: '2026-11-19',
      prefilled: {},
    },
    { id: nid(1459), supplier: 'lombardia', rater: 'paulHahn', fn: 'programs' },
    // Baltic: zwei von drei, Jan-Lukas Bewertung liegt vorausgefüllt in Kurz prüfen
    {
      id: nid(1460),
      supplier: 'baltic',
      rater: 'maxKlein',
      fn: 'logistics',
      values: secure,
      submitted: '2026-11-12',
    },
    {
      id: nid(1461),
      supplier: 'baltic',
      rater: 'idaRoth',
      fn: 'quality',
      values: secure,
      submitted: '2026-11-16',
    },
    { id: nid(1462), supplier: 'baltic', rater: 'janLuka', fn: 'purchasing' },
    // Hanse: null von zwei
    { id: nid(1463), supplier: 'hanse', rater: 'maxKlein', fn: 'logistics' },
    { id: nid(1464), supplier: 'hanse', rater: 'saraOst', fn: 'purchasing' },
  ];
  await tx.insert(ratingAssignment).values(
    entries.map((entry) => ({
      id: entry.id,
      roundId,
      relationshipId: refs.supplier(entry.supplier).relationshipId,
      businessUnitId: unitId,
      function: entry.fn,
      raterUserId: people[entry.rater].id,
      status: entry.submitted ? ('submitted' as const) : ('open' as const),
      createdAt: day('2026-11-02'),
    })),
  );
  // Vorausgefüllte Entwürfe, die Jan-Luka übernommen hat (Warum nicht leer: 3 von 4 unverändert)
  const history = { key: 'runde-2026', label: 'Bewertungsrunde 2026' };
  const prefilled = entries.filter((entry) => entry.prefilled);
  for (const [index, entry] of prefilled.entries()) {
    const values = entry.values as Values;
    const adjusted = entry.prefilled?.adjusted;
    const proposed = adjusted ? { ...values, [adjusted.key]: values[adjusted.key] - 25 } : values;
    await tx.insert(aiDraft).values({
      id: nid(1470 + index),
      orgId: hollmannOrgId,
      relationshipId: refs.supplier(entry.supplier).relationshipId,
      kind: 'rating_prefill',
      objectType: 'rating_assignment',
      objectId: entry.id,
      subject: `Deine Bewertung von ${refs.supplier(entry.supplier).name}, vorausgefüllt`,
      content: JSON.stringify({
        assignmentId: entry.id,
        criteria: Object.entries(proposed).map(([key, value]) => ({
          key,
          value: value / 25 + 1,
          reason: null,
          sources: [history],
        })),
      }),
      claims: [{ key: '1', text: 'Werte wie in der Bewertungsrunde 2026' }],
      model: 'rating_prefill',
      createdBy: people.janLuka.id,
      createdAt: day('2026-11-02'),
      status: 'accepted',
      edited: Boolean(adjusted),
      decidedBy: people.janLuka.id,
      decidedAt: day(entry.submitted as string),
    });
    await tx.insert(aiSource).values({
      id: nid(1490 + index),
      orgId: hollmannOrgId,
      draftId: nid(1470 + index),
      claimKey: '1',
      objectType: 'segmentation_round',
      objectId: nid(1420),
      excerpt: null,
      targetType: 'relationship',
      targetId: refs.supplier(entry.supplier).relationshipId,
      kind: 'own_data',
      title: history.label,
    });
  }
  await tx.insert(rating).values(
    entries.flatMap((entry) =>
      entry.values && entry.submitted
        ? Object.entries(entry.values).map(([criterionKey, value]) => {
            const adjusted = entry.prefilled?.adjusted?.key === criterionKey;
            const reason = adjusted ? (entry.prefilled?.adjusted?.reason ?? null) : null;
            return {
              assignmentId: entry.id,
              relationshipId: refs.supplier(entry.supplier).relationshipId,
              criterionKey,
              modelVersion: 1,
              ist: value,
              soll: value,
              ...(entry.prefilled
                ? {
                    origin: adjusted ? ('human' as const) : ('reziproq' as const),
                    originUserId: people.janLuka.id,
                    sources: adjusted ? null : [history],
                    rationale: reason,
                    deviationReason: reason,
                  }
                : {}),
              ...(entry.qualityReason && criterionKey === 'qualitaet'
                ? { rationale: entry.qualityReason }
                : {}),
              updatedAt: day(entry.submitted as string),
              submittedAt: day(entry.submitted as string),
            };
          })
        : [],
    ),
  );

  // Baltic: Jan-Lukas Bewertung vorausgefüllt (Vorlage K2-Bewertung), heute 06:14 in Kurz prüfen
  const baltic = refs.supplier('baltic');
  const balticDraft = nid(1478);
  const criteria = [
    {
      key: 'versorgungsrisiko',
      label: 'Versorgungsrisiko',
      value: 2,
      reason: 'Zwei weitere Spediteure mit Rahmenvertrag, Wechsel in etwa 6 Wochen.',
      sources: [{ key: 'vertraege', label: 'Verträge' }],
    },
    {
      key: 'wertbeitrag',
      label: 'Wertbeitrag',
      value: 3,
      reason: 'Kosten im Plan, 2026 keine Einsparidee von Baltic.',
      sources: [
        { key: 'spend', label: 'Spend' },
        { key: 'ziele-logistik', label: 'Ziele Logistik' },
      ],
    },
    {
      key: 'qualitaet',
      label: 'Qualität',
      value: 4,
      reason: 'Termintreue 96 %, 2 Transportschäden in 12 Monaten.',
      sources: [
        { key: 'wareneingang', label: 'Wareneingang' },
        { key: 'reklamationen', label: 'Reklamationen' },
      ],
    },
    {
      key: 'innovation',
      label: 'Innovation',
      value: 2,
      reason: 'Keine Vorschläge 2026, kein Termin außer der Preisrunde.',
      sources: [{ key: 'verlauf', label: 'Verlauf' }],
    },
  ];
  await tx.insert(aiDraft).values({
    id: balticDraft,
    orgId: hollmannOrgId,
    relationshipId: baltic.relationshipId,
    kind: 'rating_prefill',
    objectType: 'rating_assignment',
    objectId: nid(1462),
    subject: 'Deine Bewertung von Baltic Logistics, vorausgefüllt',
    content: JSON.stringify({
      assignmentId: nid(1462),
      criteria: criteria.map(({ label: _label, ...entry }) => entry),
    }),
    claims: criteria.map((entry, index) => ({
      key: String(index + 1),
      text: `${entry.label} ${entry.value}${entry.reason ? `: ${entry.reason}` : ''}`,
    })),
    model: 'rating_prefill',
    createdBy: people.janLuka.id,
    createdAt: new Date('2026-11-23T05:14:00.000Z'),
    reviewOrder: 5,
    reviewSeconds: 60,
  });
  // Jede Aussage mit Quelle (KI-03)
  await tx.insert(aiSource).values(
    criteria.flatMap((entry, index) =>
      entry.sources.map((source, position) => ({
        id: nid(1480 + index * 2 + position),
        orgId: hollmannOrgId,
        draftId: balticDraft,
        claimKey: String(index + 1),
        objectType: 'relationship',
        objectId: baltic.relationshipId,
        excerpt: null,
        targetType: 'relationship',
        targetId: baltic.relationshipId,
        kind: 'own_data' as const,
        title: source.label,
      })),
    ),
  );

  // Rheintal: vier von vier, entschieden: strategisch (bleibt)
  await tx.insert(segmentDecision).values({
    id: nid(1448),
    relationshipId: refs.supplier('rheintal').relationshipId,
    scope: 'total' as const,
    istImpactLevel: cells.strategisch.impact,
    istQualityLevel: cells.strategisch.quality,
    sollImpactLevel: cells.strategisch.impact,
    sollQualityLevel: cells.strategisch.quality,
    reason: 'Bewertungsrunde 2027',
    modelVersion: 1,
    decidedBy: people.janLuka.id,
    decidedAt: day('2026-11-20'),
    version: 2,
    origin: 'round' as const,
  });
}

/**
 * K2-b.3: Die Segmente der 15 bewerteten aktiven Beziehungen stammen aus der Bewertungsrunde
 * 2026 (abgeschlossen, je Beziehung die Bewertung des SRO). Ohne Bewertungen meldete die Regel
 * „Segment nur aus Spend“ (FS-01) jede Beziehung als Hinweis.
 */
async function seedRound2026(tx: TenantTransaction, refs: PortfolioRefs, unitId: string) {
  const { nid, hollmannOrgId, people } = refs;
  const roundId = nid(1420);
  await tx.insert(segmentationRound).values({
    id: roundId,
    orgId: hollmannOrgId,
    name: 'Bewertungsrunde 2026',
    dueDate: '2026-02-27',
    status: 'open',
    scope: 'portfolio',
    modelVersion: 1,
    createdBy: people.saraOst.id,
    createdAt: day('2026-01-15'),
    startedAt: day('2026-01-15'),
  });
  const entries = Object.entries(activeSegments).map(([key, segment], index) => ({
    id: nid(1430 + index),
    found: refs.supplier(key),
    segment,
  }));
  await tx.insert(ratingAssignment).values(
    entries.map((entry) => ({
      id: entry.id,
      roundId,
      relationshipId: entry.found.relationshipId,
      businessUnitId: unitId,
      function: 'purchasing' as const,
      raterUserId: entry.found.sro,
      status: 'submitted' as const,
      createdAt: day('2026-01-15'),
    })),
  );
  await tx.insert(rating).values(
    entries.flatMap((entry) =>
      Object.entries(values2026[entry.segment]).map(([criterionKey, value]) => ({
        assignmentId: entry.id,
        relationshipId: entry.found.relationshipId,
        criterionKey,
        modelVersion: 1,
        ist: value,
        soll: value,
        updatedAt: day('2026-02-20'),
        submittedAt: day('2026-02-20'),
      })),
    ),
  );
  // Geschlossen wird die Runde erst nach den Bewertungen (eine geschlossene nimmt keine mehr an)
  await tx
    .update(segmentationRound)
    .set({ status: 'closed', closedAt: day('2026-03-20') })
    .where(eq(segmentationRound.id, roundId));
}

/**
 * K2-b.3: Zwei Lagen, die die Regeln am 23.11. finden, hat Jan-Luka schon übernommen (in Arbeit):
 * das seit dem 05.11. überfällige 8D von Rheintal und die Abweichung der Bewertungen von Kessler.
 * So legt der tägliche Lauf keine offenen Hinweise an, und Heute bleibt wie im Drehbuch K1.
 */
async function seedTakenHints(tx: TenantTransaction, refs: PortfolioRefs) {
  const { nid, hollmannOrgId, people } = refs;
  const rheintal = refs.supplier('rheintal');
  const kessler = refs.supplier('kessler');
  await tx.insert(hint).values([
    {
      id: nid(1607),
      orgId: hollmannOrgId,
      relationshipId: rheintal.relationshipId,
      ruleKey: 'supplier_commitment_overdue',
      fingerprint: 'medium|1',
      severity: 'medium',
      // 2 (mittel) × 4,2/30,1 × 1,5 × 2 (Fokus) × 10 000
      score: 8372,
      title: 'Eine Zusage des Lieferanten ist überfällig',
      detail: { count: 1, days: 18 },
      evidence: {
        metric: 'Überfällige Zusagen des Lieferanten',
        values: [{ label: '8D-Bericht Charge 4711', value: '18 Tage' }],
        threshold: 'mehr als 14 Tage',
        refs: [{ objectType: 'commitment', objectId: nid(840), title: '8D-Bericht Charge 4711' }],
      },
      suggestedAction: 'Zusage nachfassen',
      status: 'in_progress',
      ownerUserId: people.janLuka.id,
      createdAt: day('2026-11-20'),
      firstSeenAt: day('2026-11-20'),
      lastSeenAt: new Date('2026-11-23T05:30:00.000Z'),
    },
    {
      id: nid(1608),
      orgId: hollmannOrgId,
      relationshipId: kessler.relationshipId,
      ruleKey: 'unexplained_deviation',
      // Größte Abweichung vom Mittel: Qualität 25 gegen 66,7 Punkte
      // E-K2-22: Spanne in Stufen (Qualität 2 bis 5), strittig ab 2
      fingerprint: '3',
      severity: 'medium',
      score: 3189,
      detail: { deviation: 3, threshold: 2 },
      suggestedAction: 'Annehmen',
      status: 'in_progress',
      ownerUserId: people.janLuka.id,
      createdAt: day('2026-11-19'),
      firstSeenAt: day('2026-11-19'),
      lastSeenAt: new Date('2026-11-23T05:30:00.000Z'),
    },
  ]);
}

/**
 * K2-b.3: Silesia Guss liefert seit drei Monaten unter Ziel und schlechter (performance_drop,
 * KI-16): Liefertreue 91, 89 und 86 % bei Ziel 95 % in der Scorecard des Plans 2026. Der Hinweis
 * hat die Schwere hoch (Fokuslieferant), Jan-Luka hat ihn übernommen (in Arbeit: Eskalation am
 * 25.11., Ursachenanalyse bis 11.12.). So bleibt Heute am 23.11. wie im Drehbuch K1, und der
 * tägliche Lauf der Regeln findet dieselbe Lage wieder, statt den Hinweis zu schließen.
 */
async function seedSilesiaHint(tx: TenantTransaction, refs: PortfolioRefs) {
  const { nid, hollmannOrgId, people } = refs;
  const silesia = refs.supplier('silesia');
  const plan = nid(1600);
  const card = nid(1601);
  const kpi = nid(1602);
  const shared = {
    relationshipId: silesia.relationshipId,
    ownerOrgId: hollmannOrgId,
    visibility: 'shared' as const,
  };
  await tx.insert(jbp).values({
    id: plan,
    ...shared,
    status: 'approved',
    createdBy: people.janLuka.id,
    createdByName: people.janLuka.name,
    createdAt: day('2025-12-10'),
  });
  await tx.insert(scorecard).values({
    id: card,
    ...shared,
    jbpId: plan,
    status: 'signed',
    createdAt: day('2025-12-10'),
  });
  await tx.insert(scorecardKpi).values({
    id: kpi,
    ...shared,
    scorecardId: card,
    name: 'Liefertreue',
    unit: '%',
    direction: 'higher',
    baseline: '93',
    target: '95',
    targetDate: '2026-12-31',
    ownerSide: 'supplier',
    ownerName: silesia.name,
    benefitFor: 'both',
    createdAt: day('2025-12-10'),
  });
  const values = [
    ['2026-08-01', 91, '2026-09-04'],
    ['2026-09-01', 89, '2026-10-05'],
    ['2026-10-01', 86, '2026-11-04'],
  ] as const;
  await tx.insert(kpiValue).values(
    values.map(([period, value, entered], index) => ({
      id: nid(1603 + index),
      ...shared,
      kpiId: kpi,
      period,
      value: String(value),
      source: 'manual' as const,
      enteredBy: people.idaRoth.id,
      enteredByName: people.idaRoth.name,
      enteredAt: day(entered),
      confirmState: 'both_confirmed' as const,
    })),
  );
  // Wie die Regel performance_drop ihn schreibt (Fingerabdruck „Kennzahl#Schwere“, Beleg, score)
  await tx.insert(hint).values({
    id: nid(1606),
    orgId: hollmannOrgId,
    relationshipId: silesia.relationshipId,
    ruleKey: 'performance_drop',
    fingerprint: `${kpi}#high`,
    severity: 'high',
    // score = 3 (hoch) × 3,15/30,1 (Spendanteil) × 1,5 (Versorgungsrisiko hoch) × 2 (Fokus) × 10 000
    score: 9419,
    title: '„Liefertreue“ seit 3 Monaten unter Ziel und schlechter',
    detail: { kpi: 'Liefertreue', months: 3 },
    evidence: {
      metric: 'Liefertreue',
      unit: '%',
      values: values.map(([period, value]) => ({ label: period.slice(0, 7), value: `${value} %` })),
      threshold: 'Ziel 95 %',
      period: '2026-08 bis 2026-10',
      refs: [{ objectType: 'scorecard_kpi', objectId: kpi, title: 'Liefertreue' }],
    },
    suggestedAction: 'Maßnahme anlegen',
    status: 'in_progress',
    ownerUserId: people.janLuka.id,
    createdAt: day('2026-11-04'),
    firstSeenAt: day('2026-11-04'),
    lastSeenAt: new Date('2026-11-23T05:30:00.000Z'),
  });
}

/**
 * K2-e.4b (BZ-01, E-K2-23, Vorlagen K2-Segmente und Lieferanten): Vorschlag „Segment vorschlagen“
 * aus dem Lauf vom Do 01.10. Alpen Kunststofftechnik hält 11 von 12 Zusagen; Qualität 5 statt 3
 * ergibt „Strategisch“ statt „Entwickeln“. Der Inhalt ist genau das, was der Lauf aus dem Seed
 * rechnet (Test bz-01-vorschlag). Er gehört Jan-Luka als SRO und liegt nicht in Kurz prüfen.
 */
async function seedSegmentProposal(tx: TenantTransaction, refs: PortfolioRefs) {
  const { nid, hollmannOrgId, people } = refs;
  const alpen = refs.supplier('alpenKunststoff').relationshipId;
  const decisionId = nid(1300 + Object.keys(activeSegments).indexOf('alpenKunststoff'));
  const createdAt = new Date('2026-10-01T04:00:00.000Z');
  const draftId = nid(1500);
  await tx.insert(aiDraft).values({
    id: draftId,
    orgId: hollmannOrgId,
    relationshipId: alpen,
    kind: 'segment_proposal',
    objectType: 'relationship',
    objectId: alpen,
    subject: 'Alpen Kunststofftechnik: Segment „Strategisch“ vorgeschlagen',
    content: JSON.stringify({
      relationshipId: alpen,
      from: { segment: 'Entwickeln', impactLevel: 2, qualityLevel: 1 },
      to: { segment: 'Strategisch', impactLevel: 2, qualityLevel: 2 },
      criteria: [
        { key: 'versorgungsrisiko', label: 'Versorgungsrisiko', from: 4, to: 4, basis: 'decision' },
        { key: 'wertbeitrag', label: 'Wertbeitrag', from: 2, to: 2, basis: 'decision' },
        { key: 'qualitaet', label: 'Qualität', from: 3, to: 5, basis: 'commitments' },
        { key: 'innovation', label: 'Innovation', from: 2, to: 2, basis: 'decision' },
      ],
      commitments: { kept: 11, due: 12 },
      spendChange: null,
    }),
    claims: [
      { key: 'qualitaet', text: 'Qualität 5 statt 3: 11 von 12 Zusagen in 12 Monaten gehalten' },
      { key: 'segment', text: 'Segment „Strategisch“ statt „Entwickeln“' },
    ],
    model: 'segment_suggest',
    createdBy: people.janLuka.id,
    createdAt,
    reviewSeconds: 30,
  });
  await tx.insert(aiSource).values([
    {
      id: nid(1501),
      orgId: hollmannOrgId,
      draftId,
      claimKey: 'qualitaet',
      objectType: 'relationship',
      objectId: alpen,
      targetType: 'relationship',
      targetId: alpen,
      kind: 'own_data',
      title: 'Zusagen',
    },
    {
      id: nid(1502),
      orgId: hollmannOrgId,
      draftId,
      claimKey: 'segment',
      objectType: 'segment_decision',
      objectId: decisionId,
      targetType: 'relationship',
      targetId: alpen,
      kind: 'own_data',
      title: 'Segmentmodell',
    },
  ]);
}
