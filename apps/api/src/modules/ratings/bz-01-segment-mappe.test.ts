import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import {
  portfolioOpenSchema,
  reviewStackSchema,
  segmentDecideTokenSchema,
  segmentMappeSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// BZ-01 (K2-e.3, Vorlage K2-Segment-Mappe, E-K2-20, E-K2-22): Segment-Mappe Kessler im
// Demo-Mandanten Hollmann. Qualität 2, 4 und 5 liegen 3 Stufen auseinander, also strittig. Reziproq
// empfiehlt 3 (abgerundet aus 3,7); mit 3 bleibt Kessler in „Entwickeln“, mit 4 wird er
// „Strategisch“. Festlegen geht nur mit Token (T2-11); danach ist Kessler nicht mehr strittig.
describe('BZ-01 Segment-Mappe Kessler (K2-e.3, T2-11)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let kessler: string;
  const janLuka = hollmannPeople.janLuka.id;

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
  const view = async (subject = janLuka) =>
    segmentMappeSchema.parse((await call(subject, 'GET', `/mappe/segment/${kessler}`)).body);
  const disputed = async () =>
    portfolioOpenSchema
      .parse((await call(janLuka, 'GET', '/portfolio/open')).body)
      .groups.deviation.map((item) => item.name);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const [row] = (
      await db.execute<{ id: string }>(sql`
        select r.id from relationship r join organization o on o.id = r.supplier_org_id
        where r.buyer_org_id = ${hollmann.org.id} and o.name = 'Kessler Präzision'`)
    ).rows;
    if (!row) throw new Error('Kessler fehlt im Seed');
    kessler = row.id;
  }, hollmannTimeout);

  afterAll(async () => {
    await call(janLuka, 'POST', '/demo/regie/zuruecksetzen');
    await release?.();
    await app.close();
  });

  it('T2-I18: Bewertungen nebeneinander mit Begründung, Mittel und Spanne, Empfehlung und Folge je Option', async () => {
    const mappe = await view();
    expect(mappe).toMatchObject({
      relationship: { name: 'Kessler Präzision', groups: ['Drehteile'] },
      round: { name: 'Bewertungsrunde 2027', dueDate: '2026-12-19' },
      state: 'open',
      threshold: 2,
      submitted: 3,
      total: 3,
      lastSubmittedOn: '2026-11-19',
      current: { segment: 'Entwickeln', impactLevel: 2 },
      canDecide: true,
      decision: null,
    });
    expect(mappe.criteria.map((entry) => [entry.label, entry.mean, entry.span])).toEqual([
      ['Versorgungsrisiko', 4, 0],
      ['Wertbeitrag', 3, 0],
      ['Qualität', 3.7, 3],
      ['Innovation', 3, 0],
    ]);
    expect(mappe.disputed).toEqual({
      key: 'qualitaet',
      label: 'Qualität',
      ratings: [
        {
          rater: 'Ida Roth',
          function: 'quality',
          value: 2,
          rationale:
            'Reklamationen 2026 doppelt so hoch wie das Ziel, zwei 8D-Berichte überfällig.',
        },
        {
          rater: 'Sara Ost',
          function: 'purchasing',
          value: 4,
          rationale: 'Reagiert schnell, wenn es ein Problem gibt.',
        },
        {
          rater: 'Tom Berg',
          function: 'engineering',
          value: 5,
          rationale: 'Bei Neuteilen kaum Ausfälle, sehr gute Muster.',
        },
      ],
    });
    // E-K2-20: abgerundeter Mittelwert, die Folge rechnet der Code
    expect(mappe.recommendation).toMatchObject({
      value: 3,
      sentence: 'Abgerundet aus dem Mittel 3,7. Mit 3 bleibt Kessler Präzision in „Entwickeln“.',
    });
    expect(mappe.options).toEqual([
      expect.objectContaining({
        value: 3,
        segment: 'Entwickeln',
        rulesKept: true,
        changesSegment: false,
        recommended: true,
      }),
      expect.objectContaining({
        value: 4,
        segment: 'Strategisch',
        rulesKept: true,
        changesSegment: true,
        recommended: false,
      }),
    ]);
    expect(mappe.outcomes.map((entry) => [entry.value, entry.segment])).toEqual([
      [1, 'Entwickeln'],
      [2, 'Entwickeln'],
      [3, 'Entwickeln'],
      [4, 'Strategisch'],
      [5, 'Strategisch'],
    ]);
    expect(await disputed()).toContain('Kessler Präzision');
  });

  it('nur SRO und Admins: Ida Roth bewertet, sieht die Mappe aber nicht', async () => {
    expect((await call(hollmannPeople.idaRoth.id, 'GET', `/mappe/segment/${kessler}`)).status).toBe(
      403,
    );
  });

  it('T2-11: „3 festlegen“ setzt das Segment nur mit Token; danach ist Kessler nicht mehr strittig', async () => {
    const decide = (
      token: string,
      reason = 'Wie von Reziproq empfohlen, Qualität im Blick behalten.',
    ) =>
      call(janLuka, 'POST', `/mappe/segment/${kessler}/entscheiden`, { value: 3, reason, token });
    // Ohne gültiges Token nichts
    expect(await decide('0190a0a0-0000-7000-8000-00000000dead')).toMatchObject({
      status: 403,
      body: { code: 'token_fehlt' },
    });
    expect((await view()).state).toBe('open');
    const { decide: token } = segmentDecideTokenSchema.parse(
      (await call(janLuka, 'POST', `/mappe/segment/${kessler}/freigabe-token`)).body,
    );
    // Ohne Begründung nicht
    expect((await decide(token, '')).status).toBe(400);
    const decided = segmentMappeSchema.parse((await decide(token)).body);
    expect(decided).toMatchObject({
      state: 'decided',
      canDecide: false,
      decision: {
        value: 3,
        segment: 'Entwickeln',
        by: 'Jan-Luka von Blittersdorff',
        reason: 'Wie von Reziproq empfohlen, Qualität im Blick behalten.',
      },
    });
    const rows = (
      await db.execute<{ scope: string; consolidated: Record<string, number> | null }>(sql`
        select scope, consolidated from segment_decision
        where relationship_id = ${kessler} and version = (
          select max(version) from segment_decision where relationship_id = ${kessler})
        order by scope desc`)
    ).rows;
    expect(rows).toEqual([
      { scope: 'total', consolidated: { qualitaet: 3 } },
      { scope: 'bu_mg', consolidated: { qualitaet: 3 } },
    ]);
    // Das Token gilt einmal; danach ist nichts mehr zu entscheiden
    expect((await decide(token)).status).toBe(409);
    expect(await disputed()).not.toContain('Kessler Präzision');
  });
  it('K2-e.5b (E-K2-32): alle Bewertungen je Kriterium mit Begründung und der Verlauf der Entscheidungen', async () => {
    const mappe = await view();
    expect(mappe.criteriaRatings.map((entry) => [entry.label, entry.ratings.length])).toEqual([
      ['Versorgungsrisiko', 3],
      ['Wertbeitrag', 3],
      ['Qualität', 3],
      ['Innovation', 3],
    ]);
    expect(mappe.criteriaRatings.find((entry) => entry.key === 'qualitaet')?.ratings).toEqual(
      mappe.disputed?.ratings,
    );
    // Nach „3 festlegen“ (Test davor) zwei Versionen, die neueste zuerst
    expect(mappe.history.map((entry) => [entry.version, entry.segment, entry.origin])).toEqual([
      [2, 'Entwickeln', 'round'],
      [1, 'Entwickeln', 'round'],
    ]);
    expect(mappe.history[1]).toMatchObject({ by: 'Sara Ost', reason: 'Bewertungsrunde 2026' });
  });

  it('K2-e.5b (E-K2-32, SEG-07): einige Bewertungen legt der Admin mit Token aus den Mitteln fest', async () => {
    const [baltic] = (
      await db.execute<{ id: string }>(sql`
        select r.id from relationship r join organization o on o.id = r.supplier_org_id
        where r.buyer_org_id = ${hollmann.org.id} and o.name = 'Baltic Logistics'`)
    ).rows;
    const balticId = baltic?.id as string;
    const admin = hollmannPeople.saraOst.id;
    // Vorher fehlt Jan-Lukas Bewertung: die Mappe wartet
    expect(
      segmentMappeSchema.parse((await call(admin, 'GET', `/mappe/segment/${balticId}`)).body).state,
    ).toBe('waiting');
    // Jan-Luka übernimmt seine vorausgefüllte Bewertung in Kurz prüfen (DM-01 Zusatzfall)
    const stack = reviewStackSchema.parse((await call(janLuka, 'GET', '/kurz-pruefen')).body);
    const card = stack.items.find((item) => item.kind === 'rating_prefill');
    expect(
      (await call(janLuka, 'POST', `/kurz-pruefen/${card?.id}`, { decision: 'uebernehmen' }))
        .status,
    ).toBe(200);
    const agreed = segmentMappeSchema.parse(
      (await call(admin, 'GET', `/mappe/segment/${balticId}`)).body,
    );
    expect(agreed).toMatchObject({
      state: 'agreed',
      canDecide: true,
      settle: { segment: 'Absichern', changesSegment: false, rulesKept: true },
    });
    const settle = (token: string) =>
      call(admin, 'POST', `/mappe/segment/${balticId}/festlegen`, {
        reason: 'Alle drei einig, wie 2026.',
        token,
      });
    expect((await settle('0190a0a0-0000-7000-8000-00000000dead')).status).toBe(403);
    const { decide: token } = segmentDecideTokenSchema.parse(
      (await call(admin, 'POST', `/mappe/segment/${balticId}/freigabe-token`)).body,
    );
    const decided = segmentMappeSchema.parse((await settle(token)).body);
    expect(decided).toMatchObject({
      state: 'decided',
      settle: null,
      decision: { segment: 'Absichern', by: 'Sara Ost', reason: 'Alle drei einig, wie 2026.' },
    });
    expect(decided.history[0]).toMatchObject({ version: 2, segment: 'Absichern' });
    // Ein zweites Mal gibt es nichts festzulegen
    expect((await settle(token)).status).toBe(409);
  });
});
