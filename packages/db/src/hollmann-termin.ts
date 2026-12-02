import { createHash } from 'node:crypto';
import type { BriefContent, BriefContribution } from '@reziproq/shared';
import {
  aiDraft,
  aiSource,
  document,
  documentPage,
  meetingParticipant,
  transcriptConsent,
  valueOpportunity,
} from './schema/index.js';

type DraftKind = typeof aiDraft.$inferInsert.kind;

import type { TenantTransaction } from './tenant.js';

// TE-01 (K3-b.3, E-K3-11, E-K3-15, Vorlage Termin-Briefing): der JBP mit Rheintal am Fr 04.12. wie
// in der Vorlage. Aus Outlook über das Add-in, Teams, sieben Teilnehmende, Frist für Beiträge
// Fr 27.11. 12:00. Das Briefing stammt aus einem Lauf von Hand am Fr 20.11. (E-K0-30): Ziele und
// Agenda sind offene Entwürfe (Ziele in Kurz prüfen, die Agenda als Freigabe „Agenda an Rheintal
// senden“ in Heute), die übrigen Teile hat Jan-Luka am Freitag übernommen. Jan-Luka leitet; die
// Punkte, die in der Vorlage Sara Ost führt, führt er (E-K3-15). Zwei Ziele haben Wert (E-K3-1).

export interface JbpRefs {
  nid: (n: number) => string;
  orgId: string;
  jbpMeetingId: string;
  rheintal: { orgId: string; relationshipId: string };
  buyer: Record<'janLuka' | 'saraOst' | 'idaRoth' | 'jonasFeld', { id: string; name: string }>;
  supplier: Record<'leaBrandt' | 'miaKuhn', { name: string }> & {
    tomWeber: { id: string; name: string };
  };
  /** Lauf des Briefings von Hand am Fr 20.11. (hollmann-morgen.ts) */
  briefRun: string;
  briefAt: Date;
  /** Offene Zusagen der Akte (hollmann-zusagen.ts) */
  commitments: { eightD: string };
  /** Fundstellen der Beiträge (E-K3-5): Kennzahl, erledigte Zusagen, Notiz */
  found: { deliveryOctober: string; forecastQ4: string; copperNote: string; capacityQ4: string };
}

/** Wertpotenziale, auf die Ziel 1 und Ziel 2 zeigen (hollmann-morgen.ts schreibt die Ziele) */
export const jbpValueIds = (nid: (n: number) => string) => ({
  forecast: nid(2400),
  copper: nid(2401),
});

/** Zeitpunkt in Berlin (Winterzeit, UTC+1) */
const berlin = (date: string, time: string) => new Date(`${date}T${time}:00+01:00`);

