import { type Database, hollmann, hollmannPeople, hollmannSuppliers, sql } from '@reziproq/db';
import {
  confirmLinkViewSchema,
  confirmRegistrationSchema,
  confirmSessionHeader,
  confirmSessionSchema,
  valueFolderSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { SoftPasskey } from '../../testing/soft-passkey.js';
import { startTestApp } from '../../testing/test-app.js';
import { relyingParty } from '../confirm-links/passkeys.js';

// WK-01 (K4-c.4, E-K4-1, E-K4-12, E-K4-14) gegen Hollmann: Nina Graf (Controlling) bestätigt die Mappe
// „Wirkung freigeben“ per Link, ohne Konto. Erst Code und Passkey, dann sieht der Link die Mappe;
// „Etwas stimmt nicht“ braucht einen Grund und stellt die Monate zurück in Prüfung; entscheidet das
// Controlling in der App, bietet ein offener Link nur noch den Stand; nach erneutem Freigeben
// bestätigt ein neuer Link, R5 nur auf Angabe; danach 436 T€ gesichert.
describe('WK-01 Wirkung bestätigen per Link (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let id = '';
  const janLuka = hollmannPeople.janLuka.id;
  const nina = hollmannPeople.ninaGraf.id;
  const rheintal =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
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
  const outbox = async (template: string) =>
    (
      await db.execute<{ link: string; title: string }>(sql`
        select email_link as link, email_title as title from outbox_event
        where org_id = ${hollmann.org.id} and email_template = ${template}
          and email_recipient = 'nina-graf@hollmann.example'
        order by occurred_at desc, id desc`)
    ).rows;
  const folder = async () =>
    valueFolderSchema.parse((await call(janLuka, 'GET', `/mappe/wert/${id}`)).body);
  /** An das Controlling geben und den neuen Link mit Sitzung öffnen */
  async function releaseAndOpen() {
    const before = await folder();
    expect(
      (await call(janLuka, 'POST', `/mappe/wert/${id}/freigeben`, { token: before.token })).status,
    ).toBe(200);
    const token = (await outbox('value_confirmation'))[0]?.link.replace('/b/', '') ?? '';
    const closed = confirmLinkViewSchema.parse((await link('GET', token)).body);
    expect(closed).toMatchObject({ purpose: 'value_confirmation', stage: 'code', value: null });
    expect((await link('POST', `${token}/code`)).status).toBe(200);
    const [code] = (await outbox('confirm_code')).map((row) => row.title);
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
    return { token, session };
  }

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const [row] = (
      await db.execute<{ id: string }>(sql`select b.id from value_booking b
        join initiative i on i.id = b.initiative_id
        where i.relationship_id = ${rheintal} and i.title = 'Preis Leiterplatten'
          and b.month = '2026-07-01'`)
    ).rows;
    id = row?.id ?? '';
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app?.close();
  });

  it('mit Sitzung zeigt der Link die Mappe; „Etwas stimmt nicht“ nur mit Grund, danach wieder in Prüfung', async () => {
    const { token, session } = await releaseAndOpen();
    const open = confirmLinkViewSchema.parse((await link('GET', token, undefined, session)).body);
    expect(open.value).toMatchObject({
      initiativeTitle: 'Preis Leiterplatten',
      state: 'freigegeben',
      cents: 23_990_00,
      planCents: 22_300_00,
      can: { release: false, defer: false, confirm: true },
    });
    expect(open.value?.months).toHaveLength(3);
    // Ohne gültige Sitzung keine Entscheidung; die Seite meldet sich neu an
    expect(
      await link('POST', `${token}/wert`, { result: 'confirmed', realized: false }, 'alt'),
    ).toMatchObject({ status: 409, body: { code: 'sitzung_abgelaufen' } });
    expect(
      (await link('POST', `${token}/wert`, { result: 'declined', reason: '' }, session)).status,
    ).toBe(400);
    const declined = confirmLinkViewSchema.parse(
      (
        await link(
          'POST',
          `${token}/wert`,
          { result: 'declined', reason: 'Menge September fehlt im Nachweis' },
          session,
        )
      ).body,
    );
    expect(declined).toMatchObject({ status: 'used', result: 'declined' });
    const back = await folder();
    expect(back).toMatchObject({
      state: 'in_pruefung',
      rejection: { reason: 'Menge September fehlt im Nachweis', byName: 'Nina Graf' },
      can: { release: true },
    });
    // Ein genutzter Link nimmt nichts mehr an
    expect(
      (await link('POST', `${token}/wert`, { result: 'confirmed', realized: false }, session))
        .status,
    ).toBe(409);
  });

  it('entscheidet das Controlling in der App, bietet der offene Link kein Bestätigen mehr', async () => {
    const { token, session } = await releaseAndOpen();
    expect(
      (
        await call(nina, 'POST', `/mappe/wert/${id}/bestaetigen`, {
          result: 'declined',
          reason: 'Erst den Nachweis für September',
        })
      ).status,
    ).toBe(200);
    const stale = confirmLinkViewSchema.parse((await link('GET', token, undefined, session)).body);
    expect(stale).toMatchObject({ status: 'open', value: { state: 'in_pruefung' } });
    expect(stale.value?.can.confirm).toBe(false);
    expect(
      (await link('POST', `${token}/wert`, { result: 'confirmed', realized: false }, session))
        .status,
    ).toBe(409);
  });

  it('nach erneutem Freigeben bestätigt ein neuer Link; R5 nur auf Angabe; 436 T€ gesichert', async () => {
    const { token, session } = await releaseAndOpen();
    const done = confirmLinkViewSchema.parse(
      (await link('POST', `${token}/wert`, { result: 'confirmed', realized: false }, session)).body,
    );
    expect(done).toMatchObject({ status: 'used', result: 'confirmed' });
    expect(await folder()).toMatchObject({
      state: 'bestaetigt',
      confirmation: { byName: 'Nina Graf', realized: false },
      securedNowCents: 435_990_00,
    });
    const [level] = (
      await db.execute<{ level: number }>(sql`select s.to_level as level from maturity_step s
        join initiative i on i.id = s.initiative_id
        where i.relationship_id = ${rheintal} and i.title = 'Preis Leiterplatten'
        order by s.decided_at desc, s.to_level desc limit 1`)
    ).rows;
    expect(level?.level).toBe(4);
  });
});
