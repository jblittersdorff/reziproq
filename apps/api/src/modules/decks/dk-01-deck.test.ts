import {
  type Database,
  hollmann,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import { agendaReleaseSchema, deckViewSchema, doneListSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { rheintalCapacityPlan } from '../../testing/sample-files.js';
import { startTestApp } from '../../testing/test-app.js';
import { DeckService } from './deck.service.js';

// DK-01 (K3-d.3, T3-08, E-K3-3, Vorlage J-Deck) gegen den JBP Rheintal im Demo-Mandanten Hollmann,
// im Stand nach Drehbuch K3 Schritt 4: Agenda freigegeben, Lea Brandt hat geliefert, Mia Kuhn den
// Kapazitätsplan hochgeladen, Tom Weber und Jonas Feld nicht. Nach der Frist (Fr 27.11., 12:00)
// baut „Deck bauen“ für Jan-Luka das Deck: 11 Folien, 2 Lücken, 9 Seiten aus Uploads, aus 7
// Beiträgen. Erledigt nennt es; Zurücknehmen löscht den Entwurf.
describe('T3-08 Deck nach der Frist (Hollmann, JBP Rheintal)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const relationshipId =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const jbp = '4e0a0000-0000-7000-8000-000000000501';
  const deckPath = `/suppliers/${relationshipId}/termine/${jbp}/deck`;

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
  const setClock = (iso: string) =>
    db.execute(sql`update organization set demo_now = ${iso}::timestamptz
      where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`);
  const decks = () => app.app.get(DeckService);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const briefing = `/suppliers/${relationshipId}/termine/${jbp}/briefing/freigabe`;
    const preview = agendaReleaseSchema.parse((await call(janLuka, 'GET', briefing)).body);
    expect((await call(janLuka, 'POST', briefing, { token: preview.token, skip: [] })).status).toBe(
      200,
    );
    // Schritt 4: Lea Brandt hat geliefert (per Link, K3-c.3), Mia Kuhn lädt den Kapazitätsplan hoch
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
        headers: {
          authorization: `Bearer ${await app.signToken({ subject: supplierPeople.miaKuhn.id })}`,
        },
        body: form,
      },
    );
    expect(uploaded.status).toBe(200);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('vor der Frist baut Reziproq nichts', async () => {
    await setClock('2026-11-27T10:45:00Z');
    expect(await decks().runDue([hollmann.org.id])).toBe(0);
    const view = deckViewSchema.parse((await call(janLuka, 'GET', deckPath)).body);
    expect(view.deck).toBeNull();
    expect(view.meeting).toMatchObject({
      title: 'JBP mit Rheintal Elektronik',
      contributionsDue: '2026-11-27T11:00:00.000Z',
      supplier: 'Rheintal Elektronik',
    });
  });

  it('T3-08: nach der Frist 11 Folien, 2 Lücken, 9 Seiten aus Uploads, aus 7 Beiträgen', async () => {
    await setClock('2026-11-27T11:05:00Z');
    expect(await decks().runDue([hollmann.org.id])).toBe(1);
    // Je Termin einmal
    expect(await decks().runDue([hollmann.org.id])).toBe(0);
    const deck = deckViewSchema.parse((await call(janLuka, 'GET', deckPath)).body).deck;
    expect(deck).toMatchObject({
      version: 1,
      status: 'draft',
      builtAt: '2026-11-27T11:05:00.000Z',
      builtByReziproq: true,
      slideCount: 11,
      gaps: 2,
      uploadPages: 9,
      contributions: 7,
    });
    expect(deck?.slides.map((slide) => [slide.position, slide.kind, slide.title])).toEqual([
      [1, 'title', 'JBP mit Rheintal Elektronik'],
      [2, 'agenda', 'Agenda'],
      [3, 'point', 'Rückblick 2026 in Zahlen'],
      [4, 'chart', 'Liefertreue'],
      [5, 'upload', 'Qualitätsbericht Oktober 2026'],
      [6, 'gap', 'Machbarkeit 6 Wochen Lieferzeit'],
      [7, 'found', 'Linie Kupfer'],
      [8, 'answer', 'Kupferentwicklung'],
      [9, 'upload', 'Kapazitätsplan 2028'],
      [10, 'gap', 'Bedarf 2028'],
      [11, 'point', 'Zusagen und nächste Schritte'],
    ]);
    const slides = deck?.slides ?? [];
    // Lücken mit Person (DK-01: „Beitrag fehlt · <Person>“)
    expect(slides[5]).toMatchObject({ gap: true, claim: 'Beitrag fehlt · Tom Weber' });
    expect(slides[9]).toMatchObject({ gap: true, claim: 'Beitrag fehlt · Jonas Feld' });
    // Liefertreue als Säulen mit Ziellinie aus der Scorecard
    expect(slides[3]?.chart).toEqual({
      type: 'columns',
      unit: '%',
      axisFrom: 80,
      target: 97,
      points: [
        { label: 'Aug', value: 94 },
        { label: 'Sep', value: 95 },
        { label: 'Okt', value: 94 },
      ],
    });
    expect(slides[3]?.claim).toBe('Liefertreue im Oktober 94 %, Ziel 97 %.');
    // Uploads als Textseiten; ausgeblendete Folie fehlt, Folie 3 mit ersetzter Schrift
    expect(slides[8]?.upload).toMatchObject({
      fileName: 'Rheintal_Kapazitaet_2028.pptx',
      kind: 'pptx',
      by: 'Mia Kuhn',
      totalPages: 6,
    });
    expect(slides[8]?.upload?.pages.map((page) => page.page)).toEqual([1, 2, 3, 4, 5]);
    expect(slides[8]?.upload?.pages[2]?.fontsReplaced).toEqual(['Rheintal Sans']);
    // Die Antwort von Lea Brandt mit Einheit
    expect(slides[7]?.lines).toEqual([
      'Kupferanteil am Preis: 38 %',
      'Basis und Schwelle: Basis 10/2026, Schwelle 5 %',
    ]);
    // Private Fundstellen und Ziele nur in der Sprechernotiz
    expect(slides[6]?.sources).toEqual([{ title: 'eure Seite', date: '2026-11-02' }]);
    expect(slides[6]?.speakerNote).toContain('Fundstelle: Notiz von Jonas Feld: Linie Kupfer');
    // Die Ziele sind in diesem Stand noch ein Entwurf (Kurz prüfen); übernommen stünden sie hier
    expect(JSON.stringify(slides.map((slide) => [slide.lines, slide.claim]))).not.toContain(
      'Notiz von Jonas Feld',
    );
  });

  it('Erledigt nennt das Deck; Zurücknehmen löscht den Entwurf, von Hand baut man neu', async () => {
    const done = doneListSchema.parse((await call(janLuka, 'GET', '/erledigt')).body);
    const row = done.rows.find((entry) => entry.action === 'deck_built');
    expect(row).toMatchObject({
      taskName: 'Deck bauen',
      subject: 'JBP mit Rheintal Elektronik',
      slides: 11,
      gaps: 2,
      href: `/termine/${jbp}/deck`,
      undo: { possible: true, blocker: null },
    });
    expect((await call(janLuka, 'POST', `/erledigt/${row?.id}/zuruecknehmen`)).status).toBe(200);
    expect(deckViewSchema.parse((await call(janLuka, 'GET', deckPath)).body).deck).toBeNull();
    // Rheintal hat keinen Zugang zum Deck des Käufers
    expect((await call(supplierPeople.miaKuhn.id, 'GET', deckPath)).status).toBe(403);
    const built = await call(janLuka, 'POST', `${deckPath}/bauen`);
    expect(built.status).toBe(200);
    expect(deckViewSchema.parse(built.body).deck).toMatchObject({
      version: 1,
      builtByReziproq: false,
      slideCount: 11,
    });
    // Neu bauen ersetzt den Entwurf, die Fassung bleibt 1
    const again = deckViewSchema.parse((await call(janLuka, 'POST', `${deckPath}/bauen`)).body);
    expect(again.deck?.version).toBe(1);
    const count = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from deck where meeting_id = ${jbp}`,
    );
    expect(count.rows[0]?.n).toBe(1);
  });
});
