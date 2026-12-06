import type { StrategyItemBody, StrategySource } from '@reziproq/shared';
import {
  kpiReading,
  materialGroupTarget,
  strategyItem,
  strategyPart,
  strategyVersion,
  teamQuestion,
} from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// ST-01 (K6-a, E-K6-7, Vorlage K6-Strategie): Strategie Leiterplatten 2027 im Demo-Mandanten.
// Version 2 gilt seit Fr 30.10. Version 3 hat Sara Ost am Fr 06.11. zum Fortschreiben angelegt;
// Teile 1 und 2 sind am Sa 14.11. bestätigt. Am Fr 20.11. hat Reziproq die Ist-Werte aktualisiert
// und zwei Hebel vorgeschlagen (S2 · T2 „Bedarfe bündeln“, W2 · O2 „Marktstandard“); Teil 3 ist
// jetzt dran, die Teile sind bis Fr 04.12. fällig, die Freigabe ist für Mi 09.12. geplant. Das
// Risiko T3 Kupfer kommt erst mit dem Marktsignal (MS-01, Drehbuch K6 Schritt 2).

export interface StrategyRefs {
  nid: (n: number) => string;
  orgId: string;
  /** Leiterplatten, Lead Sara Ost, Commodity Manager Jonas Feld */
  materialGroupId: string;
  saraOst: string;
  jonasFeld: string;
}

type ItemState = 'vorschlag' | 'gewaehlt' | 'bestaetigt';
interface ItemSeed {
  part: 1 | 2 | 3 | 4;
  kind: (typeof strategyItem.$inferInsert)['kind'];
  code?: string;
  body: StrategyItemBody;
  origin: 'human' | 'reziproq' | 'signal';
  sources: StrategySource[];
  /** Stand in Version 3; in Version 2 ist alles bestätigt */
  v3: ItemState;
  /** Neu in Version 3 (nicht in Version 2) */
  onlyV3?: boolean;
  /** Geändert gegenüber Version 2: so stand es dort, und was sich geändert hat */
  v2Body?: StrategyItemBody;
  changeNote?: string;
}

