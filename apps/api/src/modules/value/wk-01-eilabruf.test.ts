import { type Database, hollmann, hollmannPeople, hollmannSuppliers, sql } from '@reziproq/db';
import { valueAccountSchema, valuePotentialFolderSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { ItemHandlers } from '../integrations/item-handlers.js';

// WK-01 (K4-d.4c, KN-16, E-K4-25) gegen Hollmann am Mo 23.11.: Ein Abruf aus dem ERP mit weniger als
// 10 Tagen Vorlauf wird Reibung mit dem gültigen Kostensatz, und die Wert-Engine rechnet „Prognose
// gegen Preis“ nach. Die Regie spielt „Eilabruf Rheintal“ (Baureihe X, 4 Tage Vorlauf) über denselben
// Weg ein: 24 Eilabrufe, ≈ 73 bis 104 T€, für Rheintal netto ≈ 10 bis 41 T€ (DM-01 Schritt 7).
describe('WK-01 Eilabruf aus dem ERP (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let potential = '';
  const janLuka = hollmannPeople.janLuka.id;
  const rheintal =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';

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
  const folder = async () =>
    valuePotentialFolderSchema.parse((await call('GET', `/wert/potenziale/${potential}`)).body);
  const account = async () =>
    valueAccountSchema.parse((await call('GET', `/suppliers/${rheintal}/wert`)).body);
  const events = async () =>
    Number(
      (
        await db.execute<{ count: number }>(sql`select count(*)::int as count from friction_event
          where relationship_id = ${rheintal} and kind = 'eilabruf'`)
      ).rows[0]?.count ?? 0,
    );

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const [row] = (
      await db.execute<{ id: string }>(sql`select id from value_opportunity
        where relationship_id = ${rheintal} and template_key = 'forecast_sharing'
          and status = 'new'`)
    ).rows;
    potential = row?.id ?? '';
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('ein Abruf mit 12 Tagen Vorlauf ist kein Eilabruf', async () => {
    const before = await events();
    const handler = app.app.get(ItemHandlers).get('erp_call_off');
    const outcome = await handler?.(
      {
        orgId: hollmann.org.id,
        connectionId: 'erp-test',
        connectorKey: 'erp',
        scope: 'org',
        userId: null,
        settings: {},
        actor: null,
      },
      {
        externalId: 'erp-4711',
        kind: 'erp_call_off',
        relationshipId: rheintal,
        text: 'Abruf Baureihe Y',
        data: {
          reference: 'Baureihe Y',
          orderedAt: '2026-11-23T06:30:00.000Z',
          neededOn: '2026-12-05',
        },
      },
    );
    expect(outcome).toMatchObject({ status: 'ignored', reason: 'kein_eilabruf' });
    expect(await events()).toBe(before);
    expect((await folder()).potential.steps.find((step) => step.key === 'rush_orders')?.low).toBe(
      '23',
    );
  });

  it('Regie „Eilabruf Rheintal“: 24 Eilabrufe, Prognose gegen Preis nachgerechnet', async () => {
    const signal = await call('POST', '/demo/regie/signal', { key: 'eilabruf_rheintal' });
    expect(signal).toMatchObject({
      status: 200,
      body: { key: 'eilabruf_rheintal', status: 'applied', objectType: 'friction_event' },
    });
    expect(await events()).toBe(24);
    const data = await folder();
    expect(data.potential.steps.find((step) => step.key === 'rush_orders')).toMatchObject({
      low: '24',
      high: '24',
      source: 'own_data',
    });
    // 24 × 3.044 bis 4.348 € = ≈ 73 bis 104 T€; netto nach 63 T€ Preis ≈ 10 bis 41 T€
    expect(data.rushCost).toEqual({ low: 7_305_600, high: 10_435_200 });
    expect(data.potential.supplier).toEqual({ low: 1_005_600, high: 4_135_200 });
    expect(data.potential.buyer).toEqual({ low: 6_300_000, high: 6_300_000 });
    const friction = (await account()).friction;
    expect(friction).toMatchObject({ rushOrders: 24, lowCents: 7_305_600, highCents: 10_435_200 });
    expect(friction?.events[0]).toMatchObject({ kind: 'eilabruf', reference: 'Baureihe X' });
    // Im Protokoll: alte und neue Zahl der Eilabrufe
    const [audit] = (
      await db.execute<{ changes: unknown; actor_name: string }>(sql`
        select changes, actor_name from audit_event
        where object_id = ${potential} order by occurred_at desc, id desc limit 1`)
    ).rows;
    expect(audit).toMatchObject({
      actor_name: 'Reziproq',
      changes: {
        inputs: {
          from: { rush_orders: { low: '23', high: '23' } },
          to: { rush_orders: { low: '24', high: '24' } },
        },
      },
    });
  });
});
