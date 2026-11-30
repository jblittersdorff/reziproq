import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  aiDraft,
  commitment,
  jbpTopic,
  surveyFreeText,
  surveyParticipant,
  surveyResponse,
  surveyResult,
  surveyTemplate,
  surveyWave,
} from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// AK-01 (K2-f.1, E-K2-36, Vorlage K2-Feedback): Feedback mit Rheintal Elektronik. Drei Wellen:
// Puls Frühjahr 2026 und Jahres-Feedback 2026 sind aufgedeckt, Puls Herbst 2026 läuft bis Sa 28.11.
// mit 4 von 5 Antworten bei Hollmann (Jan-Lukas fehlt) und 1 von 5 bei Rheintal. Die Antworten sind
// so gewählt, dass die Mittel der Vorlage entstehen (Prognosen 3,9 zu 2,6; Transparenz 4,1 zu 3,2).
// Die Ergebnisse rechnet der Seed wie app_survey_reveal, weil die Funktion eine Sitzung einer
// beteiligten Person braucht. Aus der Lücke bei der Transparenz stammt die offene Zusage „Prognose
// monatlich teilen“ (hollmann-zusagen.ts, nid 842).

type Person = { id: string; name: string; email: string };
/** Eingeladen ist eine Person oder ein Funktionspostfach (ohne Konto, ohne Namen) */
type Invitee = { name: string | null; email: string };
type Side = 'buyer' | 'supplier';
type Answer = { current: number | null; target: number | null };

export interface FeedbackRefs {
  nid: (n: number) => string;
  hollmannOrgId: string;
  rheintal: { orgId: string; relationshipId: string };
  /** Zusage „Prognose monatlich teilen“ aus der Feedback-Lücke (hollmann-zusagen.ts) */
  forecastCommitmentId: string;
  /** Gemeinsamer Plan 2026, in dem Rheintal das Thema „Prognosen früher teilen“ einbringt */
  plan2026: string;
  janLuka: Person;
  saraOst: Person;
  kimKaiser: Person;
  /** Hollmann in der Reihenfolge der Einladung im Herbst: Sara Ost, Tom Berg, Jan-Luka, … */
  hollmann: Person[];
  /** Rheintal in der Reihenfolge der Einladung im Herbst: Kim Kaiser, Nils Ott, … */
  rheintalPeople: Person[];
}

const day = (date: string, time = '09:00') => new Date(`${date}T${time}:00+01:00`);
const hash = (text: string) => createHash('sha256').update(text).digest('hex');

/** Jahres-Feedback von Hollmann: drei Fragen zur Transparenz wie in der Vorlage, je eine sonst */
const annualQuestions = [
  ['h_prognosen', 'transparency', 'Prognosen werden früh geteilt.', 'Forecasts are shared early.'],
  [
    'h_aenderungen',
    'transparency',
    'Änderungen werden rechtzeitig angekündigt.',
    'Changes are announced in good time.',
  ],
  ['h_plaene', 'transparency', 'Wir kennen die Pläne des anderen.', "We know each other's plans."],
  ['h_vertrauen', 'trust', 'Wir können uns aufeinander verlassen.', 'We can rely on each other.'],
  [
    'h_zusammenarbeit',
    'collaboration',
    'Probleme lösen wir gemeinsam.',
    'We solve problems together.',
  ],
  ['h_abläufe', 'integration', 'Unsere Abläufe greifen ineinander.', 'Our processes fit together.'],
  ['h_ziele', 'strategy', 'Wir verfolgen gemeinsame Ziele.', 'We pursue shared goals.'],
].map(([key, dimension, textDe, textEn]) => ({
  key: key as string,
  dimension: dimension as string,
  textDe: textDe as string,
  textEn: textEn as string,
  active: true,
  custom: true,
}));

/** Puls: drei Fragen wie im Standard */
const pulseQuestions = [
  [
    'pulse_satisfaction',
    'collaboration',
    'Wie zufrieden bin ich insgesamt mit der Zusammenarbeit?',
    'How satisfied am I with the collaboration overall?',
  ],
  ['pulse_trust', 'trust', 'Wie sehr vertrauen wir einander?', 'How much do we trust each other?'],
  [
    'pulse_alignment',
    'strategy',
    'Wie gut verfolgen wir gemeinsame Ziele?',
    'How well do we pursue shared goals?',
  ],
].map(([key, dimension, textDe, textEn]) => ({
  key: key as string,
  dimension: dimension as string,
  textDe: textDe as string,
  textEn: textEn as string,
  active: true,
  custom: false,
}));