const data = (label: string): StrategySource => ({ label, kind: 'daten' });
// WT-01 (K8-a): feste IDs wie in hollmann.ts (nid), Personen lesbar
const hid = (n: number) => `4e0a0000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const rheintalRelationship = hid(301);
const moldauRelationship = hid(314);
const saarRelationship = hid(312);
const pub = (label: string): StrategySource => ({ label, kind: 'oeffentlich' });
const mio = (value: number) => Math.round(value * 100_000_000);

const team = (title: string, role: string): ItemSeed => ({
  part: 1,
  kind: 'team',
  body: { title, role },
  origin: 'human',
  sources: [data('Team der Warengruppe')],
  v3: 'bestaetigt',
});
const goal = (
  dimension: NonNullable<StrategyItemBody['dimension']>,
  title: string,
  metric: string,
  values: [string, string | null, string],
  due: string,
  deferredReason?: string,
  watch?: StrategyItemBody['watch'],
): ItemSeed => ({
  part: 1,
  kind: 'ziel',
  body: {
    title,
    dimension,
    metric,
    ist: values[0],
    ...(values[1] ? { next: values[1] } : {}),
    soll: values[2],
    due,
    ...(deferredReason ? { deferredReason } : {}),
    ...(watch ? { watch } : {}),
  },
  origin: 'human',
  sources: [data('Zielbild Einkauf 2027')],
  v3: 'bestaetigt',
});
const situation = (
  section: NonNullable<StrategyItemBody['section']>,
  title: string,
  sources: StrategySource[],
  extra: Partial<StrategyItemBody> = {},
): ItemSeed => ({
  part: 2,
  kind: 'lage',
  body: { title, section, ...extra },
  origin: 'reziproq',
  sources,
  v3: 'bestaetigt',
});
const swot = (code: string, title: string, source: string): ItemSeed => ({
  part: 3,
  kind: 'swot',
  code,
  body: { title, quadrant: code[0]?.toLowerCase() as 's' | 'w' | 'o' | 't' },
  origin: 'reziproq',
  sources: [data(source)],
  v3: 'gewaehlt',
});

const neverWithoutSara = {
  label: 'Nie ohne Sara Ost',
  kind: 'never_without' as const,
  min: null,
  max: null,
  unit: null,
  source: 'strategy',
};
const mandateItem = (
  title: string,
  detail: string,
  points: NonNullable<StrategyItemBody['points']>,
  keeps: NonNullable<StrategyItemBody['keeps']> = [],
): ItemSeed => ({
  part: 4,
  kind: 'mandat',
  body: { title, detail, points, keeps },
  origin: 'reziproq',
  sources: [data('Supplier Map 2026'), data('Mandate der Beziehungen')],
  v3: 'gewaehlt',
});
const mandateItems: ItemSeed[] = [
  mandateItem(
    'Rheintal Elektronik',
    'Anteil bis 52 %, Laminat, Kupfer',
    [
      {
        key: 'ziel',
        proposal: 'dazu: Anteil von 38 auf 52 % bis 2028',
        reason: 'Supplier Map der Strategie',
        apply: {
          goals: [{ key: 'share', text: 'Anteil von 38 auf 52 % bis 2028', source: 'strategy' }],
        },
      },
      {
        key: 'menge',
        proposal:
          'Mengenzusage bis 52 % des Bedarfs 2028 erlaubt, nur gegen reservierte Kapazität; über 70 % weiter nie ohne Sara Ost',
        reason: 'Hebel „Bedarfe bündeln“',
        apply: {
          limits: [
            {
              ...neverWithoutSara,
              key: 'volume_guarantee',
              text: 'Mengenzusage bis 52 % des Bedarfs 2028 nur gegen reservierte Kapazität; Volumengarantie über 70 %',
            },
          ],
        },
      },
      {
        key: 'rohstoffe',
        proposal:
          'Laminat kauft Hollmann ab Q3/2027 direkt, Rheintal ruft ab. Kupferklausel nur mit Basis 10/2026 und Schwelle 5 %, in beide Richtungen',
        reason: 'Hebel „Second-Level Buying“ · Ziel 2 aus dem JBP',
        apply: {
          limits: [
            {
              key: 'copper_clause',
              label: 'Rohstoffe',
              kind: 'max',
              min: null,
              max: 5,
              unit: 'percent',
              text: 'Laminat ab Q3/2027 direkt, Rheintal ruft ab; Kupferklausel nur mit Basis 10/2026, Schwelle 5 %, in beide Richtungen',
              source: 'strategy',
            },
          ],
        },
      },
    ],
    [
      {
        key: 'preis',
        reason:
          'Die Strategie hebt die Preisverbesserung auf 3,5 % im Jahr. Die kommt vor allem aus der Ausschreibung Mehrlagen; bei Rheintal haben Kapazität und Prognose Vorrang.',
      },
      {
        key: 'prognose',
        reason: 'Laminat direkt nimmt Rheintal das Materialrisiko; mehr Bindung ist nicht nötig.',
      },
    ],
  ),
  mandateItem('Saar Circuits', 'Mengenzusagen höchstens 25 %', [
    {
      key: 'menge',
      proposal: 'Mengenzusagen höchstens 25 % des Bedarfs',
      reason: 'Supplier Map der Strategie: Anteil 27 → 23 %',
      apply: {
        limits: [
          {
            key: 'volume_cap',
            label: 'Menge',
            kind: 'max',
            min: null,
            max: 25,
            unit: 'percent',
            text: 'Mengenzusagen höchstens 25 % des Bedarfs',
            source: 'strategy',
          },
        ],
      },
    },
  ]),
  mandateItem('Donau Print', 'keine neuen Teile, Auslauf bis Q4/2027', [
    {
      key: 'menge',
      proposal: 'keine neuen Teile, Auslauf bis Q4/2027',
      reason: 'Supplier Map der Strategie: Ausstieg bis 2028',
      apply: {
        limits: [
          {
            ...neverWithoutSara,
            key: 'volume_new_parts',
            text: 'Neue Teile an Donau Print',
          },
        ],
      },
    },
  ]),
  mandateItem('Moldau PCB', 'Starrflex qualifizieren, Anteil bis 20 %', [
    {
      key: 'ziel',
      proposal: 'Starrflex qualifizieren, Anteil bis 20 % bis 2028',
      reason: 'Hebel „Neue Lieferanten einführen“',
      apply: {
        goals: [
          {
            key: 'share',
            text: 'Starrflex qualifizieren, Anteil bis 20 % bis 2028',
            source: 'strategy',
          },
        ],
      },
    },
  ]),
];

const items: ItemSeed[] = [
  // Teil 1 · Rahmen und Ziele
  team('Sara Ost', 'Lead · BU Antriebe'),
  team('Jonas Feld', 'Commodity Manager'),
  team('Jan-Luka von Blittersdorff', 'SRO Rheintal Elektronik'),
  team('Ida Roth', 'Qualität'),
  team('Paul Hahn', 'Einkauf'),
  ...(
    [
      ['Mehrlagen-Leiterplatten', '6 bis 16 Lagen, Antriebe und Steuerungen'],
      ['HDI', 'Microvias, Steuerungen'],
      ['Starrflex', 'Bedienteile und Sensorik'],
      ['Einfache Leiterplatten', '1 bis 2 Lagen, Service und Ersatzteile'],
    ] as const
  ).map(
    ([title, detail]): ItemSeed => ({
      part: 1,
      kind: 'produktgruppe',
      body: { title, detail },
      origin: 'human',
      sources: [data('Stammdaten Warengruppe')],
      v3: 'bestaetigt',
    }),
  ),
  ...(
    [
      ['Lage bestätigt', '2026-11-14'],
      ['Freigabe der Strategie 2027', '2026-12-09'],
      ['Vergabe Mehrlagen', '2027-02-05'],
      ['Quartals-Review', '2027-03-03'],
    ] as const
  ).map(
    ([title, due]): ItemSeed => ({
      part: 1,
      kind: 'meilenstein',
      body: { title, due },
      origin: 'human',
      sources: [data('Jahresplan Einkauf')],
      v3: 'bestaetigt',
    }),
  ),
  // Ziele nach Vorlage WG-Start: Ist → 2027 → Ziel
  goal(
    'lieferkette',
    'Kapazität für den Anlauf 2028',
    'bestätigte Kapazität',
    ['82 %', '90 %', '100 %'],
    '2028-12-31',
    undefined,
    { kpi: 'kapazitaet_2028', start: 82, target: 90 },
  ),
  goal(
    'qualitaet',
    'Reklamationen halbieren',
    'ppm, umsatzgewichtet',
    ['42', '30', '20'],
    '2028-06-30',
    undefined,
    { kpi: 'ppm_leiterplatten', start: 42, target: 30 },
  ),
  goal(
    'qualitaet',
    'Mehr Umsatz bei A-Bewertung',
    'Umsatzanteil',
    ['71 %', '80 %', '90 %'],
    '2028-12-31',
    undefined,
    { kpi: 'umsatz_a', start: 71, target: 80 },
  ),
  goal(
    'kosten',
    'Preisverbesserung erhöhen',
    'im Jahr',
    ['3,0 %', null, '3,5 %'],
    '2027-03-31',
    undefined,
    { kpi: 'preisverbesserung', start: 3, target: 3.5, accumulates: true },
  ),
  goal(
    'kosten',
    'Näher an die Soll-Kalkulation',
    'Abweichung',
    ['9 %', '7 %', '4 %'],
    '2028-12-31',
    undefined,
    { kpi: 'soll_abstand', start: 9, target: 7 },
  ),
  goal(
    'technologie',
    'Ultra-HDI mit Lieferanten',
    'Projekte',
    ['2', '3', '4'],
    '2030-06-30',
    undefined,
    { kpi: 'ultra_hdi_projekte', start: 2, target: 3 },
  ),
  goal(
    'nachhaltigkeit',
    'Alle erfüllen den Standard',
    'Umsatzanteil',
    ['88 %', '95 %', '100 %'],
    '2027-12-31',
    undefined,
    { kpi: 'standard_umsatz', start: 88, target: 95 },
  ),
  goal(
    'kosten',
    'Zahlungsziel 90 Tage',
    'Tage',
    ['60', null, '90'],
    '2027-12-31',
    'erst nach der Vergabe Mehrlagen',
  ),
  goal(
    'lieferkette',
    'Konsignationslager bei Rheintal',
    'Wochen Bestand',
    ['0', null, '4'],
    '2028-06-30',
    'Lagerfläche fehlt bis 2028',
  ),
  goal(
    'nachhaltigkeit',
    'Bleifreie Oberflächen überall',
    'Umsatzanteil',
    ['70 %', null, '100 %'],
    '2028-12-31',
    'Freigaben der Kunden fehlen noch',
  ),
  {
    part: 1,
    kind: 'begruendung',
    body: {
      title:
        'Kosten und Lieferkette zuerst: 65 % des Umsatzes liegen bei zwei Lieferanten, Donau Print ist finanziell kritisch. Technologie folgt mit Ultra-HDI.',
    },
    origin: 'human',
    sources: [data('Workshop Leiterplatten 14.11.')],
    v3: 'bestaetigt',
  },
  // Teil 2 · Lage: intern, Lieferanten, Markt
  situation(
    'intern',
    'Umsatz 2026 nach Produktgruppe: Mehrlagen 58 %, HDI 18 %, Einfache 15 %, Starrflex 9 %',
    [data('ERP, Spend 12 Monate')],
  ),
  situation('intern', 'Bedarf nach Business Unit: Antriebe 61 %, Steuerungen 29 %, Service 10 %', [
    data('ERP, Bestellungen 12 Monate'),
  ]),
  situation(
    'intern',
    'Mindestanforderungen: IPC-6012 Klasse 3, UL-Listung, Erstmuster nach PPAP Stufe 3',
    [data('Qualitätsvorgaben Hollmann')],
  ),
  situation(
    'intern',
    'Unterscheidungsmerkmale: bis 16 Lagen, Starrflex für Bedienteile, kurze Lieferzeit bei Eilabrufen',
    [data('Technische Spezifikationen')],
  ),
  situation(
    'lieferanten',
    'Segmente aus der Bewertungsrunde: Rheintal strategisch, Saar Circuits Leistung, Donau Print und Moldau PCB Entwicklung',
    [data('Bewertungsrunde Herbst 2026')],
  ),
  situation(
    'lieferanten',
    'Umsatzverteilung: Rheintal 38 %, Saar Circuits 27 %, Donau Print 18 %, Moldau PCB 9 %, drei kleinere 8 %',
    [data('ERP, Spend 12 Monate')],
  ),
  situation('lieferanten', 'Finanzielle Stabilität: Donau Print kritisch, die übrigen stabil', [
    data('Lieferantenanalyse'),
    pub('Bonitätsauskunft (Demo-Daten)'),
  ]),
  situation(
    'lieferanten',
    'Kapazität laut Vertrag und Abruf: Rheintal zu 90 % abgerufen, Saar Circuits zu 70 %, Moldau PCB frei',
    [data('Rahmenverträge'), data('ERP, Abrufe')],
  ),
  situation(
    'markt',
    'Verhandlungsmacht der Lieferanten',
    [pub('Branchenbericht Leiterplatten Europa 2026')],
    {
      today: 'hoch: wenige Hersteller in der EU',
      future: 'steigt: Kapazität geht ab 2028 an Automotive',
    },
  ),
  situation(
    'markt',
    'Verhandlungsmacht der Endkunden',
    [pub('Konjunkturumfrage Maschinenbau 2026')],
    {
      today: 'mittel: Antriebe mit festen Preisen bis 2027',
      future: 'steigt mit dem Preisdruck im Maschinenbau',
    },
  ),
  situation('markt', 'Neue Anbieter', [pub('Pressemitteilung Moldau PCB')], {
    today: 'Moldau PCB baut Kapazität in der EU auf',
    future: 'zwei weitere Werke in Osteuropa geplant',
  }),
  situation('markt', 'Ersatzprodukte', [pub('Marktstudie HDI 2026')], {
    today: 'gering',
    future: 'Ultra-HDI senkt die Zahl der Lagen',
  }),
  situation('markt', 'Umfeld', [pub('Kupferindex (Demo-Daten)'), pub('Lieferkettengesetz')], {
    today: 'Kupfer und Laminat schwanken stark',
    future: 'Nachweise bis zur zweiten Stufe der Lieferkette',
  }),
  situation(
    'markt',
    'Wettbewerb unter Lieferanten',
    [pub('Branchenbericht Leiterplatten Europa 2026')],
    {
      today: 'hoch bei einfachen Leiterplatten',
      future: 'Konsolidierung bei Mehrlagen',
    },
  ),
  // Teil 3 · Richtung
  swot('S1', 'Guter Draht zu den Laminat-Herstellern', 'Lieferkettensicht'),
  swot('S2', 'Bedarf über drei Business Units bündelbar', 'Volumensicht'),
  swot('W1', '65 % des Umsatzes bei zwei Lieferanten', 'Lieferantenanalyse'),
  swot('W2', 'Spezifikationen über Marktstandard', 'Kostensicht'),
  swot('O1', 'Moldau PCB baut Kapazität in der EU auf', 'Footprint'),
  swot('O2', 'Ultra-HDI senkt die Zahl der Lagen', 'Technologie'),
  swot('T1', 'Donau Print ist finanziell kritisch', 'Lieferantenanalyse'),
  swot('T2', 'Neue Abnehmer binden Kapazität ab 2028', 'Marktsignale'),
  {
    part: 3,
    kind: 'hebel',
    body: {
      title: 'Second-Level Buying bei Subkomponenten',
      short: 'Second-Level Buying',
      pairing: ['S1', 'T1'],
      detail:
        'Laminat ab Q3/2027 direkt kaufen; ein Ausfall auf Stufe 1 stoppt die Versorgung nicht',
    },
    origin: 'human',
    sources: [data('Hebelkatalog'), data('Lieferkettensicht')],
    v3: 'gewaehlt',
  },
  {
    part: 3,
    kind: 'hebel',
    body: {
      title: 'Neue Lieferanten einführen',
      pairing: ['W1', 'O1'],
      detail: 'Moldau PCB für Starrflex aufbauen, Abhängigkeit von zwei Lieferanten senken',
      hypothesis: {
        code: 'H2',
        claim: 'Moldau PCB übernimmt 20 % der Leiterplatten bis 2028',
        breaksIf:
          'das Erstmuster nach dem 31.03. kommt, die Kapazität bis 30.06. nicht bestätigt ist oder die Vorserie über 30 ppm liegt',
        ownerUserId: 'hollmann-tom-berg',
        certainty: 'mittel',
        effects: [
          { kind: 'versorgung', text: '1,9 Mio. € Bedarf 2028' },
          {
            kind: 'einzelquelle',
            text: 'Bedarf mit nur einer qualifizierten Quelle sinkt von 31 auf 12 %',
            from: 31,
            to: 12,
          },
        ],
        assumptions: [
          {
            code: 'A1',
            text: 'Erstmuster Starrflex freigegeben bis 31.03.2027',
            rule: {
              source: 'termin',
              label: 'Termine Moldau PCB',
              relationshipId: moldauRelationship,
              subject: 'Erstmuster',
              op: '<=',
            },
            dueOn: '2027-03-31',
          },
          {
            code: 'A2',
            text: 'Kapazität 1,8 Mio. € ab 2028 schriftlich bestätigt',
            rule: {
              source: 'lieferantenplan',
              label: 'Lieferantenplan Moldau',
              relationshipId: moldauRelationship,
              op: 'vorhanden',
            },
            dueOn: '2027-06-30',
          },
          {
            code: 'A3',
            text: 'Vorserie mit höchstens 30 ppm',
            rule: {
              source: 'kennzahl',
              label: 'Wareneingang',
              relationshipId: moldauRelationship,
              subject: 'ppm_vorserie',
              op: '<=',
              value: 30,
              unit: 'ppm',
            },
            dueOn: '2027-06-30',
          },
        ],
        goals: ['Kapazität für den Anlauf 2028'],
      },
    },
    origin: 'human',
    sources: [data('Hebelkatalog'), data('Footprint')],
    v3: 'gewaehlt',
  },
  {
    part: 3,
    kind: 'hebel',
    body: {
      title: 'Bedarfe bündeln',
      pairing: ['S2', 'T2'],
      detail: 'als Ankerkunde Kapazität ab 2028 vertraglich sichern',
      hypothesis: {
        code: 'H3',
        claim: 'Bündeln sichert Kapazität 2028 bei Rheintal',
        breaksIf: 'Rheintal bis 28.02. keinen Kapazitätsplan für 2028 vorlegt',
        ownerUserId: 'hollmann-jan-luka',
        certainty: 'mittel',
        effects: [{ kind: 'versorgung', text: 'Kapazität 2028 bei Rheintal' }],
        assumptions: [
          {
            code: 'A1',
            text: 'Kapazitätsplan Rheintal bis 28.02.2027',
            rule: {
              source: 'zusage',
              label: 'Zusage aus dem JBP',
              relationshipId: rheintalRelationship,
              subject: 'Kapazitätsplan',
              op: 'vorhanden',
            },
            dueOn: '2027-02-28',
          },
        ],
        goals: ['Kapazität für den Anlauf 2028'],
      },
    },
    origin: 'reziproq',
    sources: [data('Hebelkatalog'), data('Volumensicht'), data('Marktsignale')],
    v3: 'vorschlag',
    onlyV3: true,
  },
  {
    part: 3,
    kind: 'hebel',
    body: {
      title: 'Anforderungen auf Marktstandard',
      short: 'Marktstandard',
      pairing: ['W2', 'O2'],
      detail: 'mit Ultra-HDI Lagen sparen, Sonderanforderungen streichen',
      certainty: 'niedrig',
    },
    origin: 'reziproq',
    sources: [data('Hebelkatalog'), data('Kostensicht'), pub('Marktstudie HDI 2026')],
    v3: 'vorschlag',
    onlyV3: true,
  },
  // Supplier Map in der Reihenfolge der Vorlage: Rheintal, Saar, Donau Print, Moldau, drei kleinere
  ...(
    [
      ['Rheintal Elektronik', 38, 52, 'hoch', 'stark'],
      ['Saar Circuits', 27, 23, 'mittel', 'stark'],
    ] as const
  ).map(
    ([title, shareNow, shareTarget, targetType, relation]): ItemSeed => ({
      part: 3,
      kind: 'map',
      body: { title, shareNow, shareTarget, targetType, relation },
      origin: 'reziproq',
      sources: [data('Supplier Map 2026'), data('Feedback-Welle Oktober')],
      v3: 'gewaehlt',
    }),
  ),
  {
    part: 3,
    kind: 'map',
    body: {
      title: 'Donau Print',
      shareNow: 18,
      shareTarget: 0,
      targetType: 'beenden',
      relation: 'schwach',
    },
    v2Body: {
      title: 'Donau Print',
      shareNow: 18,
      shareTarget: 5,
      targetType: 'niedrig',
      relation: 'schwach',
    },
    changeNote: 'Ausstieg bis 2028 bestätigt',
    origin: 'reziproq',
    sources: [data('Supplier Map 2026'), data('Lieferantenanalyse')],
    v3: 'gewaehlt',
  },
  {
    part: 3,
    kind: 'map',
    body: {
      title: 'Moldau PCB',
      shareNow: 9,
      shareTarget: 20,
      targetType: 'hoch',
      relation: 'ausbaufaehig',
    },
    origin: 'reziproq',
    sources: [data('Supplier Map 2026'), data('Feedback-Welle Oktober')],
    v3: 'gewaehlt',
  },
  {
    part: 3,
    kind: 'map',
    code: '+3',
    body: {
      title: 'Drei kleinere',
      shareNow: 8,
      shareTarget: 5,
      targetType: 'niedrig',
      relation: 'stark',
    },
    origin: 'reziproq',
    sources: [data('Supplier Map 2026'), data('Feedback-Welle Oktober')],
    v3: 'gewaehlt',
  },
  // Teil 4 · Umsetzung: Initiativen je Hebel (Wert aus der Wert-Engine, K6-c), Vergaben, Mandate
  {
    part: 4,
    kind: 'initiative',
    body: {
      title: 'Laminat direkt',
      pairing: ['S1', 'T1'],
      detail: 'Laminat ab Q3/2027 bei zwei Herstellern',
      certainty: 'mittel',
      valueType: 'ebit',
      basis: { kind: 'volume', volumeCents: mio(0.9), lowPercent: 3, highPercent: 7 },
      hypothesis: {
        code: 'H1',
        claim: 'Laminat direkt kaufen senkt die Kosten',
        breaksIf: 'kein zweiter Hersteller freigegeben ist oder der Vorlauf über 5 Monate steigt',
        ownerUserId: 'hollmann-paul-hahn',
        assumptions: [
          {
            code: 'A1',
            text: 'Zwei Laminat-Hersteller freigegeben bis 31.03.2027',
            rule: {
              source: 'kennzahl',
              label: 'Freigaben Qualität',
              subject: 'laminat_hersteller',
              op: '>=',
              value: 2,
            },
            dueOn: '2027-03-31',
          },
          {
            code: 'A2',
            text: 'Vorlauf Laminat höchstens 5 Monate',
            rule: {
              source: 'kennzahl',
              label: 'Marktsignal Laminat',
              subject: 'laminat_vorlauf_monate',
              op: '<=',
              value: 5,
              unit: 'Monate',
            },
            dueOn: '2027-06-30',
          },
        ],
        goals: ['Preisverbesserung erhöhen'],
      },
    },
    origin: 'reziproq',
    sources: [data('Hebel Second-Level Buying'), data('ERP, Spend 12 Monate')],
    v3: 'gewaehlt',
  },
  {
    part: 4,
    kind: 'initiative',
    body: {
      title: 'Kupferklausel Rheintal',
      detail: 'Preisgleitklausel in beide Richtungen',
      certainty: 'hoch',
      valueType: 'ebit',
      basis: {
        kind: 'range',
        lowCents: 6_000_000,
        highCents: 9_000_000,
        source: 'Risikoaufschlag entfällt · aus dem JBP',
      },
      hypothesis: {
        code: 'H5',
        claim: 'Kupferklausel mit Basis 10/2026',
        breaksIf: 'Rheintal die Basis Oktober nicht bestätigt',
        ownerUserId: 'hollmann-jan-luka',
        maturity: 3,
        assumptions: [
          {
            code: 'A1',
            text: 'Rheintal bestätigt die Klausel mit Basis Oktober 2026',
            rule: {
              source: 'zusage',
              label: 'Zusage aus dem JBP',
              relationshipId: rheintalRelationship,
              subject: 'Preisgleitklausel Kupfer',
              op: 'vorhanden',
            },
            dueOn: '2027-01-31',
          },
        ],
        goals: ['Preisverbesserung erhöhen'],
      },
    },
    origin: 'reziproq',
    sources: [data('Lieferantenplan Rheintal 2027')],
    v3: 'gewaehlt',
  },
  {
    part: 4,
    kind: 'initiative',
    body: {
      title: 'Prognose gegen Preis',
      detail: 'Prognose für 6 Monate gegen Nachlass, mit Rheintal in Verhandlung',
      certainty: 'hoch',
      hypothesis: {
        code: 'H7',
        claim: 'Prognose gegen Preis bringt Nachlass bei Rheintal',
        breaksIf: 'die Prognose für 6 Monate nicht bis Ende März steht',
        ownerUserId: 'hollmann-jan-luka',
        maturity: 3,
        assumptions: [
          {
            code: 'A1',
            text: 'Rheintal erhält die Prognose für 6 Monate bis 31.03.2027',
            rule: {
              source: 'zusage',
              label: 'Zusage aus dem JBP',
              relationshipId: rheintalRelationship,
              subject: 'Prognose',
              op: 'vorhanden',
            },
            dueOn: '2027-03-31',
          },
        ],
        goals: ['Preisverbesserung erhöhen'],
      },
      valueType: 'ebit',
      basis: {
        kind: 'share',
        amountCents: 6_300_000,
        sharePercent: 74,
        of: 'Leiterplatten am Volumen von Rheintal',
      },
    },
    origin: 'reziproq',
    sources: [data('Lieferantenplan Rheintal 2027'), data('Wertfinder')],
    v3: 'gewaehlt',
  },
  {
    part: 4,
    kind: 'initiative',
    body: {
      title: 'Rahmenvertrag Mehrlagen',
      pairing: ['S2', 'T2'],
      detail: 'Bedarf der drei Business Units als Ankerkunde ab 2028',
      certainty: 'mittel',
      valueType: 'ebit',
      basis: { kind: 'volume', volumeCents: mio(3.6), lowPercent: 2, highPercent: 3 },
      hypothesis: {
        code: 'H4',
        claim: 'Ausschreibung Mehrlagen bringt 2 bis 3 %',
        breaksIf: 'weniger als drei vergleichbare Angebote kommen',
        ownerUserId: 'hollmann-jonas-feld',
        assumptions: [
          {
            code: 'A1',
            text: 'Mindestens drei Angebote Mehrlagen bis 05.02.2027',
            rule: {
              source: 'kennzahl',
              label: 'Vergabe Mehrlagen',
              subject: 'angebote_mehrlagen',
              op: '>=',
              value: 3,
            },
            dueOn: '2027-02-05',
          },
        ],
        goals: ['Näher an die Soll-Kalkulation'],
      },
    },
    origin: 'reziproq',
    sources: [data('Hebel Bedarfe bündeln'), data('ERP, Bestellungen 12 Monate')],
    v3: 'vorschlag',
    onlyV3: true,
  },
  {
    part: 4,
    kind: 'initiative',
    body: {
      title: 'Starrflex auf Marktstandard',
      pairing: ['W2', 'O2'],
      detail: 'Sonderanforderungen streichen, Lagen mit Ultra-HDI sparen',
      certainty: 'niedrig',
      hypothesis: {
        code: 'H6',
        claim: 'Starrflex auf Marktstandard',
        breaksIf: 'Engineering die Sonderanforderungen bis Q2 nicht streicht',
        ownerUserId: 'hollmann-ida-roth',
        assumptions: [
          {
            code: 'A1',
            text: 'Engineering bestätigt den Marktstandard bis 30.06.2027',
            rule: { source: 'lieferantenplan', label: 'Engineering', op: 'vorhanden' },
            dueOn: '2027-06-30',
          },
        ],
      },
      valueType: 'ebit',
      basis: {
        kind: 'range',
        lowCents: 2_000_000,
        highCents: 3_000_000,
        source: 'Schätzung aus der Marktstudie HDI',
      },
    },
    origin: 'reziproq',
    sources: [data('Hebel Marktstandard'), pub('Marktstudie HDI 2026')],
    v3: 'vorschlag',
    onlyV3: true,
  },
  ...(
    [
      [
        'Mehrlagen-Leiterplatten',
        '2027 bis 2029',
        3.6,
        [
          ['kosten', 'Preis je dm² unter dem Marktschnitt?'],
          ['lieferkette', 'Kapazität 2028 vertraglich gesichert?'],
          ['qualitaet', 'Reklamationen unter 20 ppm?'],
        ],
      ],
      [
        'Starrflex',
        'ab Q2/2027',
        0.6,
        [
          ['lieferkette', 'Erstmuster Moldau PCB freigegeben?'],
          ['technologie', 'Starrflex bis 8 Lagen?'],
        ],
      ],
      [
        'Laminat',
        'ab Q3/2027',
        0.9,
        [
          ['kosten', 'Rahmenpreis mit Kupferbezug?'],
          ['lieferkette', 'zwei Hersteller freigegeben?'],
        ],
      ],
      ['HDI', '2027', 1.1, [['technologie', 'Ultra-HDI-Muster bis Q4/2027?']]],
      [
        'Einfache Leiterplatten',
        '2027 bis 2028',
        0.9,
        [['nachhaltigkeit', 'Nachweise bis zur zweiten Stufe?']],
      ],
    ] as const
  ).map(
    ([title, period, volume, checks]): ItemSeed => ({
      part: 4,
      kind: 'vergabe',
      body: {
        title,
        period,
        volumeCents: mio(volume),
        checks: checks.map(([dimension, question]) => ({ dimension, question })),
        // VG-01 (K8-d.1, E-K8-19): die Vergabe Mehrlagen bereitet Reziproq bei der Freigabe vor
        ...(title === 'Mehrlagen-Leiterplatten'
          ? {
              sourcing: {
                title: 'Rahmenvertrag Mehrlagen 2027 bis 2029',
                family: 'mehrlagen',
                startsOn: '2027-04-01',
                hypothesis: 'H4',
                ownerUserId: 'hollmann-jonas-feld',
                mandatory: ['Kupferklausel in beide Richtungen', 'Lieferzeit höchstens 6 Wochen'],
              },
            }
          : {}),
      },
      origin: 'reziproq',
      sources: [data('Vergabeplan 2027'), data('ERP, Spend 12 Monate')],
      v3: 'gewaehlt',
    }),
  ),
  // Vorschau der Mandat-Vorschläge (MV-01, Demo Rheintal): was sich je Punkt ändert und was bleibt
  ...mandateItems,
  // SZ-01 (K8-c.1): Regeln für Anteile in Teil 4, schon in Version 2
  ...(
    [
      ['Versorgung mindestens 95 %', 'versorgung_min', 95],
      ['Kein Lieferant über 60 %', 'anteil_max', 60],
      ['Höchstens 15 % des Bedarfs mit nur einer Quelle', 'einzelquelle_max', 15],
      ['Erstmuster frühestens 8 Wochen nach der Anfrage', 'erstmuster_wochen_min', 8],
    ] as const
  ).map(
    ([title, kind, value]): ItemSeed => ({
      part: 4,
      kind: 'regel',
      body: { title, rule: { kind, value } },
      origin: 'human',
      sources: [data('Zielbild Einkauf 2027')],
      v3: 'gewaehlt',
    }),
  ),
];

const at = (iso: string) => new Date(iso);

export async function seedStrategy(tx: TenantTransaction, refs: StrategyRefs) {
  const { nid, orgId, materialGroupId } = refs;
  const v2 = nid(3000);
  const v3 = nid(3010);
  await tx.insert(strategyVersion).values([
    {
      id: v2,
      orgId,
      materialGroupId,
      year: 2027,
      version: 2,
      status: 'freigegeben',
      releasePlannedOn: '2026-10-30',
      releasedBy: refs.saraOst,
      releasedAt: at('2026-10-30T11:00:00+01:00'),
      releaseNote: 'In der Einkaufsrunde freigegeben',
      board: 'Einkaufsrunde',
      createdBy: refs.saraOst,
      createdAt: at('2026-10-30T09:00:00+01:00'),
    },
    {
      id: v3,
      orgId,
      materialGroupId,
      year: 2027,
      version: 3,
      status: 'entwurf',
      previousId: v2,
      releasePlannedOn: '2026-12-09',
      // RV-01 (K8-f, Drehbuch K8 Schritt 8): Review Leiterplatten Q1 im Leitungsgremium Mi 17.03.
      reviewOn: '2027-03-17',
      continuedAt: at('2026-11-20T06:00:00+01:00'),
      continuedNote: 'Ist-Werte aktualisiert, 2 Hebel neu',
      createdBy: refs.saraOst,
      createdAt: at('2026-11-06T10:00:00+01:00'),
    },
  ]);
  const parts = (version: string, offset: number) =>
    ([1, 2, 3, 4] as const).map((part) => ({ id: nid(offset + part), version, part }));
  const v2Parts = parts(v2, 3000);
  const v3Parts = parts(v3, 3010);
  await tx.insert(strategyPart).values([
    ...v2Parts.map((part) => ({
      id: part.id,
      orgId,
      versionId: v2,
      part: part.part,
      state: 'bestaetigt' as const,
      confirmedBy: part.part === 2 ? refs.jonasFeld : refs.saraOst,
      confirmedAt: at('2026-10-28T15:00:00+01:00'),
    })),
    ...v3Parts.map((part) => ({
      id: part.id,
      orgId,
      versionId: v3,
      part: part.part,
      state:
        part.part <= 2
          ? ('bestaetigt' as const)
          : part.part === 3
            ? ('jetzt' as const)
            : ('entwurf' as const),
      confirmedBy: part.part === 1 ? refs.saraOst : part.part === 2 ? refs.jonasFeld : null,
      confirmedAt: part.part <= 2 ? at('2026-11-14T16:00:00+01:00') : null,
    })),
  ]);
  const partId = (list: typeof v2Parts, part: number) =>
    list.find((entry) => entry.part === part)?.id as string;
  const v2Items = items
    .filter((item) => !item.onlyV3)
    .map((item, index) => ({
      id: nid(3100 + index),
      orgId,
      partId: partId(v2Parts, item.part),
      kind: item.kind,
      code: item.code ?? null,
      position: index,
      body: item.v2Body ?? item.body,
      origin: item.origin,
      sources: item.sources,
      state: 'bestaetigt' as const,
      createdAt: at('2026-10-30T09:00:00+01:00'),
    }));
  const v3Items = items.map((item, index) => ({
    id: nid(3200 + index),
    orgId,
    partId: partId(v3Parts, item.part),
    kind: item.kind,
    code: item.code ?? null,
    position: index,
    body: item.body,
    origin: item.origin,
    sources: item.sources,
    state: item.v3,
    changedSincePrevious: Boolean(item.onlyV3 || item.changeNote),
    changeNote: item.changeNote ?? null,
    createdAt: at(item.onlyV3 ? '2026-11-20T06:00:00+01:00' : '2026-11-06T10:00:00+01:00'),
  }));
  await tx.insert(strategyItem).values([...v2Items, ...v3Items]);
  const bundle = v3Items.find((item) => item.body.title === 'Bedarfe bündeln')?.id ?? null;
  await tx.insert(teamQuestion).values([
    {
      id: nid(3300),
      orgId,
      versionId: v3,
      itemId: bundle,
      toUserId: refs.jonasFeld,
      question: 'Wie viel Kapazität 2028 braucht ihr bei Rheintal genau?',
      askedAt: at('2026-11-20T06:00:00+01:00'),
    },
    {
      id: nid(3301),
      orgId,
      versionId: v3,
      topic: 'den Vergabeplan',
      toUserId: refs.saraOst,
      question: 'Ab wann dürft ihr Laminat selbst kaufen?',
      askedAt: at('2026-11-20T06:00:00+01:00'),
    },
  ]);
  // WT-01 (K8-a, E-K8-11): Messwerte der Kennzahlen für Zielwächter und Annahmen (Demo-Daten,
  // Stand Mitte Januar 2027); der Morgenlauf liest nur Werte bis zum Tag der Prüfung.
  const readings: [string, string, number, number | null, string, string | null][] = [
    ['kapazitaet_2028', '2027-01-15', 82, null, 'Kapazitätsplanung', null],
    ['ppm_leiterplatten', '2027-01-15', 38, null, 'Wareneingang', null],
    ['umsatz_a', '2027-01-15', 74, null, 'Bewertungen', null],
    ['preisverbesserung', '2027-01-15', 0.8, null, 'ERP, Preise', null],
    ['ultra_hdi_projekte', '2027-01-15', 2, null, 'Projekte Technologie', null],
    ['standard_umsatz', '2027-01-15', 91, null, 'Nachweise der Lieferanten', null],
    ['laminat_hersteller', '2026-12-15', 2, null, 'Freigaben Qualität', null],
    ['laminat_vorlauf_monate', '2027-01-10', 5, null, 'Marktsignal Laminat', null],
    ['ppm_vorserie', '2027-01-12', 24, 2, 'Wareneingang', moldauRelationship],
    // RV-01 (K8-f): Saar Circuits im Februar über dem Plan von 30 ppm (Review-Vorlage 03.03.)
    ['ppm_leiterplatten', '2027-02-26', 45, null, 'Wareneingang', saarRelationship],
  ];
  await tx.insert(kpiReading).values(
    readings.map(([key, measuredOn, value, count, source, relationshipId], index) => ({
      id: nid(3700 + index),
      orgId,
      materialGroupId: refs.materialGroupId,
      relationshipId,
      key,
      measuredOn,
      value,
      count,
      source,
    })),
  );
}

export interface CategoryRefs {
  nid: (n: number) => string;
  orgId: string;
  groups: { lp: string; gu: string; ku: string; lo: string };
  people: {
    paulHahn: string;
    maxKlein: string;
    idaRoth: string;
    tomBerg: string;
    jonasFeld: string;
  };
}

/**
 * ST-01 (K6-f, E-K0-18, Vorlage WG-Uebersicht): Ziele 2026 je Warengruppe (Leiterplatten 180,
 * Guss 220, Kunststoff 120, Logistik 80 T€, zusammen 600 T€) und die Stände der übrigen Strategien:
 * Guss gilt (Version 1, Review Mo 15.02.2027), Kunststoff ist ein Entwurf von Reziproq mit fünf
 * Fragen an das Team, Logistik hat noch keine Strategie.
 */
export async function seedCategoryStrategies(tx: TenantTransaction, refs: CategoryRefs) {
  const { nid, orgId, groups, people } = refs;
  await tx.insert(materialGroupTarget).values(
    (
      [
        [groups.lp, 180],
        [groups.gu, 220],
        [groups.ku, 120],
        [groups.lo, 80],
      ] as const
    ).map(([materialGroupId, thousands], index) => ({
      id: nid(3350 + index),
      orgId,
      materialGroupId,
      year: 2026,
      ebitTargetCents: thousands * 100_000,
      createdAt: at('2025-12-10T10:00:00+01:00'),
    })),
  );
  const guss = nid(3360);
  const kunststoff = nid(3370);
  await tx.insert(strategyVersion).values([
    {
      id: guss,
      orgId,
      materialGroupId: groups.gu,
      year: 2027,
      version: 1,
      status: 'freigegeben',
      releasePlannedOn: '2026-10-15',
      releasedBy: people.paulHahn,
      releasedAt: at('2026-10-15T11:00:00+02:00'),
      releaseNote: 'In der Einkaufsrunde freigegeben',
      board: 'Einkaufsrunde',
      reviewOn: '2027-02-15',
      createdBy: people.paulHahn,
      createdAt: at('2026-09-28T09:00:00+02:00'),
    },
    {
      id: kunststoff,
      orgId,
      materialGroupId: groups.ku,
      year: 2027,
      version: 1,
      status: 'entwurf',
      continuedAt: at('2026-11-20T06:00:00+01:00'),
      continuedNote: 'Entwurf aus euren Daten, 5 Fragen an das Team',
      createdAt: at('2026-11-20T06:00:00+01:00'),
    },
  ]);
  const gussParts = ([1, 2, 3, 4] as const).map((part) => ({ id: nid(3360 + part), part }));
  const kunststoffParts = ([1, 2, 3, 4] as const).map((part) => ({ id: nid(3370 + part), part }));
  await tx.insert(strategyPart).values([
    ...gussParts.map((part) => ({
      id: part.id,
      orgId,
      versionId: guss,
      part: part.part,
      state: 'bestaetigt' as const,
      confirmedBy: people.paulHahn,
      confirmedAt: at('2026-10-13T15:00:00+02:00'),
    })),
    ...kunststoffParts.map((part) => ({
      id: part.id,
      orgId,
      versionId: kunststoff,
      part: part.part,
      state: part.part === 1 ? ('jetzt' as const) : ('entwurf' as const),
    })),
  ]);
  const item = (
    n: number,
    partId: string,
    kind: ItemSeed['kind'],
    body: StrategyItemBody,
    state: 'vorschlag' | 'bestaetigt',
    source: string,
  ) => ({
    id: nid(n),
    orgId,
    partId,
    kind,
    position: n,
    body,
    origin: state === 'vorschlag' ? ('reziproq' as const) : ('human' as const),
    sources: [data(source)],
    state,
  });
  const gp = (part: number) => gussParts[part - 1]?.id as string;
  const kp = (part: number) => kunststoffParts[part - 1]?.id as string;
  await tx.insert(strategyItem).values([
    item(
      3380,
      gp(1),
      'ziel',
      {
        title: 'Ausschuss Gussteile senken',
        dimension: 'qualitaet',
        metric: 'Ausschussquote',
        ist: '4,1 %',
        next: '3,0 %',
        soll: '2,5 %',
        due: '2027-12-31',
      },
      'bestaetigt',
      'Zielbild Einkauf 2027',
    ),
    item(
      3381,
      gp(2),
      'lage',
      { title: 'Legierungszuschläge schwanken stark', section: 'markt' },
      'bestaetigt',
      'Branchenbericht Guss 2026',
    ),
    item(
      3382,
      gp(3),
      'hebel',
      { title: 'Preisgleitklausel Legierung', pairing: ['S1', 'T1'] },
      'bestaetigt',
      'Hebelkatalog',
    ),
    item(
      3383,
      gp(4),
      'initiative',
      { title: 'Preis Gussteile 2027', certainty: 'hoch' },
      'bestaetigt',
      'Lieferantenplan Nordwerk',
    ),
    item(
      3390,
      kp(1),
      'ziel',
      {
        title: 'Zweite Quelle für Gehäuse',
        dimension: 'lieferkette',
        metric: 'Teile mit zwei Quellen',
        ist: '40 %',
        soll: '80 %',
        due: '2028-12-31',
      },
      'vorschlag',
      'ERP, Spend 12 Monate',
    ),
    item(
      3391,
      kp(2),
      'lage',
      { title: 'Granulatpreise folgen dem Ölpreis mit drei Monaten Verzug', section: 'markt' },
      'vorschlag',
      'Kunststoffindex (Demo-Daten)',
    ),
  ]);
  const questions = [
    [people.idaRoth, 'Welche Gehäuse brauchen eine Freigabe für Lebensmittelkontakt?'],
    [people.maxKlein, 'Wie viele Werkzeuge gehören euch, wie viele den Lieferanten?'],
    [people.tomBerg, 'Welche Teile kommen 2027 neu dazu?'],
    [people.jonasFeld, 'Ab welcher Menge lohnt sich ein zweites Werkzeug?'],
    [people.paulHahn, 'Welche Recyclingquote verlangen eure Kunden?'],
  ] as const;
  await tx.insert(teamQuestion).values(
    questions.map(([toUserId, question], index) => ({
      id: nid(3395 + index),
      orgId,
      versionId: kunststoff,
      topic: 'den Entwurf',
      toUserId,
      question,
      askedAt: at('2026-11-20T06:00:00+01:00'),
    })),
  );
}
