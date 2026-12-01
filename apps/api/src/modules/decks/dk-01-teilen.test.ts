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
  deckSharePreviewSchema,
  deckViewSchema,
  supplierDeckViewSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { rheintalCapacityPlan } from '../../testing/sample-files.js';
import { startTestApp } from '../../testing/test-app.js';
import { DeckService } from './deck.service.js';

// DK-01 Schritt 3 und 4 (K3-d.4, T3-09, E-K3-25) gegen den JBP Rheintal im Demo-Mandanten
// Hollmann: Die Prüfung vor dem Teilen findet die Euro-Werte auf Folie 3 (Spend im Rückblick), nicht
// aber die im Kapazitätsplan von Rheintal (deren eigener Upload). Teilen geht nur mit Token und ohne
// offenen Treffer; Rheintal sieht danach Version 1 ohne Sprechernotizen und ohne Spend. Eine neue
// Fassung mit bewusst freigegebenem Treffer zeigt ihn.
describe('T3-09 Prüfung vor dem Teilen (Hollmann, JBP Rheintal)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const mia = supplierPeople.miaKuhn.id;
  const relationshipId =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const jbp = '4e0a0000-0000-7000-8000-000000000501';
  const deckPath = `/suppliers/${relationshipId}/termine/${jbp}/deck`;
  const supplierPath = `/kunden/${relationshipId}/termine/${jbp}/deck`;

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
  const view = async () => deckViewSchema.parse((await call(janLuka, 'GET', deckPath)).body);
  const preview = async () =>
    deckSharePreviewSchema.parse((await call(janLuka, 'GET', `${deckPath}/teilen`)).body);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const briefing = `/suppliers/${relationshipId}/termine/${jbp}/briefing/freigabe`;
    const agenda = agendaReleaseSchema.parse((await call(janLuka, 'GET', briefing)).body);
    expect((await call(janLuka, 'POST', briefing, { token: agenda.token, skip: [] })).status).toBe(
      200,
    );
    await db.execute(sql`update contribution
      set status = 'liegt_vor', answer = '{"anteil": "38", "klausel": "Basis 10/2026, Schwelle 5 %"}',
        answered_at = '2026-11-25T08:10:00Z'
      where meeting_id = ${jbp} and person_name = 'Lea Brandt'`);
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(rheintalCapacityPlan())]),
      'Rheintal_Kapazitaet_2028.pptx',
    );
    const uploaded = await fetch(
      `${app.baseUrl}/api/kunden/${relationshipId}/termine/${jbp}/unterlagen`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${await app.signToken({ subject: mia })}` },
        body: form,
      },
    );
    expect(uploaded.status).toBe(200);
    await db.execute(sql`update organization set demo_now = '2026-11-27T11:05:00Z'
      where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`);
    expect(await app.app.get(DeckService).runDue([hollmann.org.id])).toBe(1);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T3-09: die Prüfung findet die Euro-Werte auf Folie 3, nicht die von Rheintal', async () => {
    const check = (await view()).deck?.check;
    // Seit K4-a.3 (Wertzahlen im Seed) wie in der Vorlage J-Deck: auch „74 von 100 T€ gesichert“
    expect(check?.hits.map((hit) => [hit.position, hit.kind, hit.text])).toEqual([
      [3, 'euro', expect.stringMatching(/^Spend 20\d\d: .*€$/)],
      [3, 'euro', 'EBIT gesichert 2026: 74 von 100 T€'],
    ]);
    expect(check?.gaps).toEqual([
      { position: 6, title: 'Machbarkeit 6 Wochen Lieferzeit' },
      { position: 10, title: 'Bedarf 2028' },
    ]);
    // Rheintal sieht vor dem Teilen nichts
    expect(
      supplierDeckViewSchema.parse((await call(mia, 'GET', supplierPath)).body).deck,
    ).toBeNull();
  });

  it('Teilen nur mit Token und ohne offenen Treffer', async () => {
    const refused = await call(janLuka, 'POST', `${deckPath}/teilen`, {
      token: '00000000-0000-7000-8000-000000000000',
      released: [],
    });
    expect(refused.status).toBe(403);
    const open = await call(janLuka, 'POST', `${deckPath}/teilen`, {
      token: (await preview()).token,
      released: [],
    });
    expect(open).toMatchObject({ status: 409, body: { code: 'treffer_offen' } });
  });

  it('Folie 3 anpassen und teilen: Rheintal sieht Version 1 ohne Spend und ohne Sprechernotizen', async () => {
    const keys = (await view()).deck?.check?.hits.map((hit) => hit.key) ?? [];
    const removed = deckViewSchema.parse(
      (await call(janLuka, 'POST', `${deckPath}/treffer/entfernen`, { keys })).body,
    );
    expect(removed.deck?.check?.hits).toEqual([]);
    expect(removed.deck?.slides[2]?.lines.some((line) => line.startsWith('Spend'))).toBe(false);
    const shared = await call(janLuka, 'POST', `${deckPath}/teilen`, {
      token: (await preview()).token,
      released: [],
    });
    expect(shared.status).toBe(200);
    expect(deckViewSchema.parse(shared.body).deck).toMatchObject({
      version: 1,
      status: 'shared',
      sharedBy: janLuka,
    });
    const supplier = supplierDeckViewSchema.parse((await call(mia, 'GET', supplierPath)).body);
    expect(supplier.deck?.version).toBe(1);
    expect(supplier.deck?.slides).toHaveLength(11);
    expect(supplier.deck?.slides.every((slide) => slide.speakerNote === null)).toBe(true);
    // Folie 3 ohne Spend in Euro; das Wort „Spend“ steht weiter im Untertitel des Punkts
    const review = supplier.deck?.slides[2];
    expect(review?.lines.some((line) => line.startsWith('Spend'))).toBe(false);
    expect(JSON.stringify(review)).not.toContain('€');
    expect(JSON.stringify(supplier.deck)).not.toContain('Notiz von Jonas Feld');
    // In der Datenbank: die geteilte Kopie hat keine Sprechernotiz
    const notes = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from slide s join deck d on d.id = s.deck_id
      where d.meeting_id = ${jbp} and d.visibility = 'shared' and s.speaker_note is not null`);
    expect(notes.rows[0]?.n).toBe(0);
    // Erledigt: Das geteilte Deck ist nicht mehr der Entwurf von damals
    const done = (await call(janLuka, 'GET', '/erledigt')).body as {
      rows: { action: string; undo: { possible: boolean; blocker: string | null } }[];
    };
    expect(done.rows.find((row) => row.action === 'deck_built')?.undo).toEqual({
      possible: false,
      blocker: 'geaendert',
    });
  });

  it('neu bauen ergibt Version 2; ein bewusst freigegebener Treffer geht mit', async () => {
    const built = deckViewSchema.parse((await call(janLuka, 'POST', `${deckPath}/bauen`)).body);
    expect(built.deck).toMatchObject({ version: 2, status: 'draft' });
    const share = await preview();
    expect(share.version).toBe(2);
    const keys = share.check.hits.map((hit) => hit.key);
    expect(keys).toHaveLength(2);
    const shared = await call(janLuka, 'POST', `${deckPath}/teilen`, {
      token: share.token,
      released: keys,
    });
    expect(shared.status).toBe(200);
    const supplier = supplierDeckViewSchema.parse((await call(mia, 'GET', supplierPath)).body);
    expect(supplier.deck?.version).toBe(2);
    expect(supplier.deck?.slides[2]?.lines.some((line) => line.startsWith('Spend'))).toBe(true);
    // Version 1 bleibt, wie sie geteilt wurde
    const versions = await db.execute<{ version: number }>(sql`
      select version from deck where meeting_id = ${jbp} and visibility = 'shared' order by version`);
    expect(versions.rows.map((row) => row.version)).toEqual([1, 2]);
  });
});
