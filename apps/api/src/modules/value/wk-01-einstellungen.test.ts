import { type Database, hollmannPeople } from '@reziproq/db';
import { controllingSettingSchema } from '@reziproq/shared';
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
});
