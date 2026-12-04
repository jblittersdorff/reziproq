import { hollmann, hollmannPeople, hollmannSuppliers, sql, supplierPeople } from '@reziproq/db';
import {
  akteSharedSchema,
  colleagueInvitationsSchema,
  supplierContributionsSchema,
  supplierTodaySchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// LP-01 (K5-b.3b, T5-01): Heute bei Rheintal Elektronik am Mo 23.11. Zusagen, die Hollmann
// eingetragen hat, warten auf Rheintal; Kim Kaiser bestätigt sie in der App, bindend nur mit dem
// Token des gezeigten Stands. Hollmann erreicht weder Heute des Lieferanten noch das Bestätigen.

const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
if (!rheintal) throw new Error('Rheintal fehlt im Seed');
const akte = rheintal.relationshipId;
const kim = supplierPeople.kimKaiser.id;

describe('LP-01 Heute beim Lieferanten (Rheintal)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;

  async function call(path: string, subject = kim, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        authorization: `Bearer ${await app.signToken({ subject })}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json()) as unknown };
  }

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T5-01: Heute zeigt die Zusagen von Hollmann, die auf Rheintal warten, und die Woche', async () => {
    const response = await call('/heute/lieferant');
    expect(response.status).toBe(200);
    const today = supplierTodaySchema.parse(response.body);
    expect(today.today).toBe('2026-11-23');
    const first = today.focus[0];
    expect(first).toMatchObject({
      kind: 'confirm',
      relationshipId: akte,
      customer: 'Hollmann Antriebe',
    });
    expect(first?.kind === 'confirm' && first.commitments.length).toBeGreaterThan(0);
    expect(
      today.week.every((entry) => entry.date >= '2026-11-23' && entry.date <= '2026-11-30'),
    ).toBe(true);
  });

  it('Bestätigen: veralteter Stand gibt 409, mit Token bestätigt; danach wartet nichts mehr', async () => {
    const today = supplierTodaySchema.parse((await call('/heute/lieferant')).body);
    const item = today.focus.find((entry) => entry.kind === 'confirm');
    if (item?.kind !== 'confirm') throw new Error('Kein Bestätigen im Fokus');
    const ids = item.commitments.map((entry) => entry.id);
    const path = `/kunden/${akte}/zusagen/bestaetigen`;
    expect((await call(path, kim, { ids, token: 'alt' })).status).toBe(409);
    expect((await call(path, hollmannPeople.janLuka.id, { ids, token: item.token })).status).toBe(
      403,
    );
    const confirmed = await call(path, kim, { ids, token: item.token });
    expect(confirmed).toEqual({ status: 200, body: { confirmed: ids.length } });
    // Die Akte zeigt sie nicht mehr als wartend, der Verlauf nennt Kim Kaiser
    const shared = akteSharedSchema.parse((await call(`/kunden/${akte}/gemeinsam`)).body);
    expect(
      shared.commitments.filter((entry) => ids.includes(entry.id)).map((entry) => entry.state),
    ).not.toContain('awaiting_own');
    const events = (
      await app.adminDb.execute<{ actor_name: string }>(sql`
        select actor_name from audit_event
        where object_type = 'commitment' and object_id = ${ids[0] ?? ''} and action = 'approved'`)
    ).rows;
    expect(events.map((row) => row.actor_name)).toContain('Kim Kaiser');
    const after = supplierTodaySchema.parse((await call('/heute/lieferant')).body);
    expect(after.focus.some((entry) => entry.kind === 'confirm')).toBe(false);
  });

  // K5-b.4 (BE-01, T5-12): Tom Weber sendet den angefragten Beitrag in der App statt per Link
  it('Beitrag senden: Anfrage an Rheintal, danach liegt er vor; zweimal geht nicht, Hollmann nie', async () => {
    const jbp = '4e0a0000-0000-7000-8000-000000000501';
    const [item] = (
      await app.adminDb.execute<{ id: string }>(sql`
        insert into meeting_agenda_item (meeting_id, relationship_id, owner_org_id, visibility,
          title, position)
        values (${jbp}, ${akte}, ${hollmann.org.id}, 'shared', 'Prognose, Preis und Lieferzeit', 90)
        returning id`)
    ).rows;
    const [request] = (
      await app.adminDb.execute<{ id: string }>(sql`
        insert into contribution (meeting_id, agenda_item_id, relationship_id, owner_org_id,
          visibility, side, kind, status, title, question, form_schema, person_name)
        values (${jbp}, ${item?.id}, ${akte}, ${hollmann.org.id}, 'shared', 'supplier', 'form',
          'angefragt', 'Machbarkeit 6 Wochen Lieferzeit', 'Sind 6 statt 8 Wochen machbar?',
          ${JSON.stringify([{ key: 'lieferzeit', label: 'Lieferzeit', unit: 'Wochen', hint: null }])}::jsonb,
          'Tom Weber')
        returning id`)
    ).rows;
    const tom = supplierPeople.tomWeber.id;
    const list = supplierContributionsSchema.parse(
      (await call(`/kunden/${akte}/termine/${jbp}/beitraege`, tom)).body,
    );
    expect(list.contributions.map((entry) => [entry.title, entry.status])).toEqual([
      ['Machbarkeit 6 Wochen Lieferzeit', 'angefragt'],
    ]);
    const path = `/kunden/${akte}/beitraege/${request?.id}`;
    expect(
      (await call(path, hollmannPeople.janLuka.id, { answers: { lieferzeit: '6' } })).status,
    ).toBe(403);
    const sent = await call(path, tom, { answers: { lieferzeit: '6 ab Q2 2027' } });
    expect(sent.status).toBe(200);
    expect(supplierContributionsSchema.parse(sent.body).contributions[0]).toMatchObject({
      status: 'liegt_vor',
      answer: { lieferzeit: '6 ab Q2 2027' },
    });
    expect((await call(path, tom, { answers: { lieferzeit: '7' } })).status).toBe(409);
  });

  // K5-b.5 (T5-03): Person einladen in die Akte; einladen dürfen Admin, Sponsor und Key Account
  it('Person einladen: Kim lädt ein, doppelt geht nicht, Mitglied und Hollmann dürfen nicht', async () => {
    const path = `/kunden/${akte}/einladungen`;
    const body = { email: 'neu@rheintal.example', firstName: 'Nora', teamRole: 'member' };
    const invited = await call(path, kim, body);
    expect(invited.status).toBe(201);
    expect(colleagueInvitationsSchema.parse(invited.body)).toMatchObject({
      invitations: [{ email: 'neu@rheintal.example', teamRole: 'member', status: 'open' }],
      canInvite: true,
    });
    expect((await call(path, kim, body)).status).toBe(409);
    const lea = supplierPeople.leaBrandt.id;
    expect(colleagueInvitationsSchema.parse((await call(path, lea)).body).canInvite).toBe(false);
    expect((await call(path, lea, { ...body, email: 'zwei@rheintal.example' })).status).toBe(403);
    expect((await call(path, hollmannPeople.janLuka.id)).status).toBe(403);
  });

  it('Hollmann erreicht Heute des Lieferanten nicht', async () => {
    expect((await call('/heute/lieferant', hollmannPeople.janLuka.id)).status).toBe(403);
  });
});
