import { hollmannPeople, hollmannSuppliers, sql, supplierPeople } from '@reziproq/db';
import {
  dealListSchema,
  dealSchema,
  supplierTemplateDraftSchema,
  supplierTemplatesSchema,
} from '@reziproq/shared';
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

    // K5-d.4: „Nur für euch“ am geltenden Deal: Wert für Hollmann und Schätzung für Rheintal, nur
    // beim Käufer (Mia sieht als Lieferant nichts davon)
    const kilo = (cents: number | null | undefined) =>
      cents === null || cents === undefined ? null : Math.round(cents / 100_000);
    expect([
      kilo(final.worth?.ownCentsPerYear),
      kilo(final.worth?.ownCentsFirstYear),
      kilo(final.worth?.counterpart.lowCents),
      kilo(final.worth?.counterpart.highCents),
    ]).toEqual([63, 47, 5, 35]);
    expect(valid.worth).toBeNull();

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

    // K5-d.6 (T5-DL3): Initiative aus dem Potenzial „Prognose gegen Preis“, im Planentwurf, auf R3
    // mit dem Deal als Nachweis; in derselben Zeile von Erledigt
    expect((row as { initiative?: { level: number } | null }).initiative?.level).toBe(3);
    const initiatives = async () =>
      (
        await app.adminDb.execute<{
          id: string;
          level: number;
          evidence: string;
          plan: boolean;
          topics: number;
        }>(sql`
          select i.id, max(m.to_level)::int as level,
            (array_agg(m.evidence order by m.to_level desc))[1] as evidence,
            i.jbp_id is not null as plan,
            (select count(*)::int from initiative_topic t where t.initiative_id = i.id) as topics
          from initiative i
          join value_opportunity v on v.initiative_id = i.id
          join maturity_step m on m.initiative_id = i.id
          where i.relationship_id = ${akte}
          group by i.id`)
      ).rows;
    const [initiative] = await initiatives();
    // Im Plan der Beziehung; ohne Planentwurf im Seed intern, das Thema bleibt im Plan (E-K4-34).
    // Mit Entwurf stünde sie geteilt darin (wie „Potenzial als Initiative“, K4-f.3)
    expect(initiative).toMatchObject({ level: 3, plan: true, topics: 0 });
    expect(initiative?.evidence).toContain('Deal „Prognose gegen Preis“ gilt seit');
    expect((await call(`/erledigt/${row?.id}/zuruecknehmen`, janLuka, {})).status).toBe(200);
    expect((await call(`/erledigt/${row?.id}/zuruecknehmen`, janLuka, {})).status).toBe(409);
    const after = dealSchema.parse((await call(`/kunden/${akte}/deals/${deal.id}`, kim)).body);
    expect(after).toMatchObject({ status: 'gilt', commitments: [] });
    // Die Initiative ist mit zurückgenommen, das Potenzial wieder frei
    expect(await initiatives()).toEqual([]);
    const list = dealListSchema.parse((await call(`/beziehungen/${akte}/deals`, janLuka)).body);
    expect(list.deals.map((entry) => [entry.title, entry.status])).toEqual([
      ['Prognose gegen Preis', 'gilt'],
    ]);
  });

  it('Mandat (K5-d.1): Prüfung je Fassung nur beim Käufer, außerhalb nimmt nur Sara Ost an (T5-16, T5-DL4)', async () => {
    // Das Mandat für Rheintal gilt (wie nach Drehbuch K2): Prognose verbindlich höchstens 3 Monate
    await app.adminDb.execute(sql`
      update mandate set status = 'confirmed', confirmed_at = now(), confirmed_by = ${janLuka},
        confirmed_by_name = 'Jan-Luka'
      where relationship_id = ${akte} and status = 'draft'`);
    const [mandate] = (
      await app.adminDb.execute<{ id: string; version: number }>(sql`
        select id, version from mandate where relationship_id = ${akte} and status = 'confirmed'`)
    ).rows;
    expect(mandate).toBeDefined();
    const created = dealSchema.parse(
      (
        await call(`/kunden/${akte}/deals`, kim, {
          title: 'Prognose gegen Preis, zweite Runde',
          terms: [
            { side: 'supplier', text: 'Preis −1,5 % auf alle Teile', from: 'ab 01.04.2027' },
            { side: 'buyer', text: 'Prognose 12 Monate, davon 6 verbindlich', from: null },
          ],
          reason: null,
          answerDue: null,
          value: null,
          authorKind: 'mensch',
        })
      ).body,
    );
    // Der Lieferant sieht die Prüfung und die Bewertung nie (T5-17)
    expect(created.mandate).toBeNull();
    expect(created.valuation).toBeNull();

    // Hollmann: geprüft mit Version, eine Grenze außerhalb mit Abstand; annehmen nur mit Sara Ost
    const seen = dealSchema.parse(
      (await call(`/beziehungen/${akte}/deals/${created.id}`, janLuka)).body,
    );
    expect(seen.mandate).toMatchObject({
      version: mandate?.version,
      offerVersion: 1,
      outside: true,
      lead: hollmannPeople.saraOst.name,
    });
    expect(seen.mandate?.checks.map((check) => [check.key, check.status, check.distance])).toEqual([
      ['price', 'inside', null],
      ['forecast_share', 'inside', null],
      ['forecast_binding', 'outside', 3],
    ]);
    expect(seen.mandate?.untouched.map((entry) => entry.key)).toEqual([
      'volume_guarantee',
      'exclusivity',
    ]);
    expect(seen.next).toMatchObject({ canAnswer: true, onlyLead: hollmannPeople.saraOst.name });

    // K5-d.2 (T5-DL2): Optionen mit der Wert-Engine, gerechnet mit Spend und Eilabrufen von Rheintal
    const k = (cents: number | null | undefined) =>
      cents === null || cents === undefined ? null : Math.round(cents / 100_000);
    expect(seen.valuation?.basis).toBe('branchenwerte');
    expect(
      seen.valuation?.options.map((option) => [
        option.code,
        k(option.ownCentsPerYear),
        k(option.counterpart?.lowCents),
        k(option.counterpart?.highCents),
        option.outside,
        option.recommended,
      ]),
    ).toEqual([
      ['A', 63, 5, 35, false, true],
      ['B', 63, 7, 37, true, false],
      ['C', 76, -8, 22, false, false],
      ['D', 0, 0, 0, false, false],
    ]);
    // K5-d.3: die Mappe kennt nur den Deal; Heute führt dorthin. Der Lieferant erreicht sie nicht
    const folder = dealSchema.parse((await call(`/mappe/deal/${created.id}`, janLuka)).body);
    expect(folder.valuation?.options.find((option) => option.recommended)?.code).toBe('A');
    // K5-a.1: Käuferadressen antworten Lieferanten mit 403, die Seite zeigt „nicht gefunden“
    expect((await call(`/mappe/deal/${created.id}`, kim)).status).toBe(403);
    const today = JSON.stringify((await call('/heute/alles', janLuka)).body);
    expect(today).toContain(`/mappe/deal/${created.id}`);
    expect(
      JSON.stringify((await call('/heute/alles', hollmannPeople.idaRoth.id)).body),
    ).not.toContain(`/mappe/deal/${created.id}`);

    const path = `/beziehungen/${akte}/deals/${created.id}/antwort`;
    const accept = await call(path, janLuka, {
      kind: 'annahme',
      terms: [],
      reason: null,
      value: null,
      authorKind: 'mensch',
      token: seen.token,
    });
    expect(accept).toMatchObject({
      status: 409,
      body: { code: 'ausserhalb_mandat', lead: hollmannPeople.saraOst.name },
    });

    // Mit Bedingung im Mandat darf Jan-Luka senden; die Prüfung seiner Fassung ist im Mandat
    const answered = dealSchema.parse(
      (
        await call(path, janLuka, {
          kind: 'annahme_mit_bedingung',
          terms: [
            { side: 'supplier', text: 'Preis −1,5 % auf alle Teile', from: 'ab 01.04.2027' },
            { side: 'buyer', text: 'Prognose 12 Monate, davon 3 verbindlich', from: null },
          ],
          reason: null,
          value: null,
          authorKind: 'mensch',
          token: seen.token,
        })
      ).body,
    );
    expect(answered.mandate).toMatchObject({ offerVersion: 2, outside: false });

    // T5-DL4: Ein neues Mandat ändert den Verweis der gespeicherten Prüfung nicht
    await app.adminDb.execute(sql`
      update mandate set status = 'superseded' where id = ${mandate?.id}`);
    await app.adminDb.execute(sql`
      insert into mandate (relationship_id, version, status, goals, limits, autonomy_caps, sources,
        created_by, created_by_name, confirmed_by, confirmed_by_name, confirmed_at)
      select relationship_id, version + 1, 'confirmed', goals, limits, autonomy_caps, sources,
        created_by, created_by_name, confirmed_by, confirmed_by_name, now()
      from mandate where id = ${mandate?.id}`);
    const later = dealSchema.parse(
      (await call(`/beziehungen/${akte}/deals/${created.id}`, janLuka)).body,
    );
    expect(later.mandate?.version).toBe(mandate?.version);

    // Sara Ost (Lead) darf außerhalb annehmen: ein Vorschlag mit 6 Monaten, angenommen von ihr
    const second = dealSchema.parse(
      (
        await call(`/kunden/${akte}/deals`, kim, {
          title: 'Prognose verbindlich',
          terms: [{ side: 'buyer', text: 'Prognose 12 Monate, davon 6 verbindlich', from: null }],
          reason: null,
          answerDue: null,
          value: null,
          authorKind: 'mensch',
        })
      ).body,
    );
    const sara = hollmannPeople.saraOst.id;
    const forSara = dealSchema.parse(
      (await call(`/beziehungen/${akte}/deals/${second.id}`, sara)).body,
    );
    expect(forSara.next.onlyLead).toBeNull();
    const accepted = await call(`/beziehungen/${akte}/deals/${second.id}/antwort`, sara, {
      kind: 'annahme',
      terms: [],
      reason: null,
      value: null,
      authorKind: 'mensch',
      token: forSara.token,
    });
    expect(accepted.status).toBe(200);
    expect(dealSchema.parse(accepted.body).status).toBe('gilt');
  });

  it('Kostenspanne (K5-e.1): teilen nur mit Token, Hollmann rechnet mit ihr; zurückziehen (T5-20, T5-LA1)', async () => {
    const created = dealSchema.parse(
      (
        await call(`/kunden/${akte}/deals`, kim, {
          title: 'Prognose gegen Preis, mit Spanne',
          terms: [
            { side: 'supplier', text: 'Preis −1,5 % auf alle Teile', from: 'ab 01.04.2027' },
            { side: 'buyer', text: 'Prognose 12 Monate, davon 3 verbindlich', from: null },
          ],
          reason: null,
          answerDue: null,
          value: null,
          authorKind: 'mensch',
        })
      ).body,
    );
    expect(created.next.canShareRange).toBe(true);
    const lea = dealSchema.parse(
      (await call(`/kunden/${akte}/deals/${created.id}`, supplierPeople.leaBrandt.id)).body,
    );
    expect(lea.next.canShareRange).toBe(false);
    const path = `/kunden/${akte}/deals/${created.id}/kostenspanne`;
    const range = { lowCents: 8_000_000, highCents: 11_000_000 };
    expect((await call(path, kim, { ...range, token: 'alt' })).status).toBe(409);
    expect(
      (await call(path, supplierPeople.leaBrandt.id, { ...range, token: lea.token })).status,
    ).toBe(403);
    const shared = dealSchema.parse(
      (await call(path, kim, { ...range, token: created.token })).body,
    );
    expect(shared.costRange).toMatchObject({ ...range, withdrawnAt: null });
    expect((await call(path, kim, { ...range, token: shared.token })).status).toBe(409);

    // Hollmann sieht nur die Spanne; die Wert-Engine rechnet mit ihr statt mit Branchenwerten
    const seen = dealSchema.parse(
      (await call(`/beziehungen/${akte}/deals/${created.id}`, janLuka)).body,
    );
    expect(seen.costRange).toMatchObject(range);
    expect(seen.valuation).toMatchObject({ basis: 'spanne', rangeWithdrawnAt: null });
    expect(seen.valuation?.options[0]?.calc[1]).toBe(
      'Spanne des Lieferanten: 80 T€ bis 110 T€ Kosten der Eilabrufe im Jahr',
    );
    // In der Akte unter „Von Rheintal“, nur die Spanne
    const rangesInAkte = async () =>
      (
        (await call(`/beziehungen/${akte}/geteilt`, janLuka)).body as {
          items: { kind: string; lowCents?: number; highCents?: number }[];
        }
      ).items.filter((item) => item.kind === 'cost_range');
    expect(await rangesInAkte()).toMatchObject([range]);

    // Zurückziehen: Die Zeile bleibt mit Datum, gerechnet wird wieder mit Branchenwerten (E-K5-4)
    const withdrawn = dealSchema.parse(
      (await call(`${path}/zurueckziehen`, kim, { token: shared.token })).body,
    );
    expect(withdrawn.costRange?.withdrawnAt).not.toBeNull();
    const after = dealSchema.parse(
      (await call(`/beziehungen/${akte}/deals/${created.id}`, janLuka)).body,
    );
    expect(after.valuation?.basis).toBe('branchenwerte');
    expect(after.valuation?.rangeWithdrawnAt).not.toBeNull();
    expect(await rangesInAkte()).toEqual([]);
  });

  it('Vorlagen (K5-e.4, T5-LA2): nur ohne Werte und Namen, je Organisation', async () => {
    const proposal = {
      title: 'Prognose gegen Preis für Hollmann',
      terms: [
        { side: 'supplier' as const, text: 'Preis −1,5 % auf alle Teile', from: 'ab 01.04.2027' },
        { side: 'buyer' as const, text: 'Prognose 12 Monate, davon 6 verbindlich', from: null },
      ],
      reason: 'Eilabrufe von Hollmann Antriebe kosten uns 70 bis 100 T€.',
    };
    const path = '/einstellungen/vorlagen';
    const rejected = await call(path, kim, proposal);
    expect(rejected).toMatchObject({ status: 400, body: { code: 'werte_in_vorlage' } });
    // Der Server bereitet die Vorlage mit den Namen aller eigenen Kunden vor und nennt das Entfernte
    const draft = supplierTemplateDraftSchema.parse(
      (await call(`${path}/entwurf`, kim, proposal)).body,
    );
    expect(draft.removed).toEqual(
      expect.arrayContaining(['Hollmann', '−1,5 %', 'ab 01.04.2027', 'Hollmann Antriebe']),
    );
    const template = draft.template;
    const savedResponse = await call(path, kim, template);
    expect(savedResponse.status, JSON.stringify(savedResponse.body)).toBe(200);
    const saved = supplierTemplatesSchema.parse(savedResponse.body);
    expect(saved.templates.map((entry) => entry.title)).toEqual([
      'Prognose gegen Preis für [Kunde]',
    ]);
    expect(JSON.stringify(saved)).not.toMatch(/Hollmann|1,5|01\.04/u);

    // Ein anderer Lieferant sieht sie nicht, der Käufer erreicht die Adresse nicht
    const other = supplierTemplatesSchema.parse(
      (await call(path, supplierPeople.lenaSchuster.id)).body,
    );
    expect(other.templates).toEqual([]);
    expect((await call(path, janLuka)).status).toBe(403);

    // Löschen: wer sie angelegt hat (oder ein Admin)
    const id = saved.templates[0]?.id ?? '';
    expect(
      (await call(`${path}/${id}`, supplierPeople.leaBrandt.id, undefined, 'DELETE')).status,
    ).toBe(404);
    const after = supplierTemplatesSchema.parse(
      (await call(`${path}/${id}`, kim, undefined, 'DELETE')).body,
    );
    expect(after.templates).toEqual([]);
  });

  it('ein anderer Lieferant und ein Mitglied ohne Rolle erreichen den Deal nicht', async () => {
    const lena = supplierPeople.lenaSchuster.id;
    expect((await call(`/kunden/${akte}/deals`, lena)).status).toBe(404);
    expect(
      (await call(`/beziehungen/${akte}/deals`, hollmannPeople.idaRoth.id)).body,
    ).toMatchObject({ canPropose: false });
  });
});
