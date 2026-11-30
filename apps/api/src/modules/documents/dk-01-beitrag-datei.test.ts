import { existsSync } from 'node:fs';
import { join } from 'node:path';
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
  meetingDocumentsSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileStoreDir } from '../../common/file-store.js';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { rheintalCapacityPlan, samplePdf } from '../../testing/sample-files.js';
import { SoftPasskey } from '../../testing/soft-passkey.js';
import { startTestApp } from '../../testing/test-app.js';
import { relyingParty } from '../confirm-links/passkeys.js';

// K3-d.2 (BE-01, DK-01, E-K3-22, E-K3-26) gegen den JBP Rheintal im Demo-Mandanten Hollmann:
// - Der Qualitätsbericht Oktober aus dem Seed bekommt mit der Agenda seinen Punkt (2).
// - Mia Kuhn (Konto bei Rheintal) lädt den Kapazitätsplan auf ihrer Terminseite hoch: geteilt,
//   Punkt 6, und der Beitrag von Rheintal dort liegt mit der Datei vor (ersetzt den Fund).
// - Lea Brandt sendet ihren Beitrag per Link nur als Datei; erst das Senden legt sie ab.
// - Jonas Feld lädt seinen Bedarf 2028 intern hoch; seine Anfrage liegt danach vor.
describe('K3-d.2 Dateien als Beitrag (Hollmann, JBP Rheintal)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const relationshipId =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const jbp = '4e0a0000-0000-7000-8000-000000000501';
  const buyerBase = `/suppliers/${relationshipId}/termine/${jbp}/unterlagen`;
  const supplierBase = `/kunden/${relationshipId}/termine/${jbp}/unterlagen`;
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
  async function upload(
    user: string,
    path: string,
    name: string,
    bytes: Uint8Array,
    point?: string,
  ) {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(bytes)]), name);
    if (point) form.append('agendaItemId', point);
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await app.signToken({ subject: user })}` },
      body: form,
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  const contribution = async (position: number, side: string) =>
    (
      await db.execute<{
        status: string;
        person_name: string | null;
        found_ref: { objectType: string; objectId: string; title: string } | null;
      }>(sql`
        select c.status, c.person_name, c.found_ref from contribution c
        join meeting_agenda_item a on a.id = c.agenda_item_id
        where c.meeting_id = ${jbp} and a.position = ${position} and c.side = ${side}`)
    ).rows[0];

  /** Link aus der Mail, Code, Passkey: die Sitzung der Person (BL-01) */
  async function linkSession(email: string) {
    const [row] = (
      await db.execute<{ link: string }>(sql`
        select email_link as link from outbox_event
        where org_id = ${hollmann.org.id} and email_template = 'contribution_link'
          and email_recipient = ${email}
        order by id desc limit 1`)
    ).rows;
    const token = (row?.link ?? '').replace('/b/', '');
    const post = (path: string, body?: unknown) =>
      fetch(`${app.baseUrl}/api/bestaetigen/${token}${path}`, {
        method: 'POST',
        headers: body !== undefined ? { 'content-type': 'application/json' } : {},
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      }).then(async (response) => (await response.json()) as unknown);
    await post('/code');
    const [code] = (
      await db.execute<{ code: string }>(sql`
        select email_title as code from outbox_event
        where org_id = ${hollmann.org.id} and email_template = 'confirm_code'
          and email_recipient = ${email}
        order by id desc limit 1`)
    ).rows;
    const registration = confirmRegistrationSchema.parse(
      await post('/code/pruefen', { code: code?.code ?? '' }),
    ).registration;
    const session = confirmSessionSchema.parse(
      await post('/passkey', { response: new SoftPasskey().register(registration, origin) }),
    ).session;
    return { token, session };
  }

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    // Drehbuch K3 Schritt 2: Agenda freigegeben, Anfragen raus (K3-c.2)
    const briefing = `/suppliers/${relationshipId}/termine/${jbp}/briefing/freigabe`;
    const preview = agendaReleaseSchema.parse((await call(janLuka, 'GET', briefing)).body);
    expect((await call(janLuka, 'POST', briefing, { token: preview.token, skip: [] })).status).toBe(
      200,
    );
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('der Qualitätsbericht aus dem Seed bekommt mit der Agenda Punkt 2, geteilt', async () => {
    const state = meetingDocumentsSchema.parse((await call(janLuka, 'GET', buyerBase)).body);
    expect(state.documents).toEqual([
      expect.objectContaining({
        title: 'Qualitätsbericht Oktober 2026',
        kind: 'pdf',
        pages: 4,
        shared: true,
        agendaPosition: 2,
        assignedBy: 'reziproq',
        uploadedByName: 'Tom Weber',
        uploadedBySide: 'supplier',
      }),
    ]);
    // Auch Rheintal sieht ihn auf der eigenen Terminseite
    const supplier = meetingDocumentsSchema.parse(
      (await call(supplierPeople.miaKuhn.id, 'GET', supplierBase)).body,
    );
    expect(supplier.documents.map((entry) => entry.title)).toEqual([
      'Qualitätsbericht Oktober 2026',
    ]);
  });

  it('E-K3-26: Mia Kuhn lädt den Kapazitätsplan hoch; Punkt 6 von Rheintal liegt damit vor', async () => {
    expect((await contribution(6, 'supplier'))?.found_ref?.objectType).not.toBe('document');
    const uploaded = await upload(
      supplierPeople.miaKuhn.id,
      supplierBase,
      'Rheintal_Kapazitaet_2028.pptx',
      rheintalCapacityPlan(),
    );
    expect(uploaded.status).toBe(200);
    const plan = meetingDocumentsSchema
      .parse(uploaded.body)
      .documents.find((entry) => entry.title === 'Kapazitätsplan 2028');
    expect(plan).toMatchObject({
      shared: true,
      agendaPosition: 6,
      assignedBy: 'reziproq',
      shownPages: 5,
      pages: 6,
      fontPages: [3],
      uploadedByName: 'Mia Kuhn',
      uploadedBySide: 'supplier',
    });
    expect(await contribution(6, 'supplier')).toEqual({
      status: 'liegt_vor',
      person_name: 'Mia Kuhn',
      found_ref: {
        objectType: 'document',
        objectId: plan?.id,
        title: 'Kapazitätsplan 2028 von Mia Kuhn',
      },
    });
    // Hollmann sieht die Datei geteilt und im Briefing die neue Fundstelle
    const buyer = meetingDocumentsSchema.parse((await call(janLuka, 'GET', buyerBase)).body);
    expect(buyer.documents.find((entry) => entry.id === plan?.id)?.shared).toBe(true);
    const brief = meetingBriefSchema.parse(
      (await call(janLuka, 'GET', `/suppliers/${relationshipId}/termine/${jbp}/briefing`)).body,
    );
    const point6 = brief.contributions.find(
      (entry) => entry.agendaPosition === 6 && entry.side === 'supplier',
    );
    expect(point6).toMatchObject({
      status: 'liegt_vor',
      person: 'Mia Kuhn',
      found: { title: 'Kapazitätsplan 2028 von Mia Kuhn', date: '2026-11-23' },
    });
  });

  it('interne Unterlagen von Hollmann sieht Rheintal nicht', async () => {
    const internal = await upload(
      janLuka,
      buyerBase,
      'Notiz_Verhandlung.pdf',
      samplePdf([['Spielraum Preis', 'Bis 3 % nachgeben, wenn die Prognose kommt']]),
    );
    expect(internal.status).toBe(200);
    const supplier = meetingDocumentsSchema.parse(
      (await call(supplierPeople.miaKuhn.id, 'GET', supplierBase)).body,
    );
    expect(supplier.documents.map((entry) => entry.title)).not.toContain('Spielraum Preis');
  });

  it('BE-01: Lea Brandt sendet ihren Beitrag per Link als Datei; erst das Senden legt sie ab', async () => {
    const { token, session } = await linkSession(supplierPeople.leaBrandt.email);
    const view = confirmLinkViewSchema.parse(
      await (
        await fetch(`${app.baseUrl}/api/bestaetigen/${token}`, {
          headers: { [confirmSessionHeader]: session },
        })
      ).json(),
    );
    const request = view.contributions?.[0];
    expect(request?.title).toBe('Kupferentwicklung');
    const before = await db.execute(
      sql`select 1 from document where uploaded_by_name = 'Lea Brandt'`,
    );
    expect(before.rows).toEqual([]);
    // Eine Datei zu einer fremden Anfrage geht nicht
    const foreign = new FormData();
    foreign.append('answers', JSON.stringify({}));
    foreign.append(
      'datei_4e0a0000-0000-7000-8000-000000000000',
      new Blob([new Uint8Array(samplePdf([['x']]))]),
      'x.pdf',
    );
    const refused = await fetch(`${app.baseUrl}/api/bestaetigen/${token}/beitrag`, {
      method: 'POST',
      headers: { [confirmSessionHeader]: session },
      body: foreign,
    });
    expect(refused.status).toBe(400);
    const form = new FormData();
    form.append('answers', JSON.stringify({}));
    form.append(
      `datei_${request?.id}`,
      new Blob([
        new Uint8Array(
          samplePdf([
            ['Kupfer aus Sicht Rheintal', 'Kupferanteil am Preis 38 %'],
            ['Klausel', 'Basis 10/2026 reicht, Schwelle 5 % passt'],
          ]),
        ),
      ]),
      'Kupfer_Rheintal.pdf',
    );
    const sent = await fetch(`${app.baseUrl}/api/bestaetigen/${token}/beitrag`, {
      method: 'POST',
      headers: { [confirmSessionHeader]: session },
      body: form,
    });
    expect(sent.status).toBe(200);
    expect(confirmLinkViewSchema.parse(await sent.json()).status).toBe('used');
    const point5 = await contribution(5, 'supplier');
    expect(point5).toMatchObject({
      status: 'liegt_vor',
      found_ref: { objectType: 'document', title: 'Kupfer aus Sicht Rheintal von Lea Brandt' },
    });
    const [document] = (
      await db.execute<{ file_key: string; visibility: string; owner_org_id: string }>(sql`
        select file_key, visibility, owner_org_id from document
        where id = ${point5?.found_ref?.objectId ?? ''}`)
    ).rows;
    expect(document).toMatchObject({ visibility: 'shared', owner_org_id: hollmann.org.id });
    expect(existsSync(join(fileStoreDir(), document?.file_key ?? 'fehlt'))).toBe(true);
    const buyer = meetingDocumentsSchema.parse((await call(janLuka, 'GET', buyerBase)).body);
    expect(
      buyer.documents.find((entry) => entry.title === 'Kupfer aus Sicht Rheintal'),
    ).toMatchObject({ shared: true, agendaPosition: 5, uploadedByName: 'Lea Brandt', pages: 2 });
  });

  it('Jonas Feld lädt seinen Bedarf 2028 intern hoch; seine Anfrage liegt danach vor', async () => {
    const state = meetingDocumentsSchema.parse((await call(janLuka, 'GET', buyerBase)).body);
    const point6 = state.agenda.find((item) => item.position === 6);
    const uploaded = await upload(
      hollmannPeople.jonasFeld.id,
      buyerBase,
      'Bedarf_2028.pdf',
      samplePdf([['Bedarf 2028 je Baugruppe', 'Steuerplatinen 150.000 Stück']]),
      point6?.id,
    );
    expect(uploaded.status).toBe(200);
    expect(await contribution(6, 'buyer')).toMatchObject({
      status: 'liegt_vor',
      found_ref: { objectType: 'document', title: 'Bedarf 2028 je Baugruppe von Jonas Feld' },
    });
    const brief = meetingBriefSchema.parse(
      (await call(janLuka, 'GET', `/suppliers/${relationshipId}/termine/${jbp}/briefing`)).body,
    );
    expect(brief.mirror).toEqual({
      buyer: { done: 3, total: 3 },
      supplier: { done: 3, total: 4 },
    });
  });
});
