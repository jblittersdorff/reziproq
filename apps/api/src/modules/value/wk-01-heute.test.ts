import { type Database, hollmann, hollmannPeople, hollmannSuppliers, sql } from '@reziproq/db';
import {
  confirmLinkViewSchema,
  demoLinkSchema,
  demoRegieSchema,
  dueListSchema,
  todayPageSchema,
  valueFolderSchema,
  valueResultsSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// WK-01 (K4-c.5, E-K4-13, E-K4-15 bis E-K4-17) gegen Hollmann am Mo 23.11.: „Wirkung „Preis
// Leiterplatten“ freigeben“ steht bei Jan-Luka (SRO Rheintal) in Heute, heute fällig (Abschluss
// Fr 20.11. + 3 Tage), und führt in die Mappe. Nach „Zurückstellen“ bekommt Sara Ost (verantwortlich)
// den Grund, Jan-Luka hat eine Woche Ruhe. Nach „An das Controlling geben“ hat Nina Graf (Controlling
// mit Konto) „Wirkung bestätigen“; die Mappe öffnet auch über die Anfrage, die Regie öffnet ihren Link
// (E-K4-12). „Etwas stimmt nicht“ geht
// als Grund an Sara Ost, die Freigabe steht wieder bei Jan-Luka, die Mail führt in die Mappe.
describe('WK-01 Wirkung freigeben und bestätigen in Heute (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let booking = '';
  const janLuka = hollmannPeople.janLuka.id;
  const sara = hollmannPeople.saraOst.id;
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
  const due = async (user: string) =>
    dueListSchema
      .parse((await call(user, 'GET', '/start/due')).body)
      .items.filter((item) => item.detail === 'Preis Leiterplatten');
  const folder = async (user: string, id = booking) =>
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
    booking = row?.id ?? '';
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app?.close();
  });

  it('Jan-Luka: „Wirkung freigeben“ heute fällig, in Heute unter den drei sichtbaren, führt in die Mappe', async () => {
    expect(await due(janLuka)).toEqual([
      {
        id: booking,
        kind: 'value_release',
        supplier: 'Rheintal Elektronik',
        detail: 'Preis Leiterplatten',
        dueDate: '2026-11-23',
        href: `/mappe/wert/${booking}`,
        relationshipId: rheintal,
      },
    ]);
    // Sara Ost ist Admin, aber Rheintal hat einen SRO; Nina Graf hat noch nichts zu bestätigen
    expect(await due(sara)).toEqual([]);
    expect(await due(nina)).toEqual([]);
    const page = todayPageSchema.parse((await call(janLuka, 'GET', '/heute')).body);
    const visible = [page.next, ...page.more];
    const topic = visible.find((entry) => entry?.item?.kind === 'value_release');
    expect(topic).toMatchObject({
      art: 'freigabe',
      kind: 'approval',
      href: `/mappe/wert/${booking}`,
      counterpart: 'Rheintal Elektronik',
      sentence: 'Heute fällig.',
    });
  });

  it('Morgen erinnern aus Ergebnisse: nur wer freigibt; danach steht es nicht unter den sichtbaren', async () => {
    const results = valueResultsSchema.parse((await call(janLuka, 'GET', '/wert')).body);
    expect(results.next).toMatchObject({ bookingId: booking, remind: true });
    expect(valueResultsSchema.parse((await call(sara, 'GET', '/wert')).body).next?.remind).toBe(
      false,
    );
    expect((await call(sara, 'POST', `/heute/frist/value_release/${booking}/morgen`)).status).toBe(
      404,
    );
    expect((await call(janLuka, 'POST', `/heute/frist/unbekannt/${booking}/morgen`)).status).toBe(
      404,
    );
    const snoozed = await call(janLuka, 'POST', `/heute/frist/value_release/${booking}/morgen`);
    expect(snoozed).toMatchObject({ status: 200, body: { snoozedUntil: expect.any(String) } });
    const page = todayPageSchema.parse((await call(janLuka, 'GET', '/heute')).body);
    expect([page.next, ...page.more].some((topic) => topic?.item?.kind === 'value_release')).toBe(
      false,
    );
  });

  it('Zurückstellen: der Grund geht an Sara Ost, Jan-Luka hat eine Woche Ruhe', async () => {
    expect(
      (
        await call(janLuka, 'POST', `/mappe/wert/${booking}/zurueckstellen`, {
          reason: 'Erst die Menge September mit dem Wareneingang abgleichen',
        })
      ).status,
    ).toBe(200);
    expect(await due(janLuka)).toEqual([]);
    const [reason] = await due(sara);
    expect(reason).toMatchObject({
      kind: 'value_deferred',
      person: 'Jan-Luka von Blittersdorff',
      note: 'Erst die Menge September mit dem Wareneingang abgleichen',
      href: `/mappe/wert/${booking}`,
      dueDate: '2026-11-26',
    });
    const page = todayPageSchema.parse((await call(sara, 'GET', '/heute')).body);
    const all = [page.next, ...page.more];
    const topic = all.find((entry) => entry?.item?.kind === 'value_deferred');
    // Sichtbar oder nicht: der Satz nennt Person und Grund
    if (topic) {
      expect(topic.sentence).toBe(
        'Jan-Luka von Blittersdorff: „Erst die Menge September mit dem Wareneingang abgleichen“.',
      );
      expect(topic.art).toBe('wert');
    }
  });

  it('An das Controlling geben: Nina Graf hat „Wirkung bestätigen“, die Mappe öffnet über die Anfrage', async () => {
    const before = await folder(janLuka);
    expect(
      (await call(janLuka, 'POST', `/mappe/wert/${booking}/freigeben`, { token: before.token }))
        .status,
    ).toBe(200);
    expect(await due(janLuka)).toEqual([]);
    expect(await due(sara)).toEqual([]);
    const [request] = await due(nina);
    expect(request).toMatchObject({ kind: 'validation', supplier: 'Rheintal Elektronik' });
    expect(request?.href).toMatch(/^\/mappe\/wert\/[0-9a-f-]{36}$/);
    const validationId = request?.href.split('/').at(-1) ?? '';
    // Über die Anfrage öffnet dieselbe Mappe, mit der Buchung des ersten Monats als ID
    expect(await folder(nina, validationId)).toMatchObject({
      id: booking,
      state: 'freigegeben',
      can: { confirm: true },
    });
    // E-K4-12: Die Regie kennt Nina Graf als Rolle und öffnet ihren Link im zweiten Fenster
    const regie = demoRegieSchema.parse((await call(janLuka, 'GET', '/demo/regie')).body);
    expect(regie.links).toContainEqual({
      person: 'hollmann-nina-graf',
      name: 'Nina Graf',
      count: 1,
      purpose: 'value_confirmation',
    });
    const opened = demoLinkSchema.parse(
      (await call(janLuka, 'POST', '/demo/regie/link', { person: 'hollmann-nina-graf' })).body,
    );
    expect(opened).toMatchObject({ name: 'Nina Graf', purpose: 'value_confirmation' });
    const view = confirmLinkViewSchema.parse(
      await (await fetch(`${app.baseUrl}/api/bestaetigen/${opened.href.slice(3)}`)).json(),
    );
    expect(view).toMatchObject({ purpose: 'value_confirmation', stage: 'code', name: 'Nina Graf' });
  });

  it('Etwas stimmt nicht: Grund an Sara Ost, Freigabe wieder bei Jan-Luka, Mail in die Mappe', async () => {
    const [request] = await due(nina);
    const validationId = request?.href.split('/').at(-1) ?? '';
    expect(
      (
        await call(nina, 'POST', `/mappe/wert/${validationId}/bestaetigen`, {
          result: 'declined',
          reason: 'Nachweis für September fehlt',
        })
      ).status,
    ).toBe(200);
    expect(await due(nina)).toEqual([]);
    expect(await due(janLuka)).toMatchObject([
      { kind: 'value_release', dueDate: '2026-11-23', href: `/mappe/wert/${booking}` },
    ]);
    expect(await due(sara)).toMatchObject([
      {
        kind: 'value_rejected',
        person: 'Nina Graf',
        note: 'Nachweis für September fehlt',
        href: `/mappe/wert/${booking}`,
      },
    ]);
    const [mail] = (
      await db.execute<{ link: string }>(sql`select email_link as link from outbox_event
        where org_id = ${hollmann.org.id} and email_template = 'escalation'
          and email_title = 'Wirkung zurückgewiesen: Preis Leiterplatten'
        order by occurred_at desc limit 1`)
    ).rows;
    expect(mail?.link).toBe(`/mappe/wert/${validationId}`);
  });
});