export async function seedJbp(tx: TenantTransaction, refs: JbpRefs) {
  const { nid, orgId, rheintal, buyer, supplier } = refs;
  const values = jbpValueIds(nid);

  // ——— Teilnehmende: vier bei Hollmann, drei bei Rheintal
  const people: [number, string, string][] = [
    [2410, orgId, buyer.janLuka.name],
    [2411, orgId, buyer.saraOst.name],
    [2412, orgId, buyer.idaRoth.name],
    [2413, orgId, buyer.jonasFeld.name],
    [2414, rheintal.orgId, supplier.tomWeber.name],
    [2415, rheintal.orgId, supplier.leaBrandt.name],
    [2416, rheintal.orgId, supplier.miaKuhn.name],
  ];
  await tx.insert(meetingParticipant).values(
    people.map(([id, ownerOrgId, name], index) => ({
      id: nid(id),
      meetingId: refs.jbpMeetingId,
      relationshipId: rheintal.relationshipId,
      ownerOrgId,
      visibility: 'shared' as const,
      name,
      position: index < 4 ? index + 1 : index - 3,
    })),
  );
  // PR-01 (K3-e.3, E-K3-31): Alle sieben haben mit der Einladung aus Outlook zugestimmt (Hinweis
  // zum Transkript im Einladungstext); ohne Zustimmung aller holt Reziproq kein Transkript
  await tx.insert(transcriptConsent).values(
    people.map(([id, ownerOrgId, name]) => ({
      id: nid(id + 300),
      relationshipId: rheintal.relationshipId,
      meetingId: refs.jbpMeetingId,
      name,
      side: ownerOrgId === orgId ? ('buyer' as const) : ('supplier' as const),
      source: 'einladung' as const,
      givenAt: berlin('2026-11-20', '10:00'),
      recordedBy: buyer.janLuka.id,
      recordedByName: buyer.janLuka.name,
    })),
  );

  // ——— K3-d.2 (DM-01 Seed, Vorlage J-Deck): Qualitätsbericht Oktober von Tom Weber, PDF mit vier
  // Seiten. Kam am 04.11. mit seiner Mail und liegt geteilt beim JBP; einen Punkt bekommt er, sobald
  // die Agenda im Termin steht (Reziproq ordnet zu, DK-01 Schritt 2). Im Seed ohne Datei in der
  // Ablage, nur mit dem Text der Seiten.
  const report = nid(2440);
  const reportPages: [string, string][] = [
    ['Qualitätsbericht Oktober 2026', 'Rheintal Elektronik, Werk Lahr · für Hollmann Antriebe'],
    [
      'Liefertreue',
      'Oktober 94 %, bester Monat des Jahres; Ziel 95 %. Ursache: zweite Schicht im Versand seit September.',
    ],
    [
      'Reklamationen',
      'Zwei Reklamationen im Oktober, beide geschlossen. Der 8D-Bericht zur Charge 4711 folgt.',
    ],
    ['Maßnahmen', 'Prüfplan Steckverbinder angepasst; Erstmuster Starrflex in KW 50.'],
  ];
  await tx.insert(document).values({
    id: report,
    relationshipId: rheintal.relationshipId,
    ownerOrgId: orgId,
    visibility: 'shared',
    meetingId: refs.jbpMeetingId,
    kind: 'pdf',
    title: 'Qualitätsbericht Oktober 2026',
    fileName: 'Qualitaetsbericht_Oktober_2026.pdf',
    mime: 'application/pdf',
    size: 48_213,
    fileKey: null,
    fileHash: createHash('sha256').update('Qualitaetsbericht_Oktober_2026.pdf').digest('hex'),
    pages: reportPages.length,
    status: 'ready',
    uploadedBy: supplier.tomWeber.id,
    uploadedByName: supplier.tomWeber.name,
    uploadedBySide: 'supplier',
    createdAt: berlin('2026-11-04', '09:12'),
  });
  await tx.insert(documentPage).values(
    reportPages.map(([title, text], index) => ({
      id: nid(2441 + index),
      relationshipId: rheintal.relationshipId,
      ownerOrgId: orgId,
      visibility: 'shared' as const,
      documentId: report,
      page: index + 1,
      title,
      text: `${title}\n${text}`,
    })),
  );

  // ——— Wertpotenziale zu Ziel 1 und Ziel 2 (KI-11), vom Wertfinder im Oktober
  const foundAt = berlin('2026-10-01', '05:00');
  await tx.insert(valueOpportunity).values([
    {
      id: values.forecast,
      orgId,
      relationshipId: rheintal.relationshipId,
      templateKey: 'forecast_sharing',
      templateVersion: 1,
      title: 'Prognose gegen Preis und Lieferzeit',
      // K4-d.4 (Vorlagen K1-Mappe, K1-Warum): der Satz, den Reziproq formuliert hat; ohne Zahl,
      // die nicht im Rechenweg steht (G-6)
      reason: 'Prognose gegen Preis bringt beiden Seiten mehr als eine reine Preisrunde.',
      impactType: 'ebit',
      buyerLowCents: 6_300_000,
      buyerHighCents: 6_300_000,
      confidence: 'medium',
      confidenceReason: 'Spend 2026 und Preisniveau aus euren Daten, der Nachlass aus der Vorlage.',
      inputs: {},
      createdAt: foundAt,
    },
    {
      id: values.copper,
      orgId,
      relationshipId: rheintal.relationshipId,
      templateKey: 'index_clause',
      templateVersion: 1,
      title: 'Preisgleitklausel Kupfer',
      reason:
        'Kupfer macht einen großen Teil der Leiterplatten aus; eine Klausel mit Basis 10/2026 und Schwelle 5 % gibt sinkende Preise weiter.',
      impactType: 'ebit',
      buyerLowCents: 6_000_000,
      buyerHighCents: 9_000_000,
      confidence: 'medium',
      confidenceReason: 'Kupferanteil geschätzt, Index aus öffentlichen Quellen.',
      inputs: {},
      createdAt: foundAt,
    },
  ]);

  // ——— Briefing: Agenda als Entwurf, übrige Teile am Freitag übernommen
  const meetingSource = {
    objectType: 'meeting',
    objectId: refs.jbpMeetingId,
    title: 'JBP mit Rheintal Elektronik',
  };
  const decidedAt = new Date(refs.briefAt.getTime() + 20 * 60_000);
  // BE-01 (K3-c.1, E-K3-17): Beiträge wie in der Vorlage, 2 automatisch, 4 gefunden, 3 offen
  const field = (
    key: string,
    label: string,
    unit: string | null = null,
    hint: string | null = null,
  ) => ({
    key,
    label,
    unit,
    hint,
  });
  const auto = (title: string): BriefContribution => ({
    side: 'buyer',
    kind: 'auto',
    title,
    person: null,
    found: null,
    question: null,
    fields: [],
  });
  const found = (
    side: 'buyer' | 'supplier',
    title: string,
    where: NonNullable<BriefContribution['found']>,
  ): BriefContribution => ({
    side,
    kind: 'found',
    title,
    person: null,
    found: where,
    question: null,
    fields: [],
  });
  const request = (
    side: 'buyer' | 'supplier',
    title: string,
    name: string,
    userId: string | null,
    ask: { question: string; fields: BriefContribution['fields'] },
  ): BriefContribution => ({
    side,
    kind: 'request',
    title,
    person: { name, userId },
    found: null,
    question: ask.question,
    fields: ask.fields,
  });
  const agenda: BriefContent['agenda'] = {
    items: [
      {
        key: 'a1',
        kind: 'topic',
        start: '10:00',
        minutes: 10,
        title: 'Rückblick 2026 in Zahlen',
        subline: 'Spend, Liefertreue, Wirkung der Initiativen',
        leads: [buyer.janLuka.name],
        goalKey: null,
        contributions: [auto('Spend, Liefertreue und Wirkung aus euren Daten')],
      },
      {
        key: 'a2',
        kind: 'topic',
        start: '10:10',
        minutes: 20,
        title: 'Liefertreue und Qualität',
        subline: null,
        leads: [buyer.idaRoth.name, supplier.tomWeber.name],
        goalKey: null,
        contributions: [
          auto('Liefertreue aus der Scorecard'),
          found('supplier', 'Liefertreue Oktober', {
            objectType: 'kpi_value',
            objectId: refs.found.deliveryOctober,
            title: 'Liefertreue Oktober von Tom Weber',
            date: '2026-11-04',
          }),
        ],
      },
      {
        key: 'a3',
        kind: 'topic',
        start: '10:30',
        minutes: 25,
        title: 'Prognose, Preis und Lieferzeit',
        subline: 'enthält Rheintals Thema „Prognosen früher teilen“',
        leads: [buyer.janLuka.name],
        goalKey: 'g1',
        contributions: [
          found('buyer', 'Prognose Q4', {
            objectType: 'commitment',
            objectId: refs.found.forecastQ4,
            title: 'Prognose Q4 an Rheintal geteilt',
            date: '2026-10-09',
          }),
          request('supplier', 'Machbarkeit 6 Wochen Lieferzeit', supplier.tomWeber.name, null, {
            question:
              'Sind 6 statt 8 Wochen Lieferzeit machbar, wenn ihr eine Prognose über 12 Monate bekommt?',
            fields: [
              field(
                'lieferzeit',
                'Lieferzeit mit 12-Monats-Prognose',
                'Wochen',
                'heute 8 Wochen ab Bestellung',
              ),
              field('ab', 'Ab wann'),
              field('bedingung', 'Bedingung'),
              field('braucht', 'Was Rheintal dafür braucht'),
            ],
          }),
        ],
      },
      {
        key: 'a4',
        kind: 'break',
        start: '10:55',
        minutes: 5,
        title: 'Pause',
        subline: null,
        leads: [],
        goalKey: null,
        contributions: [],
      },
      {
        key: 'a5',
        kind: 'topic',
        start: '11:00',
        minutes: 25,
        title: 'Rohstoffe: Preisgleitklausel Kupfer',
        subline: null,
        leads: [buyer.jonasFeld.name, supplier.leaBrandt.name],
        goalKey: 'g2',
        contributions: [
          found('buyer', 'Linie Kupfer', {
            objectType: 'note',
            objectId: refs.found.copperNote,
            title: 'Notiz von Jonas Feld: Linie Kupfer',
            date: '2026-11-02',
          }),
          request('supplier', 'Kupferentwicklung', supplier.leaBrandt.name, null, {
            question:
              'Wie entwickelt sich der Kupferanteil in euren Preisen, und reicht eine Klausel mit Basis 10/2026 und Schwelle 5 %?',
            fields: [
              field('anteil', 'Kupferanteil am Preis', '%'),
              field('klausel', 'Basis und Schwelle'),
            ],
          }),
        ],
      },
      {
        key: 'a6',
        kind: 'topic',
        start: '11:25',
        minutes: 20,
        title: 'Kapazität 2028 und zweite SMT-Linie',
        subline: null,
        leads: [supplier.miaKuhn.name],
        goalKey: 'g3',
        contributions: [
          request('buyer', 'Bedarf 2028', buyer.jonasFeld.name, buyer.jonasFeld.id, {
            question: 'Welchen Bedarf an Leiterplatten erwarten wir für 2028?',
            fields: [field('bedarf', 'Bedarf 2028', 'Stück')],
          }),
          found('supplier', 'Kapazitätsmeldung Q4', {
            objectType: 'commitment',
            objectId: refs.found.capacityQ4,
            title: 'Kapazitätsmeldung Q4 von Rheintal',
            date: '2026-11-18',
          }),
        ],
      },
      {
        key: 'a7',
        kind: 'closing',
        start: '11:45',
        minutes: 15,
        title: 'Zusagen und nächste Schritte',
        subline: 'entsteht im Termin aus allem Festgehaltenen',
        leads: [buyer.janLuka.name],
        goalKey: null,
        contributions: [],
      },
    ],
    omitted: [
      {
        topic: 'Feedback-Lücke Transparenz',
        reason: 'Läuft über Punkt 3, Prognose, Preis und Lieferzeit.',
      },
    ],
  };
  const parts: {
    id: number;
    kind: DraftKind;
    status: 'draft' | 'accepted';
    content: unknown;
    claim: string;
    source: { objectType: string; objectId: string; title: string };
  }[] = [
    {
      id: 2420,
      kind: 'brief_agenda',
      status: 'draft',
      content: agenda,
      // Titel der Freigabe in Heute (Drehbuch K3 Schritt 1)
      claim: 'Agenda an Rheintal senden',
      source: meetingSource,
    },
    {
      id: 2421,
      kind: 'brief_situation',
      status: 'accepted',
      content: {
        sentences: [
          'Lieferantenplan 2027 freigegeben, Jahres-Feedback 2026 aufgedeckt; bei der Transparenz liegen beide Seiten am weitesten auseinander.',
          'Bis zum JBP sind drei Zusagen offen, der 8D-Bericht zur Charge 4711 ist seit 05.11. überfällig.',
        ],
      } satisfies BriefContent['situation'],
      claim: 'Der 8D-Bericht zur Charge 4711 ist seit 05.11. überfällig.',
      source: {
        objectType: 'commitment',
        objectId: refs.commitments.eightD,
        title: '8D-Bericht Charge 4711',
      },
    },
    {
      id: 2422,
      kind: 'brief_internal_questions',
      status: 'accepted',
      content: {
        questions: [
          {
            key: 'q1',
            text: 'Welche Prognosegenauigkeit sagen wir zu?',
            occasion: 'Ziel 1, Prognose gegen Preis und Lieferzeit',
            addressee: { userId: buyer.jonasFeld.id, name: buyer.jonasFeld.name },
            actionId: null,
            answer: null,
          },
          {
            key: 'q2',
            text: 'Wie weit geht das Zahlungsziel?',
            occasion: 'Rheintal kann es gegen den Preis stellen',
            addressee: { userId: buyer.saraOst.id, name: buyer.saraOst.name },
            actionId: null,
            answer: null,
          },
          {
            key: 'q3',
            text: 'Wer gibt die Starrflex-Muster frei?',
            occasion: 'Verantwortung offen',
            addressee: { userId: null, name: 'Entwicklung' },
            actionId: null,
            answer: null,
          },
        ],
      } satisfies BriefContent['internalQuestions'],
      claim: 'Drei Fragen vorher intern klären',
      source: meetingSource,
    },
    {
      id: 2423,
      kind: 'brief_supplier_questions',
      status: 'accepted',
      content: {
        questions: [
          {
            key: 's1',
            text: 'Ab wann könnt ihr 1,5 % Preis und 6 statt 8 Wochen Lieferzeit zusagen?',
            goalKey: 'g1',
            about: null,
          },
          {
            key: 's2',
            text: 'Bis wann kommt ein Angebot mit Basis 10/2026 und Schwelle 5 %?',
            goalKey: 'g2',
            about: null,
          },
          {
            key: 's3',
            text: 'Welchen Anteil der zweiten SMT-Linie reserviert ihr für Hollmann?',
            goalKey: 'g3',
            about: null,
          },
        ],
      } satisfies BriefContent['supplierQuestions'],
      claim: 'Drei Fragen an Rheintal, je Ziel eine',
      source: meetingSource,
    },
    {
      id: 2424,
      kind: 'brief_expected_questions',
      status: 'accepted',
      content: {
        questions: [
          {
            key: 'e1',
            text: 'Wie verbindlich ist eure Prognose?',
            origin: 'Ziel 1, Prognose gegen Preis und Lieferzeit',
            answer: 'rollierend 12 Monate, Abweichung über 15 % mit Grund, keine Abnahmegarantie',
          },
          {
            key: 'e2',
            text: 'Gilt die Klausel auch, wenn Kupfer steigt?',
            origin: 'Ziel 2, Preisgleitklausel Kupfer',
            answer: 'ja, in beide Richtungen ab 5 % Indexänderung',
          },
          {
            key: 'e3',
            text: 'Mehr Volumen bei Starrflex?',
            origin: 'Zusage Musterteile Starrflex',
            answer: 'abhängig von Musterfreigabe und Kapazität 2028, keine Mengenzusage',
          },
        ],
      } satisfies BriefContent['expectedQuestions'],
      claim: 'Drei Fragen, die Rheintal stellen wird, mit Antwortvorschlag',
      source: meetingSource,
    },
    {
      id: 2425,
      kind: 'brief_risks',
      status: 'accepted',
      content: {
        risks: [{ key: 'r1', text: 'Ohne euren Bedarf 2028 bleibt Punkt 6 einseitig.' }],
      } satisfies BriefContent['risks'],
      claim: 'Ohne euren Bedarf 2028 bleibt Punkt 6 einseitig.',
      source: meetingSource,
    },
    {
      id: 2426,
      kind: 'brief_open_points',
      status: 'accepted',
      content: {
        points: [
          {
            key: 'o1',
            title: '8D-Bericht Charge 4711',
            side: 'supplier',
            dueOn: '2026-11-05',
            overdue: true,
          },
          {
            key: 'o2',
            title: 'Musterteile Starrflex liefern',
            side: 'supplier',
            dueOn: '2026-12-15',
            overdue: false,
          },
          {
            key: 'o3',
            title: 'Prognose 2028 teilen',
            side: 'buyer',
            dueOn: '2027-01-31',
            overdue: false,
          },
        ],
      } satisfies BriefContent['openPoints'],
      claim: 'Drei Zusagen bis zum JBP offen, eine überfällig',
      source: {
        objectType: 'commitment',
        objectId: refs.commitments.eightD,
        title: '8D-Bericht Charge 4711',
      },
    },
  ];
  for (const [index, part] of parts.entries()) {
    await tx.insert(aiDraft).values({
      id: nid(part.id),
      orgId,
      relationshipId: rheintal.relationshipId,
      kind: part.kind,
      objectType: 'meeting',
      objectId: refs.jbpMeetingId,
      subject: null,
      content: JSON.stringify(part.content),
      claims: [{ key: '1', text: part.claim }],
      runId: refs.briefRun,
      model: 'meeting_brief',
      status: part.status,
      createdBy: buyer.janLuka.id,
      createdAt: refs.briefAt,
      ...(part.status === 'accepted' ? { decidedBy: buyer.janLuka.id, decidedAt } : {}),
    });
    // Jede Aussage mit Quelle (KI-03)
    await tx.insert(aiSource).values({
      id: nid(2430 + index),
      orgId,
      draftId: nid(part.id),
      claimKey: '1',
      objectType: part.source.objectType,
      objectId: part.source.objectId,
      excerpt: null,
      targetType: 'meeting',
      targetId: refs.jbpMeetingId,
      kind: 'own_data',
      title: part.source.title,
    });
  }
}
