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
  meetingBriefSchema,
  moderationViewSchema,
  presentationSlidesSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { DeckService } from '../decks/deck.service.js';

// PR-01 Im Termin (K3-e.2, E-K3-28, Vorlage J-Moderation) gegen den JBP Rheintal: Auf dem geteilten
// Bildschirm steht nur die geteilte Fassung des Decks. Nur für den eigenen Bildschirm: Ziele mit
// ihrem Stand aus dem Festgehaltenen und die Fragen aus der Vorbereitung je Ziel. Der Lieferant
// bekommt keine der beiden Ansichten.
describe('K3-e.2 Moderatoransicht (Hollmann, JBP Rheintal)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;
  const mia = supplierPeople.miaKuhn.id;
  const relationshipId =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  const jbp = '4e0a0000-0000-7000-8000-000000000501';
  const base = `/suppliers/${relationshipId}/termine/${jbp}`;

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
  const clock = (at: string) =>
    db.execute(sql`update organization set demo_now = ${at}::timestamptz
      where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`);
  const view = async () =>
    moderationViewSchema.parse((await call(janLuka, 'GET', `${base}/moderation`)).body);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    // Agenda freigeben (Drehbuch K3 Schritt 2), danach die Ziele übernehmen wie im Drehbuch vor
    // Schritt 7: Die Punkte der geteilten Agenda bekommen ihr Ziel trotzdem (privat)
    const agenda = agendaReleaseSchema.parse(
      (await call(janLuka, 'GET', `${base}/briefing/freigabe`)).body,
    );
    expect(
      (
        await call(janLuka, 'POST', `${base}/briefing/freigabe`, {
          token: agenda.token,
          skip: [],
        })
      ).status,
    ).toBe(200);
    const brief = meetingBriefSchema.parse((await call(janLuka, 'GET', `${base}/briefing`)).body);
    const goals = brief.parts.goals.draft;
    expect(goals).not.toBeNull();
    expect(
      (await call(janLuka, 'POST', `${base}/briefing/${goals?.id}/uebernehmen`, {})).status,
    ).toBe(200);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('ohne geteiltes Deck: kein Bild für den geteilten Bildschirm', async () => {
    await clock('2026-12-04T09:30:00Z');
    expect((await view()).deck).toBeNull();
    const slides = presentationSlidesSchema.parse(
      (await call(janLuka, 'GET', `${base}/moderation/folien`)).body,
    );
    expect(slides).toEqual({ title: 'JBP mit Rheintal Elektronik', deck: null });
  });

  it('auf dem geteilten Bildschirm nur die geteilte Fassung, ohne Sprechernotizen', async () => {
    await clock('2026-11-27T11:05:00Z');
    expect(await app.app.get(DeckService).runDue([hollmann.org.id])).toBe(1);
    const built = deckViewSchema.parse((await call(janLuka, 'GET', `${base}/deck`)).body);
    const keys = built.deck?.check?.hits.map((hit) => hit.key) ?? [];
    await call(janLuka, 'POST', `${base}/deck/treffer/entfernen`, { keys });
    const share = deckSharePreviewSchema.parse(
      (await call(janLuka, 'GET', `${base}/deck/teilen`)).body,
    );
    expect(
      (await call(janLuka, 'POST', `${base}/deck/teilen`, { token: share.token, released: [] }))
        .status,
    ).toBe(200);
    await clock('2026-12-04T09:36:00Z');
    const moderation = await view();
    expect(moderation.deck?.version).toBe(1);
    // ohne den Kapazitätsplan von Mia Kuhn (Drehbuch Schritt 4) sind es 10 Folien
    expect(moderation.deck?.slides).toHaveLength(10);
    expect(moderation.deck?.slides.every((slide) => slide.speakerNote === null)).toBe(true);
    // Die Lücke zu Punkt 3 trägt ihren Punkt, damit die Folie den Punkt im Termin bestimmt
    const gap = moderation.deck?.slides.find(
      (slide) => slide.gap && slide.title === 'Machbarkeit 6 Wochen Lieferzeit',
    );
    const third = moderation.live.agenda.find((item) => item.position === 3);
    expect(gap?.agendaItemId).toBe(third?.id);
    expect(moderation.live.currentAgendaItemId).toBe(third?.id);
    const slides = presentationSlidesSchema.parse(
      (await call(janLuka, 'GET', `${base}/moderation/folien`)).body,
    );
    expect(slides.deck?.slides.map((slide) => slide.title)).toEqual(
      moderation.deck?.slides.map((slide) => slide.title),
    );
    expect(JSON.stringify(slides)).not.toContain('Prognose gegen Preis und Lieferzeit · 63');
    expect(Object.keys(slides).sort()).toEqual(['deck', 'title']);
  });

  it('nur auf dem eigenen Bildschirm: Ziel 1 mit Stand und den Fragen aus der Vorbereitung', async () => {
    const before = await view();
    const goal = before.goals.find((entry) => entry.position === 1);
    expect(goal).toMatchObject({
      title: 'Prognose gegen Preis und Lieferzeit',
      captured: { zusage: 0, entscheidung: 0, frage: 0, aenderung: 0 },
    });
    const third = before.live.agenda.find((item) => item.position === 3);
    expect(goal?.agendaItemIds).toEqual([third?.id]);
    expect(
      before.questions.filter((question) => question.goalPosition === 1).map((q) => q.text),
    ).toEqual([
      'Ab wann könnt ihr 1,5 % Preis und 6 statt 8 Wochen Lieferzeit zusagen?',
      'Wie verbindlich ist eure Prognose?',
    ]);
    expect(
      before.questions.find((question) => question.text === 'Wie verbindlich ist eure Prognose?'),
    ).toMatchObject({ kind: 'expected', answer: expect.stringContaining('rollierend 12 Monate') });
    for (const point of [
      {
        kind: 'entscheidung',
        text: 'Hollmann teilt ab Januar eine rollierende Prognose für 12 Monate.',
        people: [{ name: 'Sara Ost', side: 'buyer' }],
      },
      {
        kind: 'zusage',
        text: 'Rheintal prüft 1,5 % Preis und 6 Wochen Lieferzeit ab Q2 2027',
        people: [{ name: 'Tom Weber', side: 'supplier' }],
        dueOn: '2026-12-12',
      },
    ]) {
      expect(
        (await call(janLuka, 'POST', `${base}/punkte`, { ...point, agendaItemId: third?.id }))
          .status,
      ).toBe(200);
    }
    const after = await view();
    expect(after.goals.find((entry) => entry.position === 1)?.captured).toEqual({
      zusage: 1,
      entscheidung: 1,
      frage: 0,
      aenderung: 0,
    });
    expect(after.participants).toBe(7);
  });

  it('der Lieferant bekommt weder Moderatoransicht noch Folienfenster', async () => {
    expect((await call(mia, 'GET', `${base}/moderation`)).status).toBe(403);
    expect((await call(mia, 'GET', `${base}/moderation/folien`)).status).toBe(403);
  });
});
