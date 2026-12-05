import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import {
  confirmLinkViewSchema,
  confirmRegistrationSchema,
  confirmSessionHeader,
  confirmSessionSchema,
  roadmapListSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { SoftPasskey } from '../../testing/soft-passkey.js';
import { startTestApp } from '../../testing/test-app.js';
import { relyingParty } from '../confirm-links/passkeys.js';

// WZ-01 (K8-b.3, E-K8-13, T8-16): Reziproq bereitet die Roadmap-Anfrage an Rheintal vor (nur
// intern); ein Text mit Interna wird abgewiesen; Sara Ost gibt mit Token frei, der Link geht an die
// Person. Der Link zeigt nur den freigegebenen Text; die Antwort steht danach als Quelle in Teil 2.

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const rheintal = '4e0a0000-0000-7000-8000-000000000301';

describe('WZ-01 Roadmap-Anfrage', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const { saraOst } = hollmannPeople;
  const origin = () => relyingParty().origin;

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
  /** Der Link steht nur in der Mail an die Person */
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
          response: new SoftPasskey().register(registration, origin()),
        })
      ).body,
    ).session;
  }
  const visibility = async (id: string) =>
    (
      await db.execute<{ visibility: string }>(sql`
        select visibility from roadmap_request where id = ${id}`)
    ).rows[0]?.visibility;

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T8-16: nur der freigegebene Text geht hinaus; die Antwort ist Quelle in Teil 2', async () => {
    const base = `/warengruppen/${leiterplatten}/roadmaps`;
    const before = roadmapListSchema.parse((await call(saraOst.id, 'GET', base)).body);
    expect(before.canRequest).toBe(true);
    expect(before.candidates.map((entry) => entry.relationshipId)).toContain(rheintal);
    const prepared = roadmapListSchema.parse(
      (await call(saraOst.id, 'POST', base, { relationshipId: rheintal })).body,
    );
    const draft = prepared.requests.find((entry) => entry.relationshipId === rheintal);
    expect(draft).toMatchObject({ status: 'entwurf' });
    if (!draft?.personEmail) throw new Error('Ansprechpartner fehlt');
    expect(await visibility(draft.id)).toBe('internal');
    expect(draft.question).not.toMatch(/Anteil|Hypothese|Soll-Kosten/i);

    // Interna im Text: abgewiesen, nichts geht hinaus
    const token = async () =>
      ((await call(saraOst.id, 'POST', `${base}/${draft.id}/token`)).body as { confirm: string })
        .confirm;
    const leaking = await call(saraOst.id, 'POST', `${base}/${draft.id}/freigabe`, {
      token: await token(),
      question: 'Bitte nennt eure Roadmap und euren Anteil an unserem Bedarf 2028.',
      fields: draft.fields,
      dueOn: draft.dueOn,
    });
    expect(leaking.status).toBe(400);
    expect(await visibility(draft.id)).toBe('internal');

    // Freigeben mit Token: geteilt, Link an die Person
    const released = roadmapListSchema.parse(
      (
        await call(saraOst.id, 'POST', `${base}/${draft.id}/freigabe`, {
          token: await token(),
          question: draft.question,
          fields: draft.fields,
          dueOn: draft.dueOn,
        })
      ).body,
    );
    expect(released.requests.find((entry) => entry.id === draft.id)?.status).toBe('angefragt');
    expect(await visibility(draft.id)).toBe('shared');

    // Der Link zeigt nur die freigegebene Anfrage
    const linkToken = await tokenFor(draft.personEmail);
    expect(linkToken).not.toBe('');
    const session = await signUp(linkToken, draft.personEmail);
    const view = confirmLinkViewSchema.parse(
      (await link('GET', linkToken, undefined, session)).body,
    );
    expect(view.purpose).toBe('roadmap');
    expect(view.roadmap).toMatchObject({ question: draft.question, status: 'angefragt' });
    expect(JSON.stringify(view)).not.toMatch(/Hypothese|Soll-Kosten|Anteil|Szenario/i);

    // Antwort per Link, danach Quelle in Teil 2
    const answered = await link(
      'POST',
      `${linkToken}/roadmap`,
      { answer: { kapazitaet: '1,8', technologie: 'Ultra-HDI ab 2027' } },
      session,
    );
    expect(answered.status).toBe(200);
    const after = roadmapListSchema.parse((await call(saraOst.id, 'GET', base)).body);
    expect(after.requests.find((entry) => entry.id === draft.id)).toMatchObject({
      status: 'beantwortet',
      answer: { kapazitaet: '1,8', technologie: 'Ultra-HDI ab 2027' },
    });
  });
});
