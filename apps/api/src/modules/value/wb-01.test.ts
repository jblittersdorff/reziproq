import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import {
  dueListSchema,
  sentenceBacked,
  valueReportPageSchema,
  valueReportSettingSchema,
  valueResultsSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { ValueReportService } from './value-report.service.js';

// WB-01 (K4-f.1, E-K4-31 bis E-K4-33) gegen Hollmann am Mo 23.11.: Der Bericht Oktober ist ein
// Entwurf mit dem Stand der Engine von heute (Frist Mo 30.11., E-K0-34), September ist als Fassung
// am 05.10. an Mara Weiß gesendet. Senden dürfen Admin und Lead (Sara Ost), bindend für den Stand;
// Jan-Luka liest. Jede Zahl steht in den Fakten (T4-WB1); der Bericht bleibt Entwurf, bis ein
// Mensch sendet (T4-18). Am ersten Montag (07.12.) entsteht der Entwurf November.
describe('WB-01 Wertbericht (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const sara = hollmannPeople.saraOst.id;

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
  const page = async (user: string, month: string) =>
    valueReportPageSchema.parse((await call(user, 'GET', `/wert/bericht/${month}`)).body);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('T4-10: Oktober am 23.11.: Entwurf mit dem Stand der Engine, Kernaussage und fünf Punkte belegt', async () => {
    const report = await page(janLuka, '2026-10');
    expect(report).toMatchObject({
      period: '2026-10-01',
      status: 'entwurf',
      dueOn: '2026-11-30',
      recipient: { userId: hollmannPeople.maraWeiss.id, name: 'Mara Weiß' },
      sentAt: null,
      // Jan-Luka (Mitglied, SRO Rheintal) liest; senden darf er nicht (E-K4-32)
      canSend: false,
      token: null,
      today: '2026-11-23',
    });
    expect(report.updatedAt).toBe('2026-11-23T05:00:00.000Z');
    expect(report.senders).toContain('Sara Ost');
    expect(report.senders).not.toContain(hollmannPeople.janLuka.name);
    expect(report.body.statement).toBe(
      '69 % des Jahresziels gesichert. Bis zum Jahresende fehlen 188 T€; 24 T€ sind in Prüfung.',
    );
    expect(report.body.points.map((point) => [point.title, point.text])).toEqual([
      [
        'Gesichert',
        '412 T€ EBIT, 109 T€ mehr als im Bericht September; 24 T€ in Prüfung · Kostenvermeidung 85 T€ · Cash 120 T€ einmalig, getrennt',
      ],
      [
        'Neu seit dem Bericht September',
        'Wertfinder: Prognose gegen Preis und Lieferzeit bei Rheintal Elektronik, 63 T€ EBIT im Jahr; dazu ein weiteres',
      ],
      [
        'Reibung',
        '23 Eilabrufe kosten Rheintal Elektronik geschätzt 70 bis 100 T€; „Prognose gegen Preis und Lieferzeit“ ersetzt sie',
      ],
      // Vorlage K4-Wertbericht (E-K4-33): die offene Strategie Leiterplatten mit ihrem Wert wie in
      // ihrer Mappe; am 23.11. sind die zwei Hebel noch Vorschlag (die Vorlage zeigt 210 bis 310 T€
      // nach ihrer Übernahme)
      ['Entscheidung nötig', 'Strategie Leiterplatten freigeben, 130 bis 200 T€ EBIT hängen daran'],
      [
        'Gegenseitigkeit',
        expect.stringMatching(/^Lieferanten haben 2026 geschätzt \d+ bis \d+ T€/),
      ],
    ]);
    // T4-WB1: jede Zahl in den Fakten; Wertarten nie in einer Summe (412 + 85 + 120 = 617)
    for (const text of [report.body.statement, ...report.body.points.map((point) => point.text)]) {
      expect(sentenceBacked(text, report.facts), text).toBe(true);
    }
    expect(JSON.stringify(report.body)).not.toContain('617');
    expect(report.earlier).toEqual([
      {
        period: '2026-09-01',
        status: 'gesendet',
        sentAt: '2026-10-05T07:12:00.000Z',
        recipientName: 'Mara Weiß',
      },
    ]);
  });

  it('September: gesendete Fassung mit den Zahlen vom 05.10.; ohne Bericht 404', async () => {
    const report = await page(janLuka, '2026-09');
    expect(report).toMatchObject({ status: 'gesendet', sentByName: 'Sara Ost', canSend: false });
    expect(report.body.statement).toBe(
      '51 % des Jahresziels gesichert. Bis zum Jahresende fehlen 297 T€.',
    );
    expect(report.body.points[0]?.text).toBe(
      '303 T€ EBIT · Kostenvermeidung 60 T€ · Cash 120 T€ einmalig, getrennt',
    );
    expect((await call(janLuka, 'GET', '/wert/bericht/2026-08')).status).toBe(404);
    expect((await call(janLuka, 'GET', '/wert/bericht/2026-13')).status).toBe(404);
  });

  it('K4-f.2: Zeile in Ergebnisse, Frist in Heute bei Sara Ost, Empfänger in den Einstellungen, PDF', async () => {
    // Vorlage Uebersicht: „Wertbericht November · Entwurf von Reziproq für Mara Weiß · bis Mo 30.11.“
    const results = valueResultsSchema.parse((await call(janLuka, 'GET', '/wert')).body);
    expect(results.report).toEqual({
      period: '2026-10-01',
      status: 'entwurf',
      dueOn: '2026-11-30',
      recipientName: 'Mara Weiß',
      sentAt: null,
    });
    // E-K4-32: nur wer senden darf, hat die Frist in Heute
    const due = async (user: string) =>
      dueListSchema
        .parse((await call(user, 'GET', '/start/due')).body)
        .items.filter((item) => item.kind === 'value_report');
    expect(await due(sara)).toEqual([
      expect.objectContaining({
        kind: 'value_report',
        detail: '2026-10-01',
        person: 'Mara Weiß',
        dueDate: '2026-11-30',
        href: '/wert/bericht/2026-10',
      }),
    ]);
    expect(await due(janLuka)).toEqual([]);
    // Empfänger: lesen darf, wer Ergebnisse sieht, ändern nur Admins
    const setting = valueReportSettingSchema.parse(
      (await call(sara, 'GET', '/einstellungen/wert/bericht')).body,
    );
    expect(setting.recipient).toEqual({ userId: hollmannPeople.maraWeiss.id, name: 'Mara Weiß' });
    expect(setting.people.map((person) => person.name)).toContain('Jan-Luka von Blittersdorff');
    expect(setting.canEdit).toBe(true);
    expect(
      valueReportSettingSchema.parse(
        (await call(janLuka, 'GET', '/einstellungen/wert/bericht')).body,
      ).canEdit,
    ).toBe(false);
    expect(
      (await call(janLuka, 'PUT', '/einstellungen/wert/bericht', { userId: janLuka })).status,
    ).toBe(403);
    expect(
      (await call(sara, 'PUT', '/einstellungen/wert/bericht', { userId: 'unbekannt' })).status,
    ).toBe(403);
    const changed = await call(sara, 'PUT', '/einstellungen/wert/bericht', { userId: janLuka });
    expect(valueReportSettingSchema.parse(changed.body).recipient?.userId).toBe(janLuka);
    expect((await page(janLuka, '2026-10')).recipient?.name).toBe(hollmannPeople.janLuka.name);
    await call(sara, 'PUT', '/einstellungen/wert/bericht', {
      userId: hollmannPeople.maraWeiss.id,
    });
    // PDF mit dem Text der Seite
    const response = await fetch(`${app.baseUrl}/api/wert/bericht/2026-10/pdf`, {
      headers: { authorization: `Bearer ${await app.signToken({ subject: janLuka })}` },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/pdf');
    expect(response.headers.get('content-disposition')).toContain('Wertbericht%202026-10.pdf');
  });

  it('Senden: nur Admin und Lead, nur für den gezeigten Stand, an Mara Weiß; danach Fassung (T4-18)', async () => {
    expect(
      (await call(janLuka, 'POST', '/wert/bericht/2026-10/senden', { token: 'x' })).status,
    ).toBe(403);
    const draft = await page(sara, '2026-10');
    expect(draft.canSend).toBe(true);
    expect(draft.token).toEqual(expect.any(String));
    const stale = await call(sara, 'POST', '/wert/bericht/2026-10/senden', { token: 'alt' });
    expect(stale).toMatchObject({ status: 409, body: { code: 'stand_geaendert' } });
    // Der Bericht bleibt Entwurf, bis ein Mensch sendet (T4-18)
    expect((await page(janLuka, '2026-10')).status).toBe('entwurf');
    const sent = await call(sara, 'POST', '/wert/bericht/2026-10/senden', { token: draft.token });
    expect(sent.status).toBe(200);
    const report = valueReportPageSchema.parse(sent.body);
    expect(report).toMatchObject({
      status: 'gesendet',
      sentByName: 'Sara Ost',
      recipient: { name: 'Mara Weiß' },
      canSend: false,
    });
    expect(report.body.statement).toBe(draft.body.statement);
    const again = await call(sara, 'POST', '/wert/bericht/2026-10/senden', { token: draft.token });
    expect(again).toMatchObject({ status: 409, body: { code: 'schon_gesendet' } });
    // Die Mail nennt nur Titel und Link (IN-06), nie Zahlen außer dem Jahr
    const mails = (
      await db.execute<{ recipient: string; title: string; link: string }>(sql`select
          email_recipient as recipient, email_title as title, email_link as link
        from outbox_event where org_id = ${hollmann.org.id} and email_template = 'notification'
          and email_link = '/wert/bericht/2026-10'`)
    ).rows;
    expect(mails).toEqual([
      {
        recipient: hollmannPeople.maraWeiss.email,
        title: 'Wertbericht Oktober 2026 von Sara Ost',
        link: '/wert/bericht/2026-10',
      },
    ]);
    const [audit] = (
      await db.execute<{ action: string }>(sql`select action from audit_event
        where owner_org_id = ${hollmann.org.id} and object_type = 'value_report'`)
    ).rows;
    expect(audit?.action).toBe('updated');
  });

  it('am ersten Montag um 06:00 entsteht der Entwurf für den Vormonat (Mo 07.12.: November)', async () => {
    await db.execute(sql`update organization set demo_now = '2026-12-07T06:00:00+01:00'
      where id = ${hollmann.org.id}`);
    try {
      expect(await app.app.get(ValueReportService).runDaily([hollmann.org.id])).toBe(1);
      const report = await page(janLuka, '2026-11');
      expect(report).toMatchObject({
        status: 'entwurf',
        dueOn: '2027-01-04',
        draftedAt: '2026-12-07T05:00:00.000Z',
      });
      expect(report.earlier.map((entry) => [entry.period, entry.status])).toEqual([
        ['2026-10-01', 'gesendet'],
        ['2026-09-01', 'gesendet'],
      ]);
    } finally {
      await db.execute(sql`update organization set demo_now = '2026-11-23T07:30:00+01:00'
        where id = ${hollmann.org.id}`);
    }
  });
});
