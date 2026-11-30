import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import { ratingDetailSchema, reviewStackSchema, todayAllSchema } from '@reziproq/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// BZ-01 (K2-e.1, E-K2-19, E-K2-21): Bewertung vorausfüllen im Demo-Mandanten Hollmann. Jan-Lukas
// Bewertung von Baltic Logistics liegt vorausgefüllt in Kurz prüfen (Vorlage K2-Bewertung): vier
// Werte 1 bis 5 mit Grund und Quellen. Übernehmen speichert sie mit Herkunft reziproq und gibt ab
// (T2-10); Anpassen verlangt einen Grund. Die Runde 2027 steht dann bei 13 von 18.
describe('BZ-01 Bewertung vorausfüllen (K2-e.1, T2-10)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const janLuka = hollmannPeople.janLuka.id;

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: janLuka })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }
  const stack = async () => reviewStackSchema.parse((await call('GET', '/kurz-pruefen')).body);
  const balticCard = async () => {
    const card = (await stack()).items.find((item) => item.kind === 'rating_prefill');
    if (!card) throw new Error('keine vorausgefüllte Bewertung in Kurz prüfen');
    return card;
  };
  /** Offene Bewertungen als Frist in Heute (Ansicht Alles), mit Lieferant und Frist */
  const dueRatings = async () =>
    todayAllSchema
      .parse((await call('GET', '/heute/alles')).body)
      .forYou.flatMap((topic) =>
        topic.item?.kind === 'rating'
          ? [{ supplier: topic.item.supplier, dueDate: topic.item.dueDate }]
          : [],
      );
  const progress = async () =>
    (
      await db.execute<{ submitted: number; total: number }>(sql`
        select count(*) filter (where a.status = 'submitted')::int as submitted,
          count(*)::int as total
        from rating_assignment a join segmentation_round r on r.id = a.round_id
        where r.org_id = ${hollmann.org.id} and r.name = 'Bewertungsrunde 2027'`)
    ).rows[0];
  const balticRatings = async () =>
    (
      await db.execute<{
        criterion_key: string;
        ist: number;
        origin: string;
        deviation_reason: string | null;
        rationale: string | null;
        sources: { label: string }[] | null;
      }>(sql`
        select r.criterion_key, r.ist, r.origin, r.deviation_reason, r.rationale, r.sources
        from rating r join rating_assignment a on a.id = r.assignment_id
        join relationship rel on rel.id = a.relationship_id
        join organization o on o.id = rel.supplier_org_id
        where a.rater_user_id = ${janLuka} and o.name = 'Baltic Logistics'
        order by r.criterion_key`)
    ).rows;

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  beforeEach(async () => {
    // Jeder Fall startet mit dem Stand aus dem Seed
    expect((await call('POST', '/demo/regie/zuruecksetzen')).status).toBe(200);
  });

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('T2-I17: die Karte zeigt Runde, Lieferant, vier Werte mit Grund und Quellen, die eigenen Bewertungen und „Warum nicht leer?“', async () => {
    const card = await balticCard();
    expect(card).toMatchObject({
      title: 'Deine Bewertung von Baltic Logistics, vorausgefüllt',
      adjust: 'rating',
      reviewSeconds: 60,
    });
    expect(card.rating).toMatchObject({
      round: { name: 'Bewertungsrunde 2027', dueDate: '2026-12-19' },
      openCount: 1,
      supplier: { name: 'Baltic Logistics', groups: ['Logistik'], country: 'LT' },
      prefilled: { total: 4, unchanged: 3 },
    });
    expect(card.rating?.criteria.map((entry) => [entry.label, entry.value, entry.sources])).toEqual(
      [
        ['Versorgungsrisiko', 2, ['Verträge']],
        ['Wertbeitrag', 3, ['Spend', 'Ziele Logistik']],
        ['Qualität', 4, ['Wareneingang', 'Reklamationen']],
        ['Innovation', 2, ['Verlauf']],
      ],
    );
    expect(card.rating?.criteria[2]?.reason).toBe(
      'Termintreue 96 %, 2 Transportschäden in 12 Monaten.',
    );
    const done = { state: 'done', current: false };
    expect(card.rating?.mine).toEqual([
      { supplier: 'Rheintal Elektronik', ...done, submittedOn: '2026-11-09', changed: [] },
      { supplier: 'Silesia Guss', ...done, submittedOn: '2026-11-18', changed: [] },
      { supplier: 'Nordwerk Guss', ...done, submittedOn: '2026-11-18', changed: ['Qualität'] },
      { supplier: 'Lombardia Fonderie', ...done, submittedOn: '2026-11-19', changed: [] },
      {
        supplier: 'Baltic Logistics',
        state: 'draft',
        current: true,
        submittedOn: null,
        changed: [],
      },
    ]);
    // Die offene Bewertung steht nicht zusätzlich als Frist in Heute: ihr Ort ist Kurz prüfen
    expect(await dueRatings()).toEqual([]);
  });

  it('T2-10: Übernehmen speichert vier Werte mit Herkunft reziproq und gibt ab: 13 von 18', async () => {
    expect(await progress()).toEqual({ submitted: 12, total: 18 });
    const card = await balticCard();
    expect(
      await call('POST', `/kurz-pruefen/${card.id}`, { decision: 'uebernehmen' }),
    ).toMatchObject({ status: 200, body: { state: 'accepted' } });
    expect(await balticRatings()).toEqual([
      expect.objectContaining({ criterion_key: 'innovation', ist: 25, origin: 'reziproq' }),
      expect.objectContaining({
        criterion_key: 'qualitaet',
        ist: 75,
        origin: 'reziproq',
        rationale: 'Termintreue 96 %, 2 Transportschäden in 12 Monaten.',
        sources: [
          { key: 'wareneingang', label: 'Wareneingang' },
          { key: 'reklamationen', label: 'Reklamationen' },
        ],
      }),
      expect.objectContaining({ criterion_key: 'versorgungsrisiko', ist: 25, origin: 'reziproq' }),
      expect.objectContaining({ criterion_key: 'wertbeitrag', ist: 50, origin: 'reziproq' }),
    ]);
    expect(await progress()).toEqual({ submitted: 13, total: 18 });
    expect((await stack()).items.some((item) => item.kind === 'rating_prefill')).toBe(false);
  });

  it('T2-10: Anpassen verlangt einen Grund; mit Grund gilt der geänderte Wert als eigener', async () => {
    const card = await balticCard();
    const adjusted = { decision: 'uebernehmen', ratings: [{ key: 'innovation', value: 3 }] };
    expect(await call('POST', `/kurz-pruefen/${card.id}`, adjusted)).toMatchObject({
      status: 422,
      body: { code: 'grund_fehlt' },
    });
    expect(await progress()).toEqual({ submitted: 12, total: 18 });
    // Bei 1 oder 5 braucht der Wert eine Begründung; der Grund der Anpassung ist sie
    expect(
      await call('POST', `/kurz-pruefen/${card.id}`, {
        ...adjusted,
        reason: 'Baltic hat 2026 die Sendungsverfolgung für uns gebaut.',
      }),
    ).toMatchObject({ status: 200, body: { state: 'accepted' } });
    const rows = await balticRatings();
    expect(rows.find((row) => row.criterion_key === 'innovation')).toMatchObject({
      ist: 50,
      origin: 'human',
      deviation_reason: 'Baltic hat 2026 die Sendungsverfolgung für uns gebaut.',
      sources: null,
    });
    expect(rows.filter((row) => row.origin === 'reziproq')).toHaveLength(3);
    // In Mein Agent zählt die angepasste Bewertung nicht als unverändert übernommen
    const [draft] = (
      await db.execute<{ edited: boolean }>(
        sql`select edited from ai_draft where id = (
          select source_id from focus_item where id = ${card.id})`,
      )
    ).rows;
    expect(draft?.edited).toBe(true);
  });

  it('Verwerfen lässt die Bewertung offen; dann steht sie wieder als Frist in Heute', async () => {
    const card = await balticCard();
    expect(
      await call('POST', `/kurz-pruefen/${card.id}`, {
        decision: 'verwerfen',
        reason: 'Ich bewerte Baltic lieber selbst.',
      }),
    ).toMatchObject({ status: 200, body: { state: 'discarded' } });
    expect(await progress()).toEqual({ submitted: 12, total: 18 });
    expect(await dueRatings()).toEqual([{ supplier: 'Baltic Logistics', dueDate: '2026-12-19' }]);
  });
  it('K2-e.5c (E-K2-31): Die Bewertungsseite nennt den offenen vorausgefüllten Entwurf; danach keinen', async () => {
    const [assignment] = (
      await db.execute<{ id: string; draft: string }>(sql`
        select a.id, d.id as draft from rating_assignment a
        join relationship rel on rel.id = a.relationship_id
        join organization o on o.id = rel.supplier_org_id
        join ai_draft d on d.object_id = a.id and d.kind = 'rating_prefill'
        where a.rater_user_id = ${janLuka} and o.name = 'Baltic Logistics'`)
    ).rows;
    const detail = async () =>
      ratingDetailSchema.parse((await call('GET', `/ratings/${assignment?.id}`)).body);
    expect((await detail()).prefillDraftId).toBe(assignment?.draft);
    const card = await balticCard();
    await call('POST', `/kurz-pruefen/${card.id}`, { decision: 'uebernehmen' });
    expect((await detail()).prefillDraftId).toBeNull();
  });
});
