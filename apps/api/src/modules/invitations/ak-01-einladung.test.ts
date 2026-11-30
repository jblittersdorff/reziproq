import {
  demoInvitationTokens,
  hollmann,
  hollmannPeople,
  hollmannStart,
  sql,
  supplierPeople,
} from '@reziproq/db';
import {
  invitationListSchema,
  invitationSendTokenSchema,
  publicInvitationSchema,
  reviewStackSchema,
  todayAllSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { InvitationDraftsService } from './invitation-drafts.js';

// AK-01 (K2-f.4, E-K2-47 bis E-K2-50, T2-I24, LP-01 T5-LP3): Rheintal in Reziproq. Lea Brandt ist
// eingeladen bis Di 24.11. und wurde heute erinnert; für Nils Ott (8D-Bericht Charge 4711, zweimal
// erinnert) liegt ein Entwurf in Kurz prüfen von Jan-Luka. Übernehmen legt die Einladung bereit,
// gesendet wird nur mit Token. Am Tag vor dem Ablauf erinnert Reziproq mit einem zweiten Link.
describe('AK-01 Einladung als Entwurf (K2-f.4)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  let rheintal: string;
  let contacts: Record<string, string>;
  let draftId: string;
  let nilsLink: string;
  const janLuka = hollmannPeople.janLuka;
  const kim = supplierPeople.kimKaiser.id;

  async function call(method: string, path: string, body?: unknown, subject = janLuka.id) {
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
  async function publicCall(method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : {},
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  const list = async () =>
    invitationListSchema.parse((await call('GET', `/suppliers/${rheintal}/einladungen`)).body);
  const stack = async () => reviewStackSchema.parse((await call('GET', '/kurz-pruefen')).body);
  const sendTopics = async () =>
    todayAllSchema
      .parse((await call('GET', '/heute/alles')).body)
      .forYou.filter((topic) => topic.item?.kind === 'invitation_send')
      .map((topic) => topic.title);
  const preview = async (token: string) => {
    const response = await publicCall('GET', `/einladungen/${token}`);
    return response.status === 200 ? publicInvitationSchema.parse(response.body) : response;
  };
  const setClock = (at: string) =>
    app.adminDb.execute(
      sql`update organization set demo_now = ${at}::timestamptz where id = ${hollmann.org.id}`,
    );
  const run = () => app.app.get(InvitationDraftsService).runDaily([hollmann.org.id]);
  const mails = async (recipient: string) =>
    (
      await app.adminDb.execute<{
        email_link: string;
        email_message: string | null;
        email_first_name: string | null;
        email_sender: string | null;
      }>(sql`
        select email_link, email_message, email_first_name, email_sender from outbox_event
        where email_template = 'supplier_invitation' and email_recipient = ${recipient}
        order by id`)
    ).rows;

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
    const [row] = (
      await app.adminDb.execute<{ id: string }>(sql`
        select r.id from relationship r join organization o on o.id = r.supplier_org_id
        where r.buyer_org_id = ${hollmann.org.id} and o.name = 'Rheintal Elektronik'`)
    ).rows;
    if (!row) throw new Error('Rheintal fehlt im Seed');
    rheintal = row.id;
    contacts = Object.fromEntries(
      (
        await app.adminDb.execute<{ id: string; name: string }>(sql`
          select id, name from supplier_contact where relationship_id = ${rheintal}`)
      ).rows.map((entry) => [entry.name, entry.id]),
    );
  }, hollmannTimeout);

  afterAll(async () => {
    await setClock(hollmannStart.toISOString());
    await call('POST', '/demo/regie/zuruecksetzen');
    await release?.();
    await app.close();
  });

  it('T2-I24, E-K2-50: Lea Brandt eingeladen bis 24.11., Reziproq erinnert heute; Nils Ott als Entwurf', async () => {
    const state = await list();
    expect(state.invitations).toMatchObject([
      {
        name: 'Lea Brandt',
        email: supplierPeople.leaBrandt.email,
        status: 'open',
        teamRole: 'member',
        remindsToday: true,
        expiresAt: '2026-11-24T08:12:00.000Z',
      },
    ]);
    const nils = state.suggestions.find((entry) => entry.name === 'Nils Ott');
    expect(nils).toMatchObject({ id: contacts['Nils Ott'], function: 'Qualität' });
    expect(nils?.draft).toMatchObject({ state: 'draft', owner: janLuka.name });
    draftId = nils?.draft?.id ?? '';
    expect(nils?.draft?.review).toBe(`/kurz-pruefen?entwurf=${draftId}`);
    // Lea Brandt ist eingeladen und steht nicht mehr unter den Vorschlägen
    expect(state.suggestions.map((entry) => entry.name)).not.toContain('Lea Brandt');
    expect(state.ready).toEqual([]);
    // Beide Links von Lea Brandt gelten; die Seite nennt, wer einlädt, Rolle und Ablauf
    for (const token of [demoInvitationTokens.leaBrandt, demoInvitationTokens.leaBrandtReminder]) {
      expect(await preview(token)).toMatchObject({
        status: 'open',
        customer: hollmann.org.name,
        inviter: janLuka.name,
        teamRole: 'member',
        expiresAt: '2026-11-24T08:12:00.000Z',
      });
    }
    // Der Lauf legt keinen zweiten Entwurf an und erinnert Lea Brandt nicht noch einmal
    expect(await run()).toBe(0);
    expect(await mails(supplierPeople.leaBrandt.email)).toEqual([]);
  });

  it('E-K2-47: Kurz prüfen zeigt Anlass mit Quellen, Rolle, Ablauf und die Mail', async () => {
    const items = (await stack()).items.filter((item) => item.kind === 'invitation');
    expect(items).toHaveLength(1);
    const [card] = items;
    expect(card).toMatchObject({
      sourceId: draftId,
      title: 'Nils Ott in Reziproq einladen',
      adjust: 'text',
      href: `/beziehungen/${rheintal}/profil#team`,
      lines: [
        'Nils Ott verantwortet „8D-Bericht Charge 4711“, fällig 05.11., zweimal erinnert',
        'Rolle bei Rheintal Elektronik: Mitglied (Qualität), beim Annehmen änderbar',
        'Nils Ott sieht danach Gemeinsam, nie Nur für dich',
      ],
      invitation: {
        name: 'Nils Ott',
        teamRole: 'member',
        // Heute Mo 23.11. gesendet, gilt der Link bis Mo 30.11.
        validUntil: '2026-11-30',
      },
    });
    expect(card?.text).toContain('Du verantwortest „8D-Bericht Charge 4711“.');
    expect(card?.sources).toEqual(
      expect.arrayContaining([
        'Zusage „8D-Bericht Charge 4711“',
        'Kontakt Nils Ott',
        'Akte Rheintal Elektronik',
      ]),
    );
    expect(card?.invitation?.mail.subject).toBe('Einladung zur Zusammenarbeit: Hollmann Antriebe');
    expect(card?.invitation?.mail.text).toContain('‹persönlicher Link›');
    expect(card?.invitation?.mail.text).toContain('Hallo Nils');
  });

  it('E-K2-48: Übernehmen (mit eigener Nachricht) legt bereit; Heute nennt „Einladung an Nils Ott senden“', async () => {
    const card = (await stack()).items.find((item) => item.kind === 'invitation');
    const message = 'Hallo Nils, so sehen wir die offenen Punkte gemeinsam. Viele Grüße';
    expect(
      await call('POST', `/kurz-pruefen/${card?.id}`, { decision: 'uebernehmen', text: message }),
    ).toMatchObject({ status: 200, body: { state: 'accepted' } });
    const state = await list();
    expect(state.ready).toMatchObject([
      {
        draftId,
        contactId: contacts['Nils Ott'],
        name: 'Nils Ott',
        teamRole: 'member',
        validUntil: '2026-11-30',
        acceptedBy: janLuka.name,
      },
    ]);
    expect(state.ready[0]?.mail.text).toContain(message);
    expect(state.suggestions.find((entry) => entry.name === 'Nils Ott')?.draft).toMatchObject({
      state: 'ready',
      review: null,
    });
    expect(await sendTopics()).toEqual(['Einladung an Nils Ott senden']);
    // Noch geht nichts hinaus
    expect(await mails(supplierPeople.nilsOtt.email)).toEqual([]);
  });

  it('E-K2-48: Senden nur mit Token; danach ist Nils Ott eingeladen, mit Rolle und Nachricht', async () => {
    const path = `/suppliers/${rheintal}/einladungen`;
    expect(
      (
        await call('POST', `${path}/senden`, {
          draftId,
          token: '00000000-0000-4000-8000-000000000000',
        })
      ).status,
    ).toBe(403);
    // Rheintal holt keinen Token beim Käufer
    expect((await call('POST', `${path}/senden-token`, { draftId }, kim)).status).toBe(403);
    const token = invitationSendTokenSchema.parse(
      (await call('POST', `${path}/senden-token`, { draftId })).body,
    );
    const sent = await call('POST', `${path}/senden`, { draftId, token: token.send });
    expect(sent.status).toBe(200);
    const state = invitationListSchema.parse(sent.body);
    expect(state.ready).toEqual([]);
    expect(state.invitations.find((entry) => entry.name === 'Nils Ott')).toMatchObject({
      status: 'open',
      teamRole: 'member',
      remindsToday: false,
      // Fachzeit: sieben Tage ab Mo 23.11., 07:30
      expiresAt: '2026-11-30T06:30:00.000Z',
    });
    // Ein Token gilt einmal
    expect((await call('POST', `${path}/senden`, { draftId, token: token.send })).status).toBe(403);
    const [mail] = await mails(supplierPeople.nilsOtt.email);
    expect(mail).toMatchObject({
      email_first_name: 'Nils',
      email_message: 'Hallo Nils, so sehen wir die offenen Punkte gemeinsam. Viele Grüße',
      email_sender: janLuka.name,
    });
    nilsLink = mail?.email_link.replace('/einladung/', '') ?? '';
    expect(await preview(nilsLink)).toMatchObject({
      status: 'open',
      inviter: janLuka.name,
      teamRole: 'member',
    });
    expect(await sendTopics()).toEqual([]);
    const [draft] = (
      await app.adminDb.execute<{ object_type: string; author_kind: string }>(sql`
        select object_type, author_kind from ai_draft where id = ${draftId}`)
    ).rows;
    expect(draft).toEqual({ object_type: 'invitation', author_kind: 'mit_reziproq' });
  });

  it('E-K2-47: „Einladen“ an einem Ansprechpartner legt den Entwurf von Hand an', async () => {
    const path = `/suppliers/${rheintal}/einladungen/vorbereiten`;
    const first = await call('POST', path, { contactId: contacts['Tom Weber'] });
    expect(first.status).toBe(200);
    const manual = (first.body as { draftId: string }).draftId;
    // Ein zweites „Einladen“ öffnet denselben Entwurf
    expect((await call('POST', path, { contactId: contacts['Tom Weber'] })).body).toEqual({
      draftId: manual,
    });
    const card = (await stack()).items.find((item) => item.sourceId === manual);
    expect(card).toMatchObject({
      title: 'Tom Weber in Reziproq einladen',
      // Key Account aus der Funktion
      invitation: { teamRole: 'sro' },
    });
    // Eingeladene und Rheintal selbst: nein
    expect((await call('POST', path, { contactId: contacts['Lea Brandt'] })).status).toBe(409);
    expect((await call('POST', path, { contactId: contacts['Tom Weber'] }, kim)).status).toBe(403);
  });

  it('E-K2-50, T5-LP3: am Tag vor dem Ablauf ein zweiter Link; abgelaufen lässt sich nicht annehmen', async () => {
    // So 29.11., 06:00 in Berlin: Nils Otts Einladung läuft am Mo 30.11. ab
    await setClock('2026-11-29T05:00:00.000Z');
    try {
      await run();
      const sent = await mails(supplierPeople.nilsOtt.email);
      expect(sent).toHaveLength(2);
      expect(sent[1]?.email_message).toMatch(
        /^Zur Erinnerung: Die Einladung läuft morgen ab\. Hallo Nils/,
      );
      const reminder = sent[1]?.email_link.replace('/einladung/', '') ?? '';
      expect(reminder).not.toBe(nilsLink);
      // Beide Links gelten bis zum selben Zeitpunkt
      for (const token of [nilsLink, reminder]) {
        expect(await preview(token)).toMatchObject({
          status: 'open',
          expiresAt: '2026-11-30T06:30:00.000Z',
        });
      }
      const state = await list();
      expect(state.invitations.find((entry) => entry.name === 'Nils Ott')?.remindsToday).toBe(true);
      // Nur einmal
      await run();
      expect(await mails(supplierPeople.nilsOtt.email)).toHaveLength(2);
      // Lea Brandts Einladung ist seit Di 24.11. abgelaufen, auch über den Link der Erinnerung
      expect(state.invitations.find((entry) => entry.name === 'Lea Brandt')?.status).toBe(
        'expired',
      );
      expect(await preview(demoInvitationTokens.leaBrandtReminder)).toMatchObject({
        status: 'expired',
      });
      expect(
        (
          await publicCall('POST', `/einladungen/${demoInvitationTokens.leaBrandt}/annahme`, {
            name: 'Lea Brandt',
            teamRole: 'member',
          })
        ).status,
      ).toBe(410);
    } finally {
      await setClock(hollmannStart.toISOString());
    }
  });
});
