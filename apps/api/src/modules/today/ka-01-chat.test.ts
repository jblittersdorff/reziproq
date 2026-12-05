import { type Database, hollmannPcbPriceInitiative, hollmannPeople, sql } from '@reziproq/db';
import {
  chatChannelViewSchema,
  doneListSchema,
  todayPageSchema,
  valueFolderSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// KA-01 Chat (K7-d): Tageslage mit demselben Satz wie Heute; Karte „Wirkung freigeben“ mit denselben
// Zahlen wie die Mappe (T7-07); Freigeben nur mit Token, danach in Erledigt mit Kanal „Chat“ (T7-10);
// sind Freigaben im Chat aus (Admin, E-K7-2), gibt es keine Karte und keinen Aufruf.

describe('KA-01 Chat', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let booking = '';
  const { janLuka, saraOst } = hollmannPeople;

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

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const [row] = (
      await db.execute<{ id: string }>(sql`
        select id from value_booking
        where initiative_id = ${hollmannPcbPriceInitiative} and month = '2026-07-01'`)
    ).rows;
    booking = row?.id ?? '';
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T7-07: Tageslage wie Heute, Karte mit denselben Zahlen wie die Mappe', async () => {
    const chat = chatChannelViewSchema.parse((await call(janLuka.id, 'GET', '/kanaele/chat')).body);
    const today = todayPageSchema.parse((await call(janLuka.id, 'GET', '/heute')).body);
    expect(chat.daily?.sentence).toBe(today.summary.sentence);
    expect(chat.daily?.at).toBe('2026-11-23T05:30:00.000Z');
    const card = chat.cards.find((entry) => entry.bookingId === booking);
    const folder = valueFolderSchema.parse(
      (await call(janLuka.id, 'GET', `/mappe/wert/${booking}`)).body,
    );
    expect(card).toMatchObject({ title: folder.initiativeTitle, cents: folder.cents });
    expect(card?.months).toEqual(
      folder.months.map((month) => ({
        month: month.month,
        cents: month.cents,
        planCents: month.planCents,
      })),
    );
    expect(card?.cents).toBe(2_399_000);
  });

  it('T7-10: Freigeben nur mit Token; danach in Erledigt mit Kanal „Chat“', async () => {
    expect(
      (await call(janLuka.id, 'POST', `/kanaele/chat/freigabe/${booking}`, { token: 'falsch' }))
        .status,
    ).toBeGreaterThanOrEqual(400);
    const { confirm } = (await call(janLuka.id, 'POST', `/kanaele/chat/freigabe/${booking}/token`))
      .body as { confirm: string };
    const released = await call(janLuka.id, 'POST', `/kanaele/chat/freigabe/${booking}`, {
      token: confirm,
    });
    expect(released.status).toBe(200);
    expect(released.body).toMatchObject({ byName: expect.stringContaining('Jan-Luka') });
    const done = doneListSchema.parse((await call(janLuka.id, 'GET', '/erledigt')).body);
    expect(done.rows.find((row) => row.action === 'channel_release')).toMatchObject({
      channel: 'chat',
      subject: 'Preis Leiterplatten',
      undo: { possible: false },
    });
    const [action] = (
      await db.execute<{ hash: string | null }>(sql`
        select confirm_token_hash as hash from channel_action
        where tool = 'value.release' and object_id = ${booking} and result = 'freigegeben'`)
    ).rows;
    expect(action?.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(action?.hash).not.toBe(confirm);
    // Freigegeben: die Karte ist weg
    const after = chatChannelViewSchema.parse(
      (await call(janLuka.id, 'GET', '/kanaele/chat')).body,
    );
    expect(after.cards.find((entry) => entry.bookingId === booking)).toBeUndefined();
  });

  it('Freigaben im Chat aus (Admin): keine Karte, kein Aufruf', async () => {
    expect(
      (
        await call(saraOst.id, 'PUT', '/kanaele/chat', {
          enabled: true,
          allowedTools: ['chat.card'],
        })
      ).status,
    ).toBe(200);
    const chat = chatChannelViewSchema.parse((await call(janLuka.id, 'GET', '/kanaele/chat')).body);
    expect(chat).toMatchObject({ releaseOff: true, cards: [] });
    expect((await call(janLuka.id, 'POST', `/kanaele/chat/freigabe/${booking}/token`)).status).toBe(
      403,
    );
  });
});
