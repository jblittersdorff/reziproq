import {
  type Database,
  hollmann,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import {
  agendaReleaseSchema,
  confirmLinkViewSchema,
  confirmRegistrationSchema,
  confirmSessionHeader,
  confirmSessionSchema,
  meetingBriefSchema,
  meetingDetailSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { SoftPasskey } from '../../testing/soft-passkey.js';
import { startTestApp } from '../../testing/test-app.js';
import { relyingParty } from '../confirm-links/passkeys.js';

// BE-01 (K3-c.2, E-K3-2) gegen den Demo-Mandanten Hollmann: „Agenda freigeben“ für den JBP mit
// Rheintal. Ohne Token abgelehnt; mit Token ist die Agenda geteilt, 2 Anfragen gehen als Link an
// Rheintal (Tom Weber, Lea Brandt), 1 interne Aufgabe an Jonas Feld (T3-04). Im Dialog abgewählte
// Anfragen bleiben intern und offen.
describe('BE-01 Agenda freigeben (Hollmann, JBP Rheintal)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
  const relationshipId = rheintal?.relationshipId ?? '';
  const jbp = '4e0a0000-0000-7000-8000-000000000501';
  const base = `/suppliers/${relationshipId}/termine/${jbp}/briefing`;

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
  const contributions = () =>
    db.execute<{ side: string; status: string; visibility: string; task_id: string | null }>(
      sql`select c.side, c.status, c.visibility, c.task_id from contribution c
          join meeting_agenda_item a on a.id = c.agenda_item_id
          where c.meeting_id = ${jbp} order by a.position, c.side`,
    );

  const linkFor: { tom?: string; lea?: string } = {};
  const origin = relyingParty().origin;

  /** Der Link steht nur in der Mail an die Person (Ausgangspost, Vorlage contribution_link) */
  async function tokenFor(email: string) {
    const [row] = (
      await db.execute<{ link: string }>(sql`
        select email_link as link from outbox_event
        where org_id = ${hollmann.org.id} and email_template = 'contribution_link'
          and email_recipient = ${email}
        order by id desc limit 1`)
    ).rows;
    return (row?.link ?? '').replace('/b/', '');
  }

  async function link(method: string, path: string, body?: unknown, session?: string) {
    const response = await fetch(`${app.baseUrl}/api/bestaetigen/${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(session ? { [confirmSessionHeader]: session } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }

  /** Code aus der Mail, dann Passkey: die Sitzung der Person (BL-01, E-K3-18) */
  async function signUp(token: string, email: string) {
    expect((await link('POST', `${token}/code`)).status).toBe(200);
    const [code] = (
      await db.execute<{ code: string }>(sql`
        select email_title as code from outbox_event
        where org_id = ${hollmann.org.id} and email_template = 'confirm_code'
          and email_recipient = ${email}
        order by id desc limit 1`)
    ).rows;
    const registration = confirmRegistrationSchema.parse(
      (await link('POST', `${token}/code/pruefen`, { code: code?.code ?? '' })).body,
    ).registration;
    return confirmSessionSchema.parse(
      (
        await link('POST', `${token}/passkey`, {
          response: new SoftPasskey().register(registration, origin),
        })
      ).body,
    ).session;
  }

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('der Dialog zeigt sieben Punkte und drei Anfragen, alle erreichbar', async () => {
    const preview = agendaReleaseSchema.parse(
      (await call(janLuka, 'GET', `${base}/freigabe`)).body,
    );
    expect(preview.agenda).toHaveLength(7);
    expect(preview.requests.map((entry) => [entry.key, entry.person, entry.reachable])).toEqual([
      ['3-supplier', 'Tom Weber', true],
      ['5-supplier', 'Lea Brandt', true],
      ['6-buyer', 'Jonas Feld', true],
    ]);
    expect(preview.requests.every((entry) => entry.dueAt === '2026-11-27T11:00:00.000Z')).toBe(
      true,
    );
  });

  it('T3-04: ohne Token abgelehnt, nichts geteilt', async () => {
    const refused = await call(janLuka, 'POST', `${base}/freigabe`, {
      token: '00000000-0000-7000-8000-000000000000',
      skip: [],
    });
    expect(refused.status).toBe(403);
    const brief = meetingBriefSchema.parse((await call(janLuka, 'GET', base)).body);
    expect(brief.agendaShared).toBe(false);
  });

  it('T3-04: mit Token Agenda geteilt, 2 Links an Rheintal, 1 Aufgabe an Jonas Feld', async () => {
    const preview = agendaReleaseSchema.parse(
      (await call(janLuka, 'GET', `${base}/freigabe`)).body,
    );
    const done = await call(janLuka, 'POST', `${base}/freigabe`, {
      token: preview.token,
      skip: [],
    });
    expect(done.status).toBe(200);
    const brief = meetingBriefSchema.parse(done.body);
    expect(brief.agendaShared).toBe(true);
    expect(brief.agenda.every((item) => item.shared)).toBe(true);
    expect(brief.parts.agenda.accepted).not.toBeNull();
    // Der Lieferant sieht die Agenda mit sieben Punkten, aber keine Ziele
    const supplierView = meetingDetailSchema.parse(
      (await call(supplierPeople.kimKaiser.id, 'GET', `/kunden/${relationshipId}/termine/${jbp}`))
        .body,
    );
    expect(supplierView.agenda).toHaveLength(7);
    const text = supplierView.agenda.map((item) => `${item.title} ${item.detail ?? ''}`).join(' ');
    expect(text).not.toContain('Prognose gegen Preis und Lieferzeit');
    // Beiträge geteilt, die drei Anfragen gesendet
    const rows = (await contributions()).rows;
    expect(rows.every((row) => row.visibility === 'shared')).toBe(true);
    expect(rows.filter((row) => row.status === 'angefragt')).toHaveLength(3);
    const links = await db.execute<{ name: string; purpose: string; objects: number }>(
      sql`select name, purpose, cardinality(object_ids) as objects from confirm_link
          where relationship_id = ${relationshipId} and purpose = 'contribution' order by name`,
    );
    expect(links.rows).toEqual([
      { name: 'Lea Brandt', purpose: 'contribution', objects: 1 },
      { name: 'Tom Weber', purpose: 'contribution', objects: 1 },
    ]);
    const mails = await db.execute<{ recipient: string }>(
      sql`select email_recipient as recipient from outbox_event
          where org_id = ${hollmann.org.id} and email_template = 'contribution_link'
          order by email_recipient`,
    );
    expect(mails.rows.map((row) => row.recipient)).toEqual([
      supplierPeople.leaBrandt.email,
      supplierPeople.tomWeber.email,
    ]);
    const tasks = await db.execute<{ title: string; owner: string }>(
      sql`select title, owner_user_id as owner from task
          where relationship_id = ${relationshipId} and title like 'Beitrag zum %'`,
    );
    expect(tasks.rows).toEqual([
      {
        title: 'Beitrag zum JBP mit Rheintal Elektronik: Bedarf 2028',
        owner: hollmannPeople.jonasFeld.id,
      },
    ]);
    expect(rows.find((row) => row.side === 'buyer' && row.status === 'angefragt')?.task_id).toBe(
      (await db.execute<{ id: string }>(sql`select id from task where title like 'Beitrag zum %'`))
        .rows[0]?.id,
    );
    linkFor.tom = await tokenFor(supplierPeople.tomWeber.email);
    linkFor.lea = await tokenFor(supplierPeople.leaBrandt.email);
    // Ein zweites Mal geht nicht
    const again = await call(janLuka, 'POST', `${base}/freigabe`, {
      token: preview.token,
      skip: [],
    });
    expect(again.status).toBe(403);
  });

  it('T3-05: Beitrag per Link zeigt nur die Anfrage dieser Person; senden legt ihn vor', async () => {
    const token = linkFor.tom ?? '';
    const session = await signUp(token, supplierPeople.tomWeber.email);
    const view = confirmLinkViewSchema.parse((await link('GET', token, undefined, session)).body);
    expect(view.purpose).toBe('contribution');
    expect(view.commitments).toBeNull();
    expect(view.contributions?.map((entry) => entry.title)).toEqual([
      'Machbarkeit 6 Wochen Lieferzeit',
    ]);
    const [request] = view.contributions ?? [];
    expect(request?.fields.map((field) => field.key)).toEqual([
      'lieferzeit',
      'ab',
      'bedingung',
      'braucht',
    ]);
    expect(request).toMatchObject({
      meetingTitle: 'JBP mit Rheintal Elektronik',
      agendaPosition: 3,
      agendaTitle: 'Prognose, Preis und Lieferzeit',
    });
    // Ein Link für Beiträge bestätigt nichts
    expect((await link('POST', `${token}/bestaetigen`, undefined, session)).status).toBe(400);
    const sent = await link(
      'POST',
      `${token}/beitrag`,
      {
        answers: {
          [request?.id ?? '']: {
            lieferzeit: '6',
            ab: 'Q2 2027',
            bedingung: 'Abweichung der Prognose höchstens 15 %',
            fremd: 'wird nicht gespeichert',
          },
        },
      },
      session,
    );
    expect(sent.status).toBe(200);
    expect(confirmLinkViewSchema.parse(sent.body).status).toBe('used');
    const [row] = (
      await db.execute<{ status: string; answer: Record<string, string> }>(
        sql`select status, answer from contribution where id = ${request?.id ?? ''}`,
      )
    ).rows;
    expect(row).toEqual({
      status: 'liegt_vor',
      answer: {
        lieferzeit: '6',
        ab: 'Q2 2027',
        bedingung: 'Abweichung der Prognose höchstens 15 %',
      },
    });
    // Beim Käufer: Spiegel Rheintal 3 von 4
    const brief = meetingBriefSchema.parse((await call(janLuka, 'GET', base)).body);
    expect(brief.mirror.supplier).toEqual({ done: 3, total: 4 });
  });

  it('T3-05: nach der Frist ist der Link geschlossen', async () => {
    await db.execute(
      sql`update organization set demo_now = '2026-11-27T12:00:00Z' where id = ${hollmann.org.id}`,
    );
    const token = linkFor.lea ?? '';
    expect(confirmLinkViewSchema.parse((await link('GET', token)).body).status).toBe('expired');
    expect((await link('POST', `${token}/code`)).status).toBe(410);
  });
});

describe('BE-01 Agenda freigeben mit abgewählter Anfrage', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const relationshipId =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const jbp = '4e0a0000-0000-7000-8000-000000000501';
  const base = `/suppliers/${relationshipId}/termine/${jbp}/briefing`;

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('E-K3-2: die abgewählte Anfrage an Jonas Feld bleibt intern und offen, ohne Aufgabe', async () => {
    const headers = { authorization: `Bearer ${await app.signToken({ subject: janLuka })}` };
    const preview = agendaReleaseSchema.parse(
      await (await fetch(`${app.baseUrl}/api${base}/freigabe`, { headers })).json(),
    );
    const done = await fetch(`${app.baseUrl}/api${base}/freigabe`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ token: preview.token, skip: ['6-buyer'] }),
    });
    expect(done.status).toBe(200);
    const rows = await db.execute<{ side: string; status: string; visibility: string }>(
      sql`select side, status, visibility from contribution
          where meeting_id = ${jbp} and person_name = ${hollmannPeople.jonasFeld.name}`,
    );
    expect(rows.rows).toEqual([{ side: 'buyer', status: 'offen', visibility: 'internal' }]);
    const tasks = await db.execute(
      sql`select id from task where relationship_id = ${relationshipId} and title like 'Beitrag zum %'`,
    );
    expect(tasks.rows).toEqual([]);
  });
});
