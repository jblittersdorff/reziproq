import { type Database, hollmannPeople, sql, supplierPeople } from '@reziproq/db';
import { categoryCostSchema, demoSignalResultSchema, shouldCostViewSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// WZ-01 (K8-b.1, K8-b.2): Mit Kupfer November 108 (Regie „Kupferpreis +8 %“) rechnet der 06:00-Lauf
// die Soll-Kosten Mehrlagen: 20,00 € je dm², Material 38 %, Prozess 41 %, Gemeinkosten 13 %, Marge
// 8 %; Saar Circuits +11 % (Galvanik, Ausschuss), Weser +6 %, Rheintal +4 %, Moldau +2 %, gewichtet
// 9 %. Gleiche Daten ergeben keinen neuen Lauf (T8-WZ1); Lieferanten erreichen nichts (T8-06).

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';

describe('WZ-01 Soll-Kosten', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const { janLuka, saraOst } = hollmannPeople;

  async function call(subject: string, method: string, path: string, body?: unknown) {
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
  const models = async () =>
    (
      await db.execute<{ n: number }>(sql`
        select count(*)::int as n from should_cost_model m
        join cost_family f on f.id = m.family_id where f.material_group_id = ${leiterplatten}`)
    ).rows[0]?.n ?? 0;

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    demoSignalResultSchema.parse(
      (await call(janLuka.id, 'POST', '/demo/regie/signal', { key: 'kupferpreis_plus_8' })).body,
    );
    expect(
      (await call(janLuka.id, 'POST', '/demo/regie/zeit', { aktion: 'neuer_tag' })).status,
    ).toBe(200);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('Abstand je Lieferant an der Warengruppe, gewichtet 9 %', async () => {
    const cost = categoryCostSchema.parse(
      (await call(saraOst.id, 'GET', `/warengruppen/${leiterplatten}/kosten`)).body,
    );
    expect(cost.families.map((family) => family.key)).toEqual(['mehrlagen']);
    const family = cost.families[0];
    expect(family?.gaps.map((gap) => [gap.supplier, gap.gapPercent])).toEqual([
      ['Saar Circuits', 11],
      ['Weser PCB', 6],
      ['Rheintal Elektronik', 4],
      ['Moldau PCB', 2],
    ]);
    expect(Math.round(family?.weightedGapPercent ?? 0)).toBe(9);
    // Kennzahl des Zielwächters aus dem Lauf
    const [reading] = (
      await db.execute<{ value: string }>(sql`
        select value::text from kpi_reading
        where material_group_id = ${leiterplatten} and key = 'soll_abstand'
        order by measured_on desc, created_at desc limit 1`)
    ).rows;
    expect(Number(reading?.value)).toBe(9);
  });

  it('Blatt „Soll-Kosten Mehrlagen“: Aufbau, Treiber bei Saar, Quelle und Sicherheit je Zahl', async () => {
    const view = shouldCostViewSchema.parse(
      (await call(saraOst.id, 'GET', `/warengruppen/${leiterplatten}/soll-kosten/mehrlagen`)).body,
    );
    expect(view).toMatchObject({
      family: { name: 'Mehrlagen', parts: 312, partsTotal: 1420 },
      unit: 'dm²',
      shouldCents: 2000,
      certainty: 'mittel',
    });
    expect(view.blocks.map((block) => [block.key, block.percent, block.certainty])).toEqual([
      ['material', 38, 'hoch'],
      ['prozess', 41, 'mittel'],
      ['gemeinkosten', 13, 'mittel'],
      ['marge', 8, 'mittel'],
    ]);
    expect(view.blocks.every((block) => block.sources.length > 0)).toBe(true);
    expect(
      view.gaps[0]?.drivers.filter((driver) => driver.driver).map((driver) => driver.name),
    ).toEqual(['Galvanik', 'Ausschuss']);
  });

  it('T8-WZ1: gleiche Daten, kein neuer Lauf und dieselben Cent', async () => {
    const before = await models();
    expect(before).toBe(1);
    expect(
      (await call(janLuka.id, 'POST', '/demo/regie/zeit', { aktion: 'neuer_tag' })).status,
    ).toBe(200);
    expect(await models()).toBe(before);
  });

  it('T8-06: Lieferanten erreichen weder Abstand noch Blatt', async () => {
    const kim = supplierPeople.kimKaiser.id;
    for (const path of ['kosten', 'soll-kosten/mehrlagen']) {
      const { status } = await call(kim, 'GET', `/warengruppen/${leiterplatten}/${path}`);
      expect([403, 404]).toContain(status);
    }
  });
});