/**
 * Antworten je Frage und Seite (Ist; Soll ist 5 bei der Transparenz, sonst 4). Summen der Vorlage:
 * Prognosen 35/9 = 3,9 zu 21/8 = 2,6; Änderungen 38/9 = 4,2 zu 27/8 = 3,4; Pläne 38/9 = 4,2 zu
 * 29/8 = 3,6; Transparenz damit 4,1 zu 3,2. Die übrigen Dimensionen liegen nah beieinander.
 */
const annualAnswers: Record<string, { buyer: number[]; supplier: number[] }> = {
  h_prognosen: { buyer: [4, 4, 4, 4, 4, 4, 4, 4, 3], supplier: [3, 3, 3, 3, 3, 2, 2, 2] },
  h_aenderungen: { buyer: [4, 4, 4, 4, 4, 4, 4, 5, 5], supplier: [4, 4, 4, 3, 3, 3, 3, 3] },
  h_plaene: { buyer: [4, 4, 4, 4, 4, 4, 4, 5, 5], supplier: [4, 4, 4, 4, 4, 3, 3, 3] },
  h_vertrauen: { buyer: [4, 4, 4, 4, 4, 4, 4, 4, 4], supplier: [4, 4, 4, 4, 4, 4, 3, 4] },
  h_zusammenarbeit: { buyer: [4, 4, 4, 4, 4, 4, 4, 4, 4], supplier: [4, 4, 4, 4, 4, 4, 4, 3] },
  h_abläufe: { buyer: [4, 4, 4, 4, 4, 4, 3, 3, 3], supplier: [4, 4, 4, 4, 3, 3, 3, 4] },
  h_ziele: { buyer: [4, 4, 4, 4, 4, 4, 4, 4, 3], supplier: [4, 4, 4, 4, 4, 4, 3, 3] },
};
const annualFunctions: Record<Side, string[]> = {
  buyer: [
    'purchasing',
    'purchasing',
    'purchasing',
    'purchasing',
    'quality',
    'quality',
    'quality',
    'engineering',
    'engineering',
  ],
  supplier: [
    'sales',
    'sales',
    'sales',
    'quality',
    'quality',
    'quality',
    'management',
    'management',
  ],
};
/** Freitexte von Rheintal: 6 von 8 Antworten mit Text; zusammengefasst ohne Zitate */
const annualComments: Record<Side, (string | null)[]> = {
  buyer: [
    'Rheintal reagiert schnell, wenn es brennt.',
    null,
    null,
    'Bei Zeichnungsänderungen bräuchten wir früher eine Rückmeldung.',
    null,
    null,
    null,
    null,
    null,
  ],
  supplier: [
    'Die Prognosen erreichen uns meist nur vier Wochen vorher, für die Planung bräuchten wir ein Jahr.',
    'Abrufe zur Baureihe X ändern sich oft ohne Vorwarnung.',
    'Wenn wir eine Reklamation haben, antwortet Hollmann am selben Tag.',
    'In der Qualität ist immer jemand erreichbar.',
    'Die Vorschau ist zu kurz, um Material zu bestellen.',
    null,
    'Abrufänderungen kommen häufig kurz vor dem Wochenende.',
    null,
  ],
};
/** Zusammenfassung von Reziproq, von Jan-Luka übernommen (PUL-08); Ton als Vorsilbe */
const annualThemes = [
  'Hakt: Prognosen kommen zu kurzfristig: meist 4 Wochen, gebraucht werden 12 Monate',
  'Hakt: Abrufe ändern sich ohne Vorwarnung, vor allem bei Baureihe X',
  'Gut: Schnelle Reaktion bei Reklamationen',
  'Gut: Ansprechpartner Qualität erreichbar',
];

