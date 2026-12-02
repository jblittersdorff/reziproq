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
  confirmRegistrationSchema,
  confirmSessionHeader,
  confirmSessionSchema,
  danachViewSchema,
  meetingBriefSchema,
  planPageSchema,
  protocolSharePreviewSchema,
  supplierProtocolViewSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccountStore } from '../../common/database.module.js';
import { inOrgClock } from '../../common/org-clock.js';
import { hollmannTimeout, seedHollmannExclusive, useCodeAnswers } from '../../testing/hollmann.js';
import { SoftPasskey } from '../../testing/soft-passkey.js';
import { startTestApp } from '../../testing/test-app.js';
import { relyingParty } from '../confirm-links/passkeys.js';
import { TranscriptsService } from '../transcripts/transcripts.service.js';

// PR-01 Protokoll teilen und bestätigen (K3-e.4a) gegen den JBP Rheintal, in der Folge des
// Drehbuchs K3 bis Schritt 9: Teilen erst ohne offene Ergänzungen (E-K3-34), mit Token; ins
// geteilte Protokoll kein Zitat und kein interner Punkt (T3-12); Zusagen in der Mitte, die Änderung
// am 8D-Bericht gebucht (E-K3-35), Links an Tom Weber, Lea Brandt und Mia Kuhn (T3-13, E-K3-30);
// bestätigte Zusagen mit Herkunft Termin in der Akte; der Termin ist abgeschlossen (E-K3-36). Der
// Rohtext des Transkripts ist nach der Frist gelöscht, gemessen mit der Demo-Uhr (T3-PR2).
describe('PR-01 Protokoll teilen und bestätigen (Hollmann, JBP Rheintal)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const mia = supplierPeople.miaKuhn.id;
  const relationshipId =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const jbp = hollmann.jbpMeeting.id;
  const base = `/suppliers/${relationshipId}/termine/${jbp}`;
  const origin = relyingParty().origin;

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
  const danach = async () =>
    danachViewSchema.parse((await call(janLuka, 'GET', `${base}/danach`)).body);
  const preview = async () =>
    protocolSharePreviewSchema.parse((await call(janLuka, 'GET', `${base}/danach/teilen`)).body);
  const outbox = async (template: string, recipient: string) =>
    (
      await db.execute<{ link: string; title: string }>(sql`
        select email_link as link, email_title as title from outbox_event
        where org_id = ${hollmann.org.id} and email_template = ${template}
          and email_recipient like ${`${recipient}%`}
        order by occurred_at desc, id desc`)
    ).rows;

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    // Regeln des Protokoll-Workers mit den Antworten des Codes, nicht mit der Aufzeichnung
    await useCodeAnswers(db);
    // Drehbuch K3 Schritte 2 und 7 bis 8 (verkürzt)
    const agenda = agendaReleaseSchema.parse(
      (await call(janLuka, 'GET', `${base}/briefing/freigabe`)).body,
    );
    await call(janLuka, 'POST', `${base}/briefing/freigabe`, { token: agenda.token, skip: [] });
    const brief = meetingBriefSchema.parse((await call(janLuka, 'GET', `${base}/briefing`)).body);
    await call(janLuka, 'POST', `${base}/briefing/${brief.parts.goals.draft?.id}/uebernehmen`, {});
    await db.execute(sql`update organization set demo_now = '2026-12-04T09:30:00Z'
      where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`);
    const ended = await call(janLuka, 'POST', '/demo/regie/termin-beenden');
    expect(ended.status).toBe(200);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('E-K3-34: Teilen erst, wenn jede Ergänzung entschieden ist', async () => {
    const blocked = await preview();
    expect(blocked).toMatchObject({ token: null, blocked: 'ergaenzungen_offen' });
    const refused = await call(janLuka, 'POST', `${base}/danach/teilen`, {
      token: '00000000-0000-7000-8000-000000000000',
    });
    expect(refused).toMatchObject({ status: 409, body: { code: 'ergaenzungen_offen' } });
    // Drehbuch Schritt 9: die vier Ergänzungen übernehmen
    for (const point of (await danach()).points.filter((entry) => entry.accepted === null)) {
      expect((await call(janLuka, 'POST', `${base}/punkte/${point.id}/uebernehmen`)).status).toBe(
        200,
      );
    }
  });

  it('So teilen: 13 Punkte, die Änderung am 8D-Bericht, Links an Tom Weber, Lea Brandt, Mia Kuhn', async () => {
    const share = await preview();
    expect(share.blocked).toBeNull();
    expect(share.token).not.toBeNull();
    expect(share.items).toHaveLength(13);
    expect(share.changes).toEqual([{ title: '8D-Bericht Charge 4711', dueOn: null }]);
    // E-K3-30: Links nur an Teilnehmende; Zusagen ohne Person im Termin bestätigt, wer führt
    expect(share.recipients).toEqual([
      { name: 'Tom Weber', count: 6, result: null },
      { name: 'Lea Brandt', count: 1, result: null },
      { name: 'Mia Kuhn', count: 1, result: null },
    ]);
    expect(share.withoutAddress).toEqual([]);
    // Ohne Token nicht
    const refused = await call(janLuka, 'POST', `${base}/danach/teilen`, {
      token: '00000000-0000-7000-8000-000000000000',
    });
    expect(refused.status).toBe(403);
  });

  it('T3-12: geteilt; ins Protokoll kein Zitat, keine Fundstelle, keine Notiz, kein interner Punkt', async () => {
    // Ein interner Punkt aus den Notizen, übernommen: bleibt bei euch
    await db.execute(sql`insert into capture_item
      (relationship_id, meeting_id, kind, text, origin, source_text, internal, accepted,
       captured_at, captured_by, captured_by_name)
      values (${relationshipId}, ${jbp}, 'entscheidung', 'Preisgrenze Kupfer: nicht über 2 %',
        'notes', 'Preisgrenze Kupfer: nicht über 2 %', true, true, now(), 'probe', 'Probe')`);
    const token = (await preview()).token;
    const shared = await call(janLuka, 'POST', `${base}/danach/teilen`, { token });
    expect(shared.status).toBe(200);
    const view = danachViewSchema.parse(shared.body);
    expect(view.protocol?.version).toBe(1);
    expect(view.protocol?.items).toHaveLength(13);
    expect(view.links.map((entry) => entry.name)).toEqual(['Tom Weber', 'Lea Brandt', 'Mia Kuhn']);
    expect(view.canDecide).toBe(false);
    const supplier = supplierProtocolViewSchema.parse(
      (await call(mia, 'GET', `/kunden/${relationshipId}/termine/${jbp}/protokoll`)).body,
    );
    expect(supplier.protocol?.items).toHaveLength(13);
    const text = JSON.stringify(supplier);
    for (const secret of [
      'Den 8D-Bericht habt ihr seit Freitag im Portal.',
      '10:14',
      'Preisgrenze',
      'Zweitquelle',
      'Prüfung zugesagt',
      'teilweise',
    ]) {
      expect(text).not.toContain(secret);
    }
    const stored = await db.execute<{ items: unknown }>(sql`
      select items from meeting_protocol where meeting_id = ${jbp}`);
    expect(JSON.stringify(stored.rows[0]?.items)).not.toMatch(/quote|sourceText|note/);
  });

  it('T3-13: Zusagen in der Mitte, Links per Mail, Änderung gebucht; der Termin ist abgeschlossen', async () => {
    const created = await db.execute<{ side: string; owner_name: string; confirm_state: string }>(
      sql`select side, owner_name, confirm_state from commitment
        where source_type = 'meeting' and source_ref = ${jbp} order by created_at, side`,
    );
    // 7 Zusagen, eine beider Seiten: 8 in der Mitte, von euch eingetragen
    expect(created.rows).toHaveLength(8);
    expect(created.rows.every((row) => row.confirm_state === 'buyer_confirmed')).toBe(true);
    expect(created.rows.filter((row) => row.owner_name === 'Nils Ott')).toHaveLength(1);
    const eightD = await db.execute<{ status: string; kind: string }>(sql`
      select status, fulfilled_evidence->>'kind' as kind from commitment
      where title = '8D-Bericht Charge 4711' and relationship_id = ${relationshipId}`);
    expect(eightD.rows[0]).toEqual({ status: 'kept', kind: 'meeting' });
    for (const person of ['tom', 'lea', 'mia']) {
      const mails = await outbox('confirm_link', person);
      expect(mails).toHaveLength(1);
      expect(mails[0]?.title).toMatch(/aus dem JBP am 04\.12\.$/);
    }
    const [meeting] = (
      await db.execute<{ status: string }>(sql`select status from meeting where id = ${jbp}`)
    ).rows;
    expect(meeting?.status).toBe('closed');
    const late = await call(janLuka, 'POST', `${base}/punkte`, {
      kind: 'entscheidung',
      text: 'Zu spät',
      agendaItemId: null,
    });
    expect(late).toMatchObject({ status: 409, body: { code: 'termin_abgeschlossen' } });
    expect((await call(janLuka, 'GET', `${base}/danach/teilen`)).status).toBe(409);
  });

  it('GP-01 T4-GP2 (K4-e.5, E-K4-29): nach dem Teilen entwirft Reziproq Version 3 aus den Entscheidungen', async () => {
    const page = planPageSchema.parse(
      (await call(janLuka, 'GET', `/beziehungen/${relationshipId}/plan`)).body,
    );
    expect(page).toMatchObject({ version: 3, year: 2027 });
    expect(page.approval).toMatchObject({ status: 'draft', step: 'draft', canSubmit: true });
    expect(page.draft).toMatchObject({ byReziproq: true, meeting: { title: expect.any(String) } });
    expect(page.changes.length).toBeGreaterThan(0);
    expect(
      page.changes.every((change) => change.source.label === 'Entscheidung im JBP 04.12.'),
    ).toBe(true);
    expect(page.changes.map((change) => change.title)).toContain(
      'Initiative „Prognose gegen Preis und Lieferzeit“',
    );
    expect(
      page.initiatives.find((entry) => entry.title === 'Prognose gegen Preis und Lieferzeit'),
    ).toMatchObject({ status: 'planned', isNew: true, startsOn: '2027-01-01' });
  });

  it('T3-13: Lea Brandt bestätigt per Link; die Zusage steht mit Herkunft Termin in der Akte', async () => {
    const token = (await outbox('confirm_link', 'lea'))[0]?.link.replace('/b/', '') ?? '';
    const view = (await link('GET', token)).body as { meetingTitle: string | null };
    expect(view.meetingTitle).toBe('JBP mit Rheintal Elektronik');
    expect((await link('POST', `${token}/code`)).status).toBe(200);
    const [code] = (await outbox('confirm_code', 'lea')).map((row) => row.title);
    const registration = confirmRegistrationSchema.parse(
      (await link('POST', `${token}/code/pruefen`, { code })).body,
    ).registration;
    const session = confirmSessionSchema.parse(
      (
        await link('POST', `${token}/passkey`, {
          response: new SoftPasskey().register(registration, origin),
        })
      ).body,
    ).session;
    expect((await link('POST', `${token}/bestaetigen`, undefined, session)).status).toBe(200);
    const akte = (await call(janLuka, 'GET', `/beziehungen/${relationshipId}/gemeinsam`)).body as {
      commitments: { title: string; origin: string | null; originDate: string | null }[];
    };
    const offer = akte.commitments.find((entry) =>
      entry.title.startsWith('Angebot Preisgleitklausel Kupfer'),
    );
    expect(offer).toMatchObject({ origin: 'meeting', originDate: '2026-12-04' });
    expect((await danach()).links.find((entry) => entry.name === 'Lea Brandt')?.result).toBe(
      'confirmed',
    );
  });

  it('T3-PR2: der Rohtext ist nach der eingestellten Frist gelöscht (Demo-Uhr)', async () => {
    const service = app.app.get(TranscriptsService);
    const accounts = app.app.get(AccountStore);
    const before = await db.execute<{ status: string; delete_after: Date }>(sql`
      select status, delete_after from meeting_transcript where meeting_id = ${jbp}`);
    expect(before.rows[0]?.status).toBe('fetched');
    expect(new Date(before.rows[0]?.delete_after ?? 0).toISOString()).toBe(
      '2027-03-04T11:05:00.000Z',
    );
    // Einen Tag vorher bleibt er, danach ist er weg
    await db.execute(sql`update organization set demo_now = '2027-03-03T06:00:00Z'
      where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`);
    expect(await inOrgClock(accounts, hollmann.org.id, () => service.expire(hollmann.org.id))).toBe(
      0,
    );
    await db.execute(sql`update organization set demo_now = '2027-03-05T05:00:00Z'
      where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`);
    expect(await inOrgClock(accounts, hollmann.org.id, () => service.expire(hollmann.org.id))).toBe(
      1,
    );
    const after = await db.execute<{ status: string; entries_ref: string | null }>(sql`
      select status, entries_ref from meeting_transcript where meeting_id = ${jbp}`);
    expect(after.rows[0]).toEqual({ status: 'deleted', entries_ref: null });
    // Das Protokoll bleibt
    expect((await danach()).protocol?.items).toHaveLength(13);
  });
});
