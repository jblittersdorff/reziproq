import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import {
  demoRoles,
  doneListSchema,
  inboxSchema,
  reviewStackSchema,
  todayPageSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// DM-01, Drehbuch K1 „Morgen mit Reziproq“ (K1-g.3): Der Seed von Hollmann ergibt um Mo 23.11.,
// 07:30 über die echten Dienste genau den Stand für Jan-Luka: vier Fokus-Themen (seit K2-d.7 mit
// „Ruf Nils Ott an“, E-K2-16), fünf Entwürfe (seit K2-e.1 mit der Bewertung von Baltic) in
// Kurz prüfen, 14 Vorgänge in Erledigt (zwölf Mails mit Zurücknehmen, ein Termin, seit K4-d.2 der
// Monatslauf des Wertfinders um 06:10; das Briefing zum
// JBP ist seit K3-b.3 vom Fr 20.11., E-K3-15).
// Nach dem Zurücknehmen der Mail (Schritt 3) stehen sechs Einträge in Kurz prüfen: „5 von 6“.
// Schritte 5 bis 7 (Wertpotenzial, Eilabrufe) und die Scorecard mit Herkunft folgen mit K4.
describe('DM-01 Drehbuch K1: Stand am Mo 23.11., 07:30 (K1-g.3)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;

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
  const today = async () => todayPageSchema.parse((await call('GET', '/heute')).body);
  const done = async () => doneListSchema.parse((await call('GET', '/erledigt')).body);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('Schritt 1: Heute zeigt acht Fokus-Themen, sechs Entwürfe und 14 Vorgänge im Hintergrund', async () => {
    const page = await today();
    expect(page.today).toBe('2026-11-23');
    // E-K2-16 (K2-d.7): Seit K2 steht „Ruf Nils Ott an“ als viertes Fokus-Thema vorn (Drehbuch K2).
    // K2-f.1 (E-K2-36): fünftes ist Jan-Lukas offene Antwort zum Puls Herbst (Vorlage Heute-Alles);
    // K2-g.2 (E-K2-51): sechstes „Mandat für Rheintal Elektronik bestätigen“ (Frist 04.12.);
    // K3-b.3 (E-K3-11): siebtes die Freigabe „Agenda an Rheintal senden“ (Drehbuch K3 Schritt 1);
    // K4-d.4 (E-K4-23): achtes das Wertpotenzial fürs JBP (Drehbuch K1 Schritt 5);
    // sichtbar bleiben der Anruf, die Erwähnung von Nils Ott und „Wirkung freigeben“
    expect(page.openFocus).toBe(8);
    const visible = [page.next, ...page.more].map((topic) => topic?.item?.kind ?? null);
    expect(visible).not.toContain('feedback');
    expect(visible).not.toContain('mandate_confirm');
    expect(page.next).toMatchObject({
      title: 'Ruf Nils Ott an: 8D-Bericht Charge 4711',
      art: 'gespraech',
      kind: 'conversation',
    });
    // E-K2-21 (K2-e.1): dazu Jan-Lukas vorausgefüllte Bewertung von Baltic Logistics; E-K2-50
    // (K2-f.4): dazu die Einladung für Nils Ott (Vorlage K2-Akte-Geteilt)
    expect(page.review.count).toBe(6);
    // K3-b.3 (E-K3-15): das Briefing zum JBP ist vom Fr 20.11., nicht von heute
    expect(page.done.count).toBe(14);
  });

  it('Schritt 2: Erledigt nennt zwölf Mails, darunter die von Nils Ott, den QBR und das Briefing', async () => {
    const list = await done();
    const mails = list.rows.filter((row) => row.action === 'mail_assign');
    expect(mails).toHaveLength(12);
    expect(mails.find((row) => row.sender === 'Nils Ott')).toMatchObject({
      subject: null,
      counterpart: 'Rheintal Elektronik',
      undo: { possible: true, blocker: null },
    });
    expect(list.rows.find((row) => row.action === 'inbound_assign')?.subject).toBe('QBR Nordwerk');
    // K3-b.3 (E-K3-15): Briefing vom Fr 20.11. mit zwei offenen Entwürfen, Ziele und Agenda
    expect(list.rows.find((row) => row.action === 'prepared')?.openDrafts).toBe(2);
    // K4-d.2: Monatslauf des Wertfinders für Rheintal um 06:10 (DM-01)
    expect(list.rows.find((row) => row.task === 'value_finder')).toMatchObject({
      action: 'run',
      counterpart: 'Rheintal Elektronik',
    });
  });

  it('Schritt 3: Zurücknehmen legt die Mail von Nils Ott wieder unter „Zuordnen“', async () => {
    const mail = (await done()).rows.find((row) => row.sender === 'Nils Ott');
    expect((await call('POST', `/erledigt/${mail?.id}/zuruecknehmen`)).status).toBeLessThan(300);
    const inbox = inboxSchema.parse((await call('GET', '/mein-tag/eingang')).body);
    expect(inbox.open.some((entry) => entry.kind === 'mail')).toBe(true);
    expect((await done()).rows.find((row) => row.id === mail?.id)?.status).toBe('undone');
  });

  it('Schritt 4: Kurz prüfen mit den sechs Entwürfen und der Mail, sechs übernehmen, einen verwerfen', async () => {
    const stack = reviewStackSchema.parse((await call('GET', '/kurz-pruefen')).body);
    expect(stack.items.map((item) => item.title)).toEqual(
      expect.arrayContaining([
        'Liefertreue Oktober: 94 % übernehmen',
        'Prognose ab Januar monatlich an Rheintal teilen',
      ]),
    );
    expect(stack.items.filter((item) => item.source === 'ai_draft')).toHaveLength(6);
    // E-K2-50 (K2-f.4): die Einladung für Nils Ott
    expect(stack.items.find((item) => item.kind === 'invitation')?.title).toBe(
      'Nils Ott in Reziproq einladen',
    );
    expect(stack.items.find((item) => item.kind === 'rating_prefill')?.title).toBe(
      'Deine Bewertung von Baltic Logistics, vorausgefüllt',
    );
    expect(stack.items.filter((item) => item.source === 'inbound')).toHaveLength(1);
    // Wie im Drehbuch-Test (K1-g.5): übernommen werden das Briefing, die anderen Entwürfe samt der
    // Bewertung von Baltic und die Mail; verworfen wird die Entscheidung zur Prognose
    const discard = stack.items.find((item) => item.title.startsWith('Prognose ab Januar'));
    expect(stack.items.find((item) => item.title === 'Briefing JBP: 3 Ziele')).toBeDefined();
    for (const item of stack.items.filter((entry) => entry.id !== discard?.id)) {
      expect(
        (await call('POST', `/kurz-pruefen/${item.id}`, { decision: 'uebernehmen' })).status,
        item.title,
      ).toBeLessThan(300);
    }
    expect(
      (
        await call('POST', `/kurz-pruefen/${discard?.id}`, {
          decision: 'verwerfen',
          reason: 'Passt nicht zum JBP',
        })
      ).status,
    ).toBeLessThan(300);
    const after = reviewStackSchema.parse((await call('GET', '/kurz-pruefen')).body);
    expect(after.items).toHaveLength(0);
  });

  it('Signal „Mail von Kim Kaiser“ auf Stufe Erledigen: das Postfach legt sie selbst ab (Erledigt)', async () => {
    const signal = await call('POST', '/demo/regie/signal', { key: 'mail_kim_kaiser' });
    expect(signal).toMatchObject({
      status: 200,
      body: { key: 'mail_kim_kaiser', status: 'applied', objectType: 'filed_mail' },
    });
    expect((await done()).rows.find((row) => row.sender === 'Kim Kaiser')).toMatchObject({
      action: 'mail_assign',
      subject: 'Musterteile Starrflex und 8D 4711',
      counterpart: 'Rheintal Elektronik',
    });
    // Drehbuch K2, Schritt 3 (E-K0-27, K2-d.3c): Die Zusagen aus der Mail stehen in Heute als
    // Nächstes; sie ersetzen den 8D-Bericht, der seit dem 05.11. überfällig ist.
    const page = await today();
    expect(page.next).toMatchObject({
      title: 'Zusagen aus der Mail von Kim Kaiser',
      art: 'mail',
      kind: 'decision',
      dueDate: '2026-11-05',
      sentence:
        'Ersetzt eine seit 18 Tagen überfällige Zusage. Die Zusage deiner Seite braucht deine Entscheidung.',
    });
    expect(page.next?.href).toMatch(/^\/mappe\/mail\/[0-9a-f-]{36}$/);
  });

  it('Schritt 8: Postfach auf Vorbereiten, dann steht die Mail von Kim Kaiser als Entwurf in Kurz prüfen', async () => {
    expect((await call('PUT', '/mein-agent/inbox', { level: 'prepare' })).status).toBe(200);
    const before = (await done()).rows.filter((row) => row.sender === 'Kim Kaiser').length;
    const signal = await call('POST', '/demo/regie/signal', { key: 'mail_kim_kaiser' });
    expect(signal.body).toMatchObject({ status: 'applied', objectType: 'inbound_item' });
    const stack = reviewStackSchema.parse((await call('GET', '/kurz-pruefen')).body);
    const mail = stack.items.find(
      (item) => item.source === 'inbound' && item.title.includes('Musterteile Starrflex'),
    );
    expect(mail).toBeDefined();
    // Der Grund ist die Stufe, nicht ein fehlender Zugriff (Jan-Luka darf bei Rheintal ablegen)
    expect(mail?.inbound?.reason).toBe(
      'Rheintal Elektronik: rheintal.example. Auf Stufe Vorbereiten legt das Postfach Mails nicht selbst ab.',
    );
    expect((await done()).rows.filter((row) => row.sender === 'Kim Kaiser')).toHaveLength(before);
  });

  it('Antworten der KI: die Regie stellt den Modus für alle Organisationen der Demo', async () => {
    const changed = await call('PUT', '/demo/regie/modus', { mode: 'live' });
    expect(changed).toMatchObject({ status: 200, body: { mode: 'live' } });
    const modes = (
      await db.execute<{ ai_mode: string }>(
        sql`select distinct ai_mode from organization where id in (
          select app_demo_orgs_von(${hollmann.org.id}::uuid))`,
      )
    ).rows.map((row) => row.ai_mode);
    expect(modes).toEqual(['live']);
    expect((await call('PUT', '/demo/regie/modus', { mode: 'replay' })).status).toBe(200);
  });

  it('Rollen der Regie: jede ist eine Person eines Demo-Mandanten, Kim Kaiser bei Rheintal (K1-g.4)', async () => {
    const ids = demoRoles.map((role) => role.id);
    const rows = (
      await db.execute<{ id: string; org: string; is_demo: boolean }>(
        sql`select u.id, o.name as org, o.is_demo from app_user u
              join organization o on o.id = u.organization_id
             where u.id in ${ids} order by u.id`,
      )
    ).rows;
    expect(rows.map((row) => row.id)).toEqual([...ids].sort());
    expect(rows.every((row) => row.is_demo)).toBe(true);
    expect(rows.find((row) => row.id === 'rheintal-kim-kaiser')?.org).toMatch(/^Rheintal/);
  });

  it('Schritt 10: Zurücksetzen stellt den Stand von Schritt 1 wieder her', async () => {
    expect((await call('POST', '/demo/regie/zuruecksetzen')).status).toBe(200);
    const page = await today();
    expect(page.openFocus).toBe(8);
    expect(page.review.count).toBe(6);
    // K3-b.3 (E-K3-15): das Briefing zum JBP ist vom Fr 20.11., nicht von heute
    expect(page.done.count).toBe(14);
  });
});
