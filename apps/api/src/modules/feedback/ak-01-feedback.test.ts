import { hollmann, hollmannPeople, hollmannStart, sql, supplierPeople } from '@reziproq/db';
import { feedbackObjectSchema, surveyWaveDetailSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// AK-01 (K2-f.1, Vorlage K2-Feedback, E-K2-36): Feedback als Objekt der Beziehung. Geprüft am Seed
// Hollmann mit Rheintal: Puls Herbst 2026 läuft (4 von 5 und 1 von 5), Jahres-Feedback 2026 ist
// aufgedeckt, daraus Zusage und Thema im Plan. T2-13: Bei 1 von 5 auf einer Seite bleibt das
// Ergebnis auch nach der Frist verdeckt; Freitext kommt nie wörtlich aus der API.
describe('AK-01 Feedback als Objekt (K2-f.1)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  let rheintal: string;
  const janLuka = hollmannPeople.janLuka.id;
  /** Freitexte von Rheintal im Seed; keiner darf wörtlich in einer Antwort stehen */
  const verbatim = [
    'Die Prognosen erreichen uns meist nur vier Wochen vorher',
    'Abrufe zur Baureihe X ändern sich oft ohne Vorwarnung.',
    'Wenn wir eine Reklamation haben, antwortet Hollmann am selben Tag.',
  ];

  async function call(subject: string, path: string) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      headers: { authorization: `Bearer ${await app.signToken({ subject })}` },
    });
    return { status: response.status, text: await response.text() };
  }
  const read = async (query = '') => {
    const response = await call(janLuka, `/beziehungen/${rheintal}/feedback${query}`);
    expect(response.status).toBe(200);
    return { body: feedbackObjectSchema.parse(JSON.parse(response.text)), text: response.text };
  };
  const setClock = (at: string) =>
    app.adminDb.execute(
      sql`update organization set demo_now = ${at}::timestamptz where id = ${hollmann.org.id}`,
    );

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
    const [row] = (
      await app.adminDb.execute<{ id: string }>(sql`
        select r.id from relationship r join organization o on o.id = r.supplier_org_id
        where r.buyer_org_id = ${hollmann.org.id} and o.name = 'Rheintal Elektronik'`)
    ).rows;
    if (!row) throw new Error('Rheintal fehlt im Seed');
    rheintal = row.id;
  }, hollmannTimeout);

  afterAll(async () => {
    await setClock(hollmannStart.toISOString());
    await release?.();
    await app.close();
  });

  it('T2-I29: laufende Welle mit Rücklauf, Schwelle und eigener Einladung', async () => {
    const { body } = await read();
    expect(body.relationship.name).toBe('Rheintal Elektronik');
    expect(body.current).toMatchObject({
      kind: 'pulse',
      dueDate: '2026-11-28',
      revealOn: '2026-11-29',
      threshold: 3,
      turnout: { buyer: { invited: 5, completed: 4 }, supplier: { invited: 5, completed: 1 } },
    });
    // Jan-Lukas Antwort fehlt: Antworten in der App
    expect(body.current?.mine?.href).toMatch(/^\/feedback\/[0-9a-f-]{36}$/);
    // Eingeladene der eigenen Seite, je Seite zwei mit Namen (Vorlage)
    expect(body.invited).toEqual({
      count: 10,
      names: ['Sara Ost', 'Tom Berg', 'Kim Kaiser', 'Nils Ott'],
    });
  });

  it('T2-I29: Ergebnis je Thema und Frage, daraus geworden, Freitext zusammengefasst, frühere Wellen', async () => {
    const { body } = await read();
    const shown = body.shown;
    expect(shown).toMatchObject({
      kind: 'annual',
      responses: { buyer: 9, supplier: 8 },
      dimension: 'transparency',
    });
    // Größte Lücke zuerst: Transparenz 4,1 zu 3,2
    expect(shown?.dimensions[0]).toMatchObject({
      dimension: 'transparency',
      buyer: 4.11,
      supplier: 3.21,
    });
    expect(shown?.dimensions).toHaveLength(5);
    expect(shown?.questions.map((entry) => [entry.labelDe, entry.buyer, entry.supplier])).toEqual([
      ['Prognosen werden früh geteilt.', 3.89, 2.63],
      ['Änderungen werden rechtzeitig angekündigt.', 4.22, 3.38],
      ['Wir kennen die Pläne des anderen.', 4.22, 3.63],
    ]);
    expect(
      shown?.outcomes.map((entry) => [entry.kind, entry.title, entry.side, entry.ownerName]),
    ).toEqual([
      ['commitment', 'Prognose monatlich teilen', 'buyer', 'Ida Roth'],
      ['topic', 'Prognosen früher teilen', 'supplier', 'Kim Kaiser'],
    ]);
    // Das Thema führt zum JBP-Termin mit Rheintal
    expect(shown?.outcomes[1]?.href).toMatch(/\/umsetzung\/termine\/[0-9a-f-]{36}$/);
    expect(shown?.freeText).toMatchObject({ withText: 6, draft: null, canSummarize: false });
    expect(shown?.freeText.themes).toEqual([
      {
        tone: 'issue',
        text: 'Prognosen kommen zu kurzfristig: meist 4 Wochen, gebraucht werden 12 Monate',
      },
      { tone: 'issue', text: 'Abrufe ändern sich ohne Vorwarnung, vor allem bei Baureihe X' },
      { tone: 'good', text: 'Schnelle Reaktion bei Reklamationen' },
      { tone: 'good', text: 'Ansprechpartner Qualität erreichbar' },
    ]);
    expect(body.earlier.map((entry) => [entry.kind, entry.state, entry.responses])).toEqual([
      ['annual', 'revealed', { buyer: 9, supplier: 8 }],
      ['pulse', 'revealed', { buyer: 5, supplier: 4 }],
    ]);
  });

  it('zeigt eine frühere Welle und ein anderes Thema über die Adresse', async () => {
    const { body: first } = await read();
    const spring = first.earlier.find((entry) => entry.kind === 'pulse');
    const { body } = await read(`?welle=${spring?.id}&thema=trust`);
    expect(body.shown).toMatchObject({ id: spring?.id, kind: 'pulse', dimension: 'trust' });
    expect(body.shown?.questions.map((entry) => entry.key)).toEqual(['pulse_trust']);
  });

  it('T2-13: Freitext kommt nie wörtlich, weder im Objekt noch im Ergebnis der Welle', async () => {
    const { body, text } = await read();
    for (const quote of verbatim) expect(text).not.toContain(quote);
    const detail = await call(janLuka, `/suppliers/${rheintal}/feedback/${body.shown?.id}`);
    expect(detail.status).toBe(200);
    expect(surveyWaveDetailSchema.parse(JSON.parse(detail.text)).results?.freeTextCount).toBe(6);
    for (const quote of verbatim) expect(detail.text).not.toContain(quote);
  });

  it('T2-13: bei 1 von 5 auf einer Seite bleibt das Ergebnis auch nach der Frist verdeckt', async () => {
    // Uhr auf Mo 30.11.: Die Frist (Sa 28.11.) ist vorbei, Rheintal hat nur eine Antwort
    await setClock('2026-11-30T06:30:00.000Z');
    try {
      const { body, text } = await read();
      expect(body.current).toBeNull();
      const autumn = body.earlier[0];
      expect(autumn).toMatchObject({
        kind: 'pulse',
        state: 'hidden',
        responses: { buyer: 4, supplier: 1 },
      });
      // Die Seite zeigt weiter das Jahres-Feedback, nicht den Herbst
      expect(body.shown?.kind).toBe('annual');
      const [results] = (
        await app.adminDb.execute<{ count: number; revealed: boolean }>(sql`
          select (select count(*)::int from survey_result where wave_id = w.id) as count,
            w.revealed_at is not null as revealed
          from survey_wave w where w.id = ${autumn?.id}`)
      ).rows;
      expect(results).toEqual({ count: 0, revealed: false });
      // Auch die Seite der Welle selbst liefert kein Ergebnis
      const detail = await call(janLuka, `/suppliers/${rheintal}/feedback/${autumn?.id}`);
      expect(surveyWaveDetailSchema.parse(JSON.parse(detail.text)).results).toBeNull();
      expect(text).not.toContain('"revealedAt":null');
    } finally {
      await setClock(hollmannStart.toISOString());
    }
  });

  it('nur die Käuferseite: Rheintal bekommt 403', async () => {
    const response = await call(supplierPeople.kimKaiser.id, `/beziehungen/${rheintal}/feedback`);
    expect(response.status).toBe(403);
  });
});
