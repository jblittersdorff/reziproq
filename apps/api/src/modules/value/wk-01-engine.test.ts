import { randomUUID } from 'node:crypto';
import { type Database, eq, schema, sql } from '@reziproq/db';
import { type ValueAccount, valueAccountSchema, valueMonthClosedSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteRelationships, insertRelationships } from '../../testing/relationships.js';
import { startTestApp } from '../../testing/test-app.js';

// Tests zu docs/specs/WK-01.md (K4-a.1, E-K4-6, E-K4-7): Die Wert-Engine bucht je Monat aus
// Rechenregel, eingefrorener Baseline und Ist-Werten; gleiche Eingaben ergeben denselben Betrag auf
// den Cent (T4-14). Mit dem Monatsabschluss steht eine Buchung fest (in Prüfung); eine neue Baseline
// rechnet nur offene Monate neu (T4-15). Gesichert ist nur, was das Controlling bestätigt hat (T4-13);
// das Konto steht je Wertart, ohne Summe über Wertarten (T4-12).
describe('WK-01 Wert-Engine: Buchung, Regel, Baseline, Monatsabschluss (K4-a.1)', () => {
  let testApp: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  const run = randomUUID().slice(0, 8);
  const orgs = { oem: randomUUID(), supplier: randomUUID() };
  const rel = randomUUID();
  const users = {
    sro: `wk01-sro-${run}`,
    controller: `wk01-ctl-${run}`,
    kam: `wk01-kam-${run}`,
  };
  const impact = `/suppliers/${rel}/wirkung`;
  let price = '';
  const call = async (user: string, method: string, url: string, body?: unknown) => {
    const response = await fetch(`${testApp.baseUrl}/api${url}`, {
      method,
      headers: {
        authorization: `Bearer ${await testApp.signToken({ subject: user })}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  };
  /** Initiative mit Wirkung und eingefrorener Baseline */
  const prepare = async (title: string, lever: string, effectType: string, baseline: object) => {
    const id = (
      (
        await call(users.sro, 'POST', `/suppliers/${rel}/jbp/initiativen`, {
          title,
          goal: 'Ziel',
          benefitBuyer: 'A',
          benefitSupplier: 'B',
          ownerBuyerName: 'Sara Ost',
          ownerSupplierName: 'Kim Kaiser',
          startsOn: '2099-01-01',
          endsOn: '2099-12-31',
        })
      ).body as { initiative: { id: string } }
    ).initiative.id;
    await call(users.sro, 'PUT', `${impact}/initiativen/${id}/einrichten`, {
      lever,
      pnlLineKey: 'material',
      effectType,
      effectiveFrom: null,
    });
    await call(users.sro, 'POST', `${impact}/initiativen/${id}/baseline`, {
      inputs: baseline,
      changeReason: null,
    });
    return id;
  };
  const actual = (id: string, month: string, inputs: object) =>
    call(users.sro, 'POST', `${impact}/initiativen/${id}/monate`, {
      month,
      kind: 'actual',
      inputs,
    });
  const account = async (): Promise<ValueAccount> =>
    valueAccountSchema.parse((await call(users.sro, 'GET', `/suppliers/${rel}/wert`)).body);
  const of = (value: ValueAccount, id: string, month: string) =>
    value.bookings.find((entry) => entry.initiativeId === id && entry.month === month);

  beforeAll(async () => {
    testApp = await startTestApp();
    db = testApp.adminDb;
    await db.insert(schema.organization).values([
      { id: orgs.oem, name: `WK01-OEM ${run}` },
      { id: orgs.supplier, name: `WK01-Lieferant ${run}` },
    ]);
    await db
      .insert(schema.organizationFeature)
      .values({ organizationId: orgs.oem, feature: 'buyer' });
    const person = (
      id: string,
      name: string,
      organizationId: string,
      orgRole: 'admin' | 'member' | 'viewer',
      isControlling = false,
    ) => ({
      id,
      name,
      email: `${id}@example.com`,
      organizationId,
      orgRole,
      isControlling,
      rolesImportedAt: new Date(),
    });
    await db
      .insert(schema.appUser)
      .values([
        person(users.sro, 'Sara Ost', orgs.oem, 'member'),
        person(users.controller, 'Carla Controlling', orgs.oem, 'viewer', true),
        person(users.kam, 'Kim Kaiser', orgs.supplier, 'admin'),
      ]);
    await insertRelationships(db, [{ id: rel, buyer: orgs.oem, supplier: orgs.supplier }]);
    await db
      .insert(schema.relationshipMember)
      .values({ relationshipId: rel, orgId: orgs.oem, userId: users.sro, teamRole: 'sro' });
    await call(users.sro, 'POST', `/suppliers/${rel}/jbp`, {
      startsAt: '2099-01-15T09:00:00Z',
      location: null,
      locale: 'de',
    });
    // Baseline 12,34 € je Stück (Demo: Preis Leiterplatten)
    price = await prepare('Preis Leiterplatten', 'price', 'ebit', { price_old: '1234' });
  });

  afterAll(async () => {
    await db.execute(sql`delete from value_period_close where org_id = ${orgs.oem}`);
    await db.execute(sql`delete from jbp where relationship_id = ${rel}`);
    await db.execute(sql`delete from meeting where relationship_id = ${rel}`);
    await db.execute(sql`delete from pnl_line where org_id = ${orgs.oem}`);
    await deleteRelationships(db, Object.values(orgs));
    await db.execute(sql`delete from app_user where organization_id in ${Object.values(orgs)}`);
    await db.execute(sql`delete from organization_feature where organization_id = ${orgs.oem}`);
    await db.execute(sql`delete from organization where id in ${Object.values(orgs)}`);
    await testApp.close();
  });

  it('gebucht je Monat aus Regel, Baseline und Ist-Werten; gleiche Eingaben, derselbe Betrag (T4-14)', async () => {
    for (const [month, quantity] of [
      ['2099-01', '100'],
      ['2099-02', '200'],
      ['2099-03', '300'],
    ] as const) {
      expect((await actual(price, month, { price_new: '1200', quantity })).status).toBe(201);
    }
    const first = await account();
    // (12,34 € − 12,00 €) × Menge
    expect(
      first.bookings.map((entry) => [entry.month, entry.valueCents, entry.state, entry.valueType]),
    ).toEqual([
      ['2099-01-01', 3400, 'gebucht', 'ebit'],
      ['2099-02-01', 6800, 'gebucht', 'ebit'],
      ['2099-03-01', 10_200, 'gebucht', 'ebit'],
    ]);
    expect(first.bookings[0]?.rule).toEqual({
      lever: 'price',
      templateVersion: 1,
      baselineVersion: 1,
    });
    expect(first.bookings[0]?.inputs).toMatchObject({ price_new: '1200', quantity: '100' });
    // Dieselben Eingaben noch einmal: dieselbe Buchung, auf den Cent
    await actual(price, '2099-01', { price_new: '1200', quantity: '100' });
    const again = await account();
    expect(of(again, price, '2099-01-01')).toEqual(of(first, price, '2099-01-01'));
    // T4-12: je Wertart eine Zeile, kein Feld über Wertarten
    expect(again.lines).toEqual([
      {
        valueType: 'ebit',
        currency: 'EUR',
        gebuchtCents: 20_400,
        inPruefungCents: 0,
        freigegebenCents: 0,
        gesichertCents: 0,
      },
    ]);
    // K4-b.2: Seitendaten des Wertkontos; „totals“ steht je Wertart, das Ziel gilt nur für EBIT
    expect(Object.keys(again)).toEqual([
      'relationshipId',
      'name',
      'fiscalYear',
      'today',
      'currency',
      'targetCents',
      'planApproved',
      'totals',
      'initiatives',
      'reviews',
      'potentials',
      'lines',
      'bookings',
      // K4-d.3a: Schätzung für den Lieferanten, Reibung und Wertfinder
      'supplierEstimate',
      'friction',
      'finder',
    ]);
    expect(again.totals.map((line) => line.valueType)).toEqual(['ebit', 'cost_avoidance', 'cash']);
  });

  it('E-K4-7: Mit dem Monatsabschluss steht die Buchung fest (in Prüfung); abschließen darf nur das Controlling', async () => {
    const request = { month: '2099-01-01' };
    expect((await call(users.sro, 'POST', '/wert/monatsabschluss', request)).status).toBe(403);
    expect(
      (await call(users.controller, 'POST', '/wert/monatsabschluss', { month: '2099-01-15' }))
        .status,
    ).toBe(400);
    const closed = valueMonthClosedSchema.parse(
      (await call(users.controller, 'POST', '/wert/monatsabschluss', request)).body,
    );
    expect(closed).toEqual({ month: '2099-01-01', moved: 1 });
    // Ein zweites Mal ändert nichts
    expect(
      valueMonthClosedSchema.parse(
        (await call(users.controller, 'POST', '/wert/monatsabschluss', request)).body,
      ).moved,
    ).toBe(0);
    // Neue Ist-Werte für den abgeschlossenen Monat ändern die Buchung nicht mehr
    await actual(price, '2099-01', { price_new: '1100', quantity: '100' });
    const after = await account();
    expect(of(after, price, '2099-01-01')).toMatchObject({
      state: 'in_pruefung',
      valueCents: 3400,
    });
    expect(of(after, price, '2099-01-01')?.closedAt).not.toBeNull();
    expect(of(after, price, '2099-02-01')?.state).toBe('gebucht');
  });

  it('T4-15: Eine neue Baseline ist eine neue Fassung der Regel; sie rechnet nur offene Monate neu', async () => {
    expect(
      (
        await call(users.sro, 'POST', `${impact}/initiativen/${price}/baseline`, {
          inputs: { price_old: '1300' },
          changeReason: 'Neuer Rahmenvertrag',
        })
      ).status,
    ).toBe(201);
    const after = await account();
    expect(of(after, price, '2099-01-01')).toMatchObject({
      valueCents: 3400,
      rule: { baselineVersion: 1 },
    });
    // (13,00 € − 12,00 €) × 200
    expect(of(after, price, '2099-02-01')).toMatchObject({
      valueCents: 20_000,
      state: 'gebucht',
      rule: { baselineVersion: 2 },
    });
    const rules = (
      await db.execute<{ version: number; change_reason: string | null }>(
        sql`select version, change_reason from value_rule where initiative_id = ${price} order by version`,
      )
    ).rows;
    expect(rules).toEqual([
      { version: 1, change_reason: null },
      { version: 2, change_reason: 'Neuer Rahmenvertrag' },
    ]);
  });

  it('K4-c.1: An das Controlling gegeben ist freigegeben; zurückgewiesen wieder in Prüfung (E-K4-13)', async () => {
    const [request] = await db
      .insert(schema.initiativeValidation)
      .values({
        relationshipId: rel,
        initiativeId: price,
        periodFrom: '2099-01-01',
        periodTo: '2099-01-01',
        requestedBy: users.sro,
        requestedByName: 'Sara Ost',
      })
      .returning({ id: schema.initiativeValidation.id });
    // Dieselben Werte noch einmal: rechnet neu, ohne eine Summe zu ändern
    await actual(price, '2099-02', { price_new: '1200', quantity: '200' });
    const released = await account();
    expect(of(released, price, '2099-01-01')).toMatchObject({
      state: 'freigegeben',
      valueCents: 3400,
    });
    expect(of(released, price, '2099-01-01')?.releasedAt).not.toBeNull();
    await db
      .update(schema.initiativeValidation)
      .set({
        status: 'rejected',
        decidedBy: users.controller,
        decidedByName: 'Carla Controlling',
        decidedAt: new Date('2099-04-03T10:00:00Z'),
        comment: 'Menge Juli fehlt',
      })
      .where(eq(schema.initiativeValidation.id, request?.id ?? ''));
    await actual(price, '2099-02', { price_new: '1200', quantity: '200' });
    const back = await account();
    expect(of(back, price, '2099-01-01')).toMatchObject({
      state: 'in_pruefung',
      valueCents: 3400,
      releasedAt: null,
    });
  });

  it('T4-13: Eine Freigabe des Controllings aus dem Bestand bestätigt; gesichert ist nur bestätigt', async () => {
    await db.insert(schema.initiativeValidation).values({
      relationshipId: rel,
      initiativeId: price,
      periodFrom: '2099-02-01',
      periodTo: '2099-02-01',
      status: 'approved',
      requestedBy: users.sro,
      requestedByName: 'Sara Ost',
      decidedBy: users.controller,
      decidedByName: 'Carla Controlling',
      decidedAt: new Date('2099-03-05T10:00:00Z'),
    });
    // Jede Neuberechnung bucht mit
    await actual(price, '2099-03', { price_new: '1200', quantity: '300' });
    const after = await account();
    expect(of(after, price, '2099-02-01')).toMatchObject({
      state: 'bestaetigt',
      valueCents: 20_000,
    });
    expect(of(after, price, '2099-02-01')?.confirmedAt).toBe('2099-03-05T10:00:00.000Z');
    expect(after.lines).toEqual([
      {
        valueType: 'ebit',
        currency: 'EUR',
        gebuchtCents: 30_000,
        inPruefungCents: 3400,
        freigegebenCents: 0,
        gesichertCents: 20_000,
      },
    ]);
  });

  it('strategische Wirkung wird nie gebucht (E-K0-11); Kostenvermeidung steht in eigener Zeile', async () => {
    const risk = await prepare('Zweitquelle', 'risk', 'strategic', { probability: '0.15' });
    await actual(risk, '2099-03', { avoided_damage: '3333333' });
    const avoided = await prepare('Angebot', 'cost_avoidance', 'cost_avoidance', {
      price_requested: '5000',
    });
    await actual(avoided, '2099-03', { price_agreed: '4800', quantity: '10' });
    const after = await account();
    expect(after.bookings.some((entry) => entry.initiativeId === risk)).toBe(false);
    expect(after.lines.map((line) => [line.valueType, line.gebuchtCents])).toEqual([
      ['ebit', 30_000],
      ['cost_avoidance', 2000],
    ]);
  });

  it('der Lieferant sieht das Konto nicht', async () => {
    expect((await call(users.kam, 'GET', `/suppliers/${rel}/wert`)).status).toBe(403);
  });
});
