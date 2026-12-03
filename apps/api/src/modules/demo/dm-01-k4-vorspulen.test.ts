import {
  type Database,
  hollmann,
  hollmannPcbPriceInitiative,
  hollmannPeople,
  hollmannSuppliers,
  sql,
} from '@reziproq/db';
import {
  demoMonthForwardSchema,
  valueAccountSchema,
  valueFolderSchema,
  valueResultsSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { ItemHandlers } from '../integrations/item-handlers.js';

// DM-01 Drehbuch K4 (K4-f.4, E-K4-35, T4-20) gegen Hollmann ab Mo 23.11.: Jan-Luka gibt die Mappe
// „Preis Leiterplatten“ Juli bis September frei (Schritt 2), dann „Monat vorspulen“ (Schritt 4): Uhr
// auf Mo 21.12., 07:30; Monatsabschluss Oktober und November aus dem ERP (Buchungen in Prüfung),
// das Controlling bestätigt Q3 über den Link an Nina Graf, zwei neue Eilabrufe (23 → 25). Danach
// 436 T€ gesichert (73 %, Schritt 5) und der Wertbericht November als Entwurf (Schritt 6, E-K4-31).
// Ohne Freigabe bleibt die Mappe offen und es bleiben 412 T€; nach dem 21.12. gibt es den Knopf nicht.
describe('DM-01 Drehbuch K4: Monat vorspulen (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const rheintal =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const forwardTimeout = 120_000;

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
  const q3Booking = async () =>
    (
      await db.execute<{ id: string }>(sql`select b.id from value_booking b
        join initiative i on i.id = b.initiative_id
        where i.relationship_id = ${rheintal} and i.title = 'Preis Leiterplatten'
          and b.month = '2026-07-01'`)
    ).rows[0]?.id ?? '';
  const releaseQ3 = async () => {
    const id = await q3Booking();
    const { token } = valueFolderSchema.parse((await call('GET', `/mappe/wert/${id}`)).body);
    expect((await call('POST', `/mappe/wert/${id}/freigeben`, { token })).status).toBe(200);
  };
  const forward = async () => {
    const response = await call('POST', '/demo/regie/monat-vorspulen');
    expect(response.status).toBe(200);
    return demoMonthForwardSchema.parse(response.body);
  };
  /**
   * Die Uhr der Demo kurz vor das Ende stellen: Abschluss, Bestätigung und Eilabrufe liegen dann
   * dahinter und geschehen sofort. Den vollen Durchlauf ab Mo 23.11. (vier Wochen mit allen Läufen,
   * rund eine Minute) prüft das Drehbuch K4 als E2E zweimal hintereinander (K4-f.5, T4-20).
   */
  const nearEnd = () =>
    db.execute(sql`update organization set demo_now = '2026-12-20T05:00:00Z' where is_demo`);
  const reset = async () =>
    expect((await call('POST', '/demo/regie/zuruecksetzen')).status).toBe(200);
  /** Der Stand nach dem Vorspulen, den T4-20 zweimal gleich verlangt */
  const snapshot = async () => {
    const results = valueResultsSchema.parse((await call('GET', '/wert?zeitraum=jahr')).body);
    const ebit = results.totals.find((entry) => entry.valueType === 'ebit');
    // Eilabrufe in 12 Monaten, wie das Wertkonto sie zählt (Reibung, KN-16)
    const account = valueAccountSchema.parse(
      (await call('GET', `/suppliers/${rheintal}/wert`)).body,
    );
    const pcb = (
      await db.execute<{ month: string; state: string; value_cents: string }>(sql`
        select to_char(b.month, 'YYYY-MM') as month, b.state, b.value_cents::text
        from value_booking b join initiative i on i.id = b.initiative_id
        where i.relationship_id = ${rheintal} and i.title = 'Preis Leiterplatten'
          and b.month >= '2026-10-01' order by b.month`)
    ).rows;
    const reports = (
      await db.execute<{ period: string; status: string }>(sql`
        select to_char(period, 'YYYY-MM') as period, status from value_report
        where org_id = (select buyer_org_id from relationship where id = ${rheintal})
        order by period`)
    ).rows;
    return {
      securedThousands: Math.round((ebit?.securedCents ?? 0) / 100_000),
      percent: Math.round(((ebit?.securedCents ?? 0) / (ebit?.targetCents ?? 1)) * 100),
      rushOrders: account.friction?.rushOrders ?? 0,
      pcb,
      reports,
    };
  };

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('Monatsabschluss aus dem ERP: nur ohne fehlerhafte Zeile, nie in gesperrte Monate', async () => {
    const handler = app.app.get(ItemHandlers).get('erp_month_close');
    const close = (data: Record<string, unknown>) =>
      handler?.(
        {
          orgId: hollmann.org.id,
          connectionId: 'test',
          connectorKey: 'test',
          scope: 'org',
          userId: null,
          settings: {},
          actor: null,
        },
        {
          externalId: crypto.randomUUID(),
          kind: 'erp_month_close',
          relationshipId: null,
          text: '',
          data,
        },
      );
    expect(await close({ month: '2026-13' })).toMatchObject({ status: 'rejected' });
    expect(
      await close({
        month: '2026-11',
        lines: [{ initiativeId: crypto.randomUUID(), inputs: { price_new: '1', quantity: '1' } }],
      }),
    ).toMatchObject({ status: 'rejected', reason: 'initiative_unbekannt' });
    expect(
      await close({
        month: '2026-11',
        lines: [{ initiativeId: hollmannPcbPriceInitiative, inputs: { price_new: '1203' } }],
      }),
    ).toMatchObject({ status: 'rejected', reason: 'eingaben_ungueltig' });
    // Januar bis Juni hat das Controlling bestätigt: gesperrt (PNL-06)
    expect(
      await close({
        month: '2026-03',
        lines: [
          { initiativeId: hollmannPcbPriceInitiative, inputs: { price_new: '1', quantity: '1' } },
        ],
      }),
    ).toMatchObject({ status: 'rejected', reason: 'monat_gesperrt' });
    // Abgelehnt heißt: nichts abgeschlossen
    const [closed] = (
      await db.execute<{ count: number }>(sql`select count(*)::int as count from value_period_close
        where org_id = ${hollmann.org.id} and month >= '2026-10-01'`)
    ).rows;
    expect(closed?.count).toBe(0);
  });

  it(
    'Schritt 2 und 4: freigeben, vorspulen; 436 T€ (73 %), 25 Eilabrufe, Oktober und November in Prüfung, Entwurf November',
    async () => {
      expect((await snapshot()).securedThousands).toBe(412);
      await releaseQ3();
      await nearEnd();
      const result = await forward();
      expect(result.demoNow).toBe('2026-12-21T06:30:00.000Z');
      expect(result.monthForward).toEqual({
        closedMonths: ['2026-10', '2026-11'],
        rushOrders: 2,
        controlling: 'bestaetigt',
      });
      // Der Wertbericht entsteht ab dem ersten Montag (07.12.), hier mit dem Lauf am 21.12.
      expect(await snapshot()).toEqual({
        securedThousands: 436,
        percent: 73,
        rushOrders: 25,
        // (12,34 − 12,03 €) × 25.000 und × 24.000, aus dem Monatsabschluss des ERP in Prüfung
        pcb: [
          { month: '2026-10', state: 'in_pruefung', value_cents: '775000' },
          { month: '2026-11', state: 'in_pruefung', value_cents: '744000' },
        ],
        reports: [
          { period: '2026-09', status: 'gesendet' },
          { period: '2026-10', status: 'entwurf' },
          { period: '2026-11', status: 'entwurf' },
        ],
      });
      // Das Controlling hat über den Link bestätigt: Nina Graf, Link genutzt, nicht realisiert
      const [link] = (
        await db.execute<{ result: string; decided_by_name: string; status: string }>(sql`
          select l.result, v.decided_by_name, v.status from confirm_link l
          join initiative_validation v on v.id = l.object_ids[1]
          where l.purpose = 'value_confirmation' and l.used_at is not null`)
      ).rows;
      expect(link).toEqual({
        result: 'confirmed',
        decided_by_name: 'Nina Graf',
        status: 'approved',
      });
      // Monatswerte November aus dem ERP, als jüngste Eingabe
      const [november] = (
        await db.execute<{ source: string; quantity: string }>(sql`
          select m.source, m.inputs ->> 'quantity' as quantity from initiative_input_month m
          join initiative i on i.id = m.initiative_id
          where i.relationship_id = ${rheintal} and i.title = 'Preis Leiterplatten'
            and m.month = '2026-11-01' and m.kind = 'actual'
          order by m.entered_at desc limit 1`)
      ).rows;
      expect(november).toEqual({ source: 'erp', quantity: '24000' });
      // Nach dem 21.12. gibt es den Knopf nicht mehr
      const again = await call('POST', '/demo/regie/monat-vorspulen');
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ code: 'schon_vorgespult' });
    },
    forwardTimeout,
  );

  it(
    'ohne Freigabe in Schritt 2 bestätigt das Controlling nichts: 412 T€, die Mappe bleibt offen',
    async () => {
      await reset();
      await nearEnd();
      const result = await forward();
      expect(result.demoNow).toBe('2026-12-21T06:30:00.000Z');
      expect(result.monthForward).toEqual({
        closedMonths: ['2026-10', '2026-11'],
        rushOrders: 2,
        controlling: 'nicht_freigegeben',
      });
      expect((await snapshot()).securedThousands).toBe(412);
    },
    forwardTimeout,
  );
});
