import {
  type Database,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import {
  createdPotentialInitiativeSchema,
  initiativesSchema,
  jbpTopicsSchema,
  planPageSchema,
  potentialInitiativeSchema,
  valueAccountSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// WK-01 (K4-f.3, E-K4-34, Drehbuch K4 Schritt 3, T4-06) gegen Hollmann am Mo 23.11.: Im Wertkonto
// Rheintal legt Jan-Luka (SRO) das Potenzial „Prognose gegen Preis“ als Initiative an. Reziproq hat
// sie mit Rechenregel (Hebel Preis, EBIT, Materialaufwand) und der Baseline 12,34 € je Stück aus
// „Preis Leiterplatten“ vorbereitet; Anlegen friert die Baseline ein, bindend für den gezeigten
// Stand (Token). Der Plan 2026 gilt (Version 2): Die Initiative ist intern, der Plan bleibt, wie er
// freigegeben ist, und Rheintal sieht nur das übernommene Thema, ohne Zahl (E-K0-31).
describe('WK-01 Potenzial als Initiative anlegen (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const ids = { forecast: '', consignment: '' };
  const janLuka = hollmannPeople.janLuka.id;
  const ida = hollmannPeople.idaRoth.id;
  const kim = supplierPeople.kimKaiser.id;
  const rheintal =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const path = (id: string) => `/suppliers/${rheintal}/wertpotenziale/${id}/initiative`;

  async function call(user: string, method: string, url: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${url}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: user })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  const proposal = async (user: string, id = ids.forecast) =>
    potentialInitiativeSchema.parse((await call(user, 'GET', path(id))).body);
  const account = async () =>
    valueAccountSchema.parse((await call(janLuka, 'GET', `/suppliers/${rheintal}/wert`)).body);
  const planPage = async () =>
    planPageSchema.parse((await call(janLuka, 'GET', `/beziehungen/${rheintal}/plan`)).body);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const rows = (
      await db.execute<{ id: string; template_key: string }>(sql`select id, template_key
        from value_opportunity
        where relationship_id = ${rheintal} and status = 'new'
          and template_key in ('forecast_sharing', 'consignment')`)
    ).rows;
    ids.forecast = rows.find((row) => row.template_key === 'forecast_sharing')?.id ?? '';
    ids.consignment = rows.find((row) => row.template_key === 'consignment')?.id ?? '';
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('Reziproq bereitet die Initiative vor: Hebel Preis, EBIT, Baseline 12,34 € aus „Preis Leiterplatten“', async () => {
    const view = await proposal(janLuka);
    expect(view).toMatchObject({
      potentialId: ids.forecast,
      supplier: 'Rheintal Elektronik',
      title: 'Prognose gegen Preis und Lieferzeit',
      lever: 'price',
      effectType: 'ebit',
      pnlLine: { key: 'material', name: 'Materialaufwand' },
      // Der Plan 2026 gilt: intern, bis Ende 2027 (kommt mit dem nächsten Plan ins JBP)
      visibility: 'internal',
      plan: { year: 2026, version: 2, status: 'approved' },
      startsOn: '2026-11-23',
      endsOn: '2027-12-31',
      ownerBuyerName: hollmannPeople.janLuka.name,
      ownerSupplierName: 'Kim Kaiser',
      canCreate: true,
    });
    expect(view.baseline).toMatchObject({
      inputs: { price_old: '1234' },
      source: { initiativeTitle: 'Preis Leiterplatten', version: 1 },
    });
    expect(view.token).toEqual(expect.any(String));
    // Ziel und Nutzen sind teilbar: ohne Betrag und Satz (E-K0-31); „12 Monate“ steht auch im Thema
    for (const text of [view.goal, view.benefitBuyer, view.benefitSupplier]) {
      expect(text).not.toMatch(/€|%|1,5|12,34/);
    }
  });

  it('ohne passende Baseline (Konsignationslager, Hebel Bestand): Vorschlag ohne Baseline', async () => {
    const view = await proposal(janLuka, ids.consignment);
    expect(view).toMatchObject({ lever: 'working_capital', effectType: 'cash', baseline: null });
  });

  it('nur SRO oder Admin: Ida Roth (Mitglied im Team Rheintal) sieht den Vorschlag ohne Token', async () => {
    const view = await proposal(ida);
    expect(view).toMatchObject({ canCreate: false, token: null });
    const { token } = await proposal(janLuka);
    expect((await call(ida, 'POST', path(ids.forecast), { token })).status).toBe(403);
  });

  it('Rheintal sieht den Vorschlag nicht', async () => {
    expect([403, 404]).toContain((await call(kim, 'GET', path(ids.forecast))).status);
  });

  it('bindend nur für den gezeigten Stand: anderer Token ergibt 409', async () => {
    const response = await call(janLuka, 'POST', path(ids.forecast), { token: 'anderer-stand' });
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'stand_geaendert' });
  });

  it('Anlegen: interne Initiative mit Wirkung und eingefrorener Baseline, Plan unverändert', async () => {
    const before = await planPage();
    const { token } = await proposal(janLuka);
    const response = await call(janLuka, 'POST', path(ids.forecast), { token });
    expect(response.status).toBeLessThan(300);
    const created = createdPotentialInitiativeSchema.parse(response.body);
    expect(created).toMatchObject({ visibility: 'internal', baselineFrozen: true });

    const [initiative] = (
      await db.execute<{ visibility: string; title: string; owner_buyer_name: string }>(sql`
        select visibility, title, owner_buyer_name from initiative where id = ${created.initiativeId}`)
    ).rows;
    expect(initiative).toEqual({
      visibility: 'internal',
      title: 'Prognose gegen Preis und Lieferzeit',
      owner_buyer_name: hollmannPeople.janLuka.name,
    });
    const [impact] = (
      await db.execute<{ lever: string; effect_type: string; pnl_line_key: string }>(sql`
        select lever, effect_type, pnl_line_key from initiative_impact
        where initiative_id = ${created.initiativeId}`)
    ).rows;
    expect(impact).toEqual({ lever: 'price', effect_type: 'ebit', pnl_line_key: 'material' });
    const baselines = (
      await db.execute<{ version: number; inputs: Record<string, string> }>(sql`
        select version, inputs from initiative_baseline where initiative_id = ${created.initiativeId}`)
    ).rows;
    expect(baselines).toEqual([{ version: 1, inputs: { price_old: '1234' } }]);

    // Das Potenzial verweist auf Thema und Initiative und ist nicht mehr offen
    const [potential] = (
      await db.execute<{ status: string; initiative_id: string; topic: string }>(sql`
        select vo.status, vo.initiative_id, t.title as topic from value_opportunity vo
        join jbp_topic t on t.id = vo.adopted_topic_id where vo.id = ${ids.forecast}`)
    ).rows;
    expect(potential).toEqual({
      status: 'adopted',
      initiative_id: created.initiativeId,
      topic: 'Prognose gegen Preis und Lieferzeit',
    });

    // Wertkonto: die Initiative unter EBIT mit Rechenregel Preis, das Potenzial nicht mehr offen
    const data = await account();
    expect(
      data.initiatives.find((entry) => entry.initiativeId === created.initiativeId),
    ).toMatchObject({
      title: 'Prognose gegen Preis und Lieferzeit',
      lever: 'price',
      valueType: 'ebit',
    });
    expect(data.potentials.map((entry) => entry.id)).not.toContain(ids.forecast);

    // Der freigegebene Plan bleibt, wie er ist: dieselben Initiativen (E-K4-34)
    const after = await planPage();
    expect(after.initiatives.map((entry) => entry.title)).toEqual(
      before.initiatives.map((entry) => entry.title),
    );
    expect(after.version).toBe(before.version);

    // Ein zweites Mal geht nicht
    const again = await call(janLuka, 'POST', path(ids.forecast), { token });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'nicht_offen' });
  });

  it('Rheintal sieht das übernommene Thema ohne Zahl, nicht die Initiative', async () => {
    const initiatives = initiativesSchema.parse(
      (await call(kim, 'GET', `/kunden/${rheintal}/jbp/initiativen`)).body,
    );
    expect(initiatives.initiatives.map((entry) => entry.title)).not.toContain(
      'Prognose gegen Preis und Lieferzeit',
    );
    const [internal] = (
      await db.execute<{ id: string }>(sql`select initiative_id as id from value_opportunity
        where id = ${ids.forecast}`)
    ).rows;
    expect([403, 404]).toContain(
      (await call(kim, 'GET', `/kunden/${rheintal}/jbp/initiativen/${internal?.id}`)).status,
    );
    const topics = jbpTopicsSchema.parse(
      (await call(kim, 'GET', `/kunden/${rheintal}/jbp/themen`)).body,
    );
    const topic = topics.buyer.find(
      (entry) => entry.title === 'Prognose gegen Preis und Lieferzeit',
    );
    expect(topic).toBeDefined();
    expect(JSON.stringify(topic)).not.toMatch(/€|1234|12,34/);
  });
});
