import { and, eq } from 'drizzle-orm';
import { frictionEventIds, frictionStartRates } from './hollmann-reibung.js';
import { jbpValueIds } from './hollmann-termin.js';
import {
  agent,
  agentRun,
  agentVersion,
  relationshipSpend,
  valueDataGap,
  valueMarketSignal,
  valueOpportunity,
  valueSupplierEstimate,
} from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// WK-01 (K4-d.2, KI-11): Wertfinder bei Hollmann nach den Vorlagen W-Initiative, Uebersicht, Main,
// K1-Mappe und K1-Warum. Der Monatslauf für Fokuslieferanten am Mo 23.11. um 06:10 hat 9 Hebel
// geprüft und für Rheintal 4 Potenziale, 4 Marktsignale und 2 Datenlücken; über alle Beziehungen
// stehen 11 Potenziale offen, davon 4 bei Kessler (ohne freigegebenen Plan). EBIT mit Sicherheit
// hoch oder mittel: 0,6 bis 0,9 Mio. €; Starrflex (niedrig) und das Konsignationslager (Cash) zählen
// darin nicht. Die drei weiteren stehen bei Beziehungen unter „9 weitere“ (Vorlage Uebersicht zeigt
// Potenzial nur bei Rheintal und Kessler).
// „Prognose gegen Preis“ rechnet für Rheintal aus der Reibung: 23 Eilabrufe × 3.044 bis 4.348 € −
// 1,5 % von 4,2 Mio. € = ≈ 7 bis 37 T€ netto (E-K4-20); für uns 63 T€ EBIT.

export interface ValueFinderRefs {
  nid: (n: number) => string;
  orgId: string;
  janLuka: { id: string };
  supplier: (key: string) => { relationshipId: string };
}

const t = (n: number) => n * 100_000; // T€ in Cent
const at = (date: string, time: string) => new Date(`${date}T${time}:00+01:00`);
const assumption = { kind: 'template_assumption' } as const;
/** Eigene Daten mit Beleg (KI-11): Objekt, Beziehung und Stand */
const own = (objectType: string, objectId: string, relationshipId: string) =>
  ({
    kind: 'own_data',
    reference: { objectType, objectId, relationshipId, observedOn: '2026-11-23' },
  }) as const;
const exact = (value: number | string, source: object) => ({
  low: String(value),
  high: String(value),
  source,
});

