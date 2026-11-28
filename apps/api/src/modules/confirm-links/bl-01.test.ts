import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { type Database, schema, sql } from '@reziproq/db';
import {
  confirmAuthenticationSchema,
  confirmLinkViewSchema,
  confirmRegistrationSchema,
  confirmSessionHeader,
  confirmSessionSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteRelationships, insertRelationships } from '../../testing/relationships.js';
import { SoftPasskey } from '../../testing/soft-passkey.js';
import { startTestApp } from '../../testing/test-app.js';
import { relyingParty } from './passkeys.js';

// BL-01 (K2-d.5): Bestätigen per Link ohne Konto. Einmalcode an die Adresse der Person, dann ein
// Passkey; erst mit ihm zeigt der Link seine Zusagen (T2-BL1), nur geteilte seiner Beziehung
// (T2-S02), und nach der Nutzung „bereits bestätigt“ (T2-08).

describe('BL-01 Bestätigen per Link', () => {
  const run = randomUUID().slice(0, 8);
  const orgs = { buyer: randomUUID(), supplier: randomUUID(), other: randomUUID() };
  const rel = { main: randomUUID(), other: randomUUID() };
  const buyerUser = `bl01-jan-${run}`;
  const origin = relyingParty().origin;
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  const ids = {
    samples: randomUUID(),
    drawing: randomUUID(),
    eightD: randomUUID(),
    internal: randomUUID(),
    foreign: randomUUID(),
  };

  async function call(method: string, path: string, body?: unknown, session?: string) {
    const response = await fetch(`${app.baseUrl}/api/bestaetigen/${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(session ? { [confirmSessionHeader]: session } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {}
    return { status: response.status, body: parsed as Record<string, unknown> };
  }

  /** Ein Link wie nach der Freigabe einer Mail (K2-d.4), mit Token im Klartext für den Test */
  async function link(input: {
    name: string;
    email: string;
    objectIds: string[];
    expiresInDays?: number;
  }) {
    const token = randomBytes(32).toString('base64url');
    await db.insert(schema.confirmLink).values({
      orgId: orgs.buyer,
      relationshipId: rel.main,
      name: input.name,
      email: input.email,
      objectIds: input.objectIds,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      createdBy: buyerUser,
      expiresAt: new Date(Date.now() + (input.expiresInDays ?? 14) * 24 * 60 * 60 * 1000),
    });
    return token;
  }

  /** Der Code steht nur in der Mail an die Person (Ausgangspost, Titel der Vorlage confirm_code) */
  async function codeFor(email: string) {
    const [row] = (
      await db.execute<{ code: string }>(sql`
        select email_title as code from outbox_event
        where org_id = ${orgs.buyer} and email_template = 'confirm_code' and email_recipient = ${email}
        order by occurred_at desc, id desc limit 1`)
    ).rows;
    return row?.code ?? '';
  }

  /** Code anfordern, eingeben, Passkey anlegen: die Sitzung der Person */
  async function signUp(token: string, email: string, passkey: SoftPasskey) {
    expect((await call('POST', `${token}/code`)).status).toBe(200);
    const registration = confirmRegistrationSchema.parse(
      (await call('POST', `${token}/code/pruefen`, { code: await codeFor(email) })).body,
    ).registration;
    return confirmSessionSchema.parse(
      (await call('POST', `${token}/passkey`, { response: passkey.register(registration, origin) }))
        .body,
    ).session;
  }

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    await db.insert(schema.organization).values([
      { id: orgs.buyer, name: `BL01 Hollmann ${run}` },
      { id: orgs.supplier, name: `BL01 Rheintal ${run}` },
      { id: orgs.other, name: `BL01 Fremdkunde ${run}` },
    ]);
    await db.insert(schema.organizationFeature).values([
      { organizationId: orgs.buyer, feature: 'buyer' },
      { organizationId: orgs.other, feature: 'buyer' },
    ]);
    await db.insert(schema.appUser).values({
      id: buyerUser,
      name: 'Jan-Luka von Blittersdorff',
      email: `jan-${run}@hollmann.example`,
      organizationId: orgs.buyer,
      orgRole: 'admin',
      rolesImportedAt: new Date(),
    });
    await insertRelationships(db, [
      { id: rel.main, buyer: orgs.buyer, supplier: orgs.supplier },
      { id: rel.other, buyer: orgs.other, supplier: orgs.supplier },
    ]);
    const commitment = (
      id: string,
      title: string,
      side: 'buyer' | 'supplier',
      ownerName: string,
      dueOn: string,
      extra: {
        relationshipId?: string;
        ownerOrgId?: string;
        visibility?: 'shared' | 'internal';
      } = {},
    ) => ({
      id,
      relationshipId: extra.relationshipId ?? rel.main,
      ownerOrgId: extra.ownerOrgId ?? orgs.buyer,
      visibility: extra.visibility ?? ('shared' as const),
      side,
      title,
      ownerName,
      dueOn,
      sourceType: 'mail' as const,
      confirmState: 'buyer_confirmed' as const,
      createdBy: buyerUser,
      createdByName: 'Jan-Luka von Blittersdorff',
    });
    await db.insert(schema.commitment).values([
      commitment(ids.samples, 'Musterteile Starrflex', 'supplier', 'Kim Kaiser', '2026-12-11'),
      commitment(
        ids.drawing,
        'Zeichnung Rev. C',
        'buyer',
        'Jan-Luka von Blittersdorff',
        '2026-11-30',
      ),
      commitment(ids.eightD, '8D-Bericht Charge 4711', 'supplier', 'Nils Ott', '2026-11-27'),
      // Nur für Hollmann (internal) und eine Zusage eines anderen Kunden: nie über den Link (T2-S02)
      commitment(ids.internal, 'Zielpreis intern', 'buyer', 'Jan-Luka', '2026-12-01', {
        visibility: 'internal',
      }),
      commitment(ids.foreign, 'Zusage anderer Kunde', 'supplier', 'Kim Kaiser', '2026-12-02', {
        relationshipId: rel.other,
        ownerOrgId: orgs.other,
      }),
    ]);
  });

  afterAll(async () => {
    await db.execute(sql`delete from confirm_link where org_id = ${orgs.buyer}`);
    await db.execute(sql`delete from outbox_event where org_id = ${orgs.buyer}`);
    // Der Verlauf ist unveränderlich (PLT-08) und bleibt stehen
    await deleteRelationships(db, Object.values(orgs));
    await db.execute(sql`delete from app_user where id = ${buyerUser}`);
    await db.execute(sql`delete from organization where id in ${Object.values(orgs)}`);
  });

  it('T2-BL1, T2-S02, T2-08: Code, Passkey, nur die Zusagen des Links, danach „bereits bestätigt“', async () => {
    const kim = `kim-${run}@rheintal.example`;
    const token = await link({
      name: 'Kim Kaiser',
      email: kim,
      objectIds: [ids.samples, ids.drawing, ids.internal, ids.foreign],
    });
    // Ohne Code und Passkey: wer, von wem, wohin der Code geht; keine Zusagen
    const first = confirmLinkViewSchema.parse((await call('GET', token)).body);
    expect(first).toMatchObject({
      status: 'open',
      stage: 'code',
      name: 'Kim Kaiser',
      emailHint: 'k•••@rheintal.example',
      buyer: `BL01 Hollmann ${run}`,
      supplier: `BL01 Rheintal ${run}`,
      sender: 'Jan-Luka von Blittersdorff',
      commitments: null,
    });
    // T2-BL1: Ein weitergeleiteter Link kann ohne Passkey nichts bestätigen
    expect(await call('POST', `${token}/bestaetigen`)).toMatchObject({
      status: 409,
      body: { code: 'sitzung_abgelaufen' },
    });

    // Code an die Adresse der Person; ein zweiter erst nach einer Minute
    expect(await call('POST', `${token}/code`)).toMatchObject({
      status: 200,
      body: { emailHint: 'k•••@rheintal.example' },
    });
    expect(await call('POST', `${token}/code`)).toMatchObject({
      status: 429,
      body: { code: 'code_warten' },
    });
    const code = await codeFor(kim);
    expect(code).toMatch(/^\d{6}$/);
    const wrong = code === '000000' ? '111111' : '000000';
    expect(await call('POST', `${token}/code/pruefen`, { code: wrong })).toMatchObject({
      status: 422,
      body: { code: 'code_falsch' },
    });
    const registration = confirmRegistrationSchema.parse(
      (await call('POST', `${token}/code/pruefen`, { code })).body,
    ).registration;
    expect(registration).toMatchObject({ rp: { id: relyingParty().id } });
    expect(confirmLinkViewSchema.parse((await call('GET', token)).body).stage).toBe('passkey');

    // Eine Antwort, die nicht zur Challenge passt, legt keinen Passkey an
    const stranger = new SoftPasskey();
    expect(
      (
        await call('POST', `${token}/passkey`, {
          response: stranger.register({ ...registration, challenge: 'falsch' }, origin),
        })
      ).status,
    ).toBe(400);
    const passkey = new SoftPasskey();
    const session = confirmSessionSchema.parse(
      (await call('POST', `${token}/passkey`, { response: passkey.register(registration, origin) }))
        .body,
    ).session;

    // T2-S02: nur die geteilten Zusagen dieser Beziehung, in der Reihenfolge des Links
    const ready = confirmLinkViewSchema.parse((await call('GET', token, undefined, session)).body);
    expect(ready.stage).toBe('ready');
    expect(ready.commitments?.map((entry) => [entry.title, entry.side, entry.ownerName])).toEqual([
      ['Musterteile Starrflex', 'supplier', 'Kim Kaiser'],
      ['Zeichnung Rev. C', 'buyer', 'Jan-Luka von Blittersdorff'],
    ]);
    // Ohne Sitzung wieder nichts; ein neuer Code geht nicht mehr, der Passkey ist der Schlüssel
    expect(confirmLinkViewSchema.parse((await call('GET', token)).body)).toMatchObject({
      stage: 'login',
      commitments: null,
    });
    expect(await call('POST', `${token}/code`)).toMatchObject({
      status: 409,
      body: { code: 'passkey_vorhanden' },
    });

    // Anmelden: ein fremder Passkey scheitert, der eigene nicht
    const options = confirmAuthenticationSchema.parse(
      (await call('POST', `${token}/anmeldung`)).body,
    ).authentication;
    expect(
      (
        await call('POST', `${token}/anmelden`, {
          response: stranger.authenticate(options, origin),
        })
      ).status,
    ).toBe(400);
    const again = confirmSessionSchema.parse(
      (await call('POST', `${token}/anmelden`, { response: passkey.authenticate(options, origin) }))
        .body,
    ).session;

    // Alle bestätigen: beide Seiten haben bestätigt, im geteilten Verlauf im Namen von Kim Kaiser
    const done = confirmLinkViewSchema.parse(
      (await call('POST', `${token}/bestaetigen`, undefined, again)).body,
    );
    expect(done).toMatchObject({ status: 'used', result: 'confirmed', commitments: null });
    expect(done.usedAt).not.toBeNull();
    const states = (
      await db.execute<{ id: string; confirm_state: string }>(sql`
        select id, confirm_state from commitment
        where id in (${ids.samples}, ${ids.drawing}, ${ids.internal}, ${ids.foreign})
        order by title`)
    ).rows;
    expect(Object.fromEntries(states.map((row) => [row.id, row.confirm_state]))).toEqual({
      [ids.samples]: 'both_confirmed',
      [ids.drawing]: 'both_confirmed',
      [ids.internal]: 'buyer_confirmed',
      [ids.foreign]: 'buyer_confirmed',
    });
    const audit = (
      await db.execute<{ actor_name: string; owner_org_id: string; visibility: string }>(sql`
        select actor_name, owner_org_id, visibility from audit_event
        where object_type = 'commitment' and object_id in (${ids.samples}, ${ids.drawing})
          and action = 'approved'`)
    ).rows;
    expect(audit).toEqual([
      { actor_name: 'Kim Kaiser', owner_org_id: orgs.supplier, visibility: 'shared' },
      { actor_name: 'Kim Kaiser', owner_org_id: orgs.supplier, visibility: 'shared' },
    ]);

    // T2-08: Eine zweite Nutzung zeigt „bereits bestätigt“
    expect(await call('POST', `${token}/bestaetigen`, undefined, again)).toMatchObject({
      status: 409,
      body: { code: 'bereits_bestaetigt' },
    });
    expect(confirmLinkViewSchema.parse((await call('GET', token)).body)).toMatchObject({
      status: 'used',
      result: 'confirmed',
    });
  });

  it('„Etwas stimmt nicht“ mit Grund: der Link ist genutzt, die Zusagen bleiben, wie sie sind', async () => {
    const nils = `nils-${run}@rheintal.example`;
    const token = await link({ name: 'Nils Ott', email: nils, objectIds: [ids.eightD] });
    const session = await signUp(token, nils, new SoftPasskey());
    expect((await call('POST', `${token}/ablehnen`, { reason: '  ' }, session)).status).toBe(400);
    const declined = confirmLinkViewSchema.parse(
      (
        await call(
          'POST',
          `${token}/ablehnen`,
          { reason: 'Der 8D-Bericht kommt erst am 4.12.' },
          session,
        )
      ).body,
    );
    expect(declined).toMatchObject({ status: 'used', result: 'declined' });
    const [row] = (
      await db.execute<{ reason: string; state: string }>(sql`
        select l.reason, c.confirm_state as state from confirm_link l
        join commitment c on c.id = l.object_ids[1]
        where l.email = ${nils}`)
    ).rows;
    expect(row).toEqual({ reason: 'Der 8D-Bericht kommt erst am 4.12.', state: 'buyer_confirmed' });
  });

  it('Fünf falsche Codes sperren; ein abgelaufener Link nimmt nichts mehr an', async () => {
    const lena = `lena-${run}@rheintal.example`;
    const token = await link({ name: 'Lena Brandt', email: lena, objectIds: [ids.eightD] });
    expect((await call('POST', `${token}/code`)).status).toBe(200);
    const code = await codeFor(lena);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      expect((await call('POST', `${token}/code/pruefen`, { code: wrong })).status).toBe(422);
    }
    expect(await call('POST', `${token}/code/pruefen`, { code: wrong })).toMatchObject({
      status: 429,
      body: { code: 'code_gesperrt' },
    });
    // Gesperrt bleibt gesperrt, auch mit dem richtigen Code
    expect((await call('POST', `${token}/code/pruefen`, { code })).status).toBe(429);

    const old = await link({
      name: 'Mia Kuhn',
      email: `mia-${run}@rheintal.example`,
      objectIds: [ids.eightD],
      expiresInDays: -1,
    });
    expect(confirmLinkViewSchema.parse((await call('GET', old)).body).status).toBe('expired');
    expect(await call('POST', `${old}/code`)).toMatchObject({
      status: 410,
      body: { code: 'abgelaufen' },
    });
    // Unbekannter oder ungültiger Token: 404
    expect((await call('GET', randomBytes(32).toString('base64url'))).status).toBe(404);
    expect((await call('GET', 'kurz')).status).toBe(404);
  });
});
