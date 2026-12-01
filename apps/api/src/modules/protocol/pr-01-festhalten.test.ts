import {
  type Database,
  hollmann,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import { liveCaptureSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// PR-01 Im Termin (K3-e.1, T3-10) gegen den JBP Rheintal im Demo-Mandanten Hollmann: Festgehaltene
// Punkte tragen Zeit, Person, Agendapunkt und Seite; einen Knopf „Maßnahme“ gibt es nicht. Zusagen
// stehen als Entwurf mit Seite und Frist. Festhalten geht erst ab Beginn, nur beim Käufer.
describe('T3-10 Festhalten im Termin (Hollmann, JBP Rheintal)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const mia = supplierPeople.miaKuhn.id;
  const relationshipId =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const jbp = '4e0a0000-0000-7000-8000-000000000501';
  const path = `/suppliers/${relationshipId}/termine/${jbp}/punkte`;

  async function call(user: string, method: string, target: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${target}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: user })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  const view = async () => liveCaptureSchema.parse((await call(janLuka, 'GET', path)).body);
  const clock = (at: string) =>
    db.execute(sql`update organization set demo_now = ${at}::timestamptz
      where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    // Agenda freigeben, damit die Punkte im Termin stehen
    const briefing = `/suppliers/${relationshipId}/termine/${jbp}/briefing/freigabe`;
    const agenda = (await call(janLuka, 'GET', briefing)).body as { token: string };
    expect((await call(janLuka, 'POST', briefing, { token: agenda.token, skip: [] })).status).toBe(
      200,
    );
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('vor dem Termin: nichts festzuhalten', async () => {
    const before = await view();
    expect(before.started).toBe(false);
    expect(before.canCapture).toBe(false);
    const refused = await call(janLuka, 'POST', path, {
      kind: 'entscheidung',
      text: 'Zu früh',
      agendaItemId: null,
    });
    expect(refused).toMatchObject({ status: 409, body: { code: 'termin_noch_nicht' } });
  });

  it('im Termin: Agenda ohne Pause, Punkt 3 ist dran, Wer aus Termin, Ansprechpartnern und Team', async () => {
    await clock('2026-12-04T09:36:00Z');
    const live = await view();
    expect(live.started).toBe(true);
    expect(live.canCapture).toBe(true);
    expect(live.agenda.map((item) => item.position)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(live.agenda.some((item) => item.title === 'Pause')).toBe(false);
    const current = live.agenda.find((item) => item.id === live.currentAgendaItemId);
    expect(current).toMatchObject({ position: 3, title: 'Prognose, Preis und Lieferzeit' });
    expect(live.people.filter((person) => person.participant)).toHaveLength(7);
    expect(live.people).toContainEqual({ name: 'Nils Ott', side: 'supplier', participant: false });
    expect(live.transcript).toBe(true);
  });

  it('T3-10: Entscheidung und Zusage tragen Zeit, Person, Punkt und Seite', async () => {
    const live = await view();
    const point = live.currentAgendaItemId;
    const decided = liveCaptureSchema.parse(
      (
        await call(janLuka, 'POST', path, {
          kind: 'entscheidung',
          text: 'Hollmann teilt ab Januar eine rollierende Prognose für 12 Monate.',
          agendaItemId: point,
          people: [{ name: 'Sara Ost', side: 'buyer' }],
          note: 'Sara will die Abweichung auf 15 % begrenzen.',
        })
      ).body,
    );
    expect(decided.points).toHaveLength(1);
    expect(decided.points[0]).toMatchObject({
      kind: 'entscheidung',
      people: [{ name: 'Sara Ost', side: 'buyer' }],
      side: 'both',
      agendaPosition: 3,
      origin: 'human',
      accepted: true,
      capturedAt: '2026-12-04T09:36:00.000Z',
      note: 'Sara will die Abweichung auf 15 % begrenzen.',
    });
    await clock('2026-12-04T09:41:00Z');
    const promised = liveCaptureSchema.parse(
      (
        await call(janLuka, 'POST', path, {
          kind: 'zusage',
          text: 'Rheintal prüft 1,5 % Preis und 6 Wochen Lieferzeit ab Q2 2027',
          agendaItemId: point,
          people: [{ name: 'Tom Weber', side: 'supplier' }],
          dueOn: '2026-12-12',
        })
      ).body,
    );
    expect(promised.points[1]).toMatchObject({
      kind: 'zusage',
      side: 'supplier',
      dueOn: '2026-12-12',
      capturedAt: '2026-12-04T09:41:00.000Z',
    });
    expect(promised.counts).toEqual({ zusage: 1, entscheidung: 1, frage: 0, aenderung: 0 });
    expect(promised.agenda.find((item) => item.id === point)?.points).toBe(2);
  });

  it('eine Zusage beider Seiten, eine offene Frage und eine Änderung an einer Zusage', async () => {
    const live = await view();
    const second = live.agenda.find((item) => item.position === 2)?.id ?? null;
    const both = liveCaptureSchema.parse(
      (
        await call(janLuka, 'POST', path, {
          kind: 'zusage',
          text: '8D-Prozess bei Reklamationen vereinheitlichen',
          agendaItemId: second,
          people: [
            { name: 'Ida Roth', side: 'buyer' },
            { name: 'Nils Ott', side: 'supplier' },
          ],
          dueOn: '2027-01-31',
        })
      ).body,
    );
    expect(both.points.at(-1)).toMatchObject({ side: 'both', agendaPosition: 2 });
    const asked = liveCaptureSchema.parse(
      (
        await call(janLuka, 'POST', path, {
          kind: 'frage',
          text: 'Gilt die kürzere Lieferzeit auch für Starrflex?',
          agendaItemId: live.currentAgendaItemId,
          people: [{ name: 'Tom Weber', side: 'supplier' }],
        })
      ).body,
    );
    expect(asked.points.at(-1)).toMatchObject({ kind: 'frage', side: 'supplier' });
    const target = live.openCommitments.find((entry) => entry.title === '8D-Bericht Charge 4711');
    expect(target).toBeDefined();
    const changed = liveCaptureSchema.parse(
      (
        await call(janLuka, 'POST', path, {
          kind: 'aenderung',
          text: '8D-Bericht liegt im Portal',
          agendaItemId: second,
          targetCommitmentId: target?.id,
          change: { status: 'kept' },
        })
      ).body,
    );
    expect(changed.points.at(-1)).toMatchObject({
      kind: 'aenderung',
      target: { id: target?.id, title: '8D-Bericht Charge 4711' },
      change: { status: 'kept' },
      side: null,
    });
    expect(changed.counts).toEqual({ zusage: 2, entscheidung: 1, frage: 1, aenderung: 1 });
  });

  it('kein Knopf „Maßnahme“, keine fremden Personen, keine Frist vor dem Termin', async () => {
    const action = await call(janLuka, 'POST', path, {
      kind: 'massnahme',
      text: 'Maßnahme',
      agendaItemId: null,
    });
    expect(action.status).toBe(400);
    const stranger = await call(janLuka, 'POST', path, {
      kind: 'zusage',
      text: 'Fremde Person',
      agendaItemId: null,
      people: [{ name: 'Erika Muster', side: 'supplier' }],
      dueOn: '2026-12-12',
    });
    expect(stranger).toMatchObject({ status: 422, body: { code: 'person_unbekannt' } });
    const early = await call(janLuka, 'POST', path, {
      kind: 'zusage',
      text: 'Zu früh fällig',
      agendaItemId: null,
      people: [{ name: 'Tom Weber', side: 'supplier' }],
      dueOn: '2026-11-30',
    });
    expect(early).toMatchObject({ status: 422, body: { code: 'frist_ausserhalb' } });
    const noDue = await call(janLuka, 'POST', path, {
      kind: 'zusage',
      text: 'Ohne Frist',
      agendaItemId: null,
      people: [{ name: 'Tom Weber', side: 'supplier' }],
    });
    expect(noDue.status).toBe(400);
  });

  it('ändern und zurücknehmen; der Lieferant sieht nichts davon', async () => {
    const live = await view();
    const question = live.points.find((point) => point.kind === 'frage');
    const edited = liveCaptureSchema.parse(
      (
        await call(janLuka, 'PATCH', `${path}/${question?.id}`, {
          internal: true,
          note: 'Erst intern klären',
        })
      ).body,
    );
    expect(edited.points.find((point) => point.id === question?.id)).toMatchObject({
      internal: true,
      note: 'Erst intern klären',
    });
    const removed = liveCaptureSchema.parse(
      (await call(janLuka, 'DELETE', `${path}/${question?.id}`)).body,
    );
    expect(removed.points.some((point) => point.id === question?.id)).toBe(false);
    // Lieferant: kein Pfad, keine Zeile
    expect((await call(mia, 'GET', path)).status).toBe(403);
    const seen = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from capture_item where meeting_id = ${jbp}`);
    expect(seen.rows[0]?.n).toBe(4);
  });
});
