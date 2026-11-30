import { hollmann, hollmannPeople, hollmannStart, sql, supplierPeople } from '@reziproq/db';
import {
  feedbackObjectSchema,
  feedbackReleaseTokenSchema,
  reviewStackSchema,
  todayAllSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { FeedbackPrepareService } from './feedback-prepare.js';

// AK-01 (K2-f.2, E-K2-39 bis E-K2-42, T2-I28): Reziproq bereitet vor dem QBR Q1 2027 mit Rheintal
// (Mi 14.04.2027) ab Mi 03.03.2027 den Puls Frühjahr 2027 vor. Kurz prüfen übernimmt ihn intern;
// die Einladungen gehen erst mit „Freigeben“ auf der Feedback-Seite hinaus, nur mit Token.
describe('AK-01 Welle vorbereiten (K2-f.2)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  let rheintal: string;
  const janLuka = hollmannPeople.janLuka.id;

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
  const feedback = async () =>
    feedbackObjectSchema.parse((await call('GET', `/beziehungen/${rheintal}/feedback`)).body);
  const stack = async () => reviewStackSchema.parse((await call('GET', '/kurz-pruefen')).body);
  const releaseTopics = async () =>
    todayAllSchema
      .parse((await call('GET', '/heute/alles')).body)
      .forYou.filter((topic) => topic.item?.kind === 'feedback_release')
      .map((topic) => topic.title);
  const setClock = (at: string) =>
    app.adminDb.execute(
      sql`update organization set demo_now = ${at}::timestamptz where id = ${hollmann.org.id}`,
    );
  const run = () => app.app.get(FeedbackPrepareService).runDaily([hollmann.org.id]);

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
    const [row] = (
      await app.adminDb.execute<{ id: string }>(sql`
        select r.id from relationship r join organization o on o.id = r.supplier_org_id
        where r.buyer_org_id = ${hollmann.org.id} and o.name = 'Rheintal Elektronik'`)
    ).rows;
    if (!row) throw new Error('Rheintal fehlt im Seed');
    rheintal = row.id;
  }, hollmannTimeout);

  afterAll(async () => {
    await setClock(hollmannStart.toISOString());
    await call('POST', '/demo/regie/zuruecksetzen');
    await release?.();
    await app.close();
  });

  it('E-K2-42: am 23.11. entsteht kein Entwurf; „Nächste Welle“ nennt den Puls Frühjahr 2027 ab März', async () => {
    expect(await run()).toBe(0);
    expect((await stack()).items.filter((item) => item.kind === 'feedback_wave')).toEqual([]);
    const object = await feedback();
    expect(object.prepared).toBeNull();
    // Der Puls Herbst läuft noch: nichts vorbereiten
    expect(object.canPrepare).toBe(false);
    // Die laufende Welle verdeckt „Nächste Welle“ nicht: sie erscheint erst ohne laufende
    expect(object.nextWave).toBeNull();
    // Nach der Frist (So 29.11.) nennt die Seite die nächste Welle nach der Regel
    await setClock('2026-11-30T06:30:00.000Z');
    try {
      expect((await feedback()).nextWave).toEqual({
        kind: 'pulse',
        name: 'Puls Frühjahr 2027',
        occasion: { title: 'QBR Q1 2027', startsAt: '2027-04-14T08:00:00.000Z' },
        from: '2027-03-03',
      });
    } finally {
      await setClock(hollmannStart.toISOString());
    }
  });

  it('T2-I28: am 03.03.2027 liegt der Puls als Entwurf in Kurz prüfen: Art, Fragen, Personen beider Seiten, Frist, Mail-Vorschau', async () => {
    await setClock('2027-03-03T06:30:00.000Z');
    expect(await run()).toBe(1);
    // Ein Termin bekommt höchstens einen Entwurf
    expect(await run()).toBe(0);
    const card = (await stack()).items.find((item) => item.kind === 'feedback_wave');
    expect(card).toMatchObject({
      title: 'Puls Frühjahr 2027 vorbereitet: Frist 07.04., 5 und 5 Personen',
      counterpart: 'Rheintal Elektronik',
      adjust: 'wave',
      lines: [
        'Puls Frühjahr 2027 vor dem Termin „QBR Q1 2027“ am 14.04.',
        'Frist 07.04., 3 Fragen aus eurem Puls (Version 1)',
        '5 Personen bei euch, 5 bei Rheintal Elektronik, wie in der letzten Welle',
      ],
    });
    expect(card?.sources).toEqual(
      expect.arrayContaining(['QBR Q1 2027', 'Fragebogen Puls', 'Letzte Welle']),
    );
    expect(card?.wave).toMatchObject({
      kind: 'pulse',
      name: 'Puls Frühjahr 2027',
      dueDate: '2027-04-07',
      sendBy: '2027-03-24',
      ready: false,
      participants: {
        buyer: ['Sara Ost', 'Tom Berg', 'Jan-Luka von Blittersdorff', 'Ida Roth', 'Jonas Feld'],
        supplier: ['Kim Kaiser', 'Nils Ott', 'Tom Weber', 'Lea Brandt', 'Mia Kuhn'],
      },
    });
    expect(card?.wave?.questions.map((question) => question.key)).toEqual([
      'pulse_satisfaction',
      'pulse_trust',
      'pulse_alignment',
    ]);
    expect(card?.wave?.mail.subject).toContain('Deine Einschätzung zur Zusammenarbeit');
    expect(card?.wave?.mail.text).toContain('anonym');
    // Jede Person bekommt ihren eigenen Link; die Vorschau zeigt keine Adresse
    expect(card?.wave?.mail.text).toContain('‹persönlicher Link je Person›');
    expect(card?.wave?.mail.text).not.toContain('/umfrage/');
    // Die Feedback-Seite nennt den Entwurf in Kurz prüfen
    const object = await feedback();
    expect(object.prepared).toMatchObject({
      ready: false,
      canRelease: false,
      review: `/kurz-pruefen?entwurf=${card?.wave?.draftId}`,
    });
    // Noch nichts beim Lieferanten: keine Welle, keine Einladung
    const [waves] = (
      await app.adminDb.execute<{ count: number }>(sql`
        select count(*)::int as count from survey_wave
        where relationship_id = ${rheintal} and created_at > '2027-01-01'`)
    ).rows;
    expect(waves?.count).toBe(0);
  });

  it('E-K2-35: Übernehmen legt die Welle bereit; Heute zeigt „Puls Frühjahr 2027 freigeben“', async () => {
    const card = (await stack()).items.find((item) => item.kind === 'feedback_wave');
    expect(
      await call('POST', `/kurz-pruefen/${card?.id}`, { decision: 'uebernehmen' }),
    ).toMatchObject({ status: 200, body: { state: 'accepted' } });
    const object = await feedback();
    expect(object.prepared).toMatchObject({ ready: true, canRelease: true, review: null });
    expect(await releaseTopics()).toEqual(['Puls Frühjahr 2027 freigeben']);
    // Das Gegenüber sieht keine Welle
    const supplier = await call(
      'GET',
      `/kunden/${rheintal}/feedback`,
      undefined,
      supplierPeople.kimKaiser.id,
    );
    expect(JSON.stringify(supplier.body)).not.toContain('2027-04-07');
  });

  it('E-K2-40: Freigeben nur mit Token; danach läuft die Welle mit 10 Einladungen', async () => {
    const draftId = (await feedback()).prepared?.draftId;
    expect(
      (
        await call('POST', `/beziehungen/${rheintal}/feedback/freigeben`, {
          draftId,
          token: '00000000-0000-4000-8000-000000000000',
        })
      ).status,
    ).toBe(403);
    // Ohne Recht zum Leiten kein Token (Kim Kaiser ist beim Lieferanten)
    expect(
      (
        await call(
          'POST',
          `/beziehungen/${rheintal}/feedback/freigabe-token`,
          {},
          supplierPeople.kimKaiser.id,
        )
      ).status,
    ).toBe(403);
    const token = feedbackReleaseTokenSchema.parse(
      (await call('POST', `/beziehungen/${rheintal}/feedback/freigabe-token`, {})).body,
    );
    const released = await call('POST', `/beziehungen/${rheintal}/feedback/freigeben`, {
      draftId,
      token: token.release,
    });
    expect(released.status).toBe(200);
    const waveId = (released.body as { waveId: string }).waveId;
    const [wave] = (
      await app.adminDb.execute<{ prepared_by: string; due: string; invited: number }>(sql`
        select w.prepared_by, w.due_date::text as due,
          (select count(*)::int from survey_participant p where p.wave_id = w.id) as invited
        from survey_wave w where w.id = ${waveId}`)
    ).rows;
    expect(wave).toEqual({ prepared_by: 'reziproq', due: '2027-04-07', invited: 10 });
    const object = await feedback();
    expect(object.prepared).toBeNull();
    expect(object.current).toMatchObject({ id: waveId, dueDate: '2027-04-07' });
    expect(await releaseTopics()).toEqual([]);
    // Der Token gilt nur einmal
    expect(
      (
        await call('POST', `/beziehungen/${rheintal}/feedback/freigeben`, {
          draftId,
          token: token.release,
        })
      ).status,
    ).toBe(403);
    // E-K2-41: Solange eine Welle läuft, bereitet Reziproq keine weitere vor
    expect((await call('POST', `/beziehungen/${rheintal}/feedback/vorbereiten`, {})).status).toBe(
      409,
    );
  });

  it('E-K2-41: „Welle vorbereiten“ legt sofort einen Entwurf in Kurz prüfen an', async () => {
    // Silesia Guss: keine Welle, kein QBR; Jan-Luka ist dort nicht SRO, Sara Ost (Admin) schon
    const [silesia] = (
      await app.adminDb.execute<{ id: string }>(sql`
        select r.id from relationship r join organization o on o.id = r.supplier_org_id
        where r.buyer_org_id = ${hollmann.org.id} and o.name = 'Silesia Guss'`)
    ).rows;
    const sara = hollmannPeople.saraOst.id;
    const prepared = await call(
      'POST',
      `/beziehungen/${silesia?.id}/feedback/vorbereiten`,
      {},
      sara,
    );
    expect(prepared.status).toBe(200);
    const draftId = (prepared.body as { draftId: string }).draftId;
    // Ein zweites Mal gibt denselben Entwurf zurück
    expect(
      (await call('POST', `/beziehungen/${silesia?.id}/feedback/vorbereiten`, {}, sara)).body,
    ).toEqual({ draftId });
    const saraStack = reviewStackSchema.parse(
      (await call('GET', '/kurz-pruefen', undefined, sara)).body,
    );
    expect(saraStack.items.find((item) => item.sourceId === draftId)).toMatchObject({
      kind: 'feedback_wave',
      counterpart: 'Silesia Guss',
    });
    // Rheintal bestellt nichts beim Lieferanten: der Lieferant darf nicht vorbereiten
    expect(
      (
        await call(
          'POST',
          `/beziehungen/${rheintal}/feedback/vorbereiten`,
          {},
          supplierPeople.kimKaiser.id,
        )
      ).status,
    ).toBe(403);
  });
});
