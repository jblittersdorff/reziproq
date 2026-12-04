import { hollmannPeople, hollmannSuppliers, sql, supplierPeople } from '@reziproq/db';
import { dealListSchema, dealSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// DL-01 (K5-c.1): Deal „Prognose gegen Preis“ zwischen Rheintal und Hollmann. Rheintal schlägt vor,
// Hollmann nimmt mit Bedingung an, Rheintal bestätigt; ab 50 T€ bestätigt bei Rheintal eine zweite
// Person (Freigaberegel, T5-LP2). Jede Fassung bleibt und ist auf beiden Seiten gleich (T5-DL1);
// Senden geht nur mit dem Token des gezeigten Stands (T5-19).

const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
if (!rheintal) throw new Error('Rheintal fehlt im Seed');
const akte = rheintal.relationshipId;
const kim = supplierPeople.kimKaiser.id;
const mia = supplierPeople.miaKuhn.id;
const janLuka = hollmannPeople.janLuka.id;

describe('DL-01 Deal zwischen Rheintal und Hollmann', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;

  async function call(path: string, subject: string, body?: unknown, method?: string) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method: method ?? (body ? 'POST' : 'GET'),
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
    // Mia Kuhn ist für diesen Test zweite Sponsorin bei Rheintal
    await app.adminDb.execute(sql`
      update relationship_member set team_role = 'sponsor'
      where relationship_id = ${akte} and user_id = ${mia}`);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('Vorschlag, Annahme mit Bedingung, Bestätigung mit zweiter Person: der Deal gilt', async () => {
    // Nur Sponsor oder Admin des Lieferanten schlägt vor (E-K5-3)
    const proposal = {
      title: 'Prognose gegen Preis',
      terms: [
        { side: 'supplier', text: 'Preis −1,5 % auf alle Teile', from: 'ab 01.04.2027' },
        { side: 'supplier', text: 'Lieferzeit 6 statt 8 Wochen', from: 'ab 01.04.2027' },
        { side: 'buyer', text: 'Prognose 12 Monate, davon 6 verbindlich', from: 'ab Januar 2027' },
      ],
      reason: 'Eilabrufe kosten uns mehr als der Nachlass.',
      answerDue: '2026-12-11',
      value: { amountCents: 6_300_000, currency: 'EUR' },
      authorKind: 'mit_reziproq',
    };
    expect(
      (await call(`/kunden/${akte}/deals`, supplierPeople.leaBrandt.id, proposal)).status,
    ).toBe(403);
    const created = await call(`/kunden/${akte}/deals`, kim, proposal);
    expect(created.status).toBe(201);
    const deal = dealSchema.parse(created.body);
    expect(deal).toMatchObject({ status: 'vorgeschlagen', proposedBySide: 'supplier' });

    // Hollmann sieht denselben Deal mit derselben Fassung und Kennzeichnung
    const seen = dealSchema.parse(
      (await call(`/beziehungen/${akte}/deals/${deal.id}`, janLuka)).body,
    );
    expect(seen.offers).toEqual(deal.offers);
    expect(seen.offers[0]).toMatchObject({ kind: 'vorschlag', authorKind: 'mit_reziproq' });
    expect(seen.next.canAnswer).toBe(true);

    // Annahme mit Bedingung: ohne gültiges Token nicht (T5-19)
    const answer = {
      kind: 'annahme_mit_bedingung',
      terms: [
        { side: 'supplier', text: 'Preis −1,5 % auf alle Teile', from: 'ab 01.04.2027' },
        { side: 'supplier', text: 'Lieferzeit 6 statt 8 Wochen', from: 'ab 01.04.2027' },
        { side: 'buyer', text: 'Prognose 12 Monate, davon 3 verbindlich', from: 'ab Januar 2027' },
        { side: 'buyer', text: 'Laminatbedarf 6 Monate als Vorschau', from: null },
      ],
      reason: 'Drei statt sechs Monate verbindlich, dafür die Laminatvorschau.',
      authorKind: 'mit_reziproq',
    };
    const path = `/beziehungen/${akte}/deals/${deal.id}/antwort`;
    expect((await call(path, janLuka, { ...answer, token: 'alt' })).status).toBe(409);
    const answered = dealSchema.parse(
      (await call(path, janLuka, { ...answer, token: seen.token })).body,
    );
    expect(answered.status).toBe('beantwortet');

    // Freigaberegel: ab 50 T€ bestätigt bei Rheintal eine zweite Person (T5-LP2)
    const rule = await call(
      '/einstellungen/freigaberegel',
      kim,
      { secondPersonFrom: { amountCents: 5_000_000, currency: 'EUR' } },
      'PUT',
    );
    expect(rule.status).toBe(200);
    const theirs = dealSchema.parse((await call(`/kunden/${akte}/deals/${deal.id}`, kim)).body);
    expect(theirs.next.canConfirm).toBe(true);
    const confirmed = dealSchema.parse(
      (
        await call(`/kunden/${akte}/deals/${deal.id}/antwort`, kim, {
          kind: 'bestaetigung',
          value: { amountCents: 6_300_000, currency: 'EUR' },
          token: theirs.token,
        })
      ).body,
    );
    expect(confirmed.status).toBe('wartet_auf_zweite_person');
    expect(confirmed.next.canSecond).toBe(false);
    const second = `/kunden/${akte}/deals/${deal.id}/zweite-freigabe`;
    expect((await call(second, kim, { token: confirmed.token })).status).toBe(403);
    const forMia = dealSchema.parse((await call(`/kunden/${akte}/deals/${deal.id}`, mia)).body);
    const valid = dealSchema.parse((await call(second, mia, { token: forMia.token })).body);
    expect(valid.status).toBe('gilt');
    expect(valid.agreed.map((term) => term.text)).toEqual(answer.terms.map((term) => term.text));

    // Beide Seiten sehen dieselben Fassungen: Vorschlag, Annahme mit Bedingung, Bestätigung
    const final = dealSchema.parse(
      (await call(`/beziehungen/${akte}/deals/${deal.id}`, janLuka)).body,
    );
    expect(final.status).toBe('gilt');
    expect(final.offers.map((offer) => [offer.version, offer.kind, offer.authorKind])).toEqual([
      [1, 'vorschlag', 'mit_reziproq'],
      [2, 'annahme_mit_bedingung', 'mit_reziproq'],
      [3, 'bestaetigung', 'mensch'],
    ]);
    expect(final.offers[2]).toMatchObject({ secondByName: supplierPeople.miaKuhn.name });

    // K5-c.3 (T5-DL3, E-K5-15): je vereinbarter Bedingung eine Zusage, beim Käufer angelegt für
    // Jan-Luka (zuletzt für Hollmann gesendet), von beiden Seiten bestätigt und für beide sichtbar
    expect(final.commitments.map((entry) => [entry.side, entry.title, entry.dueOn])).toEqual([
      ['supplier', 'Preis −1,5 % auf alle Teile', '2027-04-01'],
      ['supplier', 'Lieferzeit 6 statt 8 Wochen', '2027-04-01'],
      ['buyer', 'Prognose 12 Monate, davon 3 verbindlich', '2027-01-01'],
      ['buyer', 'Laminatbedarf 6 Monate als Vorschau', expect.any(String)],
    ]);
    expect(final.commitments.every((entry) => entry.status === 'open')).toBe(true);
    expect(valid.commitments.map((entry) => entry.id)).toEqual(
      final.commitments.map((entry) => entry.id),
    );
    const states = await app.adminDb.execute<{ confirm_state: string; owner_org_id: string }>(sql`
      select confirm_state, owner_org_id from commitment
      where source_type = 'deal' and source_ref = ${deal.id}`);
    expect(states.rows.map((row) => row.confirm_state)).toEqual(Array(4).fill('both_confirmed'));
    expect(new Set(states.rows.map((row) => row.owner_org_id)).size).toBe(1);

    // In Erledigt von Jan-Luka zurücknehmbar; danach entstehen die Zusagen nicht erneut
    const done = (await call('/erledigt', janLuka)).body as {
      rows: { id: string; action: string; count?: number | null; undo: { possible: boolean } }[];
    };
    const row = done.rows.find((entry) => entry.action === 'deal_commitments');
    expect(row).toMatchObject({ count: 4, undo: { possible: true } });
    expect((await call(`/erledigt/${row?.id}/zuruecknehmen`, janLuka, {})).status).toBe(200);
    expect((await call(`/erledigt/${row?.id}/zuruecknehmen`, janLuka, {})).status).toBe(409);
    const after = dealSchema.parse((await call(`/kunden/${akte}/deals/${deal.id}`, kim)).body);
    expect(after).toMatchObject({ status: 'gilt', commitments: [] });
    const list = dealListSchema.parse((await call(`/beziehungen/${akte}/deals`, janLuka)).body);
    expect(list.deals.map((entry) => [entry.title, entry.status])).toEqual([
      ['Prognose gegen Preis', 'gilt'],
    ]);
  });

  it('ein anderer Lieferant und ein Mitglied ohne Rolle erreichen den Deal nicht', async () => {
    const lena = supplierPeople.lenaSchuster.id;
    expect((await call(`/kunden/${akte}/deals`, lena)).status).toBe(404);
    expect(
      (await call(`/beziehungen/${akte}/deals`, hollmannPeople.idaRoth.id)).body,
    ).toMatchObject({ canPropose: false });
  });
});