export async function seedValueFinder(tx: TenantTransaction, refs: ValueFinderRefs) {
  const { nid, orgId, janLuka } = refs;
  const runAt = at('2026-11-23', '06:10');
  const rheintal = refs.supplier('rheintal').relationshipId;
  const kessler = refs.supplier('kessler').relationshipId;

  // ——— Lauf: Monatslauf für Fokuslieferanten, 14 Schritte, 0,21 €
  // Wie valueFinder in der API (KI-11): Schlüssel, Version und Werkzeuge gleich, damit ein Lauf von
  // Hand denselben Agenten nimmt
  await tx.insert(agent).values({
    id: nid(2650),
    orgId,
    key: 'value_finder',
    name: 'Wertfinder',
    description:
      'Findet je Lieferant gemeinsame Wertpotenziale und beziffert sie nach Hebel-Vorlagen.',
    kind: 'system',
    status: 'active',
  });
  await tx.insert(agentVersion).values({
    id: nid(2651),
    orgId,
    agentId: nid(2650),
    version: 1,
    instructions:
      'Wähle Hebel-Vorlagen, hole Eingaben über Werkzeuge und begründe kurz. Zahlen rechnet nur der Code.',
    tools: ['spend', 'hebel_vorlagen', 'web_search', 'fetch_source'],
    outputTarget: 'value_opportunity',
    reviewerRule: 'sro',
    modelClass: 'standard',
    budgetCents: 200,
    maxSteps: 60,
    trigger: 'manual',
  });
  const runId = nid(2652);
  await tx.insert(agentRun).values({
    id: runId,
    orgId,
    agentVersionId: nid(2651),
    actingUserId: janLuka.id,
    startedBy: 'system:value_finder',
    trigger: 'schedule',
    contextRelationshipId: rheintal,
    contextType: 'relationship',
    contextId: rheintal,
    status: 'done',
    stepsUsed: 14,
    costMicrocents: 21_000_000,
    createdAt: runAt,
    startedAt: runAt,
    finishedAt: at('2026-11-23', '06:12'),
  });

  // ——— Rheintal: Prognose gegen Preis (aus der Reibung) und Kupfer bekommen ihren Rechenweg
  const values = jbpValueIds(nid);
  const rush = frictionStartRates.eilabruf;
  const [spend] = await tx
    .select({ id: relationshipSpend.id })
    .from(relationshipSpend)
    .where(
      and(
        eq(relationshipSpend.relationshipId, rheintal),
        eq(relationshipSpend.kind, 'actual'),
        eq(relationshipSpend.year, 2026),
      ),
    )
    .limit(1);
  if (!spend) throw new Error('Spend Rheintal 2026 fehlt');
  await tx
    .update(valueOpportunity)
    .set({
      templateKey: 'forecast_sharing',
      runId,
      supplierLowCents: 23 * rush.low - t(63),
      supplierHighCents: 23 * rush.high - t(63),
      inputs: {
        annual_volume_cents: exact(420_000_000, own('relationship_spend', spend.id, rheintal)),
        price_concession: exact('0.015', assumption),
        // Der letzte der 23 Eilabrufe (Baureihe X, 19.11.) belegt die Zahl
        rush_orders: exact(23, own('friction_event', frictionEventIds(nid).last, rheintal)),
        // Kostensatz aus den Einstellungen (Branchenwerte, E-K4-3): eine Annahme je Kunde
        cost_per_rush_cents: { low: String(rush.low), high: String(rush.high), source: assumption },
      },
      confidence: 'medium',
      confidenceReason:
        'Volumen und Eilabrufe aus euren Daten, Mehrkosten je Eilabruf aus Branchenwerten.',
    })
    .where(eq(valueOpportunity.id, values.forecast));
  await tx
    .update(valueOpportunity)
    .set({ runId, supplierEffect: 'Absicherung gegen Anstieg des Index' })
    .where(eq(valueOpportunity.id, values.copper));

  // ——— Weitere Potenziale (W-Initiative, Uebersicht): Rheintal 2, Kessler 4, drei weitere
  const potential = (
    id: number,
    relationshipId: string,
    templateKey: string,
    title: string,
    reason: string,
    impactType: 'ebit' | 'cash' | 'cost_avoidance',
    low: number,
    high: number,
    confidence: 'high' | 'medium' | 'low',
    confidenceReason: string,
  ) => ({
    id: nid(id),
    orgId,
    relationshipId,
    runId: relationshipId === rheintal ? runId : null,
    templateKey,
    templateVersion: 1,
    title,
    reason,
    impactType,
    buyerLowCents: t(low),
    buyerHighCents: t(high),
    confidence,
    confidenceReason,
    inputs: {},
    createdAt: relationshipId === rheintal ? runAt : at('2026-10-01', '05:00'),
  });
  await tx
    .insert(valueOpportunity)
    .values([
      potential(
        2660,
        rheintal,
        'market_standard',
        'Starrflex acht Lagen',
        'Acht Lagen sind bei Starrflex nicht nötig; sechs Lagen nach Marktstandard senken den Preis.',
        'ebit',
        20,
        30,
        'low',
        'Mengen geschätzt; Rheintal investiert gerade in die Starrflex-Linie.',
      ),
      potential(
        2661,
        rheintal,
        'consignment',
        'Konsignationslager',
        'Der Bestand bei euch gehört bis zur Entnahme Rheintal; das bindet weniger Kapital.',
        'cash',
        400,
        400,
        'medium',
        'Bestand aus euren Daten; Lagerkosten bei Rheintal fehlen.',
      ),
      potential(
        2662,
        kessler,
        'volume_bundling',
        'Drehteile aus zwei Werken bündeln',
        'Gebündelte Mengen erreichen die nächste Staffel.',
        'ebit',
        80,
        120,
        'medium',
        'Mengen je Werk aus euren Daten, Staffel aus dem Angebot.',
      ),
      potential(
        2663,
        kessler,
        'market_standard',
        'Toleranzen auf Marktstandard',
        'Engere Toleranzen als nötig treiben den Preis je Teil.',
        'ebit',
        50,
        80,
        'medium',
        'Zeichnungen geprüft, Preiswirkung aus Branchenwerten.',
      ),
      potential(
        2664,
        kessler,
        'quality_costs',
        'Fehlerkosten Drehteile senken',
        'Reklamationen bei Kessler liegen über dem Schnitt der Warengruppe.',
        'ebit',
        40,
        60,
        'medium',
        'Reklamationen aus euren Daten.',
      ),
      potential(
        2665,
        kessler,
        'logistics_bundling',
        'Lieferungen Kessler bündeln',
        'Drei Lieferungen je Woche mit geringer Auslastung.',
        'ebit',
        40,
        60,
        'high',
        'Lieferungen und Frachtkosten aus euren Daten.',
      ),
      potential(
        2666,
        refs.supplier('saar').relationshipId,
        'index_clause',
        'Preisgleitklausel Kupfer und Zinn',
        'Der Materialanteil folgt den Metallindizes; eine Klausel gibt sinkende Preise weiter.',
        'ebit',
        100,
        160,
        'medium',
        'Index aus öffentlichen Quellen, Materialanteil geschätzt.',
      ),
      potential(
        2667,
        refs.supplier('alpenSensorik').relationshipId,
        'logistics_bundling',
        'Lieferungen Alpen Sensorik bündeln',
        'Zwei Lieferungen je Woche statt vier.',
        'ebit',
        90,
        140,
        'medium',
        'Lieferungen aus euren Daten, Frachtsätze aus dem Vertrag.',
      ),
      potential(
        2668,
        refs.supplier('moravia').relationshipId,
        'volume_bundling',
        'Gehäuse aus zwei Baureihen bündeln',
        'Zwei Baureihen mit ähnlichen Gehäusen in einer Bestellung.',
        'ebit',
        77,
        127,
        'medium',
        'Mengen aus euren Daten, Staffel geschätzt.',
      ),
    ]);

  // ——— Marktsignale (4) und Datenlücken (2) des Laufs für Rheintal
  const signal = (
    id: number,
    kind: 'raw_material' | 'market_capacity' | 'supplier_public' | 'tariff_regulation',
    title: string,
    summary: string,
    direction: 'relief' | 'burden' | 'neutral',
    outcome: 'opportunity' | 'topic' | 'data_gap' | 'no_effect',
    outcomeReason: string,
    source: { title: string; url: string; publishedOn: string; excerpt: string },
  ) => ({
    id: nid(id),
    orgId,
    relationshipId: rheintal,
    runId,
    kind,
    title,
    summary,
    direction,
    sources: [source],
    outcome,
    outcomeReason,
    observedAt: runAt,
  });
  await tx.insert(valueMarketSignal).values([
    signal(
      2670,
      'raw_material',
      'Kupfer 12 % unter dem Höchststand',
      'Der Kupferpreis ist seit dem Frühjahr gefallen.',
      'relief',
      'opportunity',
      'Fließt in die Preisgleitklausel Kupfer.',
      {
        title: 'Kupferpreis-Index November 2026',
        url: 'https://example.org/index/kupfer-2026-11',
        publishedOn: '2026-11-16',
        excerpt: 'Kupfer notiert 12 % unter dem Höchststand vom April.',
      },
    ),
    signal(
      2671,
      'market_capacity',
      'Leiterplatten 2027 in Europa knapp',
      'Mehrere Hersteller melden volle Auftragsbücher für 2027.',
      'burden',
      'topic',
      'Als Thema ohne Euro: Kapazität 2028 absichern.',
      {
        title: 'Marktbericht Leiterplatten Europa',
        url: 'https://example.org/markt/leiterplatten-europa-2027',
        publishedOn: '2026-10-28',
        excerpt: 'Die Kapazität für Mehrlagen ist bis Ende 2027 weitgehend vergeben.',
      },
    ),
    signal(
      2672,
      'supplier_public',
      'Rheintal investiert in eine Starrflex-Linie',
      'Die neue Linie geht 2027 in Betrieb.',
      'relief',
      'opportunity',
      'Fließt in „Starrflex acht Lagen“ (Sicherheit niedrig).',
      {
        title: 'Rheintal Elektronik, Pressemitteilung',
        url: 'https://example.org/rheintal/starrflex-linie',
        publishedOn: '2026-09-15',
        excerpt: 'Rheintal erweitert die Fertigung um eine Linie für Starrflex.',
      },
    ),
    signal(
      2673,
      'tariff_regulation',
      'Zölle auf Laminat aus Asien geprüft',
      'Die EU prüft Ausgleichszölle auf Basismaterial.',
      'burden',
      'data_gap',
      'Ohne die Herkunft des Laminats lässt sich die Wirkung nicht rechnen.',
      {
        title: 'Amtsblatt, Einleitung einer Prüfung',
        url: 'https://example.org/amtsblatt/laminat-2026',
        publishedOn: '2026-10-05',
        excerpt: 'Prüfung von Ausgleichszöllen auf kupferkaschiertes Laminat.',
      },
    ),
  ]);
  await tx.insert(valueDataGap).values([
    {
      id: nid(2680),
      orgId,
      relationshipId: rheintal,
      runId,
      dataKey: 'affected_customs_value_cents',
      description: 'Herkunft des Laminats',
      templatesBlocked: ['tariffs'],
      signalId: nid(2673),
      status: 'open',
      createdAt: runAt,
    },
    {
      id: nid(2681),
      orgId,
      relationshipId: rheintal,
      runId,
      dataKey: 'annual_storage_cost_cents',
      description: 'Lagerkosten bei Rheintal',
      templatesBlocked: ['consignment'],
      signalId: null,
      status: 'open',
      createdAt: runAt,
    },
  ]);

  // ——— K4-d.3a (E-K4-10, E-K4-22): Wert für Lieferanten 2026, geschätzt je Initiative (Vorlage
  // Uebersicht): Nordwerk 30 bis 45, Rheintal 20 bis 35, Silesia 15 bis 25, Lombardia und Baltic
  // je 5 bis 10, neun weitere zusammen 45 bis 55 T€; zusammen 120 bis 180 T€. Preisinitiativen ohne
  // Gegenleistung bringen dem Lieferanten nichts; Kessler hat keine Initiative, Pearl River nur Cash.
  const estimate = (
    id: number,
    plan: number,
    key: string,
    low: number,
    high: number,
    basis: string,
  ) => ({
    id: nid(id),
    relationshipId: refs.supplier(key).relationshipId,
    initiativeId: nid(plan),
    year: 2026,
    lowCents: t(low),
    highCents: t(high),
    basis,
    estimatedAt: runAt,
  });
  await tx.insert(valueSupplierEstimate).values([
    estimate(
      2690,
      1912,
      'rheintal',
      12,
      20,
      'Frachtsätze aus Branchenwerten: drei Lieferungen je Woche weniger',
    ),
    estimate(
      2691,
      1913,
      'rheintal',
      8,
      15,
      'Kosten je Reklamation und 8D-Bericht aus Branchenwerten',
    ),
    estimate(
      2692,
      1915,
      'nordwerk',
      30,
      45,
      'Ausschuss beim Lieferanten aus Branchenwerten Gießerei',
    ),
    estimate(
      2693,
      1917,
      'silesia',
      15,
      25,
      'Mengenzusage bis 2028: bessere Auslastung beim Lieferanten',
    ),
    estimate(
      2694,
      1919,
      'lombardia',
      5,
      10,
      'Mengenzusage 2026: bessere Auslastung beim Lieferanten',
    ),
    estimate(2695, 1920, 'baltic', 5, 10, 'Auslastung der Touren aus Branchenwerten Logistik'),
    ...(
      [
        [2696, 1922, 'saar', 5, 6],
        [2697, 1923, 'alpenSensorik', 5, 6],
        [2698, 1924, 'alpenKunststoff', 5, 6],
        [2699, 1925, 'moravia', 5, 6],
        [2700, 1926, 'weser', 5, 6],
        [2701, 1927, 'moldau', 5, 6],
        [2702, 1928, 'hanse', 5, 6],
        [2703, 1929, 'donau', 5, 6],
        [2704, 1930, 'elbe', 5, 7],
      ] as const
    ).map(([id, plan, key, low, high]) =>
      estimate(id, plan, key, low, high, 'Mengenzusage im Gegenzug zum Preis: Planungssicherheit'),
    ),
  ]);
}
