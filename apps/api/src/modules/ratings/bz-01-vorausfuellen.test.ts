import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import { doneListSchema, ratingPrefillContentSchema, reviewStackSchema } from '@reziproq/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { RatingPrefillService } from './rating-prefill-run.js';

// BZ-01, MA-01 (K2-e.2): Lauf „Bewertung vorausfüllen“ im Demo-Mandanten Hollmann. Für jeden
// offenen Auftrag der Runde 2027 ohne Entwurf rechnet der Code die Werte: eigene frühere Bewertung,
// sonst der Mittelwert der anderen dieser Runde; ohne Daten kein Entwurf. Auf Stufe Vorbereiten
// liegt er in Kurz prüfen der bewertenden Person und steht als vorbereitet in Erledigt.
describe('BZ-01 Lauf „Bewertung vorausfüllen“ (K2-e.2)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;

  async function call(subject: string, method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  /** Neue Entwürfe des Laufs: Person, Lieferant, Werte und Quelle */
  const drafts = async () =>
    (
      await db.execute<{ rater: string; supplier: string; content: string; run_id: string | null }>(
        sql`
          select u.name as rater, o.name as supplier, d.content, d.run_id
          from ai_draft d
          join app_user u on u.id = d.created_by
          join relationship r on r.id = d.relationship_id
          join organization o on o.id = r.supplier_org_id
          where d.org_id = ${hollmann.org.id} and d.kind = 'rating_prefill' and d.status = 'draft'
            and d.run_id is not null
          order by u.name, o.name`,
      )
    ).rows.map((row) => {
      const content = ratingPrefillContentSchema.parse(JSON.parse(row.content));
      return {
        rater: row.rater,
        supplier: row.supplier,
        values: content.criteria.map((entry) => entry.value),
        source: content.criteria[0]?.sources[0]?.label,
      };
    });

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  beforeEach(async () => {
    expect(
      (await call(hollmannPeople.janLuka.id, 'POST', '/demo/regie/zuruecksetzen')).status,
    ).toBe(200);
  });

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('eigene frühere Bewertung, sonst die anderen dieser Runde; ohne Daten kein Entwurf; nur einmal', async () => {
    const prefill = app.app.get(RatingPrefillService);
    expect(await prefill.runDaily([hollmann.org.id])).toBe(4);
    // Kriterien in der Reihenfolge des Modells: Versorgungsrisiko, Wertbeitrag, Qualität, Innovation
    expect(await drafts()).toEqual([
      {
        rater: 'Max Klein',
        supplier: 'Hanse Verpackung',
        values: [2, 4, 4, 3],
        source: 'Bewertungsrunde 2026',
      },
      {
        rater: 'Paul Hahn',
        supplier: 'Lombardia Fonderie',
        values: [2, 2, 3, 2],
        source: 'Bewertungsrunde 2026',
      },
      {
        rater: 'Paul Hahn',
        supplier: 'Nordwerk Guss',
        values: [4, 4, 4, 4],
        source: 'Eine Bewertung dieser Runde',
      },
      {
        rater: 'Paul Hahn',
        supplier: 'Silesia Guss',
        values: [4, 4, 4, 4],
        source: 'Eine Bewertung dieser Runde',
      },
    ]);
    // Sara Ost hat für Hanse weder eine frühere noch eine andere Bewertung: kein Entwurf
    expect((await drafts()).some((entry) => entry.rater === 'Sara Ost')).toBe(false);
    // Ein zweiter Lauf legt nichts doppelt an
    expect(await prefill.runDaily([hollmann.org.id])).toBe(0);

    // Bei Paul Hahn liegt Lombardia in Kurz prüfen; Erledigt nennt den vorbereitenden Lauf
    const paul = hollmannPeople.paulHahn.id;
    const stack = reviewStackSchema.parse((await call(paul, 'GET', '/kurz-pruefen')).body);
    const lombardia = stack.items.find((item) => item.title.includes('Lombardia'));
    expect(lombardia).toMatchObject({
      kind: 'rating_prefill',
      title: 'Deine Bewertung von Lombardia Fonderie, vorausgefüllt',
      rating: { openCount: 3, prefilled: { total: 0, unchanged: 0 } },
    });
    const done = doneListSchema.parse((await call(paul, 'GET', '/erledigt')).body);
    expect(done.rows.filter((row) => row.task === 'rating_prefill')).toHaveLength(3);
    expect(done.rows.find((row) => row.task === 'rating_prefill')).toMatchObject({
      action: 'prepared',
      taskName: 'Bewertung vorausfüllen',
    });
  });

  it('Stufe: nur Vorbereiten wirkt; ausgeschaltet entsteht nichts', async () => {
    await db.execute(sql`
      insert into worker_setting (org_id, user_id, agent_key, level)
      values (${hollmann.org.id}, ${hollmannPeople.paulHahn.id}, 'rating_prefill', 'suggest')
      on conflict (org_id, user_id, agent_key) do update set level = excluded.level`);
    const prefill = app.app.get(RatingPrefillService);
    expect(await prefill.runDaily([hollmann.org.id])).toBe(1);
    expect((await drafts()).map((entry) => entry.rater)).toEqual(['Max Klein']);
  });

  it('Regie, „Neuer Tag“: der Lauf um 06:00 legt die Entwürfe an', async () => {
    const janLuka = hollmannPeople.janLuka.id;
    const advanced = await call(janLuka, 'POST', '/demo/regie/zeit', { aktion: 'neuer_tag' });
    expect(advanced.status).toBe(200);
    expect((advanced.body as { runs: { key: string }[] }).runs.map((run) => run.key)).toContain(
      'bewertung',
    );
    expect(await drafts()).toHaveLength(4);
  });
});
