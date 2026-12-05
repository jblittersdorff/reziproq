import { type Database, hollmannPeople, sql, supplierPeople, withTenant } from '@reziproq/db';
import { roundedThousands, type StrategyView, strategyViewSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// ST-01 (K6-a): Strategie Leiterplatten 2027 im Demo-Mandanten. Version 3 im Entwurf mit zwei
// vorgeschlagenen Hebeln; das Team übernimmt, Lead oder Commodity Manager bestätigen Teil für Teil
// (E-K0-28, E-K6-8). Lieferanten erreichen nichts davon (T6-ST2); jede Aussage hat eine Quelle (T6-19).

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const base = `/warengruppen/${leiterplatten}/strategie`;

describe('ST-01 Strategie in vier Teilen', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const jonasFeld = hollmannPeople.jonasFeld.id;
  const kimKaiser = supplierPeople.kimKaiser;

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
  const view = async (subject: string, query = '') => {
    const response = await call(subject, 'GET', `${base}/teile${query}`);
    expect(response.status).toBe(200);
    return strategyViewSchema.parse(response.body);
  };
  const part = (data: StrategyView, number: number) => {
    const found = data.parts.find((entry) => entry.part === number);
    if (!found) throw new Error(`Teil ${number} fehlt`);
    return found;
  };

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('zeigt Version 3 im Entwurf: Teile 1 und 2 bestätigt, Teil 3 mit zwei Hebeln jetzt dran', async () => {
    const data = await view(janLuka);
    expect(data.version).toMatchObject({
      year: 2027,
      version: 3,
      status: 'entwurf',
      previous: { version: 2 },
      releasePlannedOn: '2026-12-09',
      partsDueOn: '2026-12-04',
    });
    expect(data.parts.map((entry) => entry.state)).toEqual([
      'bestaetigt',
      'bestaetigt',
      'jetzt',
      'entwurf',
    ]);
    const proposed = part(data, 3).items.filter((item) => item.state === 'vorschlag');
    expect(proposed.map((item) => item.body.title)).toEqual([
      'Bedarfe bündeln',
      'Anforderungen auf Marktstandard',
    ]);
    // Seit Version 2 geändert: die beiden Hebel und der Ausstieg bei Donau Print
    const changed = data.parts.flatMap((entry) =>
      entry.items.filter((item) => item.changedSincePrevious).map((item) => item.body.title),
    );
    expect(changed).toEqual(
      expect.arrayContaining(['Bedarfe bündeln', 'Anforderungen auf Marktstandard', 'Donau Print']),
    );
    expect(data.questions.map((question) => [question.to.name, question.topic])).toEqual([
      ['Jonas Feld', '„Bedarfe bündeln“'],
      ['Sara Ost', 'den Vergabeplan'],
    ]);
    // Jan-Luka ist im Team (Einkauf): übernehmen ja, bestätigen nein
    expect(data.can).toEqual({ decide: true, confirm: false, continue: false });
    expect(data.guide.every((questions) => questions.length > 0)).toBe(true);
    // Version 2 gilt und bleibt lesbar
    const older = await view(janLuka, '?version=2');
    expect(older.version).toMatchObject({ version: 2, status: 'freigegeben', partsDueOn: null });
    expect(older.can).toEqual({ decide: false, confirm: false, continue: false });
  });

  it('T6-19: Jede Aussage hat mindestens eine Quelle', async () => {
    const [partRow] = (
      await db.execute<{ id: string; org_id: string }>(sql`
        select p.id, p.org_id from strategy_part p join strategy_version v on v.id = p.version_id
        where v.material_group_id = ${leiterplatten} and v.version = 3 and p.part = 3`)
    ).rows;
    await expect(
      db.execute(sql`
        insert into strategy_item (org_id, part_id, kind, body, origin, sources, state)
        values (${partRow?.org_id}, ${partRow?.id}, 'swot', '{"title":"Ohne Quelle"}', 'human',
          '[]', 'gewaehlt')`),
    ).rejects.toThrow();
  });

  it('T6-ST2: Rheintal erreicht weder die Strategie noch eine Zeile der Tabellen', async () => {
    const response = await call(kimKaiser.id, 'GET', `${base}/teile`);
    expect([403, 404]).toContain(response.status);
    const rows = await withTenant(
      db,
      { userId: kimKaiser.id, organizationId: kimKaiser.orgId },
      (tx) =>
        tx.execute<{ n: number }>(sql`
          select (select count(*) from strategy_version) + (select count(*) from strategy_part)
            + (select count(*) from strategy_item) + (select count(*) from team_question)
            + (select count(*) from strategy_signoff) as n`),
    );
    expect(Number(rows.rows[0]?.n)).toBe(0);
  });

  it('Übernehmen nimmt die Initiativen des Hebels mit; Bestätigen nur durch Lead oder Commodity Manager, Teil für Teil', async () => {
    const before = await view(janLuka);
    // Teil 4 vor Teil 3 geht nicht, Jan-Luka darf gar nicht bestätigen
    expect(
      (await call(jonasFeld, 'POST', `${base}/teile/${part(before, 4).id}/bestaetigen`)).status,
    ).toBe(409);
    expect(
      (await call(janLuka, 'POST', `${base}/teile/${part(before, 3).id}/bestaetigen`)).status,
    ).toBe(403);
    // Mit offenen Vorschlägen lässt sich Teil 3 nicht bestätigen
    expect(
      (await call(jonasFeld, 'POST', `${base}/teile/${part(before, 3).id}/bestaetigen`)).status,
    ).toBe(409);

    let latest = before;
    for (const item of part(before, 3).items.filter((entry) => entry.state === 'vorschlag')) {
      const response = await call(janLuka, 'POST', `${base}/aussagen/${item.id}/entscheiden`, {
        decision: 'uebernehmen',
      });
      expect(response.status).toBe(200);
      latest = strategyViewSchema.parse(response.body);
    }
    expect(part(latest, 3).items.some((item) => item.state === 'vorschlag')).toBe(false);
    // Die Initiativen zu beiden Hebeln sind mit übernommen; Teil 4 hat keine offenen Vorschläge
    expect(
      part(latest, 4)
        .items.filter((item) =>
          ['Rahmenvertrag Mehrlagen', 'Starrflex auf Marktstandard'].includes(item.body.title),
        )
        .map((item) => item.state),
    ).toEqual(['gewaehlt', 'gewaehlt']);
    // Schon entschieden: kein zweites Mal
    const lever = part(latest, 3).items.find((item) => item.body.title === 'Bedarfe bündeln');
    expect(
      (
        await call(janLuka, 'POST', `${base}/aussagen/${lever?.id}/entscheiden`, {
          decision: 'verwerfen',
        })
      ).status,
    ).toBe(409);

    const asJonas = await view(jonasFeld);
    expect(asJonas.can).toEqual({ decide: true, confirm: true, continue: false });
    expect(part(asJonas, 3).confirmable).toBe(true);
    const confirmed = await call(
      jonasFeld,
      'POST',
      `${base}/teile/${part(asJonas, 3).id}/bestaetigen`,
    );
    expect(confirmed.status).toBe(200);
    const after = strategyViewSchema.parse(confirmed.body);
    expect(part(after, 3)).toMatchObject({ state: 'bestaetigt', confirmedBy: 'Jonas Feld' });
    expect(part(after, 3).items.every((item) => item.state === 'bestaetigt')).toBe(true);
    // Danach ist Teil 4 dran und lässt sich bestätigen
    expect(part(after, 4)).toMatchObject({ state: 'jetzt', confirmable: true });
  });

  it('T6-18: Der Wert zählt übernommene Initiativen mit Sicherheit hoch und mittel, je Wertart', async () => {
    // Nach der Übernahme beider Hebel (Test davor): ≈ 210 bis 310 T€ EBIT wie in der Vorlage K6-Freigabe
    const data = await view(janLuka);
    expect(data.value.totals.map((total) => total.valueType)).toEqual(['ebit']);
    const [ebit] = data.value.totals;
    expect([roundedThousands(ebit?.lowCents ?? 0), roundedThousands(ebit?.highCents ?? 0)]).toEqual(
      [210, 310],
    );
    expect(ebit?.initiatives).toBe(4);
    expect(data.value.lines.filter((line) => !line.counted).map((line) => line.title)).toEqual([
      'Starrflex auf Marktstandard',
    ]);
  });
});
