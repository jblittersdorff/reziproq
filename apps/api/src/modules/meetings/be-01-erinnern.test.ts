import {
  type Database,
  hollmann,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import { agendaReleaseSchema, confirmLinkViewSchema, doneListSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { deliverableEmail } from '../email/email-outbox.store.js';
import { renderEmail } from '../email/templates.js';
import { ContributionReminderService } from './contribution-reminders.js';

// BE-01 Schritt 4 (K3-c.4, T3-06) gegen den Demo-Mandanten Hollmann: Nach der Freigabe der Agenda
// (Mo 23.11.) erinnert „Beiträge nachhalten“ zwei Tage vor der Frist (Fr 27.11., 12:00), also am
// Mi 25.11., an die drei offenen Anfragen: Tom Weber und Lea Brandt per Mail mit neuem Link, als
// Nachricht von Reziproq; Jonas Feld über seine Aufgabe (E-K3-21). Die Mails warten eine Stunde in
// der Ausgangspost; bis dahin nimmt Erledigt sie zurück, danach „gesendet“ (E-K3-20).
describe('T3-06 Erinnern 2 Tage vor der Frist (Hollmann, JBP Rheintal)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const relationshipId =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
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
  const setClock = (iso: string) =>
    db.execute(sql`update organization set demo_now = ${iso}::timestamptz
      where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`);
  const reminders = () => app.app.get(ContributionReminderService);
  const reminderMails = () =>
    db.execute<{
      id: string;
      recipient: string | null;
      sender: string | null;
      title: string | null;
      link: string | null;
      deadline: string | null;
      waits: boolean;
      processed: boolean;
    }>(sql`
      select id, email_recipient as recipient, email_sender as sender, email_title as title,
        email_link as link, email_deadline as deadline,
        send_after between now() + interval '59 minutes' and now() + interval '61 minutes' as waits,
        processed_at is not null as processed
      from outbox_event
      where org_id = ${hollmann.org.id} and event_type = 'email.contribution_reminder'
      order by email_recipient nulls last`);
  const erledigt = async () =>
    doneListSchema
      .parse((await call(janLuka, 'GET', '/erledigt')).body)
      .rows.filter((row) => row.action === 'contribution_remind');

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const preview = agendaReleaseSchema.parse(
      (await call(janLuka, 'GET', `${base}/freigabe`)).body,
    );
    const done = await call(janLuka, 'POST', `${base}/freigabe`, {
      token: preview.token,
      skip: [],
    });
    expect(done.status).toBe(200);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('drei Tage vor der Frist nichts; zwei Tage vorher nur auf Stufe Erledigen', async () => {
    // Di 24.11., 06:00
    await setClock('2026-11-24T05:00:00Z');
    expect(await reminders().runDaily([hollmann.org.id])).toBe(0);
    // Mi 25.11., 06:00, aber Jan-Luka hat „Beiträge nachhalten“ auf Vorschlagen gestellt
    await setClock('2026-11-25T05:00:00Z');
    await db.execute(sql`insert into worker_setting (org_id, user_id, agent_key, level)
      values (${hollmann.org.id}, ${janLuka}, 'contribution_followup', 'suggest')`);
    expect(await reminders().runDaily([hollmann.org.id])).toBe(0);
    await db.execute(sql`delete from worker_setting
      where org_id = ${hollmann.org.id} and user_id = ${janLuka}
        and agent_key = 'contribution_followup'`);
    expect((await reminderMails()).rows).toEqual([]);
  });

  it('T3-06: erinnert Tom Weber und Lea Brandt per Mail, Jonas Feld über die Aufgabe; die Mails warten eine Stunde', async () => {
    expect(await reminders().runDaily([hollmann.org.id])).toBe(3);
    // Je Anfrage einmal je Frist
    expect(await reminders().runDaily([hollmann.org.id])).toBe(0);

    const mails = (await reminderMails()).rows;
    expect(mails.map((row) => [row.recipient, row.sender, row.title, row.deadline])).toEqual([
      [
        supplierPeople.leaBrandt.email,
        'Hollmann Antriebe',
        'JBP mit Rheintal Elektronik: Kupferentwicklung',
        '27.11.2026',
      ],
      [
        supplierPeople.tomWeber.email,
        'Hollmann Antriebe',
        'JBP mit Rheintal Elektronik: Machbarkeit 6 Wochen Lieferzeit',
        '27.11.2026',
      ],
    ]);
    expect(mails.every((row) => row.waits && !row.processed)).toBe(true);
    // Der E-Mail-Job verschickt sie noch nicht
    const deliverable = await db.execute(sql`
      select o.id from outbox_event o left join email_log l on l.outbox_event_id = o.id
      where ${deliverableEmail} and o.event_type = 'email.contribution_reminder'`);
    expect(deliverable.rows).toEqual([]);
    // Gekennzeichnet als Nachricht von Reziproq im Auftrag von Hollmann, Sie-Form
    const rendered = renderEmail(
      {
        template: 'contribution_reminder',
        locale: 'de',
        firstName: 'Lea Brandt',
        title: mails[0]?.title ?? '',
        sender: 'Hollmann Antriebe',
        deadline: '27.11.2026',
        link: mails[0]?.link ?? '',
      },
      'http://localhost:5173',
    );
    expect(rendered.subject).toBe(
      'Erinnerung an Ihren Beitrag: JBP mit Rheintal Elektronik: Kupferentwicklung',
    );
    expect(rendered.text).toContain('Guten Tag Lea Brandt,');
    expect(rendered.text).toContain('Nachricht von Reziproq im Auftrag von Hollmann Antriebe.');

    // Der neue Link öffnet die Anfrage wie der erste (Code, Passkey; BL-01)
    const token = (mails[0]?.link ?? '').replace('/b/', '');
    const view = await fetch(`${app.baseUrl}/api/bestaetigen/${token}`);
    expect(confirmLinkViewSchema.parse(await view.json())).toMatchObject({
      status: 'open',
      purpose: 'contribution',
      stage: 'code',
    });

    // Jonas Feld: Benachrichtigung zur Aufgabe (Fälliges), wartet auf die Zusammenfassung
    const notes = await db.execute<{ user_id: string; title: string; status: string }>(sql`
      select user_id, title, status from notification
      where org_id = ${hollmann.org.id} and object_type = 'contribution'`);
    expect(notes.rows.length).toBeGreaterThan(0);
    expect(notes.rows.every((row) => row.user_id === hollmannPeople.jonasFeld.id)).toBe(true);
    expect(notes.rows[0]?.title).toBe('Beitrag bis Fr 27.11., 12:00: Bedarf 2028');
    expect(notes.rows.every((row) => row.status === 'queued')).toBe(true);

    // Erledigt von Jan-Luka: drei Erinnerungen, alle zurücknehmbar
    const rows = await erledigt();
    expect(rows.map((row) => [row.recipient, row.subject, row.side]).sort()).toEqual([
      ['Jonas Feld', 'Bedarf 2028', 'buyer'],
      ['Lea Brandt', 'Kupferentwicklung', 'supplier'],
      ['Tom Weber', 'Machbarkeit 6 Wochen Lieferzeit', 'supplier'],
    ]);
    for (const row of rows) {
      expect(row).toMatchObject({
        taskName: 'Beiträge nachhalten',
        meeting: 'JBP mit Rheintal Elektronik',
        counterpart: 'Rheintal Elektronik',
        status: 'done',
        href: `/termine/${jbp}?phase=vorbereiten`,
        undo: { possible: true, blocker: null },
      });
    }
  });

  it('E-K3-20: Zurücknehmen in der Stunde nimmt die Mail aus der Ausgangspost und den neuen Link zurück', async () => {
    const lea = (await erledigt()).find((row) => row.recipient === 'Lea Brandt');
    const undone = await call(janLuka, 'POST', `/erledigt/${lea?.id}/zuruecknehmen`);
    expect(undone.status).toBe(200);
    const mail = (await reminderMails()).rows.find((row) => row.processed);
    // Verarbeitet ohne Versandprotokoll, die Mail selbst ist gelöscht
    expect(mail).toMatchObject({ recipient: null, link: null });
    const log = await db.execute(sql`select 1 from email_log where outbox_event_id = ${mail?.id}`);
    expect(log.rows).toEqual([]);
    const links = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from confirm_link
      where relationship_id = ${relationshipId} and purpose = 'contribution'
        and email = ${supplierPeople.leaBrandt.email}`);
    expect(links.rows[0]?.n).toBe(1);
    expect((await erledigt()).find((row) => row.id === lea?.id)?.status).toBe('undone');
    // Zurückgenommen heißt nicht: morgen noch einmal
    await setClock('2026-11-26T05:00:00Z');
    expect(await reminders().runDaily([hollmann.org.id])).toBe(0);
  });

  it('E-K3-21: die Erinnerung an Jonas Feld lässt sich zurücknehmen, solange sie nicht zugestellt ist', async () => {
    const jonas = (await erledigt()).find((row) => row.recipient === 'Jonas Feld');
    expect((await call(janLuka, 'POST', `/erledigt/${jonas?.id}/zuruecknehmen`)).status).toBe(200);
    const notes = await db.execute(sql`
      select 1 from notification
      where org_id = ${hollmann.org.id} and object_type = 'contribution'`);
    expect(notes.rows).toEqual([]);
  });

  it('E-K3-20: nach dem Versand „gesendet“, nicht mehr rücknehmbar', async () => {
    const tom = (await reminderMails()).rows.find(
      (row) => row.recipient === supplierPeople.tomWeber.email,
    );
    // Die Stunde ist um: Der E-Mail-Job darf sie jetzt verschicken
    await db.execute(sql`update outbox_event set send_after = now() - interval '1 minute'
      where id = ${tom?.id}`);
    const deliverable = await db.execute<{ id: string }>(sql`
      select o.id from outbox_event o left join email_log l on l.outbox_event_id = o.id
      where ${deliverableEmail} and o.event_type = 'email.contribution_reminder'`);
    expect(deliverable.rows.map((row) => row.id)).toEqual([tom?.id]);
    await db.execute(sql`insert into email_log (outbox_event_id, template, status, recipient_hash)
      values (${tom?.id}, 'contribution_reminder', 'sent', 'probe')`);
    const row = (await erledigt()).find((entry) => entry.recipient === 'Tom Weber');
    expect(row?.undo).toEqual({ possible: false, blocker: 'gesendet' });
    const refused = await call(janLuka, 'POST', `/erledigt/${row?.id}/zuruecknehmen`);
    expect(refused).toMatchObject({ status: 409, body: { code: 'gesendet' } });
  });
});
