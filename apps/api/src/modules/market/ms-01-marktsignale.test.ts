import { type Database, hollmannPeople, sql, supplierPeople } from '@reziproq/db';
import {
  activityFeedSchema,
  categoryBoardSchema,
  categoryOverviewSchema,
  demoSignalResultSchema,
  marketSignalViewSchema,
  strategyViewSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// MS-01 (K6-e, E-K6-16 ff.): Regie „Kupferpreis +8 %“ über den 06:00-Lauf; Wirkung je Beziehung mit
// Rechenweg (T6-20), nur Hinweise und Entwürfe (T6-MS1), lizenzpflichtige Quellen ohne Lizenz bleiben
// aus (T6-MS2), nur eigene Daten (T6-MS3), bei geltender Version keine neue (T6-ST3).

const hollmannOrg = '4e0a0000-0000-7000-8000-000000000001';
const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const rheintal = '4e0a0000-0000-7000-8000-000000000301';
const silesia = '4e0a0000-0000-7000-8000-000000000302';
const gussId = '4e0a0000-0000-7000-8000-000000000102';
const copperSource = '4e0a0000-0000-7000-8000-000000003600';

describe('MS-01 Marktsignale', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const { janLuka, maxKlein, paulHahn } = hollmannPeople;
  let signalId = '';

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
  const board = async () =>
    categoryBoardSchema.parse((await call(janLuka.id, 'GET', '/warengruppen-stand')).body);
  const overview = async (groupId: string) =>
    categoryOverviewSchema.parse(
      (await call(janLuka.id, 'GET', `/warengruppen/${groupId}/ueberblick`)).body,
    );
  /** Plan, Mandat und Deal als Prüfsumme über alle Zeilen (T6-MS1) */
  const middle = async () =>
    (
      await db.execute(sql`
        select (select md5(coalesce(string_agg(t::text, ',' order by t.id), '')) from mandate t)
            as mandates,
          (select md5(coalesce(string_agg(t::text, ',' order by t.id), '')) from deal t) as deals,
          (select md5(coalesce(string_agg(t::text, ',' order by t.id), '')) from supplier_plan t)
            as plans`)
    ).rows[0];

  /** Die Quelle der anderen Organisation (T6-MS3) liegt in der geteilten Testdatenbank */
  const removeOther = () =>
    db.execute(sql`
      delete from market_source
      where org_id <> ${hollmannOrg} and name = 'Kupferindex (Demo-Daten)'`);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    // T6-MS2: eine lizenzpflichtige Quelle ohne Lizenz mit einem Sprung über der Schwelle
    await db.execute(sql`
      with source as (
        insert into market_source (org_id, name, kind, material, license, licensed)
        values (${hollmannOrg}, 'Börsenkurs Nickel', 'index', 'Nickel', 'lizenzpflichtig', false)
        returning id)
      , points as (
        insert into market_series_point (org_id, source_id, period, value)
        select ${hollmannOrg}, id, p.period::date, p.value from source,
          (values ('2026-10-01', 100), ('2026-11-01', 140)) as p(period, value))
      insert into market_exposure (org_id, source_id, material_group_id, cost_share_percent,
        base_period, note)
      select ${hollmannOrg}, id, ${leiterplatten}, 3, '2026-10-01', 'Nickel macht 3 % aus' from source`);
    // T6-ST3: Guss hat eine geltende Version ohne Entwurf; Kupfer wirkt auch dort (Silesia Guss)
    await db.execute(sql`
      insert into market_exposure (org_id, source_id, material_group_id, cost_share_percent,
        base_period, note)
      values (${hollmannOrg}, ${copperSource}, ${gussId}, 6, '2026-10-01',
        'Kupfer macht rund 6 % der Kosten eines Gussteils aus')`);
    await db.execute(sql`
      insert into market_term (org_id, source_id, relationship_id, kind, volume_cents, source_label)
      values (${hollmannOrg}, ${copperSource}, ${silesia}, 'keine', 315000000, 'Rahmenvertrag')`);
    // T6-MS3: eine andere Organisation mit einer gleichnamigen Quelle und einem viel höheren Wert
    await removeOther();
    await db.execute(sql`
      with other as (
        select g.org_id, g.id as group_id from material_group g
        where g.org_id <> ${hollmannOrg} order by g.id limit 1)
      , source as (
        insert into market_source (org_id, name, kind, material, license)
        select org_id, 'Kupferindex (Demo-Daten)', 'demo', 'Kupfer', 'frei' from other
        returning id, org_id)
      , points as (
        insert into market_series_point (org_id, source_id, period, value)
        select s.org_id, s.id, p.period::date, p.value from source s,
          (values ('2026-10-01', 100), ('2026-11-01', 150)) as p(period, value))
      insert into market_exposure (org_id, source_id, material_group_id, cost_share_percent,
        base_period, note)
      select s.org_id, s.id, o.group_id, 50, '2026-10-01', 'Probe' from source s, other o`);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await removeOther();
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('vor dem Signal: Laminat und neue Abnehmer in der Liste, an der Warengruppe nur Laminat', async () => {
    expect((await board()).signals.map((signal) => signal.title)).toEqual([
      'Laminat: 5 Monate Vorlauf',
      'Neue Abnehmer binden Kapazität ab 2028',
    ]);
    const group = await overview(leiterplatten);
    expect(group.signals.map((signal) => [signal.title, signal.open])).toEqual([
      ['Laminat: 5 Monate Vorlauf', false],
    ]);
  });

  it('Regie „Kupferpreis +8 %“: erkannt um 06:00, je Beziehung mit Rechenweg (T6-20, T6-MS2, T6-MS3)', async () => {
    const played = await call(janLuka.id, 'POST', '/demo/regie/signal', {
      key: 'kupferpreis_plus_8',
    });
    expect(played.status).toBe(200);
    expect(demoSignalResultSchema.parse(played.body).status).toBe('applied');
    const signals = (
      await db.execute<{ id: string; group: string; title: string }>(sql`
        select id, material_group_id as group, title from market_signal
        where org_id = ${hollmannOrg} and kind = 'rohstoff' order by title`)
    ).rows;
    // T6-MS2: keine Zeile aus der Quelle ohne Lizenz; T6-MS3: Kupfer +8 %, nicht +50 %
    expect(signals.map((row) => row.title)).toEqual([
      'Kupfer +8 % seit Oktober',
      'Kupfer +8 % seit Oktober',
    ]);
    signalId = signals.find((row) => row.group === leiterplatten)?.id ?? '';
    const view = marketSignalViewSchema.parse(
      (await call(janLuka.id, 'GET', `/marktsignale/${signalId}`)).body,
    );
    expect(view).toMatchObject({
      title: 'Kupfer +8 % seit Oktober',
      detectedAt: '2026-11-23T05:00:00.000Z',
      source: { name: 'Kupferindex (Demo-Daten)', license: 'frei', owner: 'Jonas Feld' },
      sentence:
        'Kupfer macht rund 12 % der Kosten einer Leiterplatte aus. Plus 8 % heißen etwa 1 % Preisdruck.',
      openVersion: 3,
      canDecide: true,
    });
    expect(
      view.effects.map((effect) => [
        effect.supplier,
        effect.status,
        effect.lowCents,
        effect.highCents,
      ]),
    ).toEqual([
      ['Rheintal Elektronik', 'klausel', 1_116_000, 1_116_000],
      ['Saar Circuits', 'risiko', 1_500_000, 2_500_000],
      ['Moldau PCB', 'geschuetzt', null, null],
      ['Donau Print', 'beobachten', null, null],
    ]);
    // T6-20: jede Zahl hat ihren Rechenweg (Volumen, Kostenanteil, Änderung, Schwelle)
    for (const effect of view.effects.filter((entry) => entry.lowCents !== null)) {
      expect(effect.volumeCents).not.toBeNull();
      expect(effect.costSharePercent).toBe(12);
      expect(effect.changePercent).toBe(8);
    }
    expect(view.proposals.map((proposal) => [proposal.kind, proposal.supplier])).toEqual([
      ['hinweis', 'Rheintal Elektronik'],
      ['teil4', 'Saar Circuits'],
      ['teil3', null],
    ]);
    expect(view.proposals[1]?.award).toBe('Mehrlagen');
    expect(view.proposals[2]?.code).toBe('T3');
    // Ein zweiter Lauf am selben Tag legt kein zweites Signal an
    await call(janLuka.id, 'POST', '/demo/regie/signal', { key: 'kupferpreis_plus_8' });
    const [count] = (
      await db.execute<{ n: number }>(sql`
        select count(*)::int as n from market_signal where org_id = ${hollmannOrg} and kind = 'rohstoff'`)
    ).rows;
    expect(count?.n).toBe(2);
    expect((await board()).signals.find((signal) => signal.id === signalId)).toMatchObject({
      title: 'Kupfer +8 % seit Oktober',
      groupName: 'Leiterplatten',
      affected: ['Rheintal Elektronik', 'Saar Circuits'],
      open: true,
    });
  });

  it('T6-20: der Lieferant erreicht kein Signal; außerhalb des Teams nur lesen', async () => {
    const supplier = await call(supplierPeople.kimKaiser.id, 'GET', `/marktsignale/${signalId}`);
    expect([403, 404]).toContain(supplier.status);
    const outside = marketSignalViewSchema.parse(
      (await call(maxKlein.id, 'GET', `/marktsignale/${signalId}`)).body,
    );
    expect(outside.canDecide).toBe(false);
    expect(
      (
        await call(maxKlein.id, 'POST', `/marktsignale/${signalId}/entscheiden`, {
          decision: 'uebernehmen',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(janLuka.id, 'POST', `/marktsignale/${signalId}/entscheiden`, {
          decision: 'verwerfen',
        })
      ).status,
    ).toBe(400);
  });

  it('Vorschläge übernehmen: T3 und Klausel in Version 3, Hinweis in der Akte; Plan, Mandat und Deal bleiben (T6-MS1)', async () => {
    const before = await middle();
    const decided = marketSignalViewSchema.parse(
      (
        await call(janLuka.id, 'POST', `/marktsignale/${signalId}/entscheiden`, {
          decision: 'uebernehmen',
        })
      ).body,
    );
    expect(decided).toMatchObject({ state: 'uebernommen', appliedVersion: 3, canDecide: false });
    expect(await middle()).toEqual(before);

    const strategy = strategyViewSchema.parse(
      (await call(janLuka.id, 'GET', `/warengruppen/${leiterplatten}/strategie/teile?version=3`))
        .body,
    );
    const threat = strategy.parts[2]?.items.find((item) => item.code === 'T3');
    expect(threat).toMatchObject({
      kind: 'swot',
      origin: 'signal',
      state: 'gewaehlt',
      changedSincePrevious: true,
      body: { title: 'Kupfer steigt', quadrant: 't' },
    });
    expect(threat?.sources.map((source) => source.label)).toContain('Kupferindex (Demo-Daten)');
    const award = strategy.parts[3]?.items.find(
      (item) => item.kind === 'vergabe' && item.body.title === 'Mehrlagen-Leiterplatten',
    );
    expect(award?.body.checks?.map((check) => check.question)).toContain(
      'Kupferklausel für Saar Circuits mit Basis 10/2026, Schwelle 5 %?',
    );
    expect(award?.changedSincePrevious).toBe(true);

    const akte = activityFeedSchema.parse(
      (await call(janLuka.id, 'GET', `/suppliers/${rheintal}/aktivitaeten?filter=reziproq`)).body,
    );
    expect(akte.items.find((item) => item.code === 'market_signal')).toMatchObject({
      kind: 'hint',
      title: 'An Basis 10/2026 festhalten',
      meta: 'Kupfer +8 % seit Oktober',
      href: `/warengruppen/${leiterplatten}?signal=${signalId}`,
    });
    // Übernommen: in der Liste ohne „neu“, an der Warengruppe nicht mehr
    expect((await board()).signals.find((signal) => signal.id === signalId)).toMatchObject({
      state: 'uebernommen',
      open: false,
    });
    expect((await overview(leiterplatten)).signals.map((signal) => signal.title)).toEqual([
      'Laminat: 5 Monate Vorlauf',
    ]);
    expect(
      (
        await call(janLuka.id, 'POST', `/marktsignale/${signalId}/entscheiden`, {
          decision: 'uebernehmen',
        })
      ).status,
    ).toBe(409);
  });

  it('T6-ST3: bei geltender Version ohne Entwurf nur ein Hinweis; der Lauf vor dem Review nimmt das Signal mit', async () => {
    const [guss] = (
      await db.execute<{ id: string }>(sql`
        select id from market_signal where material_group_id = ${gussId} and kind = 'rohstoff'`)
    ).rows;
    const versions = async () =>
      (
        await db.execute<{ version: number; status: string; reziproq: boolean }>(sql`
          select version, status, created_by is null as reziproq from strategy_version
          where material_group_id = ${gussId} order by version`)
      ).rows.map((row) => [row.version, row.status, row.reziproq]);
    expect(await versions()).toEqual([[1, 'freigegeben', false]]);
    const decided = marketSignalViewSchema.parse(
      (
        await call(paulHahn.id, 'POST', `/marktsignale/${guss?.id}/entscheiden`, {
          decision: 'uebernehmen',
        })
      ).body,
    );
    expect(decided).toMatchObject({
      state: 'uebernommen',
      appliedVersion: null,
      openVersion: null,
    });
    expect(await versions()).toHaveLength(1);

    // E-K6-18: 10 Arbeitstage vor dem Review legt Reziproq um 06:00 den Entwurf an
    await db.execute(sql`
      update strategy_version set review_on = '2026-12-04'
      where material_group_id = ${gussId} and status = 'freigegeben'`);
    const day = await call(janLuka.id, 'POST', '/demo/regie/zeit', { aktion: 'neuer_tag' });
    expect(day.status).toBe(200);
    expect(await versions()).toEqual([
      [1, 'freigegeben', false],
      [2, 'entwurf', true],
    ]);
    const draft = strategyViewSchema.parse(
      (await call(paulHahn.id, 'GET', `/warengruppen/${gussId}/strategie/teile?version=2`)).body,
    );
    expect(
      draft.parts[2]?.items
        .filter((item) => item.origin === 'signal')
        .map((item) => item.body.title),
    ).toEqual(['Kupfer steigt']);
    const [applied] = (
      await db.execute<{ version: number }>(sql`
        select v.version from market_signal m join strategy_version v on v.id = m.applied_version_id
        where m.id = ${guss?.id}`)
    ).rows;
    expect(applied?.version).toBe(2);
  });
});
