import { type Database, hollmannPeople, sql } from '@reziproq/db';
import { demoScriptSchema, demoStandLoadedSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// SI-01 (K5-g.4, T5-SI3): Notfall „Stand vor Schritt 5 laden“ im Drehbuch „Deal Rheintal“. Beim
// ersten Mal entsteht der Stand aus den Schritten (Mandat Rheintal bestätigt, Uhr mit allen Läufen
// auf Do 10.12., 08:40, Rheintal schlägt vor); danach kommt er als Schnappschuss in unter 10 Sekunden
// zurück und ist derselbe.

const rheintal = '4e0a0000-0000-7000-8000-000000000301';

describe('SI-01 Stand vor Schritt 5', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: janLuka })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  const state = async () => {
    const [row] = (
      await db.execute<{ mandate: string; deals: number; ranges: number }>(sql`
        select
          (select status from mandate where relationship_id = ${rheintal}
            order by version desc limit 1) as mandate,
          (select count(*)::int from deal where relationship_id = ${rheintal}) as deals,
          (select count(*)::int from cost_range where relationship_id = ${rheintal}
            and withdrawn_at is null) as ranges`)
    ).rows;
    return row;
  };

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    await db.execute(sql`delete from demo_snapshot where key = 'k5_vor5'`);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await db.execute(sql`delete from demo_snapshot where key = 'k5_vor5'`);
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T5-SI3: erst aus den Schritten, dann als Schnappschuss in unter 10 Sekunden, beide gleich', async () => {
    const first = await call('POST', '/demo/regie/stand-laden', { stand: 'k5_vor5' });
    expect(first.status).toBe(200);
    expect(demoStandLoadedSchema.parse(first.body).stand).toEqual({ key: 'k5_vor5', built: true });
    const built = await state();
    expect(built).toEqual({ mandate: 'confirmed', deals: 1, ranges: 1 });
    const script = demoScriptSchema.parse((await call('GET', '/demo/regie/drehbuch')).body);
    expect(script).toMatchObject({ current: 4, status: 'vorgeschlagen' });
    expect(script.demoNow).toBe('2026-12-10T07:40:00.000Z');

    // Dazwischen ändert jemand etwas; der Notfall bringt den Stand zurück
    await call('POST', '/demo/regie/zuruecksetzen');
    const started = Date.now();
    const again = await call('POST', '/demo/regie/stand-laden', { stand: 'k5_vor5' });
    const seconds = (Date.now() - started) / 1000;
    expect(again.status).toBe(200);
    expect(demoStandLoadedSchema.parse(again.body).stand).toEqual({ key: 'k5_vor5', built: false });
    expect(seconds).toBeLessThan(10);
    expect(await state()).toEqual(built);
  }, 600_000);
});