/** Puls: 5 und 4 Antworten im Frühjahr, aufgedeckt; im Herbst 4 und 1, läuft */
const pulseAnswers = (side: Side, count: number, season: 'spring' | 'autumn') =>
  Array.from({ length: count }, (_, index) => ({
    pulse_satisfaction: side === 'buyer' ? 4 : index % 2 === 0 ? 4 : 3,
    pulse_trust: 4,
    pulse_alignment: season === 'spring' ? (side === 'buyer' ? 4 : 3) : 4,
  }));

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Ergebnisse wie app_survey_reveal: je Seite Dimension und Frage, je Funktion ab 3 Antworten */
function resultsOf(
  questions: typeof annualQuestions,
  responses: { side: Side; function: string; answers: Record<string, Answer> }[],
) {
  const rows: {
    side: Side;
    function: string | null;
    dimension: string;
    questionKey: string | null;
    labelDe: string | null;
    labelEn: string | null;
    istMean: string | null;
    sollMean: string | null;
    n: number;
  }[] = [];
  const mean = (values: (number | null)[]) => {
    const present = values.filter((value): value is number => value !== null);
    return present.length
      ? String(round2(present.reduce((a, b) => a + b, 0) / present.length))
      : null;
  };
  const block = (
    side: Side,
    fn: string | null,
    dimension: string,
    picked: typeof questions,
    group: typeof responses,
    question: (typeof questions)[number] | null,
  ) => {
    const values = group.flatMap((response) =>
      picked.map((entry) => response.answers[entry.key] ?? { current: null, target: null }),
    );
    rows.push({
      side,
      function: fn,
      dimension,
      questionKey: question?.key ?? null,
      labelDe: question?.textDe ?? null,
      labelEn: question?.textEn ?? null,
      istMean: mean(values.map((value) => value.current)),
      sollMean: mean(values.map((value) => value.target)),
      n: group.length,
    });
  };
  for (const side of ['buyer', 'supplier'] as const) {
    const own = responses.filter((response) => response.side === side);
    const dimensions = [...new Set(questions.map((question) => question.dimension))];
    for (const dimension of dimensions) {
      const picked = questions.filter((question) => question.dimension === dimension);
      block(side, null, dimension, picked, own, null);
      for (const question of picked) block(side, null, dimension, [question], own, question);
      for (const fn of [...new Set(own.map((response) => response.function))]) {
        const group = own.filter((response) => response.function === fn);
        if (group.length >= 3) block(side, fn, dimension, picked, group, null);
      }
    }
  }
  return rows;
}

