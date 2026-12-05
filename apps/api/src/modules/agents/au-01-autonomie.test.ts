import { randomUUID } from 'node:crypto';
import { type Database, schema, sql } from '@reziproq/db';
import { autonomyOfferSchema, dueListSchema, myAgentSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteRelationships, insertRelationships } from '../../testing/relationships.js';
import { startTestApp } from '../../testing/test-app.js';

// AU-01 KN-14 (K5-f.1, E-K5-25): Angebot verdienter Autonomie über die API. Es entsteht erst ab 40
// entschiedenen Entwürfen mit 95 % unverändert (T5-21), nie über der Obergrenze der Organisation
// (T5-AU2), angenommen nur mit Token; „Nicht jetzt“ verschiebt; nur die Person selbst sieht es.
describe('AU-01 Verdiente Autonomie', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  const run = randomUUID().slice(0, 8);
  const orgs = { buyer: randomUUID(), supplier: randomUUID() };
  const relationshipId = randomUUID();
  const users = { anna: `au01-anna-${run}`, bert: `au01-bert-${run}`, admin: `au01-adm-${run}` };

  async function call(user: string, method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: user })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  const offers = async (user: string) =>
    dueListSchema
      .parse((await call(user, 'GET', '/start/due')).body)
      .items.filter((item) => item.kind === 'autonomy_offer');

  /** Entschiedene Routineantworten der Person; unverändert, angepasst oder verworfen */
  const decide = (user: string, count: number, how: 'unchanged' | 'edited' | 'discarded') =>
    db.insert(schema.aiDraft).values(
      Array.from({ length: count }, (_, index) => ({
        orgId: orgs.buyer,
        relationshipId,
        kind: index % 2 === 0 ? ('routine_receipt' as const) : ('routine_meeting' as const),
        objectType: 'filed_mail',
        objectId: randomUUID(),
        content: 'Hallo Kim,\n\ndanke, ist angekommen.\n\nViele Grüße\nAnna',
        model: 'none',
        status: how === 'discarded' ? ('discarded' as const) : ('accepted' as const),
        edited: how === 'edited',
        createdBy: user,
        decidedBy: user,
        decidedAt: new Date(Date.now() - (index + 1) * 3_600_000),
      })),
    );
  const setOrgWorkers = (value: object) =>
    db.execute(sql`
      insert into org_setting (org_id, key, value, updated_by)
      values (${orgs.buyer}, 'ai_workers', ${JSON.stringify(value)}::jsonb, ${users.admin})
      on conflict (org_id, key) do update set value = excluded.value`);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    await db.insert(schema.organization).values([
      { id: orgs.buyer, name: `AU01 Käufer ${run}` },
      { id: orgs.supplier, name: `AU01 Lieferant ${run}` },
    ]);
    await db
      .insert(schema.organizationFeature)
      .values({ organizationId: orgs.buyer, feature: 'buyer' });
    await db.insert(schema.appUser).values(
      Object.values(users).map((id) => ({
        id,
        name: id,
        email: `${id}@example.com`,
        organizationId: orgs.buyer,
        orgRole: id === users.admin ? ('admin' as const) : ('member' as const),
        rolesImportedAt: new Date(),
      })),
    );
    await insertRelationships(db, [
      { id: relationshipId, buyer: orgs.buyer, supplier: orgs.supplier },
    ]);
  });

  afterAll(async () => {
    const ids = Object.values(orgs);
    await db.execute(sql`delete from autonomy_offer where org_id in ${ids}`);
    await db.execute(sql`delete from confirm_token where org_id in ${ids}`);
    await db.execute(sql`delete from focus_item where org_id in ${ids}`);
    await db.execute(sql`delete from ai_draft where org_id in ${ids}`);
    await db.execute(sql`delete from worker_setting where org_id in ${ids}`);
    await db.execute(sql`delete from org_setting where org_id in ${ids}`);
    await deleteRelationships(db, ids);
    await db.execute(sql`delete from app_user where organization_id in ${ids}`);
    await db.execute(sql`delete from organization_feature where organization_id in ${ids}`);
    await db.execute(sql`delete from organization where id in ${ids}`);
    await app.close();
  });

  it('T5-21: erst ab 40 Fällen mit 95 % unverändert; das Angebot nennt Zahlen und Goldset', async () => {
    await decide(users.anna, 39, 'unchanged');
    expect(await offers(users.anna)).toEqual([]);
    await decide(users.anna, 6, 'unchanged');
    await decide(users.anna, 1, 'edited');
    // 45 von 46 unverändert (97,8 %)
    const [due] = await offers(users.anna);
    expect(due).toMatchObject({
      kind: 'autonomy_offer',
      detail: 'routine_replies',
      autonomy: { unchanged: 45, decided: 46 },
    });
    const offer = autonomyOfferSchema.parse(
      (await call(users.anna, 'GET', `/mappe/autonomie/${due?.id}`)).body,
    );
    expect(offer).toMatchObject({
      agentKey: 'routine_replies',
      fromLevel: 'prepare',
      toLevel: 'do',
      decided: 46,
      unchanged: 45,
      goldset: { total: 40, passed: 40 },
      decision: 'offen',
      canDecide: true,
      orgCap: null,
    });
    expect(offer.breakdown.reduce((sum, row) => sum + row.decided, 0)).toBe(46);
    // Ein zweiter Abruf legt kein zweites Angebot an
    expect(await offers(users.anna)).toHaveLength(1);
  });

  it('nur die Person selbst sieht ihr Angebot; Annehmen nur mit Token, höchstens bis zur Obergrenze', async () => {
    const [due] = await offers(users.anna);
    const id = due?.id as string;
    expect((await call(users.bert, 'GET', `/mappe/autonomie/${id}`)).status).toBe(404);
    expect(
      (await call(users.anna, 'POST', `/mappe/autonomie/${id}/annehmen`, { token: randomUUID() }))
        .status,
    ).toBe(403);
    // T5-AU2: Senkt die Organisation die Obergrenze, hebt Annehmen nicht darüber
    await setOrgWorkers({ routine_replies: { enabled: true, cap: 'prepare' } });
    const blocked = (await call(users.anna, 'POST', `/mappe/autonomie/${id}/token`)).body as {
      confirm: string;
    };
    expect(
      (
        await call(users.anna, 'POST', `/mappe/autonomie/${id}/annehmen`, {
          token: blocked.confirm,
        })
      ).status,
    ).toBe(409);
    await setOrgWorkers({});
    const { confirm } = (await call(users.anna, 'POST', `/mappe/autonomie/${id}/token`)).body as {
      confirm: string;
    };
    const accepted = await call(users.anna, 'POST', `/mappe/autonomie/${id}/annehmen`, {
      token: confirm,
    });
    expect(accepted).toMatchObject({ status: 200, body: { decision: 'angenommen', level: 'do' } });
    const agent = myAgentSchema.parse((await call(users.anna, 'GET', '/mein-agent')).body);
    expect(agent.tasks.find((task) => task.key === 'routine_replies')?.level).toBe('do');
    expect(await offers(users.anna)).toEqual([]);
  });

  it('T5-AU2: unter einer Obergrenze der Organisation entsteht kein Angebot', async () => {
    await setOrgWorkers({ routine_replies: { enabled: true, cap: 'prepare' } });
    await decide(users.bert, 46, 'unchanged');
    expect(await offers(users.bert)).toEqual([]);
    await setOrgWorkers({});
  });

  it('zu wenig unverändert: kein Angebot; „Nicht jetzt“ verschiebt um 30 Tage', async () => {
    // Bert hat 46 unverändert; drei verworfene drücken die Quote auf 93,9 %
    await decide(users.bert, 3, 'discarded');
    expect(await offers(users.bert)).toEqual([]);
    await db.execute(
      sql`delete from ai_draft where decided_by = ${users.bert} and status = 'discarded'`,
    );
    const [due] = await offers(users.bert);
    expect(due?.autonomy).toEqual({ unchanged: 46, decided: 46 });
    const later = await call(users.bert, 'POST', `/mappe/autonomie/${due?.id}/nicht-jetzt`);
    expect(later).toMatchObject({ status: 200, body: { decision: 'nicht_jetzt', level: null } });
    expect(await offers(users.bert)).toEqual([]);
    const [row] = (
      await db.execute<{ days: number }>(sql`
        select round(extract(epoch from defer_until - decided_at) / 86400)::int as days
        from autonomy_offer where id = ${due?.id as string}`)
    ).rows;
    expect(row?.days).toBe(30);
  });
});
