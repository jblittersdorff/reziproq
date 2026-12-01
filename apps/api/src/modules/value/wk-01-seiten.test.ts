import {
  type Database,
  hollmann,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import { valueAccountSchema, valueResultsSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// WK-01 (K4-b.2) gegen den Demo-Mandanten Hollmann: Ergebnisse und Wertkonto mit den Zahlen der
// Vorlagen Uebersicht und W-Initiative. Gesichert zählt im Zeitraum der Bestätigung (E-K4-9), je
// Wertart ohne Summe (T4-12); die Schätzung für den Lieferanten folgt mit K4-d (E-K4-10).
describe('WK-01 Ergebnisse und Wertkonto (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const keyOf = (key: string) =>
    hollmannSuppliers.find((entry) => entry.key === key)?.relationshipId ?? '';
  const rheintal = keyOf('rheintal');
  const thousands = (cents: number) => Math.round(cents / 100_000);

  async function call(user: string, path: string) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      headers: { authorization: `Bearer ${await app.signToken({ subject: user })}` },
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  const results = async (period = 'jahr') =>
    valueResultsSchema.parse((await call(janLuka, `/wert?zeitraum=${period}`)).body);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app?.close();
  });

  it('Jahr: 412 von 600 T€ EBIT gesichert, 85 Kostenvermeidung, 120 Cash, keine Summe über Wertarten', async () => {
    const data = await results();
    expect(data.fiscalYear).toBe(2026);
    expect(data.quarter).toBe(4);
    expect(
      data.totals.map((line) => [
        line.valueType,
        thousands(line.securedCents),
        line.targetCents === null ? null : thousands(line.targetCents),
        line.initiatives,
      ]),
    ).toEqual([
      ['ebit', 412, 600, 17],
      ['cost_avoidance', 85, null, 2],
      ['cash', 120, null, 1],
    ]);
    expect(data.totals[0]?.inReviewCents).toBe(23_990_00);
    // T4-12: je Wertart eine Zeile, kein Feld, das Wertarten zusammenzählt
    expect(data.totals.map((line) => line.valueType)).toEqual(['ebit', 'cost_avoidance', 'cash']);
    expect(JSON.stringify(data)).not.toMatch(/"(total|totalCents|sum|sumCents|gesamt)"/);
  });

  it('Quartale nach Bestätigung (E-K4-9): 64, 98, 141 und Q4 bis heute 109', async () => {
    const data = await results();
    expect(data.quarters.map((entry) => [entry.quarter, thousands(entry.securedCents)])).toEqual([
      [1, 64],
      [2, 98],
      [3, 141],
      [4, 109],
    ]);
    expect(data.quarters.at(-1)?.current).toBe(true);
    // Zeitraum Quartal: nur, was in Q4 bestätigt wurde; seit Start alles
    expect(thousands((await results('quartal')).totals[0]?.securedCents ?? 0)).toBe(109);
    expect(thousands((await results('seit-start')).totals[0]?.securedCents ?? 0)).toBe(412);
  });

  it('Als Nächstes: Preis Leiterplatten Juli bis September, 23.990 €, 8 % über Plan, Controlling wartet seit Fr 20.11.', async () => {
    const { next } = await results();
    expect(next).toMatchObject({
      relationshipId: rheintal,
      relationshipName: 'Rheintal Elektronik',
      initiativeTitle: 'Preis Leiterplatten',
      valueType: 'ebit',
      from: '2026-07-01',
      to: '2026-09-01',
      cents: 23_990_00,
      planDeviationPct: 8,
    });
    expect(next?.waitingSince.slice(0, 10)).toBe('2026-11-20');
  });

  it('Wertkonto je Beziehung: Ziele, gesichert, Potenzial; neun weitere zusammen 140 T€', async () => {
    const data = await results();
    expect(
      data.relationships.map((row) => [
        row.name,
        thousands(row.securedCents),
        row.targetCents === null ? null : thousands(row.targetCents),
        row.initiatives,
        row.planApproved,
      ]),
    ).toEqual([
      ['Nordwerk Guss', 96, 120, 3, true],
      ['Rheintal Elektronik', 74, 100, 3, true],
      ['Silesia Guss', 58, 70, 2, true],
      ['Lombardia Fonderie', 26, 30, 1, true],
      ['Baltic Logistics', 18, 30, 1, true],
      ['Kessler Präzision', 0, 250, 0, false],
    ]);
    const row = data.relationships.find((entry) => entry.relationshipId === rheintal);
    // Potenzial aus dem Wertfinder: 63 + 60 bis 90 T€ (Vorlage: 123 bis 153 T€)
    expect(row?.potential).toEqual({ lowCents: 123_000_00, highCents: 153_000_00 });
    // K4-d.3a (E-K4-10, Vorlage Uebersicht): Wert für die Lieferanten, geschätzt; Kessler ohne
    expect(
      data.relationships.map((entry) =>
        entry.supplierEstimate
          ? [
              thousands(entry.supplierEstimate.lowCents),
              thousands(entry.supplierEstimate.highCents),
            ]
          : null,
      ),
    ).toEqual([[30, 45], [20, 35], [15, 25], [5, 10], [5, 10], null]);
    expect(data.supplierEstimate).toEqual({ lowCents: 120_000_00, highCents: 180_000_00 });
    // Wertfinder: 11 Potenziale, EBIT mittel oder hoch 0,6 bis 0,9 Mio. €, 4 bei Kessler
    expect(data.potentials).toEqual({
      count: 9,
      lowCents: 600_000_00,
      highCents: 900_000_00,
      found: 11,
      withoutPlan: { name: 'Kessler Präzision', count: 4 },
    });
    // Reibung: 23 Eilabrufe bei Rheintal, ≈ 70 bis 100 T€ dort (E-K4-20)
    expect(data.friction).toEqual({
      relationshipId: rheintal,
      name: 'Rheintal Elektronik',
      rushOrders: 23,
      lowCents: 70_012_00,
      highCents: 100_004_00,
    });
    expect(data.others).toEqual({ count: 9, securedCents: 140_000_00 });
    // Zeile „Läuft“: Guss 180 von 220 T€
    expect(data.groups[0]).toEqual({
      name: 'Guss',
      securedCents: 180_000_00,
      targetCents: 220_000_00,
    });
  });

  it('Was Reziproq gebucht hat (Oktober bis heute) und Initiativen nach Reife', async () => {
    const data = await results();
    expect(data.booked).toEqual({ from: '2026-10-01', cents: 24_470_00 });
    expect(data.maturity).toEqual([
      { level: 1, count: 0 },
      { level: 2, count: 0 },
      { level: 3, count: 0 },
      { level: 4, count: 17 },
      { level: 5, count: 3 },
    ]);
  });

  it('Wertkonto Rheintal: 74 von 100 T€, Preis Leiterplatten 56 (Jan. bis Juni, 8 % über Plan), Logistik 12, Fehlerkosten 6, 24 T€ in Prüfung', async () => {
    const account = valueAccountSchema.parse(
      (await call(janLuka, `/suppliers/${rheintal}/wert`)).body,
    );
    expect(account).toMatchObject({
      name: 'Rheintal Elektronik',
      fiscalYear: 2026,
      targetCents: 100_000_00,
      planApproved: true,
    });
    expect(thousands(account.totals[0]?.securedCents ?? 0)).toBe(74);
    expect(
      account.initiatives.map((entry) => [
        entry.title,
        thousands(entry.securedCents),
        entry.level,
        entry.confirmedFrom,
        entry.confirmedTo,
        entry.planDeviationPct,
      ]),
    ).toEqual([
      ['Preis Leiterplatten', 56, 4, '2026-01-01', '2026-06-01', 8],
      ['Logistik bündeln', 12, 5, '2026-04-01', '2026-09-01', null],
      ['Fehlerkosten senken', 6, 5, '2026-06-01', '2026-09-01', null],
    ]);
    expect(account.initiatives[0]?.bookedCents).toBe(11_470_00);
    expect(account.reviews.map((entry) => [entry.initiativeTitle, entry.cents])).toEqual([
      ['Preis Leiterplatten', 23_990_00],
    ]);
    // K4-d.2 (Vorlage W-Initiative): Prognose, Kupfer, Starrflex (niedrig), Konsignationslager (Cash)
    expect(account.potentials.map((entry) => entry.title)).toEqual([
      'Prognose gegen Preis und Lieferzeit',
      'Preisgleitklausel Kupfer',
      'Starrflex acht Lagen',
      'Konsignationslager',
    ]);
    // K4-d.3a (Vorlage W-Initiative): für Rheintal geschätzt 20 bis 35 T€; Reibung und Wertfinder
    expect(account.supplierEstimate).toEqual({ lowCents: 20_000_00, highCents: 35_000_00 });
    expect(account.friction).toMatchObject({
      rushOrders: 23,
      lowCents: 70_012_00,
      highCents: 100_004_00,
      events: [
        { kind: 'eilabruf', leadDays: 6, reference: 'Baureihe X', source: 'erp_import' },
        { kind: 'abrufaenderung', reference: 'Baureihe X', source: 'feedback' },
      ],
    });
    expect(account.finder).toEqual({
      runAt: '2026-11-23T05:12:00.000Z',
      levers: 9,
      signals: 4,
      gaps: ['Herkunft des Laminats', 'Lagerkosten bei Rheintal'],
    });
  });

  it('Jahresziel der Organisation (AW-01) geht vor die Summe der Ziele je Beziehung', async () => {
    await db.execute(sql`insert into org_setting (org_id, key, value, updated_by)
      values (${hollmann.org.id}, 'goal_ebit_year', '{"2026": 50000000}'::jsonb, ${janLuka})`);
    try {
      expect((await results()).totals[0]?.targetCents).toBe(500_000_00);
    } finally {
      await db.execute(sql`delete from org_setting
        where org_id = ${hollmann.org.id} and key = 'goal_ebit_year'`);
    }
    expect((await results()).totals[0]?.targetCents).toBe(600_000_00);
  });

  it('PNL-10: eine Initiative mit Savings-Referenz zählt nirgends, das Wertkonto zeigt sie ohne Betrag', async () => {
    const [initiative] = (
      await db.execute<{ id: string }>(sql`select id from initiative
        where relationship_id = ${rheintal} and title = 'Fehlerkosten senken'`)
    ).rows;
    await db.execute(sql`insert into savings_reference
        (relationship_id, initiative_id, system, reference, created_by)
      values (${rheintal}, ${initiative?.id}, 'SAP Savings', 'SV-4711', ${janLuka})`);
    try {
      expect(thousands((await results()).totals[0]?.securedCents ?? 0)).toBe(406);
      const account = valueAccountSchema.parse(
        (await call(janLuka, `/suppliers/${rheintal}/wert`)).body,
      );
      expect(thousands(account.totals[0]?.securedCents ?? 0)).toBe(68);
      expect(
        account.initiatives.find((entry) => entry.title === 'Fehlerkosten senken'),
      ).toMatchObject({ excluded: true, securedCents: 0 });
    } finally {
      await db.execute(sql`delete from savings_reference where initiative_id = ${initiative?.id}`);
    }
  });

  it('Rechte: der Lieferant sieht weder Ergebnisse noch Wertkonto', async () => {
    const mia = supplierPeople.miaKuhn.id;
    expect((await call(mia, '/wert')).status).toBe(403);
    expect((await call(mia, `/suppliers/${rheintal}/wert`)).status).toBe(403);
  });
});
