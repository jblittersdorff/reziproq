import { hollmann, hollmannPeople, sql, supplierPeople } from '@reziproq/db';
import {
  customerRuleSetSchema,
  reviewStackSchema,
  ruleSetResponseSchema,
  todayAllSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// AK-01 (K2-f.3, E-K2-43 bis E-K2-46, T2-I27): Änderungen an den Spielregeln mit Rheintal teilen.
// Rheintal sieht Fassung 1 (geteilt am 15.10.). Eine Fassung 2 mit einem neuen Recht, einem anderen
// Takt und einer entfallenen Pflicht geht als „Änderungen teilen“ in Kurz prüfen; Übernehmen gibt sie
// frei, geteilt wird nur mit Token. Kommentare von Rheintal stehen als Vorschläge im Blatt.
describe('AK-01 Spielregeln-Änderungen teilen (K2-f.3)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  let rheintal: string;
  let rheintalOrg: string;
  const janLuka = hollmannPeople.janLuka.id;
  const kim = supplierPeople.kimKaiser.id;

  async function call(method: string, path: string, body?: unknown, subject = janLuka) {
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
  const rules = async () =>
    ruleSetResponseSchema.parse((await call('GET', `/suppliers/${rheintal}/spielregeln`)).body);
  const supplierView = async () =>
    customerRuleSetSchema.parse(
      (await call('GET', `/kunden/${rheintal}/spielregeln`, undefined, kim)).body,
    );
  const stack = async () => reviewStackSchema.parse((await call('GET', '/kurz-pruefen')).body);
  const shareTopics = async () =>
    todayAllSchema
      .parse((await call('GET', '/heute/alles')).body)
      .forYou.filter((topic) => topic.item?.kind === 'rules_share')
      .map((topic) => topic.title);

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
    const [row] = (
      await app.adminDb.execute<{ id: string; supplier: string }>(sql`
        select r.id, r.supplier_org_id as supplier from relationship r
        join organization o on o.id = r.supplier_org_id
        where r.buyer_org_id = ${hollmann.org.id} and o.name = 'Rheintal Elektronik'`)
    ).rows;
    if (!row) throw new Error('Rheintal fehlt im Seed');
    rheintal = row.id;
    rheintalOrg = row.supplier;
    // Fassung 2 als Entwurf: wie Fassung 1, ein Recht dazu, ein Format monatlich, eine Pflicht weg
    await app.adminDb.execute(sql`
      with v1 as (
        select * from rule_set where relationship_id = ${rheintal} and version = 1
      ), v2 as (
        insert into rule_set (relationship_id, owner_org_id, visibility, version, status,
          target_impact_level, target_quality_level, type_name, created_by)
        select relationship_id, owner_org_id, 'internal', 2, 'draft', target_impact_level,
          target_quality_level, type_name, ${janLuka} from v1
        returning id
      )
      insert into rule_set_item (rule_set_id, relationship_id, owner_org_id, visibility, kind,
        "group", title, description, cadence, level, origin, catalog_item_id, position)
      select (select id from v2), i.relationship_id, i.owner_org_id, 'internal', i.kind, i."group",
        i.title, i.description,
        case when i.kind = 'format' and i.title->>'de' = 'Qualität' then 'monthly' else i.cadence end,
        i.level, i.origin, i.catalog_item_id, i.position
      from rule_set_item i join v1 on v1.id = i.rule_set_id
      where not (i.kind = 'obligation' and i.title->>'de' = 'Kapazität jedes Quartal melden')`);
    await app.adminDb.execute(sql`
      insert into rule_set_item (rule_set_id, relationship_id, owner_org_id, visibility, kind,
        "group", title, description, cadence, level, origin, position)
      select s.id, s.relationship_id, s.owner_org_id, 'internal', 'right', 'growth',
        '{"de":"Vorrang bei neuen Baureihen","en":"Priority for new series"}'::jsonb,
        '{"de":"Rheintal wird zuerst angefragt.","en":"Rheintal is asked first."}'::jsonb,
        null, null, 'custom', 99
      from rule_set s where s.relationship_id = ${rheintal} and s.version = 2`);
  }, hollmannTimeout);

  afterAll(async () => {
    await call('POST', '/demo/regie/zuruecksetzen');
    await release?.();
    await app.close();
  });

  it('T2-I27: ungeteilte Änderungen nennen neu, geändert und entfällt; ohne Entwurf „zur Prüfung“', async () => {
    const response = await rules();
    expect(response.current).toMatchObject({ version: 2, status: 'draft' });
    expect(response.shared?.version).toBe(1);
    expect(response.share).toMatchObject({
      ready: false,
      review: null,
      canRequestReview: true,
      canShare: false,
      typeName: 'Strategisch',
    });
    expect(
      response.share?.changes.map((change) => [change.change, change.kind, change.title.de]),
    ).toEqual([
      ['changed', 'format', 'Qualität'],
      ['added', 'right', 'Vorrang bei neuen Baureihen'],
      ['removed', 'obligation', 'Kapazität jedes Quartal melden'],
    ]);
    expect(response.share?.changes[0]?.cadence).toEqual({ before: 'quarterly', after: 'monthly' });
    // Rheintal sieht weiter Fassung 1
    expect((await supplierView()).target?.version).toBe(1);
  });

  it('E-K2-43: „Änderungen teilen“ liegt in Kurz prüfen; Übernehmen gibt die Fassung intern frei', async () => {
    const requested = await call('POST', `/suppliers/${rheintal}/spielregeln/pruefen`, {});
    expect(requested.status).toBe(200);
    const draftId = (requested.body as { draftId: string }).draftId;
    const card = (await stack()).items.find((item) => item.kind === 'rules_share');
    expect(card).toMatchObject({
      sourceId: draftId,
      title: 'Änderungen an den Spielregeln mit Rheintal Elektronik teilen: Fassung 2',
      adjust: 'place',
      href: `/lieferanten/${rheintal}/beziehung/spielregeln/bearbeiten`,
      lines: [
        'Geändert: Format „Qualität“, monatlich statt quartalsweise',
        'Neu: Recht „Vorrang bei neuen Baureihen“',
        'Entfällt: Pflicht „Kapazität jedes Quartal melden“',
        'Rheintal Elektronik sieht bisher Fassung 1',
      ],
    });
    expect(card?.sources).toEqual(
      expect.arrayContaining(['Spielregeln Fassung 2', 'Spielregeln Fassung 1 (geteilt)']),
    );
    expect((await rules()).share).toMatchObject({
      review: `/kurz-pruefen?entwurf=${draftId}`,
      canRequestReview: false,
    });
    expect(
      await call('POST', `/kurz-pruefen/${card?.id}`, { decision: 'uebernehmen' }),
    ).toMatchObject({ status: 200, body: { state: 'accepted' } });
    const approved = await rules();
    expect(approved.current).toMatchObject({ version: 2, status: 'approved' });
    expect(approved.share).toMatchObject({ ready: true, canShare: true, review: null });
    // E-K2-44: Heute nennt das Teilen, Rheintal sieht noch nichts davon
    expect(await shareTopics()).toEqual(['Spielregeln mit Rheintal Elektronik teilen']);
    expect((await supplierView()).target?.version).toBe(1);
  });

  it('E-K2-44: Teilen nur mit Token; danach sieht Rheintal Fassung 2 und Heute ist frei', async () => {
    expect(
      (
        await call('POST', `/suppliers/${rheintal}/spielregeln/teilen`, {
          token: '00000000-0000-4000-8000-000000000000',
        })
      ).status,
    ).toBe(403);
    // Rheintal holt keinen Token beim Käufer
    expect(
      (await call('POST', `/suppliers/${rheintal}/spielregeln/teilen-token`, {}, kim)).status,
    ).toBe(403);
    const token = (await call('POST', `/suppliers/${rheintal}/spielregeln/teilen-token`, {}))
      .body as { share: string };
    const shared = await call('POST', `/suppliers/${rheintal}/spielregeln/teilen`, {
      token: token.share,
    });
    expect(shared.status).toBe(200);
    const after = ruleSetResponseSchema.parse(shared.body);
    expect(after.shared?.version).toBe(2);
    expect(after.share).toBeNull();
    const view = await supplierView();
    expect(view.target?.version).toBe(2);
    expect(view.items.map((item) => item.title.de)).toContain('Vorrang bei neuen Baureihen');
    expect(view.items.map((item) => item.title.de)).not.toContain('Kapazität jedes Quartal melden');
    expect(await shareTopics()).toEqual([]);
  });

  it('E-K2-46: Kommentare von Rheintal zu den Spielregeln stehen als Vorschläge', async () => {
    const [version] = (
      await app.adminDb.execute<{ id: string }>(sql`
        select id from rule_set where relationship_id = ${rheintal} and version = 2`)
    ).rows;
    await app.adminDb.execute(sql`
      insert into comment (relationship_id, owner_org_id, visibility, object_type, object_id,
        author_id, author_name, body)
      values (${rheintal}, ${rheintalOrg}, 'shared', 'rule_set', ${version?.id}, ${kim},
        ${supplierPeople.kimKaiser.name}, 'Können wir den Qualitätstermin auf alle zwei Monate legen?')`);
    const response = await rules();
    expect(response.proposals).toMatchObject([
      {
        authorName: 'Kim Kaiser',
        version: 2,
        body: 'Können wir den Qualitätstermin auf alle zwei Monate legen?',
      },
    ]);
  });
});
