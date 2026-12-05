import { hollmann, hollmannPeople, sql, supplierPeople } from '@reziproq/db';
import {
  dataExportListSchema,
  type MandateView,
  mandateTokenSchema,
  mandateViewSchema,
  todayAllSchema,
} from '@reziproq/shared';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantDatabase } from '../../common/database.module.js';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { DataExportService } from '../data-export/data-export.service.js';
import { workerLevelForRelationship } from './mandates.service.js';

// MD-01 (K2-g.1a, E-K2-51 bis E-K2-54): Mandat Rheintal im Seed als Entwurf aus Lieferantenplan 2027
// Version 2 und Spielregeln „Strategisch“. Bestätigen und Ändern nur mit Token (T2-MD1), nur Admin,
// Lead oder SRO; keine Stufe über Mein Agent (T2-14); das Mandat senkt die Stufe der Läufe zur
// Beziehung (E-K2-54); der Lieferant sieht nichts davon (T2-MD2).
describe('MD-01 Mandat (K2-g.1a)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  let rheintal: string;
  const janLuka = hollmannPeople.janLuka;
  const kim = supplierPeople.kimKaiser.id;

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
  const view = async (subject = janLuka.id) =>
    mandateViewSchema.parse(
      (await call('GET', `/beziehungen/${rheintal}/mandat`, undefined, subject)).body,
    );
  const token = async (versionId: string, subject = janLuka.id) =>
    mandateTokenSchema.parse(
      (await call('POST', `/beziehungen/${rheintal}/mandat/token`, { versionId }, subject)).body,
    ).confirm;
  const bodyOf = (version: NonNullable<MandateView['current']>) => ({
    basedOn: version.id,
    goals: version.goals,
    limits: version.limits,
  });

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

  it('Seed: Entwurf aus Lieferantenplan 2027 Version 2 und Spielregeln, Pflicht für Rheintal, Lead Sara Ost', async () => {
    const mandate = await view();
    expect(mandate).toMatchObject({
      supplier: 'Rheintal Elektronik',
      required: true,
      lead: 'Sara Ost',
      current: null,
      canConfirm: true,
      draft: { version: 1, status: 'draft', createdBy: 'Reziproq', caps: {} },
    });
    expect(mandate.draft?.goals.map((goal) => goal.text)).toEqual([
      'Kapazität 2028 sichern',
      'Stückpreis −3 % bis Ende 2027',
      'Reklamationen von 42 auf 20 ppm',
    ]);
    expect(
      mandate.draft?.limits.map((limit) => [
        limit.key,
        limit.kind,
        limit.min,
        limit.max,
        limit.unit,
      ]),
    ).toEqual([
      ['price', 'range', -3, -1.5, 'percent'],
      ['forecast_share', 'max', null, 12, 'months'],
      ['forecast_binding', 'max', null, 3, 'months'],
      ['term', 'max', null, 3, 'years'],
      ['volume_guarantee', 'never_without', null, null, null],
      ['exclusivity', 'never_without', null, null, null],
    ]);
    expect(mandate.draft?.sources.map((source) => source.title)).toEqual([
      'Lieferantenplan 2027 · Version 2',
      'Spielregeln „Strategisch“',
      'Mein Agent',
    ]);
    // „wie in Mein Agent“: ohne Obergrenze gilt die eigene Stufe
    const feedback = mandate.tasks.find((task) => task.key === 'feedback');
    expect(feedback).toMatchObject({ own: 'prepare', cap: null, effective: 'prepare' });
    expect(feedback?.choices).toEqual(['suggest', 'prepare']);
  });

  it('T2-MD2: Rheintal sieht das Mandat nie, weder über die API noch in der Datenbank', async () => {
    expect((await call('GET', `/beziehungen/${rheintal}/mandat`, undefined, kim)).status).toBe(403);
    const tenant = app.app.get(TenantDatabase);
    const [supplierOrg] = (
      await app.adminDb.execute<{ id: string }>(sql`
        select supplier_org_id as id from relationship where id = ${rheintal}`)
    ).rows;
    const rows = await tenant.run(
      { userId: kim, organizationId: supplierOrg?.id ?? '' },
      async (tx) =>
        (await tx.execute<{ n: number }>(sql`select count(*)::int as n from mandate`)).rows[0]?.n,
      { readOnly: true },
    );
    expect(rows).toBe(0);
    // K2-g.2: auch der Gesamtexport von Rheintal enthält kein Mandat und keinen Lieferantenplan
    const requested = dataExportListSchema.parse(
      (await call('POST', '/einstellungen/export', undefined, kim)).body,
    );
    const id = requested.exports[0]?.id ?? '';
    await app.app
      .get(DataExportService)
      .process({ exportId: id, orgId: supplierOrg?.id ?? '', userId: kim });
    const response = await fetch(`${app.baseUrl}/api/einstellungen/export/${id}/datei`, {
      headers: { authorization: `Bearer ${await app.signToken({ subject: kim })}` },
    });
    expect(response.status).toBe(200);
    const zip = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(strFromU8(zip['relationship.csv'] ?? new Uint8Array())).toContain(rheintal);
    for (const table of ['mandate', 'supplier_plan', 'plan_objective']) {
      const csv = strFromU8(zip[`${table}.csv`] ?? new Uint8Array()).trim();
      expect(csv ? csv.split('\n').length - 1 : 0, table).toBe(0);
    }
  }, 60_000);

  it('E-K2-51: Heute nennt „Mandat … bestätigen“ beim SRO und beim Lead, nicht bei Mitgliedern', async () => {
    const topics = async (subject: string) =>
      todayAllSchema
        .parse((await call('GET', '/heute/alles', undefined, subject)).body)
        .forYou.filter((topic) => topic.item?.kind === 'mandate_confirm')
        .map((topic) => [topic.title, topic.item?.href]);
    const expected = [
      ['Mandat für Rheintal Elektronik bestätigen', `/beziehungen/${rheintal}/mandat`],
    ];
    expect(await topics(janLuka.id)).toEqual(expected);
    expect(await topics(hollmannPeople.saraOst.id)).toEqual(expected);
    expect(await topics(hollmannPeople.idaRoth.id)).toEqual([]);
  });

  it('T2-MD1: Bestätigen nur mit Token und nur für Admin, Lead oder SRO', async () => {
    const draft = (await view()).draft;
    if (!draft) throw new Error('Entwurf fehlt');
    const path = `/beziehungen/${rheintal}/mandat/bestaetigen`;
    expect(
      (
        await call('POST', path, {
          versionId: draft.id,
          token: '00000000-0000-4000-8000-000000000000',
        })
      ).status,
    ).toBe(403);
    // Ida Roth ist Mitglied im Team, nicht Lead und nicht SRO
    expect((await view(hollmannPeople.idaRoth.id)).canConfirm).toBe(false);
    expect(
      (
        await call(
          'POST',
          `/beziehungen/${rheintal}/mandat/token`,
          { versionId: draft.id },
          hollmannPeople.idaRoth.id,
        )
      ).status,
    ).toBe(403);
    // Sara Ost ist Lead der Beziehung (Leiterplatten)
    expect((await view(hollmannPeople.saraOst.id)).canConfirm).toBe(true);
    const confirmed = await call('POST', path, {
      versionId: draft.id,
      token: await token(draft.id),
    });
    expect(confirmed.status).toBe(200);
    expect(mandateViewSchema.parse(confirmed.body)).toMatchObject({
      draft: null,
      current: { version: 1, status: 'confirmed', confirmedBy: janLuka.name },
    });
    // Heute ist frei
    const all = todayAllSchema.parse((await call('GET', '/heute/alles')).body);
    expect(all.forYou.some((topic) => topic.item?.kind === 'mandate_confirm')).toBe(false);
  });

  it('T2-14, E-K2-54: Ändern ist eine neue Version mit Token; keine Stufe über Mein Agent', async () => {
    const current = (await view()).current;
    if (!current) throw new Error('Mandat fehlt');
    // Feedback wirkt bei Jan-Luka höchstens auf Vorbereiten
    expect(
      await call('PUT', `/beziehungen/${rheintal}/mandat`, {
        ...bodyOf(current),
        caps: { feedback: 'do' },
        token: await token(current.id),
      }),
    ).toMatchObject({ status: 422, body: { code: 'stufe_ueber_mein_agent' } });
    expect(
      (
        await call('PUT', `/beziehungen/${rheintal}/mandat`, {
          ...bodyOf(current),
          caps: { invitation: 'suggest' },
          token: '00000000-0000-4000-8000-000000000000',
        })
      ).status,
    ).toBe(403);
    const changed = await call('PUT', `/beziehungen/${rheintal}/mandat`, {
      ...bodyOf(current),
      caps: { invitation: 'suggest' },
      token: await token(current.id),
    });
    expect(changed.status).toBe(200);
    const after = mandateViewSchema.parse(changed.body);
    expect(after.current).toMatchObject({
      version: 2,
      status: 'confirmed',
      caps: { invitation: 'suggest' },
    });
    expect(after.tasks.find((task) => task.key === 'invitation')).toMatchObject({
      own: 'prepare',
      cap: 'suggest',
      effective: 'suggest',
    });
    const [versions] = (
      await app.adminDb.execute<{ list: string }>(sql`
        select string_agg(version || ':' || status, ',' order by version) as list from mandate
        where relationship_id = ${rheintal}`)
    ).rows;
    expect(versions?.list).toBe('1:superseded,2:confirmed');
    // Läufe zur Beziehung: Einladen nur noch Vorschlagen, Feedback weiter Vorbereiten
    const tenant = app.app.get(TenantDatabase);
    const levels = await tenant.run(
      { userId: janLuka.id, organizationId: hollmann.org.id },
      async (tx) => ({
        invitation: await workerLevelForRelationship(
          tx,
          { orgId: hollmann.org.id, userId: janLuka.id },
          'invitation',
          rheintal,
        ),
        feedback: await workerLevelForRelationship(
          tx,
          { orgId: hollmann.org.id, userId: janLuka.id },
          'feedback',
          rheintal,
        ),
      }),
      { readOnly: true },
    );
    expect(levels).toEqual({ invitation: 'suggest', feedback: 'prepare' });
  });
});
