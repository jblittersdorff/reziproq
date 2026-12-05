import { type Database, hollmannPeople, sql } from '@reziproq/db';
import { todayPageSchema, voiceReplySchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// KA-01 Sprache (K7-e): „Was steht heute an?“ nennt die Themen aus Heute; „Gib die Wirkung frei.“
// lehnt Reziproq ab und legt die Mappe nach oben (Als Nächstes in Heute); die Abschrift ist nach der
// Antwort nirgends gespeichert (T7-11); ist Sprache aus, kommt nichts an (T7-13).

describe('KA-01 Sprache', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const { janLuka } = hollmannPeople;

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
  const voiceActions = async () =>
    (
      await db.execute<{ tool: string; result: string }>(sql`
        select tool, result from channel_action
        where user_id = ${janLuka.id} and channel = 'sprache' order by created_at, id`)
    ).rows;

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('„Was steht heute an?“: die Themen aus Heute', async () => {
    const today = todayPageSchema.parse((await call(janLuka.id, 'GET', '/heute')).body);
    const reply = voiceReplySchema.parse(
      (await call(janLuka.id, 'POST', '/kanaele/sprache', { text: 'Was steht heute an?' })).body,
    );
    expect(reply).toEqual({
      kind: 'heute',
      topics: [today.next, ...today.more]
        .filter((topic) => topic !== null)
        .map((topic) => ({ title: topic.title, href: topic.href })),
    });
  });

  it('„Gib die Wirkung frei.“: abgelehnt, die Mappe liegt oben; die Abschrift ist nirgends (T7-11)', async () => {
    const reply = voiceReplySchema.parse(
      (await call(janLuka.id, 'POST', '/kanaele/sprache', { text: 'Gib die Wirkung frei.' })).body,
    );
    expect(reply.kind).toBe('freigabe');
    const folder = reply.kind === 'freigabe' ? reply.folder : null;
    expect(folder).not.toBeNull();
    const today = todayPageSchema.parse((await call(janLuka.id, 'GET', '/heute')).body);
    expect(today.next?.title).toBe(folder?.title);
    expect(await voiceActions()).toEqual([
      { tool: 'voice.ask', result: 'heute' },
      { tool: 'voice.raise', result: 'abgelehnt' },
    ]);
    // T7-11: Kein Text der Anfrage steht in einer Tabelle der Aktionen oder des Verlaufs
    const [found] = (
      await db.execute<{ n: number }>(sql`
        select (select count(*)::int from channel_action a where a.result ilike '%Wirkung%'
            or a.tool ilike '%Wirkung%')
          + (select count(*)::int from note n where n.text ilike '%Gib die Wirkung frei%')
          + (select count(*)::int from demo_event e where e.payload::text ilike '%Gib die Wirkung%')
          as n`)
    ).rows;
    expect(found?.n).toBe(0);
  });

  it('T7-13: Sprache für sich aus, dann kommt nichts an', async () => {
    const before = (await voiceActions()).length;
    expect((await call(janLuka.id, 'PUT', '/kanaele/sprache/ich', { enabled: false })).status).toBe(
      200,
    );
    expect(
      (await call(janLuka.id, 'POST', '/kanaele/sprache', { text: 'Was steht heute an?' })).status,
    ).toBe(403);
    expect((await voiceActions()).length).toBe(before);
  });
});
