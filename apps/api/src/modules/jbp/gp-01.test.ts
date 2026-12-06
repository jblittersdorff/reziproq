import {
  type Database,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import { dueListSchema, jbpApprovalViewSchema, planPageSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// GP-01 (K4-e.1, E-K4-28, Vorlage P-Freigabe) gegen Hollmann: Der Gemeinsame Plan Rheintal 2026 gilt
// als Version 2, intern freigegeben von Mara Weiß (Sponsorin) am 09.01.2026 und von Rheintal (Kim
// Kaiser) am 12.01.2026; Version 1 (2025) und Version 2 sind eingefroren, Version 2 mit dem Inhalt.
describe('GP-01 Gemeinsamer Plan Rheintal im Seed (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const rheintal =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';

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
  const janLuka = hollmannPeople.janLuka.id;
  const mara = hollmannPeople.maraWeiss.id;
  const kim = supplierPeople.kimKaiser.id;
  const view = async (user: string) =>
    jbpApprovalViewSchema.parse(
      (await call(user, 'GET', `/suppliers/${rheintal}/jbp/freigabe`)).body,
    );
  const planDue = async (user: string) =>
    dueListSchema
      .parse((await call(user, 'GET', '/start/due')).body)
      .items.filter((item) => item.kind === 'plan_release');

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('Version 2 gilt für 2026, beide Seiten haben freigegeben, Versionen 1 und 2 eingefroren', async () => {
    const [plan] = (
      await db.execute<{ version: number; year: number; status: string }>(sql`
        select version, year, status from jbp where relationship_id = ${rheintal}
        order by version desc limit 1`)
    ).rows;
    expect(plan).toEqual({ version: 2, year: 2026, status: 'approved' });
    const approvals = (
      await db.execute<{ version: number; side: string; user_name: string; day: string }>(sql`
        select a.version, a.side, a.user_name,
          to_char(a.decided_at at time zone 'Europe/Berlin', 'YYYY-MM-DD') as day
        from jbp_approval a join jbp p on p.id = a.jbp_id
        where p.relationship_id = ${rheintal} order by a.version, a.decided_at`)
    ).rows;
    expect(approvals).toEqual([
      { version: 1, side: 'buyer', user_name: hollmannPeople.maraWeiss.name, day: '2025-01-14' },
      { version: 1, side: 'supplier', user_name: supplierPeople.kimKaiser.name, day: '2025-01-17' },
      { version: 2, side: 'buyer', user_name: hollmannPeople.maraWeiss.name, day: '2026-01-09' },
      { version: 2, side: 'supplier', user_name: supplierPeople.kimKaiser.name, day: '2026-01-12' },
    ]);
    const versions = (
      await db.execute<{ version: number; year: number; initiatives: number }>(sql`
        select v.version, v.year, jsonb_array_length(v.content -> 'initiatives') as initiatives
        from jbp_version v where v.relationship_id = ${rheintal} order by v.version`)
    ).rows;
    expect(versions.map((row) => [row.version, row.year])).toEqual([
      [1, 2025],
      [2, 2026],
    ]);
    // Version 2 trägt die Initiativen 2026 (Preis Leiterplatten, Logistik bündeln, Fehlerkosten …)
    expect(versions[1]?.initiatives).toBeGreaterThanOrEqual(3);
  });

  it('Seite des Plans (K4-e.2b): Version 2 gilt, drei Initiativen, Thema von Rheintal, Scorecard, Freigaben', async () => {
    const page = planPageSchema.parse(
      (await call(janLuka, 'GET', `/beziehungen/${rheintal}/plan`)).body,
    );
    expect(page).toMatchObject({
      supplier: 'Rheintal Elektronik',
      hasPlan: true,
      year: 2026,
      version: 2,
      draft: null,
      changes: [],
      supplierContact: supplierPeople.kimKaiser.name,
      // E-K4-30: Wer bearbeiten darf, sieht „Im Plan arbeiten“
      canEdit: true,
      today: '2026-11-23',
    });
    expect(page.approval).toMatchObject({ status: 'approved', step: 'approved' });
    expect(page.valid).toMatchObject({
      version: 2,
      year: 2026,
      buyerName: hollmannPeople.maraWeiss.name,
      supplierName: supplierPeople.kimKaiser.name,
    });
    expect(page.valid?.approvedAt.slice(0, 10)).toBe('2026-01-12');
    expect(page.initiatives.map((entry) => [entry.title, entry.status, entry.isNew])).toEqual([
      ['Preis Leiterplatten', 'running', false],
      ['Logistik bündeln', 'running', false],
      ['Fehlerkosten senken', 'running', false],
    ]);
    expect(page.initiatives[0]).toMatchObject({ buyerName: 'Sara Ost', supplierName: 'Tom Weber' });
    expect(page.topics).toEqual([
      {
        id: expect.any(String),
        title: 'Prognosen früher teilen',
        side: 'supplier',
        byName: supplierPeople.kimKaiser.name,
        status: 'proposed',
        parkReason: null,
        parkedInVersion: null,
      },
      // Z-b (Vorlage P-Freigabe): geparkt seit Version 1
      {
        id: expect.any(String),
        title: 'Verpackung ohne Einweg',
        side: 'buyer',
        byName: hollmannPeople.maraWeiss.name,
        status: 'parked',
        parkReason: 'Erst mit dem Verpackungskonzept von Hollmann 2027',
        parkedInVersion: 1,
      },
    ]);
    expect(page.scorecard?.kpis.map((kpi) => kpi.name).sort()).toEqual([
      'Durchlaufzeit Musterteile',
      'Liefertreue',
      'Prognosetreue',
      'Reklamationen je Mio. Teile',
    ]);
    // Nur beim Käufer
    expect((await call(kim, 'GET', `/beziehungen/${rheintal}/plan`)).status).toBe(403);
  });

  it('Freigabe nach GP-01: Anfrage des SRO, interne Freigabe der Sponsorin mit Token, dann Rheintal (E-K4-27)', async () => {
    expect(
      (await call(janLuka, 'POST', `/suppliers/${rheintal}/jbp/freigabe/neue-version`)).status,
    ).toBeLessThan(300);
    expect(
      (await call(janLuka, 'POST', `/suppliers/${rheintal}/jbp/freigabe/einreichen`)).status,
    ).toBeLessThan(300);
    // Beim Sponsor: Jan-Luka sieht, bei wem die Version liegt; Rheintal kann noch nicht freigeben
    expect(await view(janLuka)).toMatchObject({
      status: 'in_review',
      version: 3,
      step: 'sponsor',
      sponsorName: hollmannPeople.maraWeiss.name,
      canRelease: false,
    });
    expect(
      (
        await call(kim, 'POST', `/kunden/${rheintal}/jbp/freigabe/entscheiden`, {
          decision: 'approved',
          comment: null,
        })
      ).body,
    ).toMatchObject({ code: 'intern_nicht_freigegeben' });
    // Mara Weiß hat die Frist in Heute; Jan-Luka nicht
    expect(await planDue(mara)).toMatchObject([
      {
        kind: 'plan_release',
        supplier: 'Rheintal Elektronik',
        detail: 'Gemeinsamer Plan 2026, Version 3',
        dueDate: '2026-11-26',
        href: `/beziehungen/${rheintal}/plan`,
      },
    ]);
    expect(await planDue(janLuka)).toEqual([]);
    // Bindend für den Stand: mit altem Token nicht, mit dem gezeigten ja
    const shown = await view(mara);
    expect(shown).toMatchObject({ step: 'sponsor', canRelease: true, canReturn: true });
    expect(
      (await call(mara, 'POST', `/suppliers/${rheintal}/jbp/freigabe/intern`, { token: 'alt' }))
        .body,
    ).toMatchObject({ code: 'stand_geaendert' });
    const released = jbpApprovalViewSchema.parse(
      (
        await call(mara, 'POST', `/suppliers/${rheintal}/jbp/freigabe/intern`, {
          token: shown.token,
        })
      ).body,
    );
    expect(released).toMatchObject({ step: 'supplier', canRelease: false });
    expect(await planDue(mara)).toEqual([]);
    // Rheintal gibt frei: Version 3 gilt und ist eingefroren
    const approved = jbpApprovalViewSchema.parse(
      (
        await call(kim, 'POST', `/kunden/${rheintal}/jbp/freigabe/entscheiden`, {
          decision: 'approved',
          comment: null,
        })
      ).body,
    );
    expect(approved).toMatchObject({ status: 'approved', step: 'approved' });
    const [frozen] = (
      await db.execute<{ version: number }>(sql`select max(version)::int as version from jbp_version
        where relationship_id = ${rheintal}`)
    ).rows;
    expect(frozen?.version).toBe(3);
  });
});
