import { request } from 'node:http';
import { type Database, hollmannPeople, hollmannSuppliers, sql } from '@reziproq/db';
import { demoStandLoadedSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// DM-01 (K8-g): Notfall „Stand laden: nach Runde 2“ im Drehbuch K8. Beim ersten Mal entsteht der
// Stand aus den Schritten 1 bis 6 (Kupferklausel bestätigt, Anteile B, Angebote, Rahmen frei, zwei
// Runden, Saar bestätigt), danach kommt er als Schnappschuss zurück und ist derselbe. E-K8-25: Die
// Zusagen von Rheintal aus dem JBP liegen schon im Stand „nach Freigabe“; die zur Kupferklausel ist
// gehalten, H5 damit bestätigt, der Kapazitätsplan ist bis 28.02. offen.

const saar = '4e0a0000-0000-7000-8000-000000000312';
const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId;

describe('DM-01 Stand nach Runde 2 (Drehbuch K8)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const saraOst = hollmannPeople.saraOst.id;

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: saraOst })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  /**
   * Stand laden dauert beim ersten Mal länger als die 5 Minuten, die fetch auf die Antwort wartet
   * (Wochen an Läufen bis Mi 03.02.); darum hier ohne Zeitgrenze über node:http
   */
  async function loadStand(stand: string) {
    const token = await app.signToken({ subject: saraOst });
    const data = JSON.stringify({ stand });
    return new Promise<{ status: number; body: unknown }>((resolve, reject) => {
      const call = request(
        `${app.baseUrl}/api/demo/regie/stand-laden`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
            'content-length': Buffer.byteLength(data),
          },
        },
        (response) => {
          let raw = '';
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => {
            raw += chunk;
          });
          response.on('end', () =>
            resolve({ status: response.statusCode ?? 0, body: raw ? JSON.parse(raw) : null }),
          );
        },
      );
      call.on('error', reject);
      call.setTimeout(0);
      call.end(data);
    });
  }
  const state = async () => {
    const [row] = (
      await db.execute<{
        decision: string | null;
        invites: number;
        rounds: number;
        confirmed: number;
        frame: string | null;
        clause: string | null;
        capacity: string | null;
        h5: string | null;
      }>(sql`
        select
          (select option_code from share_decision order by decided_at desc limit 1) as decision,
          (select count(*)::int from sourcing_invite where state = 'gesendet') as invites,
          (select count(*)::int from negotiation_round where relationship_id = ${saar}) as rounds,
          (select count(*)::int from sourcing_offer where relationship_id = ${saar}
            and confirmed_at is not null) as confirmed,
          (select status from negotiation_frame where relationship_id = ${saar}
            order by created_at desc limit 1) as frame,
          (select status from commitment where relationship_id = ${rheintal}
            and title like 'Angebot Preisgleitklausel Kupfer%' order by created_at desc limit 1) as clause,
          (select status from commitment where relationship_id = ${rheintal}
            and title like 'Kapazitätsplan 2028%' order by created_at desc limit 1) as capacity,
          (select h.state from hypothesis h
            join strategy_version v on v.id = h.version_id and v.status = 'freigegeben'
            where h.code = 'H5' limit 1) as h5`)
    ).rows;
    return row;
  };

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    await db.execute(sql`delete from demo_snapshot where key in ('k6_freigabe', 'k8_runde2')`);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await db.execute(sql`delete from demo_snapshot where key = 'k8_runde2'`);
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('erst aus den Schritten, dann als Schnappschuss; beide gleich', async () => {
    const first = await loadStand('k8_runde2');
    expect(first.status).toBe(200);
    const loaded = demoStandLoadedSchema.parse(first.body);
    expect(loaded.stand).toEqual({ key: 'k8_runde2', built: true });
    expect(loaded.demoNow.slice(0, 10)).toBe('2027-02-03');
    const built = await state();
    expect(built).toEqual({
      decision: 'B',
      invites: 4,
      rounds: 4,
      confirmed: 1,
      frame: 'freigegeben',
      clause: 'kept',
      capacity: 'open',
      h5: 'bestaetigt',
    });
    await call('POST', '/demo/regie/zuruecksetzen');
    const again = await loadStand('k8_runde2');
    expect(again.status).toBe(200);
    expect(demoStandLoadedSchema.parse(again.body).stand).toEqual({
      key: 'k8_runde2',
      built: false,
    });
    expect(await state()).toEqual(built);
  }, 1_800_000);
});
