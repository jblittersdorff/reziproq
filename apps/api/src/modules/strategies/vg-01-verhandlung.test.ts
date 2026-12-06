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
  negotiationViewSchema,
  roundLeaks,
  sourcingFolderSchema,
  sourcingListSchema,
  strategyViewSchema,
  supplierInquirySchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantDatabase } from '../../common/database.module.js';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// VG-01 (K8-e): Verhandlung der Agenten mit Saar Circuits nach Vorlage K8-Verhandlung und
// L8-Angebot. Rahmen nur mit Token (T8-08), Runden ohne verbotene Fakten (T8-10), je Akte getrennt
// (T8-07), bindend erst mit der Bestätigung eines Menschen bei Saar (T8-09); ohne Zulassung nur ein
// Entwurf für einen Menschen beim Lieferanten (T8-VG1).

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const version3 = '4e0a0000-0000-7000-8000-000000003010';
const supplier = (key: string) => {
  const found = hollmannSuppliers.find((entry) => entry.key === key);
  if (!found) throw new Error(`Lieferant ${key} fehlt`);
  return found;
};

describe('VG-01 Verhandlung der Agenten', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let eventId = '';
  const { janLuka, jonasFeld, saraOst } = hollmannPeople;
  const { kimKaiser, lenaSchuster } = supplierPeople;
  const saar = supplier('saar').relationshipId;
  const rheintal = supplier('rheintal').relationshipId;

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
  const base = (rel: string) =>
    `/warengruppen/${leiterplatten}/vergaben/${eventId}/verhandlung/${rel}`;
  const negotiation = async (subject: string, rel: string) =>
    negotiationViewSchema.parse((await call(subject, 'GET', base(rel))).body);
  const token = async (subject: string, path: string) =>
    ((await call(subject, 'POST', path)).body as { confirm: string }).confirm;
  const inviteOf = async (rel: string) =>
    (
      await db.execute<{ id: string }>(sql`
        select id from sourcing_invite where event_ref = ${eventId} and relationship_id = ${rel}`)
    ).rows[0]?.id ?? '';
  const asSupplier = <T>(userId: string, key: string, query: ReturnType<typeof sql>) =>
    app.app
      .get(TenantDatabase)
      .run(
        { userId, organizationId: supplier(key).id, customerOrganizationId: hollmann.org.id },
        async (tx) => (await tx.execute<T & Record<string, unknown>>(query)).rows,
        { readOnly: true },
      );

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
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
    const confirm = await token(saraOst.id, `/mappe/strategie/${version3}/token`);
    await call(saraOst.id, 'POST', `/mappe/strategie/${version3}/beschluss`, {
      decision: 'freigegeben',
      board: 'Leitungsgremium Einkauf',
      decidedAt: '2026-11-22T10:00:00.000Z',
      note: 'Freigegeben',
      token: confirm,
    });
    eventId =
      sourcingListSchema.parse(
        (await call(jonasFeld.id, 'GET', `/warengruppen/${leiterplatten}/vergaben`)).body,
      ).events[0]?.id ?? '';
    demoSignalResultSchema.parse(
      (await call(janLuka.id, 'POST', '/demo/regie/signal', { key: 'angebote_mehrlagen' })).body,
    );
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T8-08: ohne freigegebenen Rahmen keine Runde; frei gibt nur Jonas Feld mit Token', async () => {
    const draft = await negotiation(jonasFeld.id, saar);
    expect(draft).toMatchObject({
      status: 'entwurf',
      rounds: [],
      canRelease: true,
      frame: { targetGapPercent: 4, volumeLimitCents: 120_000_000, maxRounds: 3 },
    });
    expect((await negotiation(saraOst.id, saar)).canRelease).toBe(false);
    expect((await call(saraOst.id, 'POST', `${base(saar)}/token`)).status).toBe(403);
    expect(
      (await call(jonasFeld.id, 'POST', `${base(saar)}/freigeben`, { token: 'falsch' })).status,
    ).toBe(403);
    const released = negotiationViewSchema.parse(
      (
        await call(jonasFeld.id, 'POST', `${base(saar)}/freigeben`, {
          token: await token(jonasFeld.id, `${base(saar)}/token`),
        })
      ).body,
    );
    expect(released.rounds.map((round) => [round.round, round.side, round.text])).toEqual([
      [
        1,
        'buyer',
        '−6 % angefragt; Begründung: Galvanik und Ausschuss liegen über Marktniveau, Kupferklausel in beide Richtungen',
      ],
      [
        1,
        'supplier',
        '−4,5 % möglich, wenn Hollmann Antriebe mindestens 1,2 Mio. € im Jahr zusagt',
      ],
      [2, 'buyer', '−5 % bei 1,2 Mio. €, dazu ein gemeinsames Programm gegen Ausschuss'],
      [2, 'supplier', '−4,5 % bleibt; Ausschuss-Programm mit Ziel 3 % bis Q4/2027 angenommen'],
    ]);
    expect(released.rounds.map((round) => [round.authorKind, round.authorOrg])).toEqual([
      ['reziproq', 'Hollmann Antriebe'],
      ['reziproq', 'Saar Circuits'],
      ['reziproq', 'Hollmann Antriebe'],
      ['reziproq', 'Saar Circuits'],
    ]);
    expect(released).toMatchObject({
      status: 'pause',
      completed: 2,
      agent: true,
      canContinue: true,
      current: { percent: -4.5, gapToShouldPercent: 6, volumeCents: 120_000_000, program: true },
    });
  });

  it('VG-01 Rahmen ändern: hält die Agenten an, bis Jonas Feld den Rahmen wieder mit Token freigibt', async () => {
    const before = await negotiation(jonasFeld.id, saar);
    expect(before).toMatchObject({ status: 'pause', canEditFrame: true });
    expect((await negotiation(saraOst.id, saar)).canEditFrame).toBe(false);
    const changed = { ...before.frame, targetGapPercent: 3 };
    expect((await call(saraOst.id, 'PUT', `${base(saar)}/rahmen`, changed)).status).toBe(403);
    const paused = negotiationViewSchema.parse(
      (await call(jonasFeld.id, 'PUT', `${base(saar)}/rahmen`, changed)).body,
    );
    expect(paused).toMatchObject({
      status: 'entwurf',
      completed: 2,
      released: null,
      canRelease: true,
      canContinue: false,
      frame: { targetGapPercent: 3 },
    });
    expect(paused.rounds).toHaveLength(4);
    // Zurück auf den Rahmen vom 02.02. und wieder frei, mit Token; die Runden bleiben, wie sie waren
    await call(jonasFeld.id, 'PUT', `${base(saar)}/rahmen`, before.frame);
    const again = negotiationViewSchema.parse(
      (
        await call(jonasFeld.id, 'POST', `${base(saar)}/freigeben`, {
          token: await token(jonasFeld.id, `${base(saar)}/token`),
        })
      ).body,
    );
    expect(again).toMatchObject({ status: 'pause', completed: 2, frame: before.frame });
    expect(again.rounds).toHaveLength(4);
  });

  it('T8-10: keine gesendete Runde nennt Ziel, Soll, Mandat oder andere Bieter', async () => {
    const rows = (
      await db.execute<{ text: string }>(sql`
        select text from negotiation_round where invite_id = ${await inviteOf(saar)}`)
    ).rows;
    expect(rows).toHaveLength(4);
    const forbidden = {
      names: ['Rheintal', 'Moldau', 'Weser', 'Donau'],
      amounts: ['4 %', '20,00 €', '20 €'],
    };
    for (const row of rows) expect(roundLeaks(row.text, forbidden)).toEqual([]);
  });

  it('T8-07: Saar sieht seine Runden und das Ergebnis, nie Rahmen, Soll oder andere Bieter', async () => {
    const invite = await inviteOf(saar);
    expect(
      await asSupplier<{ rounds: number; frames: number; events: number; settings: number }>(
        lenaSchuster.id,
        'saar',
        sql`select (select count(*)::int from negotiation_round) as rounds,
          (select count(*)::int from negotiation_frame) as frames,
          (select count(*)::int from sourcing_event) as events,
          (select count(*)::int from supplier_negotiation_setting) as settings`,
      ),
    ).toEqual([{ rounds: 4, frames: 0, events: 0, settings: 1 }]);
    const inquiry = supplierInquirySchema.parse(
      (await call(lenaSchuster.id, 'GET', `/kunden/${saar}/anfragen/${invite}`)).body,
    );
    expect(inquiry).toMatchObject({
      title: 'Rahmenvertrag Mehrlagen 2027 bis 2029',
      setting: { allowed: true, floorPercent: -4.5, minVolumeCents: 120_000_000 },
      proposal: {
        percent: -4.5,
        priceCents: 2120,
        volumeCents: 120_000_000,
        program: 'Ausschuss-Programm mit Ziel 3 % bis Q4/2027',
        aboveFloor: true,
      },
      canConfirm: true,
    });
    expect(JSON.stringify(inquiry)).not.toMatch(/Rheintal|Moldau|Weser|Donau|20,00/);
    // Rheintal sieht die Anfrage von Saar nie, auch nicht die Runden
    expect((await call(kimKaiser.id, 'GET', `/kunden/${rheintal}/anfragen/${invite}`)).status).toBe(
      404,
    );
    expect(
      await asSupplier<{ n: number }>(
        kimKaiser.id,
        'rheintal',
        sql`select count(*)::int as n from negotiation_round`,
      ),
    ).toEqual([{ n: 0 }]);
  });

  it('T8-09: bindend erst mit der Bestätigung durch Lena Schuster; dann 110 T€ in der Mappe', async () => {
    const invite = await inviteOf(saar);
    const path = `/kunden/${saar}/anfragen/${invite}`;
    expect(
      (await call(lenaSchuster.id, 'POST', `${path}/bestaetigen`, { token: 'falsch' })).status,
    ).toBe(403);
    const before = sourcingFolderSchema.parse(
      (await call(saraOst.id, 'GET', `/mappe/vergabe/${eventId}`)).body,
    );
    expect(Math.round((before.options[0]?.ebitYearCents ?? 0) / 100_000)).toBe(104);
    const confirmed = supplierInquirySchema.parse(
      (
        await call(lenaSchuster.id, 'POST', `${path}/bestaetigen`, {
          token: await token(lenaSchuster.id, `${path}/token`),
        })
      ).body,
    );
    expect(
      confirmed.offers.map((offer) => [offer.version, offer.priceCents, offer.confirmed]),
    ).toEqual([
      [1, 2132, false],
      [2, 2120, true],
    ]);
    expect(confirmed.canConfirm).toBe(false);
    const after = sourcingFolderSchema.parse(
      (await call(saraOst.id, 'GET', `/mappe/vergabe/${eventId}`)).body,
    );
    const a = after.options.find((option) => option.key === 'A');
    expect(Math.round((a?.ebitYearCents ?? 0) / 100_000)).toBe(110);
    expect(a?.gapToShouldPercent).toBe(3.3);
    expect(after.confirmed).toBe(1);
    // Stoppen beendet die Verhandlung sofort; eine weitere Runde gibt es dann nicht
    const stopped = negotiationViewSchema.parse(
      (await call(saraOst.id, 'POST', `${base(saar)}/stoppen`)).body,
    );
    expect(stopped).toMatchObject({ status: 'gestoppt', canContinue: false, canStop: false });
    expect((await call(jonasFeld.id, 'POST', `${base(saar)}/weiter`)).status).toBe(409);
    // Nach der Bestätigung durch Saar lässt sich der Rahmen nicht mehr ändern (VG-01)
    expect(stopped.canEditFrame).toBe(false);
    expect((await call(jonasFeld.id, 'PUT', `${base(saar)}/rahmen`, stopped.frame)).status).toBe(
      409,
    );
  });

  it('T8-VG1: ohne Zulassung beantwortet ein Mensch beim Lieferanten; Reziproq bereitet nur vor', async () => {
    const frame = {
      targetGapPercent: 0,
      arguments: ['material', 'kupferklausel'],
      volumeLimitCents: 200_000_000,
      exclusivity: false,
      maxRounds: 3,
      program: null,
    };
    expect((await call(jonasFeld.id, 'PUT', `${base(rheintal)}/rahmen`, frame)).status).toBe(200);
    const started = negotiationViewSchema.parse(
      (
        await call(jonasFeld.id, 'POST', `${base(rheintal)}/freigeben`, {
          token: await token(jonasFeld.id, `${base(rheintal)}/token`),
        })
      ).body,
    );
    // Die Antwort liegt als Entwurf bei Rheintal; der Käufer sieht nur sein Gebot
    expect(started.status).toBe('wartet');
    expect(started.rounds.map((round) => round.side)).toEqual(['buyer']);
    const invite = await inviteOf(rheintal);
    const inquiry = supplierInquirySchema.parse(
      (await call(kimKaiser.id, 'GET', `/kunden/${rheintal}/anfragen/${invite}`)).body,
    );
    const draft = inquiry.rounds.find((round) => round.side === 'supplier');
    expect(draft).toMatchObject({ state: 'entwurf', authorKind: 'mit_reziproq' });
    const sent = supplierInquirySchema.parse(
      (
        await call(
          kimKaiser.id,
          'POST',
          `/kunden/${rheintal}/anfragen/${invite}/runden/${draft?.id}/senden`,
        )
      ).body,
    );
    expect(sent.rounds.find((round) => round.id === draft?.id)?.state).toBe('gesendet');
    // Danach bietet der Käufer-Agent wieder, und die Antwort liegt wieder beim Menschen
    const next = await negotiation(jonasFeld.id, rheintal);
    expect(next.rounds.map((round) => [round.round, round.side])).toEqual([
      [1, 'buyer'],
      [1, 'supplier'],
      [2, 'buyer'],
    ]);
    expect(next.status).toBe('wartet');
  });
});
