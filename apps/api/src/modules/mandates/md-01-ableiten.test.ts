import { hollmann, hollmannPeople, sql } from '@reziproq/db';
import { deriveMandateLocally, mandateTokenSchema, mandateViewSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantDatabase } from '../../common/database.module.js';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { MandateDeriveService, mandateBasis } from './mandate-derive.js';

// MD-01 Ablauf 1 (K2-g.1b, E-K2-52, T2-12 erster Teil): Reziproq leitet das Mandat aus dem
// freigegebenen Lieferantenplan und den Spielregeln ab. Ohne Modell liest die feste Ableitung die
// Texte; für Rheintal ergibt sie den Entwurf aus dem Seed. Der tägliche Lauf legt für
// Fokuslieferanten einen neuen Entwurf an, wenn ein neuerer Plan freigegeben ist.
describe('MD-01 Mandat ableiten (K2-g.1b)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  let rheintal: string;
  const janLuka = hollmannPeople.janLuka;

  async function call(method: string, path: string, body?: unknown, subject = janLuka.id) {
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
  const view = async () =>
    mandateViewSchema.parse((await call('GET', `/beziehungen/${rheintal}/mandat`)).body);
  const run = () => app.app.get(MandateDeriveService).runDaily([hollmann.org.id]);

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
    const [row] = (
      await app.adminDb.execute<{ id: string }>(sql`
        select r.id from relationship r join organization o on o.id = r.supplier_org_id
        where r.buyer_org_id = ${hollmann.org.id} and o.name = 'Rheintal Elektronik'`)
    ).rows;
    if (!row) throw new Error('Rheintal fehlt im Seed');
    rheintal = row.id;
  }, hollmannTimeout);

  afterAll(async () => {
    await call('POST', '/demo/regie/zuruecksetzen');
    await release?.();
    await app.close();
  });

  it('E-K2-52: die feste Ableitung aus Plan Version 2 und Spielregeln ergibt den Entwurf aus dem Seed', async () => {
    const basis = await app.app
      .get(TenantDatabase)
      .run(
        { userId: janLuka.id, organizationId: hollmann.org.id },
        (tx) => mandateBasis(tx, rheintal),
        { readOnly: true },
      );
    if (!basis) throw new Error('Plan fehlt');
    expect(basis).toMatchObject({ planVersion: 2, planLabel: '2027', typeName: 'Strategisch' });
    const draft = (await view()).draft;
    expect(deriveMandateLocally(basis.input)).toEqual({
      goals: draft?.goals,
      limits: draft?.limits,
    });
  });

  it('Der Lauf legt keinen zweiten Entwurf an; „Ableiten“ auf Knopfdruck gibt den offenen zurück', async () => {
    expect(await run()).toBe(0);
    const draft = (await view()).draft;
    expect(await call('POST', `/beziehungen/${rheintal}/mandat/ableiten`, {})).toMatchObject({
      status: 200,
      body: { versionId: draft?.id },
    });
    // Ida Roth darf nicht bestätigen und also auch nicht ableiten
    expect(
      (
        await call(
          'POST',
          `/beziehungen/${rheintal}/mandat/ableiten`,
          {},
          hollmannPeople.idaRoth.id,
        )
      ).status,
    ).toBe(403);
  });

  it('MD-01 Ablauf 1: nach einem neuen Plan entsteht ein neuer Entwurf mit der neuen Quelle', async () => {
    // Entwurf bestätigen: dann gilt Version 1 mit Plan Version 2 als Quelle
    const draft = (await view()).draft;
    if (!draft) throw new Error('Entwurf fehlt');
    const token = mandateTokenSchema.parse(
      (await call('POST', `/beziehungen/${rheintal}/mandat/token`, { versionId: draft.id })).body,
    ).confirm;
    expect(
      (
        await call('POST', `/beziehungen/${rheintal}/mandat/bestaetigen`, {
          versionId: draft.id,
          token,
        })
      ).status,
    ).toBe(200);
    expect(await run()).toBe(0);
    // Plan Version 3 mit engerem Preisrahmen, freigegeben
    await app.adminDb.execute(sql`
      with v2 as (
        select p.* from supplier_plan p where p.relationship_id = ${rheintal} and p.version = 2
      ), v3 as (
        insert into supplier_plan (relationship_id, cycle_id, version, status, summary)
        select relationship_id, cycle_id, 3, 'draft', 'Preisrahmen enger' from v2
        returning id, relationship_id
      )
      insert into plan_objective (relationship_id, plan_id, category_key, material_group_id, text,
        owner_user_id, target_year)
      select v3.relationship_id, v3.id, o.category_key, o.material_group_id,
        replace(o.text, 'Preisrahmen −1,5 bis −3 %', 'Preisrahmen −2 bis −3 %'), o.owner_user_id,
        o.target_year
      from v3, plan_objective o join v2 on v2.id = o.plan_id`);
    await app.adminDb.execute(sql`
      update supplier_plan set status = 'superseded'
      where relationship_id = ${rheintal} and version = 2`);
    await app.adminDb.execute(sql`
      update supplier_plan set status = 'approved', approved_at = app_now()
      where relationship_id = ${rheintal} and version = 3`);
    expect(await run()).toBe(1);
    const after = await view();
    expect(after.current?.version).toBe(1);
    expect(after.draft).toMatchObject({ version: 2, status: 'draft', createdBy: 'Reziproq' });
    expect(after.draft?.limits.find((limit) => limit.key === 'price')).toMatchObject({
      min: -3,
      max: -2,
      text: 'Zielkorridor −2 bis −3 % · Nachlass nur gegen Gegenleistung, etwa eine Prognose',
    });
    expect(after.draft?.sources[0]?.title).toBe('Lieferantenplan 2027 · Version 3');
    // Einmal reicht
    expect(await run()).toBe(0);
  });
});
