import { randomUUID } from 'node:crypto';
import { type Database, schema, sql } from '@reziproq/db';
import { meetingObjectSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteRelationships, insertRelationships } from '../../testing/relationships.js';
import { startTestApp } from '../../testing/test-app.js';

// TE-01 (K3-a.2, E-K3-9): der Termin als Objekt unter /termine/<id>. Der Kopf nennt Beziehung,
// graue Zeile und die Phase nach der Uhr des Mandanten (Demo-Uhr im Demo, T3-01). Nur der Käufer;
// die Lieferantensicht folgt mit LP-01.
describe('TE-01 Termin als Objekt über die API', () => {
  let testApp: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  const run = randomUUID().slice(0, 8);
  const orgs = { oem: randomUUID(), supplier: randomUUID(), other: randomUUID() };
  const rel = randomUUID();
  const users = { sro: `te-sro-${run}`, kam: `te-kam-${run}`, stranger: `te-stranger-${run}` };
  const meetings = { jbp: randomUUID(), outlook: randomUUID() };
  // Demo-Uhr des Käufers: Do 03.12.2026, 10:30 Berlin, mitten im JBP von 10:00 bis 12:00
  const demoNow = new Date('2026-12-03T09:30:00Z');

  const get = async (user: string, url: string) => {
    const response = await fetch(`${testApp.baseUrl}/api${url}`, {
      headers: { authorization: `Bearer ${await testApp.signToken({ subject: user })}` },
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  };
  const setClock = (value: string) =>
    db.execute(
      sql`update organization set demo_now = ${value}::timestamptz where id = ${orgs.oem}`,
    );

  beforeAll(async () => {
    testApp = await startTestApp();
    db = testApp.adminDb;
    await db.insert(schema.organization).values([
      { id: orgs.oem, name: `TE-OEM ${run}`, isDemo: true, demoNow },
      { id: orgs.supplier, name: `Rheintal ${run}` },
      { id: orgs.other, name: `TE-Fremd ${run}` },
    ]);
    await db.insert(schema.organizationFeature).values([
      { organizationId: orgs.oem, feature: 'buyer' },
      { organizationId: orgs.other, feature: 'buyer' },
    ]);
    const person = (id: string, organizationId: string) => ({
      id,
      name: id,
      email: `${id}@example.com`,
      organizationId,
      orgRole: 'admin' as const,
      rolesImportedAt: demoNow,
    });
    await db
      .insert(schema.appUser)
      .values([
        person(users.sro, orgs.oem),
        person(users.kam, orgs.supplier),
        person(users.stranger, orgs.other),
      ]);
    await insertRelationships(db, [{ id: rel, buyer: orgs.oem, supplier: orgs.supplier }]);
    await db
      .insert(schema.relationshipMember)
      .values({ relationshipId: rel, orgId: orgs.oem, userId: users.sro, teamRole: 'sro' });
    const base = {
      relationshipId: rel,
      ownerOrgId: orgs.oem,
      createdBy: users.sro,
      createdByName: 'Sara Ost',
    };
    await db.insert(schema.meeting).values([
      {
        ...base,
        id: meetings.jbp,
        visibility: 'shared',
        type: 'jbp',
        title: 'JBP mit Rheintal',
        startsAt: new Date('2026-12-03T09:00:00Z'),
        durationMinutes: 120,
        location: 'Werk Nord',
      },
      {
        ...base,
        id: meetings.outlook,
        visibility: 'internal',
        type: 'other',
        title: 'Abstimmung Kapazität',
        startsAt: new Date('2026-12-10T13:00:00Z'),
        durationMinutes: 30,
        source: 'outlook_addin',
        onlineMeetingUrl: 'https://teams.example.com/meeting',
      },
    ]);
    await db.insert(schema.meetingParticipant).values(
      ['Sara Ost', 'Tom Weber', 'Lea Brandt'].map((name, index) => ({
        relationshipId: rel,
        ownerOrgId: orgs.oem,
        visibility: 'shared' as const,
        meetingId: meetings.jbp,
        name,
        position: index + 1,
      })),
    );
  });

  afterAll(async () => {
    await db.execute(sql`delete from meeting_participant where relationship_id = ${rel}`);
    await db.execute(sql`delete from meeting where relationship_id = ${rel}`);
    await deleteRelationships(db, Object.values(orgs));
    await db.execute(sql`delete from app_user where organization_id in ${Object.values(orgs)}`);
    await db.execute(
      sql`delete from organization_feature where organization_id in ${[orgs.oem, orgs.other]}`,
    );
    await db.execute(sql`delete from organization where id in ${Object.values(orgs)}`);
    await testApp.close();
  });

  it('der Kopf nennt Beziehung, Zeit, Ort, Teilnehmende und Termintyp', async () => {
    const { status, body } = await get(users.sro, `/termine/${meetings.jbp}`);
    expect(status).toBe(200);
    expect(meetingObjectSchema.parse(body)).toEqual({
      id: meetings.jbp,
      relationshipId: rel,
      supplier: `Rheintal ${run}`,
      title: 'JBP mit Rheintal',
      type: 'jbp',
      startsAt: '2026-12-03T09:00:00.000Z',
      durationMinutes: 120,
      location: 'Werk Nord',
      online: false,
      participants: 3,
      source: 'reziproq',
      status: 'planned',
      phase: 'im_termin',
      // K3-e.3: tatsächlicher Beginn und tatsächliches Ende erst nach „Termin beendet“
      heldFrom: null,
      heldUntil: null,
    });
    const outlook = meetingObjectSchema.parse(
      (await get(users.sro, `/termine/${meetings.outlook}`)).body,
    );
    expect(outlook).toMatchObject({ online: true, source: 'outlook_addin', participants: 0 });
  });

  it('T3-01: die Phase folgt der Uhr des Mandanten, bis 15 Minuten nach dem Ende Im Termin', async () => {
    const phaseAt = async (now: string) => {
      await setClock(now);
      return meetingObjectSchema.parse((await get(users.sro, `/termine/${meetings.jbp}`)).body)
        .phase;
    };
    try {
      expect(await phaseAt('2026-11-23T06:30:00Z')).toBe('vorbereiten');
      expect(await phaseAt('2026-12-03T08:59:00Z')).toBe('vorbereiten');
      expect(await phaseAt('2026-12-03T09:00:00Z')).toBe('im_termin');
      expect(await phaseAt('2026-12-03T11:14:00Z')).toBe('im_termin');
      expect(await phaseAt('2026-12-03T11:15:00Z')).toBe('danach');
    } finally {
      await setClock(demoNow.toISOString());
    }
  });

  it('andere Käufer und der Lieferant bekommen den Termin hier nicht', async () => {
    expect((await get(users.stranger, `/termine/${meetings.jbp}`)).status).toBe(404);
    expect((await get(users.kam, `/termine/${meetings.jbp}`)).status).toBe(403);
    expect((await get(users.sro, `/termine/${randomUUID()}`)).status).toBe(404);
  });
});
