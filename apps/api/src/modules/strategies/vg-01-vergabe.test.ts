import {
  type Database,
  hollmann,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import {
  demoSignalResultSchema,
  sourcingFolderSchema,
  sourcingListSchema,
  sourcingViewSchema,
  strategyViewSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantDatabase } from '../../common/database.module.js';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// VG-01 (K8-d): Die Freigabe der Strategie V3 bereitet die Vergabe Mehrlagen vor (E-K8-19);
// Jonas Feld sendet die Anfragen mit Token, je Akte einzeln (T8-07); die Regie „Angebote Mehrlagen
// eingegangen“ bringt vier Angebote; die Mappe rechnet die Optionen aus der Wert-Engine (T8-11);
// nur der Lead vergibt mit Token, danach Zuschläge und Absage als Entwürfe, gesendet nur mit Token
// (T8-09), H4 bestätigt auf R3 (T8-12).

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const version3 = '4e0a0000-0000-7000-8000-000000003010';
const supplier = (key: string) => {
  const found = hollmannSuppliers.find((entry) => entry.key === key);
  if (!found) throw new Error(`Lieferant ${key} fehlt`);
  return found;
};

describe('VG-01 Vergabe', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let eventId = '';
  const { janLuka, jonasFeld, saraOst } = hollmannPeople;
  const { kimKaiser, lenaSchuster } = supplierPeople;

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
  /** Was der Lieferant in seiner eigenen Sitzung in der Datenbank sieht */
  const asSupplier = <T>(userId: string, key: string, query: ReturnType<typeof sql>) =>
    app.app.get(TenantDatabase).run(
      // Lieferanten arbeiten im Kontext genau eines Kunden (PLT-04)
      { userId, organizationId: supplier(key).id, customerOrganizationId: hollmann.org.id },
      async (tx) => (await tx.execute<T & Record<string, unknown>>(query)).rows,
      { readOnly: true },
    );
  const view = async (subject: string) =>
    sourcingViewSchema.parse(
      (await call(subject, 'GET', `/warengruppen/${leiterplatten}/vergaben/${eventId}`)).body,
    );
  const topics = async (subject: string) => {
    expect((await call(subject, 'GET', '/heute')).status).toBe(200);
    return (
      await db.execute<{ title: string }>(sql`
        select title from focus_item where user_id = ${subject} and state = 'open'`)
    ).rows.map((row) => row.title);
  };

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    // Drehbuch K6, Schritt 2: Kupfer November 108; damit liegt das Soll Mehrlagen bei 20,00 € je dm²
    demoSignalResultSchema.parse(
      (await call(janLuka.id, 'POST', '/demo/regie/signal', { key: 'kupferpreis_plus_8' })).body,
    );
    const parts = strategyViewSchema.parse(
      (await call(janLuka.id, 'GET', `/warengruppen/${leiterplatten}/strategie/teile`)).body,
    );
    for (const item of parts.parts[2]?.items.filter((entry) => entry.state === 'vorschlag') ?? []) {
      await call(
        janLuka.id,
        'POST',
        `/warengruppen/${leiterplatten}/strategie/aussagen/${item.id}/entscheiden`,
        { decision: 'uebernehmen' },
      );
    }
    for (const part of [3, 4]) {
      const current = strategyViewSchema.parse(
        (await call(jonasFeld.id, 'GET', `/warengruppen/${leiterplatten}/strategie/teile`)).body,
      );
      const id = current.parts.find((entry) => entry.part === part)?.id;
      await call(
        jonasFeld.id,
        'POST',
        `/warengruppen/${leiterplatten}/strategie/teile/${id}/bestaetigen`,
      );
    }
    const token = (
      (await call(saraOst.id, 'POST', `/mappe/strategie/${version3}/token`)).body as {
        confirm: string;
      }
    ).confirm;
    expect(
      (
        await call(saraOst.id, 'POST', `/mappe/strategie/${version3}/beschluss`, {
          decision: 'freigegeben',
          board: 'Leitungsgremium Einkauf',
          decidedAt: '2026-11-22T10:00:00.000Z',
          note: 'Freigegeben',
          token,
        })
      ).status,
    ).toBe(200);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('E-K8-19: die Freigabe bereitet die Vergabe Mehrlagen vor, Shortlist aus der Supplier Map', async () => {
    const list = sourcingListSchema.parse(
      (await call(jonasFeld.id, 'GET', `/warengruppen/${leiterplatten}/vergaben`)).body,
    );
    expect(list.events).toMatchObject([
      {
        title: 'Rahmenvertrag Mehrlagen 2027 bis 2029',
        volumeCents: 360_000_000,
        state: 'vorbereiten',
        owner: 'Jonas Feld',
        drafts: 4,
      },
    ]);
    eventId = list.events[0]?.id ?? '';
    const prepared = await view(jonasFeld.id);
    expect(prepared.shortlist.map((entry) => [entry.name, entry.group])).toEqual([
      ['Rheintal Elektronik', 'bestand'],
      ['Saar Circuits', 'bestand'],
      ['Moldau PCB', 'ausbau'],
      ['Weser PCB', 'ausbau'],
      ['Donau Print', 'nicht'],
    ]);
    expect(prepared.invites.entries.map((entry) => [entry.name, entry.state])).toEqual([
      ['Rheintal Elektronik', 'entwurf'],
      ['Saar Circuits', 'entwurf'],
      ['Moldau PCB', 'entwurf'],
      ['Weser PCB', 'entwurf'],
    ]);
    expect(prepared).toMatchObject({
      hypothesis: { code: 'H4' },
      canSend: true,
      folderHref: null,
    });
    expect((await view(saraOst.id)).canSend).toBe(false);
    expect(await topics(jonasFeld.id)).toContain(
      'Anfragen senden: Rahmenvertrag Mehrlagen 2027 bis 2029',
    );
    // T8-07: Entwürfe sieht kein Lieferant, die Vergabe nie; die Schnittstelle gibt es für ihn nicht
    expect(
      await asSupplier<{ n: number }>(
        kimKaiser.id,
        'rheintal',
        sql`select (select count(*)::int from sourcing_invite)
          + (select count(*)::int from sourcing_event) as n`,
      ),
    ).toEqual([{ n: 0 }]);
    expect(
      (await call(kimKaiser.id, 'GET', `/warengruppen/${leiterplatten}/vergaben/${eventId}`))
        .status,
    ).toBe(403);
  });

  it('T8-07, T8-09: Anfragen nur mit Token durch Jonas Feld; je Akte nur die eigene', async () => {
    const base = `/warengruppen/${leiterplatten}/vergaben/${eventId}`;
    expect((await call(saraOst.id, 'POST', `${base}/anfragen/token`)).status).toBe(403);
    expect(
      (
        await call(jonasFeld.id, 'POST', `${base}/anfragen`, {
          token: 'falsch',
          dueOn: '2027-02-02',
        })
      ).status,
    ).toBe(403);
    const token = (
      (await call(jonasFeld.id, 'POST', `${base}/anfragen/token`)).body as { confirm: string }
    ).confirm;
    const sent = sourcingViewSchema.parse(
      (await call(jonasFeld.id, 'POST', `${base}/anfragen`, { token, dueOn: '2027-02-02' })).body,
    );
    expect(sent).toMatchObject({
      state: 'anfragen',
      invites: { state: 'gesendet', sentBy: 'Jonas Feld', dueOn: '2027-02-02' },
      canSend: false,
    });
    for (const [person, key, name] of [
      [kimKaiser.id, 'rheintal', 'Rheintal Elektronik'],
      [lenaSchuster.id, 'saar', 'Saar Circuits'],
    ] as const) {
      const rows = await asSupplier<{ relationship_id: string; body: unknown }>(
        person,
        key,
        sql`select relationship_id, body from sourcing_invite`,
      );
      expect(rows.map((row) => row.relationship_id)).toEqual([supplier(key).relationshipId]);
      const others = ['Rheintal', 'Saar', 'Moldau', 'Weser', 'Donau'].filter(
        (other) => !name.startsWith(other),
      );
      for (const other of others) expect(JSON.stringify(rows)).not.toContain(other);
      expect(
        await asSupplier<{ n: number }>(
          person,
          key,
          sql`select count(*)::int as n from sourcing_event`,
        ),
      ).toEqual([{ n: 0 }]);
    }
  });

  it('Regie „Angebote Mehrlagen eingegangen“: Angebote gegen heute und gegen Soll, je Akte getrennt', async () => {
    const result = demoSignalResultSchema.parse(
      (await call(janLuka.id, 'POST', '/demo/regie/signal', { key: 'angebote_mehrlagen' })).body,
    );
    expect(result.status).toBe('applied');
    const received = await view(jonasFeld.id);
    expect(
      received.offers.map((offer) => [offer.name, offer.vsTodayPercent, offer.vsShouldPercent]),
    ).toEqual([
      ['Rheintal Elektronik', -2.1, 1.8],
      ['Saar Circuits', -4, 6.6],
      ['Moldau PCB', -3, -1.1],
      ['Weser PCB', -3.5, 2.3],
    ]);
    expect(received).toMatchObject({ state: 'angebote', folderHref: `/mappe/vergabe/${eventId}` });
    expect(received.offers.find((offer) => offer.name === 'Moldau PCB')?.reserved).toBe(
      'Starrflex',
    );
    // T8-07: Rheintal sieht nur das eigene Angebot
    const offers = await asSupplier<{ relationship_id: string }>(
      kimKaiser.id,
      'rheintal',
      sql`select relationship_id from sourcing_offer`,
    );
    expect(offers).toEqual([{ relationship_id: supplier('rheintal').relationshipId }]);
    // H4 A1: mindestens drei Angebote als Kennzahl
    const [reading] = (
      await db.execute<{ value: number }>(sql`
        select value::int as value from kpi_reading where key = 'angebote_mehrlagen'
        order by created_at desc limit 1`)
    ).rows;
    expect(reading?.value).toBe(4);
  });

  it('T8-11: Optionen aus der Wert-Engine; mit dem bestätigten Angebot von Saar 110 T€ und 3,3 %', async () => {
    const before = sourcingFolderSchema.parse(
      (await call(saraOst.id, 'GET', `/mappe/vergabe/${eventId}`)).body,
    );
    expect(
      before.options.map((option) => [
        option.key,
        Math.round(option.ebitYearCents / 100_000),
        option.gapToShouldPercent,
        option.violated.length > 0,
        option.against.map((entry) => entry.hypothesis),
        option.recommended,
      ]),
    ).toEqual([
      ['A', 104, 3.5, false, [], true],
      ['B', 87, 1.9, true, [], false],
      ['C', 100, 2.6, false, ['H2'], false],
    ]);
    expect(before).toMatchObject({ title: 'Mehrlagen vergeben', canDecide: true, offers: 4 });
    expect(await topics(saraOst.id)).toContain('Mehrlagen vergeben');
    // Bestätigtes Angebot von Saar nach der Verhandlung (K8-e): −4,5 % bei 1,2 Mio. €
    const [invite] = (
      await db.execute<{ id: string }>(sql`
        select id from sourcing_invite
        where event_ref = ${eventId} and relationship_id = ${supplier('saar').relationshipId}`)
    ).rows;
    await app.app.get(TenantDatabase).run(
      {
        userId: lenaSchuster.id,
        organizationId: supplier('saar').id,
        customerOrganizationId: hollmann.org.id,
      },
      (tx) =>
        tx.execute(sql`
          insert into sourcing_offer (relationship_id, owner_org_id, visibility, invite_id, version,
            body, received_on, confirmed_by, confirmed_at, created_by)
          values (${supplier('saar').relationshipId}, ${supplier('saar').id}, 'shared',
            ${invite?.id}, 2, ${JSON.stringify({
              lines: [{ family: 'mehrlagen', priceCents: 2120, unit: 'dm²' }],
              capacityCents: 120_000_000,
              reserved: null,
              conditions: ['Kupferklausel beidseitig', 'Ausschuss 3 % bis Q4/2027'],
            })}::jsonb, '2027-02-04', ${lenaSchuster.id}, app_now(), ${lenaSchuster.id})`),
    );
    const after = sourcingFolderSchema.parse(
      (await call(saraOst.id, 'GET', `/mappe/vergabe/${eventId}`)).body,
    );
    const a = after.options.find((option) => option.key === 'A');
    expect(a?.allocation.map((entry) => Math.round(entry.ebitCents / 100_000))).toEqual([
      42, 54, 14,
    ]);
    expect(a).toMatchObject({ ebitPercent: 3.1, gapToShouldPercent: 3.3, recommended: true });
    expect(Math.round((a?.ebitYearCents ?? 0) / 100_000)).toBe(110);
    expect(Math.round((a?.startYearCents ?? 0) / 100_000)).toBe(83);
    expect(after.confirmed).toBe(1);
  });

  it('T8-12, T8-09: nur der Lead vergibt mit Token; Zuschläge und Absage erst mit Token', async () => {
    expect((await call(jonasFeld.id, 'POST', `/mappe/vergabe/${eventId}/token`)).status).toBe(403);
    const token = async () =>
      (
        (await call(saraOst.id, 'POST', `/mappe/vergabe/${eventId}/token`)).body as {
          confirm: string;
        }
      ).confirm;
    expect(
      (
        await call(saraOst.id, 'POST', `/mappe/vergabe/${eventId}/vergeben`, {
          option: 'B',
          token: await token(),
        })
      ).status,
    ).toBe(409);
    const awarded = sourcingFolderSchema.parse(
      (
        await call(saraOst.id, 'POST', `/mappe/vergabe/${eventId}/vergeben`, {
          option: 'A',
          token: await token(),
        })
      ).body,
    );
    expect(awarded.decision).toMatchObject({ option: 'A', by: 'Sara Ost' });
    expect(awarded.canDecide).toBe(false);
    expect(
      awarded.follows?.notices.map((notice) => [notice.name, notice.kind, notice.state]),
    ).toEqual([
      ['Rheintal Elektronik', 'zuschlag', 'entwurf'],
      ['Saar Circuits', 'zuschlag', 'entwurf'],
      ['Moldau PCB', 'absage', 'entwurf'],
      ['Weser PCB', 'zuschlag', 'entwurf'],
    ]);
    // E-K8-20: H4 bestätigt, auf R3, Wirkung ist das EBIT der Vergabe
    const [h4] = (
      await db.execute<{ state: string; maturity: number; effects: { lowCents?: number }[] }>(sql`
        select state, maturity, effects from hypothesis
        where version_id = ${version3} and code = 'H4'`)
    ).rows;
    expect(h4).toMatchObject({ state: 'bestaetigt', maturity: 3 });
    expect(Math.round((h4?.effects[0]?.lowCents ?? 0) / 100_000)).toBe(110);
    // T8-09: Nichts geht von selbst hinaus
    const [sentBefore] = (
      await db.execute<{ n: number }>(sql`
        select count(*)::int as n from sourcing_invite
        where event_ref = ${eventId} and outcome is not null`)
    ).rows;
    expect(sentBefore?.n).toBe(0);
    expect(await topics(jonasFeld.id)).toContain(
      'Zuschläge und Absagen senden: Rahmenvertrag Mehrlagen 2027 bis 2029',
    );
    expect(
      (
        await call(saraOst.id, 'POST', `/mappe/vergabe/${eventId}/vergeben`, {
          option: 'A',
          token: await token(),
        })
      ).status,
    ).toBe(409);
    // Jonas Feld sendet je Akte mit Token; Rheintal liest nur den eigenen Zuschlag
    const base = `/warengruppen/${leiterplatten}/vergaben/${eventId}`;
    const notice = (
      (await call(jonasFeld.id, 'POST', `${base}/mitteilungen/token`)).body as { confirm: string }
    ).confirm;
    const done = sourcingViewSchema.parse(
      (await call(jonasFeld.id, 'POST', `${base}/mitteilungen`, { token: notice })).body,
    );
    expect(done.notices.every((entry) => entry.state === 'gesendet')).toBe(true);
    expect(done.canSendNotices).toBe(false);
    const [rheintal] = await asSupplier<{ outcome: string; outcome_text: string }>(
      kimKaiser.id,
      'rheintal',
      sql`select outcome, outcome_text from sourcing_invite`,
    );
    expect(rheintal?.outcome).toBe('zuschlag');
    expect(rheintal?.outcome_text).toContain('2,0 Mio. €');
    for (const other of ['Saar', 'Weser', 'Moldau', 'Soll']) {
      expect(rheintal?.outcome_text).not.toContain(other);
    }
    const [moldau] = (
      await db.execute<{ outcome: string; outcome_text: string }>(sql`
        select outcome, outcome_text from sourcing_invite
        where event_ref = ${eventId} and relationship_id = ${supplier('moldau').relationshipId}`)
    ).rows;
    expect(moldau?.outcome).toBe('absage');
    expect(moldau?.outcome_text).toContain('Starrflex');
    for (const other of ['Rheintal', 'Saar', 'Weser']) {
      expect(moldau?.outcome_text).not.toContain(other);
    }
  });
});
