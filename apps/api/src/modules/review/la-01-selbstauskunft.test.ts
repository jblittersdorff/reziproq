import { hollmann, hollmannPeople, sql, supplierPeople, withTenant } from '@reziproq/db';
import { myAgentSchema, reviewStackSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// LA-01 KN-50 (K5-e.5, T5-LA4): Halder bittet Rheintal um die Selbstauskunft. Der Agent von
// Rheintal hat 31 von 34 Antworten mit Fundstelle vorbereitet; drei bleiben offen und markiert.
// Kim Kaiser sieht den Entwurf in Kurz prüfen und sendet ihn; Halder sieht die Antworten, die Akte
// Hollmann nichts davon. Mein Agent zeigt beim Lieferanten seine eigenen Aufgaben.

const kim = supplierPeople.kimKaiser.id;
const henrik = supplierPeople.henrikLang.id;

describe('LA-01 Selbstauskunft und Mein Agent beim Lieferanten', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;

  async function call(path: string, subject: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        authorization: `Bearer ${await app.signToken({ subject })}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json()) as unknown };
  }

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T5-LA4: vorausgefüllt mit Fundstelle je Antwort, offene Fragen leer; Senden durch Kim', async () => {
    const stack = reviewStackSchema.parse((await call('/kurz-pruefen', kim)).body);
    const item = stack.items.find((entry) => entry.kind === 'self_assessment');
    expect(item).toMatchObject({
      counterpart: 'Halder Maschinenbau',
      selfAssessment: { title: 'Lieferantenselbstauskunft 2027', answered: 31, total: 34 },
    });
    const questions = item?.selfAssessment?.questions ?? [];
    // Jede Antwort mit Fundstelle, jede offene Frage ohne beides
    expect(questions.filter((question) => question.answer !== null && !question.source)).toEqual(
      [],
    );
    expect(
      questions.filter((question) => question.answer === null).map((question) => question.text),
    ).toEqual([
      'Zertifizierung nach ISO 27001',
      'Zertifizierung nach ISO 45001',
      'Audit durch Dritte zu Sozialstandards',
    ]);
    expect(questions.find((question) => question.key === 'q7')).toMatchObject({
      answer: 'Ja, ISO 9001:2015, gültig bis 14.03.2028',
      source: 'ISO-9001-Zertifikat, Seite 1',
    });

    // Senden: Halder sieht die Antworten (offene leer), die Akte Hollmann nichts davon
    const sent = await call(`/kurz-pruefen/${item?.id}`, kim, { decision: 'uebernehmen' });
    expect(sent).toMatchObject({ status: 200, body: { state: 'accepted' } });
    const atHalder = await withTenant(
      app.adminDb,
      { userId: henrik, organizationId: hollmann.halder.id },
      async (tx) =>
        (
          await tx.execute<{
            answers: { key: string; value: string | null }[];
            author_kind: string;
          }>(sql`select answers, author_kind from self_assessment_response`)
        ).rows,
    );
    expect(atHalder).toHaveLength(1);
    expect(atHalder[0]?.answers.filter((answer) => answer.value !== null)).toHaveLength(31);
    // AU-01 KN-53 (K5-f.4, T5-18): beide Seiten sehen „mit Reziproq“
    expect(atHalder[0]?.author_kind).toBe('mit_reziproq');
    const atHollmann = await withTenant(
      app.adminDb,
      { userId: hollmannPeople.janLuka.id, organizationId: hollmann.org.id },
      async (tx) =>
        (
          await tx.execute<{ n: number }>(sql`
            select (select count(*) from self_assessment)::int
              + (select count(*) from self_assessment_response)::int as n`)
        ).rows[0]?.n,
    );
    expect(atHollmann).toBe(0);
    const after = reviewStackSchema.parse((await call('/kurz-pruefen', kim)).body);
    expect(after.items.some((entry) => entry.kind === 'self_assessment')).toBe(false);
  });

  it('Mein Agent beim Lieferanten: die wirksamen Aufgaben aus LA-01, Quote aus den Akten', async () => {
    const agent = myAgentSchema.parse((await call('/mein-agent', kim)).body);
    expect(agent.tasks.map((task) => [task.key, task.level])).toEqual([
      ['supplier_deals', 'suggest'],
      ['supplier_forms', 'prepare'],
    ]);
    // Die gesendete Selbstauskunft (erster Test) zählt, obwohl sie in der Akte Halder liegt
    expect(agent.tasks.find((task) => task.key === 'supplier_forms')?.adoption).toEqual({
      unchanged: 1,
      decided: 1,
    });
    expect(agent.adoption).toEqual({ unchanged: 1, decided: 1 });
  });
});
