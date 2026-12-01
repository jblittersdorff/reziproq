import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import { controllingSettingSchema, frictionRatesSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// WK-01 (K4-c.6, E-K4-12, E-K4-19) gegen Hollmann: Den Empfänger Controlling sieht, wer Wirkung
// sieht; ändern darf nur ein Admin (Sara Ost). Name und gültige Mail, oder leer.
describe('WK-01 Einstellungen Wert: Empfänger Controlling (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const sara = hollmannPeople.saraOst.id;

  async function call(user: string, method: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api/einstellungen/wert/controlling`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: user })}`,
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
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app?.close();
  });

  it('das Jahresziel liest die Seite aus der Übersicht (AW-01): Hollmann hat keins, ändern darf Jan-Luka nicht', async () => {
    const response = await fetch(`${app.baseUrl}/api/uebersicht`, {
      headers: { authorization: `Bearer ${await app.signToken({ subject: janLuka })}` },
    });
    const body = (await response.json()) as unknown;
    expect({ status: response.status, body }).toMatchObject({
      status: 200,
      // Ohne Jahresziel rechnet Ergebnisse mit der Summe der Ziele je Beziehung (600 T€)
      body: { fiscalYear: 2026, goalEbitCents: null, canSetGoal: false },
    });
  });

  it('Jan-Luka sieht Nina Graf, ändern darf er nicht', async () => {
    expect(controllingSettingSchema.parse((await call(janLuka, 'GET')).body)).toEqual({
      contact: { name: 'Nina Graf', email: 'nina-graf@hollmann.example' },
      canEdit: false,
    });
    expect(
      (
        await call(janLuka, 'PUT', {
          contact: { name: 'Carla Conrad', email: 'carla-conrad@hollmann.example' },
        })
      ).status,
    ).toBe(403);
  });

  it('Sara Ost (Admin) ändert und leert den Empfänger; eine ungültige Mail geht nicht', async () => {
    expect(
      (await call(sara, 'PUT', { contact: { name: 'Carla Conrad', email: 'keine-mail' } })).status,
    ).toBe(400);
    const changed = await call(sara, 'PUT', {
      contact: { name: 'Carla Conrad', email: 'carla-conrad@hollmann.example' },
    });
    expect(changed).toMatchObject({
      status: 200,
      body: {
        contact: { name: 'Carla Conrad', email: 'carla-conrad@hollmann.example' },
        canEdit: true,
      },
    });
    expect(controllingSettingSchema.parse((await call(janLuka, 'GET')).body).contact).toEqual({
      name: 'Carla Conrad',
      email: 'carla-conrad@hollmann.example',
    });
    expect((await call(sara, 'PUT', { contact: null })).body).toEqual({
      contact: null,
      canEdit: true,
    });
  });

  it('K4-d.3a (E-K4-3): Kostensätze der Reibung; Jan-Luka sieht sie, Sara Ost (Lead, Admin) legt eine neue Version an', async () => {
    const rates = async (user: string, method = 'GET', body?: unknown) => {
      const response = await fetch(`${app.baseUrl}/api/einstellungen/wert/reibung`, {
        method,
        headers: {
          authorization: `Bearer ${await app.signToken({ subject: user })}`,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      return {
        status: response.status,
        body: (await response.json().catch(() => null)) as unknown,
      };
    };
    const seen = frictionRatesSchema.parse((await rates(janLuka)).body);
    expect(seen.canEdit).toBe(false);
    expect(seen.rates.map((rate) => [rate.kind, rate.version])).toEqual([
      ['eilabruf', 1],
      ['abrufaenderung', 1],
      ['reklamation', 1],
      ['wartezeit', 1],
    ]);
    expect(seen.rates[0]).toMatchObject({
      lowCents: 304_400,
      highCents: 434_800,
      source: 'Branchenwerte Eilfertigung Leiterplatten 2025',
    });
    const change = {
      kind: 'eilabruf',
      lowCents: 310_000,
      highCents: 440_000,
      source: 'Angabe von Rheintal',
    };
    expect((await rates(janLuka, 'POST', change)).status).toBe(403);
    expect((await rates(sara, 'POST', { ...change, lowCents: 500_000 })).status).toBe(400);
    const changed = frictionRatesSchema.parse((await rates(sara, 'POST', change)).body);
    expect(changed.rates[0]).toMatchObject({ kind: 'eilabruf', version: 2, lowCents: 310_000 });
    // Die Ereignisse behalten die Version, mit der sie gerechnet sind
    const [versions] = (
      await db.execute<{
        versions: number[];
      }>(sql`select array_agg(distinct e.rate_version) as versions
        from friction_event e join relationship r on r.id = e.relationship_id
        where r.buyer_org_id = ${hollmann.org.id}`)
    ).rows;
    expect(versions?.versions).toEqual([1]);
  });
});
