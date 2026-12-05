import { randomUUID } from 'node:crypto';
import { type Database, schema, sql, withTenant } from '@reziproq/db';
import { doneListSchema, dueListSchema, reviewStackSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteRelationships, insertRelationships } from '../../testing/relationships.js';
import { startTestApp } from '../../testing/test-app.js';
import { considerRoutineReply } from './routine-replies.js';

// AU-01 (K5-f.3, E-K5-27): Routineantworten nach dem Ablegen einer Mail ohne Zusagen. Vorbereiten:
// Kurz prüfen, gesendet nur mit dem Knopf, gekennzeichnet „vorbereitet mit Reziproq“. Erledigen:
// Reziproq sendet selbst nach 15 Minuten Wartezeit, gekennzeichnet „Von Reziproq für …“; Zurücknehmen
// in Erledigt hält die Mail an und setzt die Stufe zurück (T5-21 Teil 2). Ein Mandat senkt die Stufe.
describe('AU-01 Routineantworten', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  const run = randomUUID().slice(0, 8);
  const orgs = { buyer: randomUUID(), supplier: randomUUID() };
  const relationshipId = randomUUID();
  const anna = `au01r-anna-${run}`;
  const colleague = `au01r-kollege-${run}`;

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: anna })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }

  /** Eine abgelegte Mail und was Reziproq daraus macht */
  async function receive(mail: {
    subject: string;
    body: string;
    from?: string;
    fromName?: string | null;
    attachments?: string[];
  }) {
    const mailId = randomUUID();
    const from = mail.from ?? 'kim.kaiser@rheintal.example';
    await db.insert(schema.filedMail).values({
      id: mailId,
      orgId: orgs.buyer,
      relationshipId,
      filedBy: anna,
      visibility: 'team',
      messageId: `<${mailId}@example.com>`,
      fromEmail: from,
      fromName: mail.fromName === undefined ? 'Kim Kaiser' : mail.fromName,
      sentAt: new Date(),
      subject: mail.subject,
      bodyText: mail.body,
      source: 'forward',
    });
    const outcome = await withTenant(db, { userId: anna, organizationId: orgs.buyer }, (tx) =>
      considerRoutineReply(tx, {
        orgId: orgs.buyer,
        userId: anna,
        relationshipId,
        mailId,
        mail: {
          fromEmail: from,
          fromName: mail.fromName === undefined ? 'Kim Kaiser' : mail.fromName,
          subject: mail.subject,
          bodyText: mail.body,
          attachments: (mail.attachments ?? []).map((fileName) => ({ fileName })),
        },
      }),
    );
    return { mailId, outcome };
  }
  const setLevel = (level: 'prepare' | 'do') =>
    db.execute(sql`
      insert into worker_setting (org_id, user_id, agent_key, level)
      values (${orgs.buyer}, ${anna}, 'routine_replies', ${level})
      on conflict (org_id, user_id, agent_key) do update set level = excluded.level`);
  const outbox = async (draftId: string) =>
    (
      await db.execute<{
        email_template: string | null;
        email_message: string | null;
        email_recipient: string | null;
        email_reply_to: string | null;
        send_after: Date | null;
        processed_at: Date | null;
        id: string;
      }>(sql`select * from outbox_event where object_type = 'ai_draft' and object_id = ${draftId}`)
    ).rows;
  const draftOf = async (mailId: string) =>
    (
      await db.execute<{ id: string; status: string; author_kind: string | null; edited: boolean }>(
        sql`select id, status, author_kind, edited from ai_draft where object_id = ${mailId}`,
      )
    ).rows[0];

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    await db.insert(schema.organization).values([
      { id: orgs.buyer, name: `AU01R Käufer ${run}` },
      { id: orgs.supplier, name: `AU01R Lieferant ${run}` },
    ]);
    await db
      .insert(schema.organizationFeature)
      .values({ organizationId: orgs.buyer, feature: 'buyer' });
    await db.insert(schema.appUser).values(
      [anna, colleague].map((id) => ({
        id,
        name: id === anna ? 'Anna Berg' : 'Kai Kollege',
        email: `${id}@kaeufer.example`,
        organizationId: orgs.buyer,
        orgRole: 'member' as const,
        rolesImportedAt: new Date(),
      })),
    );
    await insertRelationships(db, [
      { id: relationshipId, buyer: orgs.buyer, supplier: orgs.supplier },
    ]);
  });

  afterAll(async () => {
    const ids = Object.values(orgs);
    await db.execute(sql`delete from outbox_event where org_id in ${ids}`);
    await db.execute(sql`delete from agent_run where org_id in ${ids}`);
    await db.execute(sql`delete from agent_version where org_id in ${ids}`);
    await db.execute(sql`delete from agent where org_id in ${ids}`);
    await db.execute(sql`delete from autonomy_offer where org_id in ${ids}`);
    await db.execute(sql`delete from focus_item where org_id in ${ids}`);
    await db.execute(sql`delete from ai_source where org_id in ${ids}`);
    await db.execute(sql`delete from ai_draft where org_id in ${ids}`);
    await db.execute(sql`delete from filed_mail where org_id in ${ids}`);
    await db.execute(sql`delete from mandate where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from worker_setting where org_id in ${ids}`);
    await deleteRelationships(db, ids);
    await db.execute(sql`delete from app_user where organization_id in ${ids}`);
    await db.execute(sql`delete from organization_feature where organization_id in ${ids}`);
    await db.execute(sql`delete from organization where id in ${ids}`);
    await app.close();
  });

  it('Vorbereiten: Entwurf in Kurz prüfen; Senden mit dem Knopf, gekennzeichnet „vorbereitet mit Reziproq“', async () => {
    const { mailId, outcome } = await receive({
      subject: '8D-Bericht Charge 4711',
      body: 'Hallo Anna,\nanbei der 8D-Bericht.\nKim',
      attachments: ['8D-Bericht.pdf'],
    });
    expect(outcome).toBe('prepared');
    const stack = reviewStackSchema.parse((await call('GET', '/kurz-pruefen')).body);
    const item = stack.items.find((entry) => entry.kind === 'routine_receipt');
    expect(item).toMatchObject({
      adjust: 'text',
      routineReply: { recipient: 'Kim Kaiser', subject: 'Re: 8D-Bericht Charge 4711' },
    });
    expect(item?.text).toContain('Hallo Kim,');
    const sent = await call('POST', `/kurz-pruefen/${item?.id}`, {
      decision: 'uebernehmen',
      text: `${item?.text}\n\nPS: Danke für die schnelle Lieferung des Berichts.`,
    });
    expect(sent.status).toBe(200);
    const draft = await draftOf(mailId);
    expect(draft).toMatchObject({ status: 'accepted', author_kind: 'mit_reziproq', edited: true });
    const [mail] = await outbox(draft?.id as string);
    expect(mail).toMatchObject({
      email_template: 'mail_reply',
      email_recipient: 'kim.kaiser@rheintal.example',
      email_reply_to: `${anna}@kaeufer.example`,
      send_after: null,
    });
    expect(mail?.email_message).toContain('Anna Berg, vorbereitet mit Reziproq');
    // T5-18: Im Verlauf der Akte steht dieselbe Zeile wie beim Gegenüber
    const filed = (
      await db.execute<{ body_text: string }>(sql`
        select body_text from filed_mail
        where relationship_id = ${relationshipId} and source = 'sent'
          and subject = 'Re: 8D-Bericht Charge 4711'`)
    ).rows;
    expect(filed).toHaveLength(1);
    expect(filed[0]?.body_text).toBe(mail?.email_message);
  });

  it('keine Routine: Preise, Fragen und Mails der eigenen Leute bekommen keine Antwort', async () => {
    expect(
      (await receive({ subject: 'Preis', body: 'Wir erhöhen den Preis ab Januar um 3 %.' }))
        .outcome,
    ).toBeNull();
    expect(
      (await receive({ subject: 'Frage', body: 'Können Sie uns die Prognose schicken?' })).outcome,
    ).toBeNull();
    expect(
      (
        await receive({
          subject: 'Unterlagen',
          body: 'Anbei die Unterlagen.',
          from: `${colleague}@kaeufer.example`,
          fromName: 'Kai Kollege',
        })
      ).outcome,
    ).toBeNull();
  });

  it('Erledigen: Reziproq sendet nach 15 Minuten; Zurücknehmen hält die Mail an und setzt zurück (T5-21)', async () => {
    await setLevel('do');
    const { mailId, outcome } = await receive({
      subject: 'Qualitätsgespräch',
      body: 'Hallo Anna,\nder Termin am 15.12. um 10:00 passt uns.\nKim',
    });
    expect(outcome).toBe('sent');
    const draft = await draftOf(mailId);
    expect(draft).toMatchObject({ status: 'accepted', author_kind: 'reziproq' });
    const [mail] = await outbox(draft?.id as string);
    expect(mail?.email_message).toContain(`Von Reziproq für AU01R Käufer ${run}`);
    expect(mail?.email_message).toContain('der Termin am 15.12. um 10:00 Uhr passt');
    const wait = new Date(mail?.send_after ?? 0).getTime() - Date.now();
    expect(wait).toBeGreaterThan(14 * 60_000);
    expect(wait).toBeLessThanOrEqual(15 * 60_000);

    const done = doneListSchema.parse((await call('GET', '/erledigt')).body);
    const row = done.rows.find((entry) => entry.action === 'routine_reply');
    expect(row).toMatchObject({
      replyKind: 'routine_meeting',
      recipient: 'Kim Kaiser',
      subject: 'Qualitätsgespräch',
      undo: { possible: true, blocker: null },
    });
    const sentCopy = async () =>
      (
        await db.execute<{ body_text: string }>(sql`
          select body_text from filed_mail
          where relationship_id = ${relationshipId} and source = 'sent'
            and subject = 'Re: Qualitätsgespräch'`)
      ).rows;
    expect((await sentCopy())[0]?.body_text).toContain('Von Reziproq für');
    expect((await call('POST', `/erledigt/${row?.id}/zuruecknehmen`)).status).toBe(200);
    // Nicht gesendet: auch nicht im Verlauf der Akte
    expect(await sentCopy()).toEqual([]);
    const [held] = await outbox(draft?.id as string);
    expect(held).toMatchObject({ email_template: null });
    expect(held?.processed_at).not.toBeNull();
    expect(await draftOf(mailId)).toMatchObject({ status: 'discarded' });
    // AU-01 Regel 5: wieder Vorbereiten, und Heute sagt warum
    const [setting] = (
      await db.execute<{ level: string }>(sql`
        select level from worker_setting where user_id = ${anna} and agent_key = 'routine_replies'`)
    ).rows;
    expect(setting?.level).toBe('prepare');
    const due = dueListSchema.parse((await call('GET', '/start/due')).body);
    expect(due.items.find((item) => item.kind === 'autonomy_reset')).toMatchObject({
      detail: 'routine_replies',
      href: '/mein-agent',
      autonomy: { level: 'prepare', reason: 'zurueckgenommen' },
    });
  });

  it('nach dem Versand ist nichts mehr zurückzunehmen; ein Mandat mit Obergrenze bereitet nur vor', async () => {
    await setLevel('do');
    const { mailId } = await receive({
      subject: 'Zertifikat ISO 14001',
      body: 'Hallo Anna,\nbeigefügt das neue Zertifikat.\nKim',
      attachments: ['ISO-14001.pdf'],
    });
    const draft = await draftOf(mailId);
    const [mail] = await outbox(draft?.id as string);
    // Der E-Mail-Job hat sie gesendet
    await db.execute(sql`update outbox_event set processed_at = now() where id = ${mail?.id}`);
    const done = doneListSchema.parse((await call('GET', '/erledigt')).body);
    const row = done.rows.find(
      (entry) => entry.action === 'routine_reply' && entry.subject === 'Zertifikat ISO 14001',
    );
    expect(row?.undo).toEqual({ possible: false, blocker: 'gesendet' });
    expect((await call('POST', `/erledigt/${row?.id}/zuruecknehmen`)).status).toBe(409);

    await db.insert(schema.mandate).values({
      relationshipId,
      version: 1,
      status: 'confirmed',
      autonomyCaps: { routine_replies: 'prepare' },
      createdBy: anna,
      createdByName: 'Anna Berg',
      confirmedBy: anna,
      confirmedByName: 'Anna Berg',
      confirmedAt: new Date(),
    });
    expect(
      (
        await receive({
          subject: 'Datenblatt',
          body: 'Hallo Anna, anbei das aktuelle Datenblatt.',
          attachments: ['Datenblatt.pdf'],
        })
      ).outcome,
    ).toBe('prepared');
  });
});
