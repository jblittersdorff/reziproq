import { hollmannPeople, supplierPeople } from '@reziproq/db';
import { reviewStackSchema, segmentDecideTokenSchema, segmentRoundSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// BZ-01 (K2-e.4, Vorlagen K2-Segmente und Lieferanten, T2-I15, T2-I16): Karte der Bewertungsrunde
// 2027 im Demo-Mandanten Hollmann. Der Stand zählt alle 18 Aufträge, die Zeilen folgen den Rechten
// der Runde: Jan-Luka sieht seine Lieferanten als SRO und die mit eigener Einladung, Sara Ost als
// Admin alle, Ida Roth nur die drei, die sie bewertet. „Wie die Runde entstand“: von Reziproq
// vorgeschlagen, von Sara Ost bestätigt.
describe('BZ-01 Karte der Bewertungsrunde (K2-e.4)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  const { janLuka, saraOst, idaRoth } = hollmannPeople;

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
  const view = async (subject: string) =>
    segmentRoundSchema.parse((await call(subject, 'GET', '/beziehungen/segmente/runde')).body);
  const rows = (round: Awaited<ReturnType<typeof view>>) =>
    round.suppliers.map((entry) => [entry.name, entry.state, entry.submitted, entry.total]);

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
  }, hollmannTimeout);

  afterAll(async () => {
    await call(janLuka.id, 'POST', '/demo/regie/zuruecksetzen');
    await release?.();
    await app.close();
  });

  it('T2-I16: 12 von 18 Bewertungen, 6 Bewertende; Jan-Luka sieht sechs Lieferanten mit Stand', async () => {
    const round = await view(janLuka.id);
    expect(round.round).toMatchObject({
      name: 'Bewertungsrunde 2027',
      dueDate: '2026-12-19',
      submitted: 12,
      total: 18,
      raters: 6,
    });
    // Nach Spend; Hanse Verpackung fehlt, Jan-Luka ist dort weder SRO noch eingeladen
    expect(rows(round)).toEqual([
      ['Rheintal Elektronik', 'decided', 4, 4],
      ['Silesia Guss', 'open', 1, 2],
      ['Lombardia Fonderie', 'open', 1, 2],
      ['Kessler Präzision', 'decide', 3, 3],
      ['Nordwerk Guss', 'open', 1, 2],
      ['Baltic Logistics', 'draft', 2, 3],
    ]);
    const byName = (name: string) => round.suppliers.find((entry) => entry.name === name);
    expect(byName('Rheintal Elektronik')).toMatchObject({
      segment: 'Strategisch',
      canDecide: true,
    });
    expect(byName('Lombardia Fonderie')).toMatchObject({ mine: 'submitted', canDecide: false });
    expect(byName('Baltic Logistics')).toMatchObject({ mine: 'open', canDecide: false });
    expect(byName('Baltic Logistics')?.draftId).toBeTruthy();
    // Als Nächstes der Linse: Kessler festlegen, mit der Folge je Option (E-K2-20)
    expect(round.next).toEqual({
      kind: 'decide',
      relationshipId: byName('Kessler Präzision')?.relationshipId,
      name: 'Kessler Präzision',
      criterion: 'Qualität',
      values: [2, 4, 5],
      options: [
        { value: 3, segment: 'Entwickeln', stays: true },
        { value: 4, segment: 'Strategisch', stays: false },
      ],
    });
  });

  it('T2-I15: Wie die Runde entstand: von Reziproq vorgeschlagen, bestätigt von Sara Ost', async () => {
    expect((await view(janLuka.id)).round?.origin).toEqual({
      kind: 'reziproq',
      by: 'Sara Ost',
      reasons: [
        { key: 'focus', count: 5 },
        { key: 'added', count: 2 },
      ],
    });
  });

  it('Rechte der Runde: Sara Ost als Admin sieht alle sieben, Ida Roth nur ihre drei', async () => {
    const admin = await view(saraOst.id);
    expect(admin.suppliers).toHaveLength(7);
    expect(admin.suppliers.find((entry) => entry.name === 'Hanse Verpackung')).toMatchObject({
      state: 'open',
      submitted: 0,
      total: 2,
      mine: 'open',
      draftId: null,
    });
    expect(admin.next).toMatchObject({ kind: 'decide', name: 'Kessler Präzision' });
    const rater = await view(idaRoth.id);
    // Derselbe Stand der Runde, aber nur die Lieferanten mit eigener Einladung
    expect(rater.round).toMatchObject({ submitted: 12, total: 18 });
    expect(rater.suppliers.map((entry) => entry.name).sort()).toEqual([
      'Baltic Logistics',
      'Kessler Präzision',
      'Rheintal Elektronik',
    ]);
    expect(rater.suppliers.every((entry) => !entry.canDecide)).toBe(true);
    expect(rater.next).toBeNull();
  });

  it('T2-S04: Der Lieferant bekommt die Runde nicht', async () => {
    expect(
      (await call(supplierPeople.kimKaiser.id, 'GET', '/beziehungen/segmente/runde')).status,
    ).toBe(403);
  });

  it('Nach „3 festlegen“ ist Kessler entschieden; als Nächstes kommt die eigene Bewertung, nach Übernehmen 13 von 18', async () => {
    const kessler = (await view(janLuka.id)).suppliers.find(
      (entry) => entry.name === 'Kessler Präzision',
    );
    if (!kessler) throw new Error('Kessler fehlt');
    const { decide: token } = segmentDecideTokenSchema.parse(
      (await call(janLuka.id, 'POST', `/mappe/segment/${kessler.relationshipId}/freigabe-token`))
        .body,
    );
    expect(
      (
        await call(janLuka.id, 'POST', `/mappe/segment/${kessler.relationshipId}/entscheiden`, {
          value: 3,
          reason: 'Wie von Reziproq empfohlen.',
          token,
        })
      ).status,
    ).toBe(200);
    const after = await view(janLuka.id);
    expect(after.suppliers.find((entry) => entry.name === 'Kessler Präzision')).toMatchObject({
      state: 'decided',
      segment: 'Entwickeln',
    });
    expect(after.next).toMatchObject({ kind: 'draft', name: 'Baltic Logistics' });
    // DM-01 Zusatzfall „Bewertung vorausgefüllt“: Übernehmen in Kurz prüfen, dann 13 von 18
    const baltic = after.suppliers.find((entry) => entry.name === 'Baltic Logistics');
    // Der Weg aus der Karte: Kurz prüfen beginnt beim Entwurf (?entwurf=<Entwurf>)
    const stack = reviewStackSchema.parse(
      (await call(janLuka.id, 'GET', `/kurz-pruefen?entwurf=${baltic?.draftId}`)).body,
    );
    const card = stack.items.find((item) => item.sourceId === baltic?.draftId);
    expect(card?.kind).toBe('rating_prefill');
    expect(
      (await call(janLuka.id, 'POST', `/kurz-pruefen/${card?.id}`, { decision: 'uebernehmen' }))
        .status,
    ).toBe(200);
    const accepted = await view(janLuka.id);
    expect(accepted.round).toMatchObject({ submitted: 13, total: 18 });
    expect(accepted.suppliers.find((entry) => entry.name === 'Baltic Logistics')).toMatchObject({
      state: 'agreed',
      submitted: 3,
      total: 3,
      mine: 'submitted',
      draftId: null,
    });
    expect(accepted.next).toBeNull();
  });
});
