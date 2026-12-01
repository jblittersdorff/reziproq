import {
  type Database,
  hollmann,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import { valueFolderSchema, valueResultsSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// WK-01 (K4-c.2, Vorlage W-Pruefung) gegen den Demo-Mandanten Hollmann: Mappe „Wirkung freigeben“
// für Preis Leiterplatten Juli bis September. Rechenweg aus der Engine, Achtung und Nachweis;
// Zurückstellen hält in Prüfung (E-K4-13); An das Controlling geben mit Token, Link an Nina Graf
// (E-K4-12); Bestätigen mit Konto, R5 nur auf Angabe (E-K4-14, E-K4-15); danach 436 T€ gesichert.
describe('WK-01 Mappe „Wirkung freigeben“ (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let id = '';
  const janLuka = hollmannPeople.janLuka.id;
  const nina = hollmannPeople.ninaGraf.id;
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
  const folder = async (user = janLuka) =>
    valueFolderSchema.parse((await call(user, 'GET', `/mappe/wert/${id}`)).body);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const [row] = (
      await db.execute<{ id: string }>(sql`select b.id from value_booking b
        join initiative i on i.id = b.initiative_id
        where i.relationship_id = ${rheintal} and i.title = 'Preis Leiterplatten'
          and b.month = '2026-07-01'`)
    ).rows;
    id = row?.id ?? '';
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app?.close();
  });

  it('Rechenweg je Monat, gegen Plan, Regel mit Baseline, Nachweis, Achtung und So geht es weiter', async () => {
    const data = await folder();
    expect(data).toMatchObject({
      relationshipId: rheintal,
      relationshipName: 'Rheintal Elektronik',
      initiativeTitle: 'Preis Leiterplatten',
      valueType: 'ebit',
      lever: 'price',
      pnlLine: 'Materialaufwand',
      state: 'in_pruefung',
      cents: 23_990_00,
      planCents: 22_300_00,
      planDeviationPct: 8,
      rule: { templateVersion: 1, baselineVersion: 1, baseline: { price_old: '1234' } },
      evidence: { text: 'Neuer Rahmenvertrag seit Januar 2026', byName: 'Sara Ost' },
      owner: 'Sara Ost',
      controlling: 'Nina Graf',
      securedNowCents: 412_000_00,
      securedAfterCents: 435_990_00,
      can: { release: true, defer: true, confirm: false },
    });
    expect(
      data.months.map((month) => [
        month.month,
        month.cents,
        month.planCents,
        month.inputs.price_new,
        month.inputs.quantity,
      ]),
    ).toEqual([
      ['2026-07-01', 8_190_00, 7_000_00, '1195', '21000'],
      ['2026-08-01', 8_050_00, 7_400_00, '1199', '23000'],
      ['2026-09-01', 7_750_00, 7_900_00, '1203', '25000'],
    ]);
    expect(data.attention).toEqual([
      { kind: 'saving_drops', fromCents: 39, toCents: 31, since: '2026-07-01' },
      { kind: 'below_plan', month: '2026-09-01' },
    ]);
    expect(data.rule.frozenAt?.slice(0, 10)).toBe('2026-01-10');
    expect(data.evidence?.at.slice(0, 10)).toBe('2026-02-01');
    expect(data.computedAt?.slice(0, 10)).toBe('2026-10-02');
  });

  it('der Lieferant sieht die Mappe nicht', async () => {
    expect((await call(supplierPeople.miaKuhn.id, 'GET', `/mappe/wert/${id}`)).status).toBe(403);
  });

  it('B · Zurückstellen mit Grund: die Monate bleiben in Prüfung (E-K4-13)', async () => {
    const after = valueFolderSchema.parse(
      (
        await call(janLuka, 'POST', `/mappe/wert/${id}/zurueckstellen`, {
          reason: 'Menge September mit Sara klären',
        })
      ).body,
    );
    expect(after.state).toBe('in_pruefung');
    expect(after.deferrals).toMatchObject([
      { reason: 'Menge September mit Sara klären', byName: 'Jan-Luka von Blittersdorff' },
    ]);
    expect(after.can.release).toBe(true);
  });

  it('A · An das Controlling geben: nur mit Token dieses Stands; freigegeben, Link an Nina Graf', async () => {
    const before = await folder();
    expect(
      (await call(janLuka, 'POST', `/mappe/wert/${id}/freigeben`, { token: 'veraltet' })).status,
    ).toBe(409);
    expect(
      (await call(nina, 'POST', `/mappe/wert/${id}/freigeben`, { token: before.token })).status,
    ).toBe(403);
    const after = valueFolderSchema.parse(
      (await call(janLuka, 'POST', `/mappe/wert/${id}/freigeben`, { token: before.token })).body,
    );
    expect(after).toMatchObject({
      state: 'freigegeben',
      release: { byName: 'Jan-Luka von Blittersdorff' },
      can: { release: false, defer: false, confirm: false },
    });
    const mails = (
      await db.execute<{ recipient: string; link: string; title: string }>(sql`
        select email_recipient as recipient, email_link as link, email_title as title
        from outbox_event where org_id = ${hollmann.org.id}
          and email_template = 'value_confirmation'`)
    ).rows;
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({
      recipient: 'nina-graf@hollmann.example',
    });
    expect(mails[0]?.title).toMatch(
      /^Wirkung „Preis Leiterplatten“ Juli bis September: 23\.990\s€$/,
    );
    expect(mails[0]?.link).toMatch(/^\/b\/[A-Za-z0-9_-]{43}$/);
    // Nina Graf ist die Empfängerin: keine zweite Mail an sie als Person mit Zusatzrolle
    const approvals = (
      await db.execute<{ recipient: string }>(sql`select email_recipient as recipient
        from outbox_event where org_id = ${hollmann.org.id} and email_template = 'approval'
          and email_link = ${`/mappe/wert/${id}`}`)
    ).rows;
    expect(approvals).toEqual([]);
  });

  it('Bestätigen mit Konto (E-K4-15): nur Controlling; R5 nur auf Angabe (E-K4-14); danach 436 T€', async () => {
    expect((await folder(nina)).can.confirm).toBe(true);
    expect(
      (
        await call(janLuka, 'POST', `/mappe/wert/${id}/bestaetigen`, {
          result: 'confirmed',
          realized: false,
        })
      ).status,
    ).toBe(403);
    const after = valueFolderSchema.parse(
      (
        await call(nina, 'POST', `/mappe/wert/${id}/bestaetigen`, {
          result: 'confirmed',
          realized: false,
        })
      ).body,
    );
    expect(after).toMatchObject({
      state: 'bestaetigt',
      confirmation: { byName: 'Nina Graf', realized: false },
      securedNowCents: 435_990_00,
    });
    const [level] = (
      await db.execute<{ level: number }>(sql`select s.to_level as level from maturity_step s
        join initiative i on i.id = s.initiative_id
        where i.relationship_id = ${rheintal} and i.title = 'Preis Leiterplatten'
        order by s.decided_at desc, s.to_level desc limit 1`)
    ).rows;
    expect(level?.level).toBe(4);
    const results = valueResultsSchema.parse(
      (await call(janLuka, 'GET', '/wert?zeitraum=jahr')).body,
    );
    expect(Math.round((results.totals[0]?.securedCents ?? 0) / 100_000)).toBe(436);
    expect(results.next).toBeNull();
  });
});