export async function seedFeedback(tx: TenantTransaction, refs: FeedbackRefs) {
  const { nid, hollmannOrgId, rheintal } = refs;
  const annualTemplate = nid(1900);
  const pulseTemplate = nid(1901);
  await tx.insert(surveyTemplate).values([
    {
      id: annualTemplate,
      orgId: hollmannOrgId,
      kind: 'annual',
      version: 1,
      questions: annualQuestions,
      createdBy: refs.saraOst.id,
      createdByName: refs.saraOst.name,
      createdAt: day('2026-01-12'),
    },
    {
      id: pulseTemplate,
      orgId: hollmannOrgId,
      kind: 'pulse',
      version: 1,
      questions: pulseQuestions,
      createdAt: day('2026-01-12'),
    },
  ]);

  const waves = [
    {
      id: nid(1910),
      kind: 'pulse' as const,
      templateId: pulseTemplate,
      created: '2026-03-02',
      due: '2026-03-27',
      revealed: '2026-03-30',
      counts: { buyer: 5, supplier: 4 },
      season: 'spring' as const,
    },
    {
      id: nid(1911),
      kind: 'annual' as const,
      templateId: annualTemplate,
      created: '2026-09-14',
      due: '2026-10-09',
      revealed: '2026-10-12',
      counts: { buyer: 9, supplier: 8 },
      season: null,
    },
    {
      id: nid(1912),
      kind: 'pulse' as const,
      templateId: pulseTemplate,
      created: '2026-11-09',
      due: '2026-11-28',
      revealed: null,
      counts: { buyer: 4, supplier: 1 },
      season: 'autumn' as const,
    },
  ];
  await tx.insert(surveyWave).values(
    waves.map((wave) => ({
      id: wave.id,
      relationshipId: rheintal.relationshipId,
      ownerOrgId: hollmannOrgId,
      visibility: 'shared' as const,
      templateId: wave.templateId,
      templateVersion: 1,
      kind: wave.kind,
      dueDate: wave.due,
      buyerClosedAt: wave.revealed ? day(wave.due, '18:00') : null,
      supplierClosedAt: wave.revealed ? day(wave.due, '18:00') : null,
      revealedAt: wave.revealed ? day(wave.revealed, '07:00') : null,
      createdBy: refs.saraOst.id,
      createdByName: refs.saraOst.name,
      createdAt: day(wave.created),
    })),
  );

  // Eingeladene je Seite; die Liste sieht nur, wer eingeladen hat (survey_participant, intern).
  // Hollmann lud im Herbst je fünf Personen beider Seiten ein (Vorlage: „Sara Ost, Tom Berg, Kim
  // Kaiser, Nils Ott und 6 weitere“); Jan-Lukas Antwort fehlt, bei Rheintal antwortete nur Kim
  // Kaiser. Im Jahres-Feedback kamen Funktionspostfächer dazu, weil die Demo weniger Personen hat.
  const mailbox = (email: string): Invitee => ({ name: null, email });
  const invitees: Record<string, Record<Side, { who: Invitee; done: boolean }[]>> = {
    [nid(1910)]: {
      buyer: refs.hollmann.slice(0, 5).map((who) => ({ who, done: true })),
      supplier: refs.rheintalPeople.slice(0, 4).map((who) => ({ who, done: true })),
    },
    [nid(1911)]: {
      buyer: [...refs.hollmann, mailbox('qualitaet@hollmann.example')].map((who) => ({
        who,
        done: true,
      })),
      supplier: [
        ...refs.rheintalPeople,
        mailbox('vertrieb@rheintal.example'),
        mailbox('qualitaet@rheintal.example'),
        mailbox('geschaeftsfuehrung@rheintal.example'),
      ].map((who) => ({ who, done: true })),
    },
    [nid(1912)]: {
      buyer: refs.hollmann
        .slice(0, 5)
        .map((who) => ({ who, done: who.email !== refs.janLuka.email })),
      supplier: refs.rheintalPeople
        .slice(0, 5)
        .map((who) => ({ who, done: who.email === refs.kimKaiser.email })),
    },
  };
  let next = 1920;
  for (const wave of waves) {
    const people = (['buyer', 'supplier'] as const).flatMap((side) =>
      (invitees[wave.id]?.[side] ?? []).map((entry) => ({ side, ...entry })),
    );
    await tx.insert(surveyParticipant).values(
      people.map((entry, index) => ({
        id: nid(next++),
        waveId: wave.id,
        relationshipId: rheintal.relationshipId,
        ownerOrgId: hollmannOrgId,
        visibility: 'internal' as const,
        side: entry.side,
        email: entry.who.email,
        name: entry.who.name,
        function: entry.side === 'buyer' ? 'purchasing' : 'sales',
        tokenHash: hash(`${wave.id}:${entry.who.email}`),
        invitedBy: refs.saraOst.id,
        // Reihenfolge der Liste: wie eingeladen
        invitedAt: new Date(day(wave.created).getTime() + index * 60_000),
        completedAt: entry.done ? day(wave.created, '15:00') : null,
      })),
    );
  }

  // Antworten (anonym, ohne Verweis auf Personen) und für aufgedeckte Wellen die Ergebnisse mit
  // festen IDs ab nid 2000 (Freitexte ab 2100), damit die Zusage aus der Lücke stabil verweist
  let resultNext = 2000;
  let textNext = 2100;
  let transparencyGap: string | null = null;
  for (const wave of waves) {
    const responses: {
      side: Side;
      function: string;
      answers: Record<string, Answer>;
      comment: string | null;
    }[] = [];
    for (const side of ['buyer', 'supplier'] as const) {
      for (let index = 0; index < wave.counts[side]; index++) {
        if (wave.kind === 'annual') {
          responses.push({
            side,
            function: annualFunctions[side][index] ?? 'other',
            answers: Object.fromEntries(
              annualQuestions.map((question) => [
                question.key,
                {
                  current: annualAnswers[question.key]?.[side][index] ?? null,
                  target: question.dimension === 'transparency' ? 5 : 4,
                },
              ]),
            ),
            comment: annualComments[side][index] ?? null,
          });
        } else {
          const values: Record<string, number> =
            pulseAnswers(side, wave.counts[side], wave.season ?? 'spring')[index] ?? {};
          responses.push({
            side,
            function: side === 'buyer' ? 'purchasing' : 'sales',
            answers: Object.fromEntries(
              Object.entries(values).map(([key, value]) => [key, { current: value, target: 5 }]),
            ),
            comment: null,
          });
        }
      }
    }
    await tx.insert(surveyResponse).values(
      responses.map((response) => ({
        orgId: response.side === 'buyer' ? hollmannOrgId : rheintal.orgId,
        relationshipId: rheintal.relationshipId,
        waveId: wave.id,
        side: response.side,
        function: response.function,
        answers: response.answers,
        comment: response.comment,
      })),
    );
    if (!wave.revealed) continue;
    const questions = wave.kind === 'annual' ? annualQuestions : pulseQuestions;
    const results = resultsOf(questions, responses);
    const rows = results.map((row) => ({ ...row, id: nid(resultNext++) }));
    if (wave.kind === 'annual') {
      transparencyGap =
        rows.find(
          (row) =>
            row.side === 'buyer' &&
            row.dimension === 'transparency' &&
            row.function === null &&
            row.questionKey === null,
        )?.id ?? null;
    }
    await tx.insert(surveyResult).values(
      rows.map((row) => ({
        ...row,
        waveId: wave.id,
        relationshipId: rheintal.relationshipId,
        ownerOrgId: hollmannOrgId,
        visibility: 'shared' as const,
      })),
    );
    const comments = responses.filter((response) => response.comment);
    if (comments.length) {
      await tx.insert(surveyFreeText).values(
        comments.map((response, index) => ({
          id: nid(textNext++),
          waveId: wave.id,
          relationshipId: rheintal.relationshipId,
          ownerOrgId: hollmannOrgId,
          visibility: 'shared' as const,
          side: response.side,
          text: response.comment as string,
          position: index + 1,
        })),
      );
    }
  }

  // Die Zusage „Prognose monatlich teilen“ stammt aus der Lücke bei der Transparenz (PUL-06):
  // Gesamtzeile der Käuferseite im Jahres-Feedback
  if (!transparencyGap) throw new Error('Feedback-Seed: Zeile Transparenz fehlt');
  await tx
    .update(commitment)
    .set({ sourceType: 'feedback', sourceRef: transparencyGap })
    .where(eq(commitment.id, refs.forecastCommitmentId));

  // Thema im Gemeinsamen Plan: Rheintal bringt „Prognosen früher teilen“ aus der Welle ein
  // (Vorlagen K2-Feedback „Daraus geworden“ und K2-Akte-Geteilt „Von Rheintal“, E-K2-37)
  await tx.insert(jbpTopic).values({
    id: nid(1995),
    relationshipId: rheintal.relationshipId,
    ownerOrgId: rheintal.orgId,
    visibility: 'shared',
    jbpId: refs.plan2026,
    side: 'supplier',
    title: 'Prognosen früher teilen',
    description: 'Aus dem Jahres-Feedback 2026: Bedarf rollierend für zwölf Monate.',
    priority: 1,
    status: 'proposed',
    surveyWaveId: nid(1911),
    createdBy: refs.kimKaiser.id,
    createdByName: refs.kimKaiser.name,
    createdAt: day('2026-11-12', '10:30'),
    updatedAt: day('2026-11-12', '10:30'),
  });

  // Zusammenfassung der Freitexte von Rheintal, von Jan-Luka übernommen (PUL-08)
  await tx.insert(aiDraft).values({
    id: nid(1990),
    orgId: hollmannOrgId,
    relationshipId: rheintal.relationshipId,
    kind: 'feedback_themes',
    objectType: 'survey_wave',
    objectId: nid(1911),
    content: annualThemes.map((theme) => `- ${theme}`).join('\n'),
    model: 'feedback_themes',
    status: 'accepted',
    createdBy: refs.janLuka.id,
    createdAt: day('2026-10-12', '08:00'),
    decidedBy: refs.janLuka.id,
    decidedAt: day('2026-10-12', '09:00'),
  });
}
