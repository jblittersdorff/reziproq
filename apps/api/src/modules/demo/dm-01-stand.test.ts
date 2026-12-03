import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import { demoStandLoadedSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// DM-01 „Stand laden“ (K4-f.5, E-K4-36) gegen Hollmann: Ein gespeicherter Stand K4 „21.12.“, der aus
// dem heutigen Stand „start“ entstand, wird eingespielt (Uhr auf Mo 21.12., 07:30). Spielt der Seed
// einen anderen „start“ ein, ist er veraltet und entsteht beim nächsten Laden neu. Das Erzeugen aus
// den Schritten 2 bis 4 (rund eine Minute) läuft im Drehbuch K4 als E2E (dm-01-drehbuch-k4.spec.ts).
describe('DM-01 Stand laden (Hollmann)', () => {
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
  /** In der Sitzung von Hollmann, wie die API sie setzt */
  const asHollmann = <T>(work: (tx: Database) => Promise<T>) =>
    db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.org_id', ${hollmann.org.id}, true)`);
      return work(tx as unknown as Database);
    });
  const valid = () =>
    asHollmann(async (tx) =>
      Boolean(
        (await tx.execute<{ ok: boolean }>(sql`select app_demo_stand_gueltig('k4_2112') as ok`))
          .rows[0]?.ok,
      ),
    );

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    await db.execute(sql`delete from demo_snapshot where key = 'k4_2112'`);
    await release?.();
    await app.close();
  });

  it('nur bekannte Stände', async () => {
    expect((await call('POST', '/demo/regie/stand-laden', { stand: 'k9' })).status).toBe(400);
    await expect(
      asHollmann((tx) => tx.execute(sql`select app_demo_stand_speichern('anderer')`)),
    ).rejects.toThrow();
  });

  it('ein gültiger Stand „21.12.“ wird eingespielt, ohne ihn neu zu erzeugen', async () => {
    expect(await valid()).toBe(false);
    // So speichert die Regie den Stand nach den Schritten 2 bis 4: Uhr auf Mo 21.12., 07:30
    await db.execute(sql`update organization set demo_now = '2026-12-21T06:30:00Z' where is_demo`);
    await asHollmann((tx) => tx.execute(sql`select app_demo_stand_speichern('k4_2112')`));
    expect(await valid()).toBe(true);
    // Zurück auf den Anfang, dann laden
    await db.execute(sql`update organization set demo_now = '2026-11-23T06:30:00Z' where is_demo`);
    const response = await call('POST', '/demo/regie/stand-laden', { stand: 'k4_2112' });
    expect(response.status).toBe(200);
    const loaded = demoStandLoadedSchema.parse(response.body);
    expect(loaded.stand).toEqual({ key: 'k4_2112', built: false });
    expect(loaded.demoNow).toBe('2026-12-21T06:30:00.000Z');
    const [event] = (
      await db.execute<{ payload: Record<string, unknown> }>(sql`select payload from demo_event
        where org_id = ${hollmann.org.id} and kind = 'stand_laden' order by created_at desc limit 1`)
    ).rows;
    expect(event?.payload).toEqual({ stand: 'k4_2112', erzeugt: false });
  });

  it('ein anderer Stand „start“ (neuer Seed) macht „21.12.“ ungültig', async () => {
    const [start] = (
      await db.execute<{ seed_version: string }>(sql`select seed_version from demo_snapshot
        where key = 'start' and org_id = ${hollmann.org.id}`)
    ).rows;
    await db.execute(sql`update demo_snapshot set seed_version = 'anderer-seed'
      where key = 'start' and org_id = ${hollmann.org.id}`);
    try {
      expect(await valid()).toBe(false);
    } finally {
      await db.execute(sql`update demo_snapshot set seed_version = ${start?.seed_version ?? ''}
        where key = 'start' and org_id = ${hollmann.org.id}`);
    }
    expect(await valid()).toBe(true);
  });
});
