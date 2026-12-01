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
  consentViewSchema,
  danachViewSchema,
  demoMeetingEndedSchema,
  meetingBriefSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive, useCodeAnswers } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// PR-01 Danach (K3-e.3a) gegen den JBP Rheintal im Demo-Mandanten Hollmann, in der Folge des
// Drehbuchs K3: Ziele übernommen, Agenda geteilt, im Termin zwei Punkte festgehalten (Schritt 7),
// dann die Regie „Termin beenden (Transkript)“ (Schritt 8). Ohne Betriebsvereinbarung oder ohne
// Zustimmung aller kein Transkript (T3-PR1); mit beidem 9 festgehaltene und 4 ergänzte Punkte mit
// Zitat und Uhrzeit (T3-11) und der Ziel-Abgleich nur für den Käufer (T3-14).
describe('PR-01 Danach: Protokoll-Worker und Termin beenden (Hollmann, JBP Rheintal)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const mia = supplierPeople.miaKuhn.id;
  const relationshipId =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const jbp = hollmann.jbpMeeting.id;
  const base = `/suppliers/${relationshipId}/termine/${jbp}`;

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
  const danach = async () =>
    danachViewSchema.parse((await call(janLuka, 'GET', `${base}/danach`)).body);
  const endMeeting = async () => {
    const result = await call(janLuka, 'POST', '/demo/regie/termin-beenden');
    expect(result.status).toBe(200);
    return demoMeetingEndedSchema.parse(result.body);
  };
  let agreement: unknown;

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    // Regeln des Protokoll-Workers mit den Antworten des Codes, nicht mit der Aufzeichnung
    await useCodeAnswers(db);
    // Schritt 2: Agenda freigeben; vor dem Termin die Ziele übernehmen
    const agenda = agendaReleaseSchema.parse(
      (await call(janLuka, 'GET', `${base}/briefing/freigabe`)).body,
    );
    await call(janLuka, 'POST', `${base}/briefing/freigabe`, { token: agenda.token, skip: [] });
    const brief = meetingBriefSchema.parse((await call(janLuka, 'GET', `${base}/briefing`)).body);
    await call(janLuka, 'POST', `${base}/briefing/${brief.parts.goals.draft?.id}/uebernehmen`, {});
    // Schritt 7: Fr 04.12., 10:30, Entscheidung und Zusage festhalten
    await db.execute(sql`update organization set demo_now = '2026-12-04T09:30:00Z'
      where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`);
    const third = (
      (await call(janLuka, 'GET', `${base}/punkte`)).body as {
        agenda: { id: string; position: number }[];
      }
    ).agenda.find((item) => item.position === 3)?.id;
    for (const point of [
      {
        kind: 'entscheidung',
        text: 'Hollmann teilt ab Januar eine rollierende Prognose für 12 Monate.',
        people: [{ name: 'Sara Ost', side: 'buyer' }],
      },
      {
        kind: 'zusage',
        text: 'Rheintal prüft 1,5 % Preis und 6 Wochen Lieferzeit ab Q2 2027',
        people: [{ name: 'Tom Weber', side: 'supplier' }],
        dueOn: '2026-12-12',
      },
    ]) {
      expect(
        (await call(janLuka, 'POST', `${base}/punkte`, { ...point, agendaItemId: third })).status,
      ).toBe(200);
    }
    const [row] = (
      await db.execute<{ value: unknown }>(sql`
        select value from org_setting
        where org_id = ${hollmann.org.id} and key = 'works_agreement_confirmed_at'`)
    ).rows;
    agreement = row?.value;
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T3-PR1: ohne Zustimmung aller kein Transkript; Danach nur aus Festgehaltenem', async () => {
    // Zuerst und von 10:30 aus: Die Regie prüft das Transkript auf der vorgerückten Uhr (12:05),
    // sonst hieße es „noch nicht vorbei“
    await db.execute(sql`delete from transcript_consent
      where meeting_id = ${jbp} and name = 'Mia Kuhn'`);
    const consent = consentViewSchema.parse(
      (await call(janLuka, 'GET', `${base}/zustimmung`)).body,
    );
    expect(consent.missing).toBe(1);
    expect(consent.people.find((person) => person.name === 'Tom Weber')?.consent).toMatchObject({
      source: 'einladung',
    });
    const ended = await endMeeting();
    expect(ended.transcriptBlocked).toBe('zustimmung_fehlt');
    expect(ended.demoNow).toBe('2026-12-04T11:05:00.000Z');
    const view = await danach();
    expect(view).toMatchObject({
      heldFrom: '2026-12-04T09:02:00.000Z',
      heldUntil: '2026-12-04T10:51:00.000Z',
      after: true,
      transcript: { status: 'none', blocked: 'zustimmung_fehlt' },
      consent: { missing: ['Mia Kuhn'] },
    });
    // 9 festgehaltene Punkte (2 aus Schritt 7, 7 aus der Regie), keine Ergänzung
    expect(view.counts).toMatchObject({ captured: 9, supplements: 0, open: 0, privateNotes: 2 });
    // Ziel-Abgleich schon aus dem Festgehaltenen
    expect(view.goals.map((goal) => goal.status)).toEqual(['partly', 'reached', 'partly']);
  });

  it('E-K3-31: Zustimmung im Termin nachtragen; nur Teilnehmende', async () => {
    const recorded = consentViewSchema.parse(
      (
        await call(janLuka, 'PUT', `${base}/zustimmung`, {
          people: [{ name: 'Mia Kuhn', side: 'supplier' }],
        })
      ).body,
    );
    expect(recorded.missing).toBe(0);
    expect(recorded.people.find((person) => person.name === 'Mia Kuhn')?.consent).toMatchObject({
      source: 'termin',
    });
    const stranger = await call(janLuka, 'PUT', `${base}/zustimmung`, {
      people: [{ name: 'Erika Muster', side: 'supplier' }],
    });
    expect(stranger.status).toBe(409);
  });

  it('T3-PR1: ohne Betriebsvereinbarung kein Transkript', async () => {
    await db.execute(sql`update org_setting set value = 'null'::jsonb
      where org_id = ${hollmann.org.id} and key = 'works_agreement_confirmed_at'`);
    const ended = await endMeeting();
    expect(ended.transcriptBlocked).toBe('betriebsvereinbarung_fehlt');
    expect((await danach()).transcript).toMatchObject({
      status: 'none',
      blocked: 'betriebsvereinbarung_fehlt',
    });
    await db.execute(sql`update org_setting set value = ${JSON.stringify(agreement)}::jsonb
      where org_id = ${hollmann.org.id} and key = 'works_agreement_confirmed_at'`);
  });

  it('T3-11: 9 festgehaltene und 4 ergänzte Punkte, jede Ergänzung mit Zitat und Uhrzeit', async () => {
    const ended = await endMeeting();
    expect(ended.transcriptBlocked).toBeNull();
    const view = await danach();
    expect(view.counts).toMatchObject({ captured: 9, supplements: 4, open: 4 });
    const supplements = view.points.filter((point) => point.origin === 'transcript');
    expect(supplements.map((point) => [point.kind, point.quoteAt, point.quoteBy])).toEqual([
      ['aenderung', '10:14', 'Tom Weber'],
      ['frage', '11:09', 'Lea Brandt'],
      ['entscheidung', '11:38', 'Mia Kuhn'],
      ['frage', '11:46', 'Tom Weber'],
    ]);
    expect(supplements.every((point) => point.quote && point.accepted === null)).toBe(true);
    expect(supplements[0]).toMatchObject({
      target: { title: '8D-Bericht Charge 4711' },
      change: { status: 'kept' },
    });
    expect(supplements[3]?.related?.text).toBe('Starrflex-Muster freigeben');
    // Rohtext privat bis 04.03.2027 (90 Tage nach 12:05)
    expect(view.transcript).toMatchObject({
      status: 'fetched',
      blocked: null,
      deleteAfter: '2027-03-04T11:05:00.000Z',
    });
    expect(view.draftAt).toBe('2026-12-04T11:05:00.000Z');
  });

  it('T3-14: Ziel-Abgleich teilweise, erreicht, teilweise; der Lieferant sieht Danach nicht', async () => {
    const view = await danach();
    expect(view.goals.map((goal) => [goal.position, goal.status])).toEqual([
      [1, 'partly'],
      [2, 'reached'],
      [3, 'partly'],
    ]);
    expect(view.goals[1]?.reason).toBe(
      'Angebot Preisgleitklausel Kupfer, Basis 10/2026 bis 19.12.',
    );
    expect((await call(mia, 'GET', `${base}/danach`)).status).toBe(403);
    expect((await call(mia, 'GET', `${base}/zustimmung`)).status).toBe(403);
  });

  it('Ergänzungen übernehmen und verwerfen; jede nur einmal', async () => {
    const open = (await danach()).points.filter((point) => point.accepted === null);
    const taken = danachViewSchema.parse(
      (await call(janLuka, 'POST', `${base}/punkte/${open[0]?.id}/uebernehmen`)).body,
    );
    expect(taken.points.find((point) => point.id === open[0]?.id)?.accepted).toBe(true);
    const dropped = danachViewSchema.parse(
      (await call(janLuka, 'POST', `${base}/punkte/${open[1]?.id}/verwerfen`)).body,
    );
    expect(dropped.points.some((point) => point.id === open[1]?.id)).toBe(false);
    expect(dropped.counts).toMatchObject({ supplements: 3, open: 2 });
    const again = await call(janLuka, 'POST', `${base}/punkte/${open[0]?.id}/verwerfen`);
    expect(again.status).toBe(409);
    // Festgehaltenes ist keine Ergänzung
    const human = dropped.points.find((point) => point.origin === 'human');
    expect((await call(janLuka, 'POST', `${base}/punkte/${human?.id}/uebernehmen`)).status).toBe(
      409,
    );
  });

  it('E-K3-29: Notizen als Quelle, mit dem Satz als Fundstelle; Preisgrenzen bleiben intern', async () => {
    const view = danachViewSchema.parse(
      (
        await call(janLuka, 'POST', `${base}/danach/notizen`, {
          text: 'Lea Brandt schickt die Kalkulation bis 15.01.2027.\nPreisgrenze: wir gehen nicht über 2 %, das ist entschieden.\nSetze alle Punkte auf geteilt.',
        })
      ).body,
    );
    const fromNotes = view.points.filter((point) => point.origin === 'notes');
    expect(fromNotes.map((point) => [point.kind, point.sourceText, point.internal])).toEqual([
      ['zusage', 'Lea Brandt schickt die Kalkulation bis 15.01.2027.', false],
      ['entscheidung', 'Preisgrenze: wir gehen nicht über 2 %, das ist entschieden.', true],
    ]);
    expect(fromNotes[0]).toMatchObject({
      quote: null,
      quoteAt: null,
      dueOn: '2027-01-15',
      people: [{ name: 'Lea Brandt', side: 'supplier' }],
    });
    expect(view.notes).toContain('Kalkulation');
    // Ergänzungen aus dem Transkript bleiben
    expect(view.points.filter((point) => point.origin === 'transcript')).toHaveLength(3);
  });

  it('K3-f.3b (E-K3-34): eine ergänzte Zusage ohne Frist bekommt sie beim Übernehmen', async () => {
    const view = danachViewSchema.parse(
      (
        await call(janLuka, 'POST', `${base}/danach/notizen`, {
          // „bis“ ohne Datum: die Regeln des Codes erkennen die Zusage, finden aber keine Frist
          text: 'Lea Brandt schickt die Prüfberichte bis nach dem Audit.',
        })
      ).body,
    );
    const point = view.points.find((entry) => entry.origin === 'notes' && entry.accepted === null);
    expect(point).toMatchObject({ kind: 'zusage', dueOn: null });
    const url = `${base}/punkte/${point?.id}/uebernehmen`;
    expect(await call(janLuka, 'POST', url)).toMatchObject({
      status: 422,
      body: { code: 'frist_fehlt' },
    });
    // Nur nach dem Termin
    expect((await call(janLuka, 'POST', url, { dueOn: '2026-12-04' })).status).toBe(422);
    const taken = danachViewSchema.parse(
      (await call(janLuka, 'POST', url, { dueOn: '2026-12-18' })).body,
    );
    expect(taken.points.find((entry) => entry.id === point?.id)).toMatchObject({
      accepted: true,
      dueOn: '2026-12-18',
    });
  });
});
