import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import {
  callPointsSchema,
  confirmLinkViewSchema,
  demoLinkSchema,
  demoRegieSchema,
  doneListSchema,
  mailApprovalTokensSchema,
  mailCommitmentsViewSchema,
  nextActionSchema,
  todayAllSchema,
  todayPageSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// DM-01, Drehbuch K2 „Mail rein, Zusage raus“ (K2-d.7a): „Ruf Nils Ott an“ nach E-K2-16 und T2-09.
// Der 8D-Bericht von Rheintal ist seit dem 05.11. überfällig, Reziproq hat Nils Ott zweimal im Namen
// von Jan-Luka erinnert, ohne neuen Termin: Heute schlägt ein Gespräch vor. Die Mail von Kim Kaiser
// nennt „bis Freitag“; nach der Freigabe ist der Vorschlag weg und steht in Erledigt mit dem neuen
// Termin. Die Bestätigung durch Kim Kaiser (Schritte 5 und 6) prüft K2-d.7d im E2E-Test.
const nextActionResponseSchema = z.object({ next: nextActionSchema.nullable() });

describe('DM-01 Drehbuch K2: Gespräch statt dritter Erinnerung (E-K2-16, T2-09)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let eightD: { id: string; relationship_id: string };
  const callTitle = 'Ruf Nils Ott an: 8D-Bericht Charge 4711';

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
  const janLuka = hollmannPeople.janLuka.id;
  const today = async (subject = janLuka) =>
    todayPageSchema.parse((await call(subject, 'GET', '/heute')).body);
  const visible = (page: Awaited<ReturnType<typeof today>>) =>
    [page.next, ...page.more].flatMap((topic) => (topic ? [topic.title] : []));
  /** Ansicht Alles: die offenen Fokus-Themen der Person in ihrer Reihenfolge */
  const open = async () =>
    todayAllSchema
      .parse((await call(janLuka, 'GET', '/heute/alles')).body)
      .forYou.filter((topic) => !topic.snoozed)
      .map((topic) => topic.title);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const [row] = (
      await db.execute<{ id: string; relationship_id: string }>(
        sql`select c.id, c.relationship_id from commitment c
              join relationship r on r.id = c.relationship_id
             where r.buyer_org_id = ${hollmann.org.id} and c.title = '8D-Bericht Charge 4711'
               and c.status = 'open'`,
      )
    ).rows;
    if (!row) throw new Error('8D-Bericht fehlt im Seed');
    eightD = row;
  }, hollmannTimeout);

  afterAll(async () => {
    await call(janLuka, 'POST', '/demo/regie/zuruecksetzen');
    await release?.();
    await app.close();
  });

  it('Schritt 1: „Ruf Nils Ott an“ ist Als Nächstes, mit Grund, Fakten und Weg zu den Gesprächspunkten', async () => {
    const page = await today();
    expect(page.next).toMatchObject({
      title: callTitle,
      art: 'gespraech',
      kind: 'conversation',
      counterpart: 'Rheintal Elektronik',
      dueDate: '2026-11-05',
      sentence: 'Seit 18 Tagen überfällig, 2 Erinnerungen ohne neuen Termin.',
      href: `/beziehungen/${eightD.relationship_id}/gespraech/${eightD.id}`,
    });
    expect(page.next?.facts.map((fact) => [fact.key, fact.value])).toEqual([
      ['overdue_days', 18],
      ['reminders', 2],
    ]);
  });

  it('Schritt 1 in der Akte (K2-d.7b): Als Nächstes zu Rheintal ist das Gespräch', async () => {
    const response = await call(
      janLuka,
      'GET',
      `/start/als-naechstes?beziehung=${eightD.relationship_id}`,
    );
    const next = nextActionResponseSchema.parse(response.body).next;
    expect(next?.item).toMatchObject({
      kind: 'call',
      person: 'Nils Ott',
      detail: '8D-Bericht Charge 4711',
      href: `/beziehungen/${eightD.relationship_id}/gespraech/${eightD.id}`,
    });
  });

  it('Blatt Gesprächspunkte (K2-d.7b): warum, mit wem und drei Punkte mit Quellen', async () => {
    const response = await call(
      janLuka,
      'GET',
      `/beziehungen/${eightD.relationship_id}/gespraech/${eightD.id}`,
    );
    expect(response.status).toBe(200);
    const sheet = callPointsSchema.parse(response.body);
    expect(sheet).toMatchObject({
      relationship: { name: 'Rheintal Elektronik' },
      commitment: { title: '8D-Bericht Charge 4711', dueOn: '2026-11-05' },
      person: {
        name: 'Nils Ott',
        function: 'Qualität',
        email: 'nils-ott@rheintal.example',
        direct: false,
      },
      open: true,
      reminders: ['2026-11-09', '2026-11-16'],
      why: {
        sentence:
          'Seit 05.11. überfällig, 2 Erinnerungen ohne neuen Termin. Mit Nils Ott (Qualität) habt ihr noch nie direkt gesprochen.',
      },
    });
    expect(sheet.points.map((point) => point.text)).toEqual([
      'Stand klären: „8D-Bericht Charge 4711“ war am 05.11. fällig. Reziproq hat am 09.11. und 16.11. erinnert, ohne neuen Termin.',
      'Einen neuen Termin vereinbaren, der hält, und fragen, was Rheintal Elektronik dafür von euch braucht.',
      'Gehaltene Zusagen 2026: ihr 90 %, Rheintal Elektronik 78 %. Bleibt „8D-Bericht Charge 4711“ aus, sinkt die Quote von Rheintal Elektronik.',
    ]);
    expect(sheet.points.every((point) => point.sources.length > 0)).toBe(true);
    // Unbekannte Zusage: nicht gefunden
    expect(
      (
        await call(
          janLuka,
          'GET',
          `/beziehungen/${eightD.relationship_id}/gespraech/4e0a0000-0000-7000-8000-00000000ffff`,
        )
      ).status,
    ).toBe(404);
  });

  it('E-K2-18: ohne offenen Link von Kim Kaiser gibt die Regie keinen Link', async () => {
    expect(
      await call(janLuka, 'POST', '/demo/regie/link', { person: 'rheintal-kim-kaiser' }),
    ).toMatchObject({ status: 404, body: { code: 'kein_link' } });
  });

  it('Das Gespräch gehört der Person, in deren Namen erinnert wurde', async () => {
    const other = await today(hollmannPeople.saraOst.id);
    expect(visible(other)).not.toContain(callTitle);
    const sheet = await call(
      hollmannPeople.saraOst.id,
      'GET',
      `/beziehungen/${eightD.relationship_id}/gespraech/${eightD.id}`,
    );
    expect(sheet.status).toBe(200);
    expect(callPointsSchema.parse(sheet.body)).toMatchObject({ open: false, points: [] });
  });

  it('Schritte 2 und 3: Mail von Kim Kaiser, Heute +1; die Mail steht vor dem Gespräch', async () => {
    const before = (await today()).openFocus;
    const signal = await call(janLuka, 'POST', '/demo/regie/signal', { key: 'mail_kim_kaiser' });
    expect(signal.body).toMatchObject({ status: 'applied', objectType: 'filed_mail' });
    const page = await today();
    expect(page.openFocus).toBe(before + 1);
    // E-K2-17: Seitenleiste „Im Hintergrund: Mail Rheintal Elektronik zugeordnet“
    expect(page.background).toMatchObject({
      state: 'done',
      action: 'mail_assign',
      counterpart: 'Rheintal Elektronik',
    });
    // Die Mail kann den neuen Termin bringen; das Gespräch wartet dahinter (E-K2-16)
    expect(page.next?.title).toBe('Zusagen aus der Mail von Kim Kaiser');
    const titles = await open();
    expect(titles.indexOf(callTitle)).toBeGreaterThan(
      titles.indexOf('Zusagen aus der Mail von Kim Kaiser'),
    );
  });

  it('Schritte 4 und 7 (T2-09): Freigabe mit Token; das Gespräch ist weg und steht mit neuem Termin in Erledigt', async () => {
    const before = await today();
    const draftId = before.next?.href?.match(/^\/mappe\/mail\/([0-9a-f-]{36})$/)?.[1];
    if (!draftId) throw new Error('kein Entwurf aus der Mail');
    const path = `/postfach/entwuerfe/${draftId}`;
    const tokens = mailApprovalTokensSchema.parse(
      (await call(janLuka, 'POST', `${path}/freigabe-token`)).body,
    );
    const approved = mailCommitmentsViewSchema.parse(
      (await call(janLuka, 'POST', `${path}/freigeben`, { tokens })).body,
    );
    expect(approved.status).toBe('accepted');

    // Gespräch und Mail sind erledigt; neu ist die Zusage der eigenen Seite aus der Mail
    const after = await today();
    const titles = await open();
    expect(titles).not.toContain(callTitle);
    expect(titles).not.toContain('Zusagen aus der Mail von Kim Kaiser');
    expect(titles).toContain('Zeichnung Rev. C');
    expect(after.openFocus).toBe(before.openFocus - 1);
    // Zuletzt erledigt ist jetzt der Anruf-Vorschlag
    expect(after.background).toMatchObject({
      state: 'done',
      action: 'call_resolved',
      person: 'Nils Ott',
    });
    const done = doneListSchema.parse((await call(janLuka, 'GET', '/erledigt')).body);
    expect(done.rows.find((row) => row.action === 'call_resolved')).toMatchObject({
      subject: '8D-Bericht Charge 4711',
      person: 'Nils Ott',
      newDueOn: '2026-11-27',
      counterpart: 'Rheintal Elektronik',
      href: `/beziehungen/${eightD.relationship_id}`,
    });
    // Akte (K2-d.7b): Als Nächstes ist nicht mehr das Gespräch; das Blatt nennt den neuen Termin
    const akteNext = nextActionResponseSchema.parse(
      (await call(janLuka, 'GET', `/start/als-naechstes?beziehung=${eightD.relationship_id}`)).body,
    ).next;
    expect(akteNext?.item.kind).not.toBe('call');
    const sheet = callPointsSchema.parse(
      (await call(janLuka, 'GET', `/beziehungen/${eightD.relationship_id}/gespraech/${eightD.id}`))
        .body,
    );
    expect(sheet).toMatchObject({
      open: false,
      points: [],
      why: {
        sentence:
          '„8D-Bericht Charge 4711“ hat einen neuen Termin: 27.11. Ein Gespräch ist nicht mehr nötig.',
      },
    });
    // Die alte Zusage ist ersetzt und zählt als verfehlt (ZQ-01, überfällig); die neue hat ihren Termin
    const rows = (
      await db.execute<{ status: string; due_on: string }>(
        sql`select status, due_on::text from commitment
             where id = ${eightD.id} or supersedes_id = ${eightD.id} order by created_at`,
      )
    ).rows;
    expect(rows).toEqual([
      { status: 'missed', due_on: '2026-11-05' },
      { status: 'open', due_on: '2026-11-27' },
    ]);
  });

  it('Schritt 5 (E-K2-18): die Regie öffnet Kims Link mit neuem Token; der Link aus der Mail gilt nicht mehr', async () => {
    const [mail] = (
      await db.execute<{ link: string }>(sql`
        select email_link as link from outbox_event
        where email_template = 'confirm_link' and org_id = ${hollmann.org.id}
          and email_recipient like 'kim%'
        order by id desc limit 1`)
    ).rows;
    const old = mail?.link.split('/b/')[1] ?? '';
    expect(old).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const view = async (token: string) => fetch(`${app.baseUrl}/api/bestaetigen/${token}`);
    expect((await view(old)).status).toBe(200);

    // K3-f.2 (E-K3-37): die Regie nennt den offenen Link von Kim Kaiser
    const regie = demoRegieSchema.parse((await call(janLuka, 'GET', '/demo/regie')).body);
    expect(regie.links).toContainEqual({
      person: 'rheintal-kim-kaiser',
      name: 'Kim Kaiser',
      count: 2,
      purpose: 'commitment',
    });
    const response = await call(janLuka, 'POST', '/demo/regie/link', {
      person: 'rheintal-kim-kaiser',
    });
    expect(response.status).toBe(200);
    // E-K2-13: Kim Kaiser bestätigt die Musterteile und die Zeichnung, um die sie gebeten hat
    const link = demoLinkSchema.parse(response.body);
    expect(link).toMatchObject({ name: 'Kim Kaiser', count: 2, purpose: 'commitment' });
    const fresh = await view(link.href.slice('/b/'.length));
    expect(fresh.status).toBe(200);
    expect(confirmLinkViewSchema.parse(await fresh.json())).toMatchObject({
      name: 'Kim Kaiser',
      supplier: 'Rheintal Elektronik',
      usedAt: null,
    });
    expect((await view(old)).status).toBe(404);
  });

  it('E-K2-17: eine Stunde später nennt „Im Hintergrund“ nichts mehr', async () => {
    expect((await call(janLuka, 'POST', '/demo/regie/zeit', { aktion: 'stunde' })).status).toBe(
      200,
    );
    // Die Regie stößt dabei Briefings an; ein laufender Lauf geht vor, Erledigtes steht nicht mehr da
    expect((await today()).background?.state ?? null).not.toBe('done');
  });

  it('Zurücksetzen: der Vorschlag ist wieder da', async () => {
    expect((await call(janLuka, 'POST', '/demo/regie/zuruecksetzen')).status).toBe(200);
    expect((await today()).next?.title).toBe(callTitle);
  });
});
