import { hollmann, hollmannPeople, sql, supplierPeople } from '@reziproq/db';
import {
  relationshipSegmentsSchema,
  relationshipsResponseSchema,
  reviewStackSchema,
  segmentDecideTokenSchema,
  segmentMappeSchema,
  segmentProposalContentSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { SegmentSuggestService } from './segment-suggest.js';

// BZ-01, MA-01 (K2-e.4b, E-K2-23 bis E-K2-25): „Segment vorschlagen“ im Demo-Mandanten Hollmann.
// Alpen Kunststofftechnik hält 11 von 12 Zusagen; Qualität 5 statt 3 ergibt „Strategisch“ statt
// „Entwickeln“. Der Vorschlag liegt im Seed, so wie der Lauf ihn rechnet; angenommen wird er in der
// Segment-Mappe nur mit Token. Ohne Bewertung ab 300 T€ gelten drei Lieferanten als für die Runde
// vorgeschlagen.
describe('BZ-01 Segment vorschlagen (K2-e.4b)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let release: (() => Promise<void>) | undefined;
  let alpen: string;
  const { janLuka, idaRoth } = hollmannPeople;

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
  const drafts = async () =>
    (
      await app.adminDb.execute<{ id: string; status: string; content: string }>(sql`
        select id, status, content from ai_draft
        where org_id = ${hollmann.org.id} and kind = 'segment_proposal'
        order by created_at`)
    ).rows;
  const mappe = async () =>
    segmentMappeSchema.parse((await call(janLuka.id, 'GET', `/mappe/segment/${alpen}`)).body);

  beforeAll(async () => {
    app = await startTestApp();
    release = await seedHollmannExclusive(app.adminDb);
    const [row] = (
      await app.adminDb.execute<{ id: string }>(sql`
        select r.id from relationship r join organization o on o.id = r.supplier_org_id
        where r.buyer_org_id = ${hollmann.org.id} and o.name = 'Alpen Kunststofftechnik'`)
    ).rows;
    if (!row) throw new Error('Alpen Kunststofftechnik fehlt im Seed');
    alpen = row.id;
  }, hollmannTimeout);

  afterAll(async () => {
    await call(janLuka.id, 'POST', '/demo/regie/zuruecksetzen');
    await release?.();
    await app.close();
  });

  it('E-K2-23: Der Lauf rechnet genau den Vorschlag des Seeds: Alpen, Qualität 5 statt 3, Strategisch', async () => {
    const [seeded] = await drafts();
    const content = segmentProposalContentSchema.parse(JSON.parse(seeded?.content ?? '{}'));
    expect(content).toMatchObject({
      relationshipId: alpen,
      from: { segment: 'Entwickeln' },
      to: { segment: 'Strategisch' },
      commitments: { kept: 11, due: 12 },
      spendChange: null,
    });
    expect(content.criteria.map((entry) => [entry.label, entry.from, entry.to, entry.basis])).toEqual([
      ['Versorgungsrisiko', 4, 4, 'decision'],
      ['Wertbeitrag', 2, 2, 'decision'],
      ['Qualität', 3, 5, 'commitments'],
      ['Innovation', 2, 2, 'decision'],
    ]);
    // Solange der Vorschlag offen ist, entsteht kein zweiter
    const suggest = app.app.get(SegmentSuggestService);
    expect(await suggest.processOrganization(hollmann.org.id)).toBe(0);
    // Ohne den Seed-Entwurf rechnet der Lauf denselben, und nur diesen
    await app.adminDb.execute(sql`delete from ai_draft where id = ${seeded?.id}`);
    expect(await suggest.processOrganization(hollmann.org.id)).toBe(1);
    const [fresh] = await drafts();
    expect(segmentProposalContentSchema.parse(JSON.parse(fresh?.content ?? '{}'))).toEqual(content);
  });

  it('Linse und Liste zeigen den Vorschlag und „für die Runde vorgeschlagen“ (E-K2-25)', async () => {
    const segments = relationshipSegmentsSchema.parse(
      (await call(janLuka.id, 'GET', '/beziehungen/segmente')).body,
    );
    expect(segments.summary.proposals).toEqual([
      expect.objectContaining({
        relationshipId: alpen,
        name: 'Alpen Kunststofftechnik',
        from: 'Entwickeln',
        to: 'Strategisch',
        changes: [{ label: 'Qualität', from: 3, to: 5, basis: 'commitments' }],
        commitments: { kept: 11, due: 12 },
      }),
    ]);
    expect(segments.unrated.proposed).toBe(3);
    const list = relationshipsResponseSchema.parse(
      (await call(janLuka.id, 'GET', '/beziehungen')).body,
    );
    const row = list.rows.find((entry) => entry.relationshipId === alpen);
    expect(row?.reason).toEqual({ kind: 'proposal', segment: 'Strategisch' });
    // Nach Aufmerksamkeit hinter Pearl River (ohne Bewertung), vor den übrigen nach Spend
    const names = list.rows.map((entry) => entry.name);
    expect(names.indexOf('Alpen Kunststofftechnik')).toBe(
      names.indexOf('Pearl River Components') + 1,
    );
    expect(list.summary.unrated).toMatchObject({ name: 'Pearl River Components', proposed: true });
    expect(list.proposals.segments.map((entry) => entry.name)).toEqual(['Alpen Kunststofftechnik']);
    expect(list.proposals.round).toMatchObject({
      count: 3,
      largest: { name: 'Pearl River Components' },
    });
  });

  it('E-K2-24: Die Mappe zeigt den Vorschlag; nur SRO und Admins, nicht der Lieferant', async () => {
    expect(await mappe()).toMatchObject({
      state: 'proposal',
      canDecide: true,
      proposal: {
        from: 'Entwickeln',
        to: 'Strategisch',
        rulesKept: true,
        commitments: { kept: 11, due: 12 },
      },
    });
    // Stufe Vorschlagen: nicht in Kurz prüfen, sondern in Linse und Mappe
    const stack = reviewStackSchema.parse((await call(janLuka.id, 'GET', '/kurz-pruefen')).body);
    expect(stack.items.some((item) => item.kind === 'segment_proposal')).toBe(false);
    expect((await call(idaRoth.id, 'GET', `/mappe/segment/${alpen}`)).status).toBe(403);
    expect(
      (await call(supplierPeople.kimKaiser.id, 'GET', `/mappe/segment/${alpen}`)).status,
    ).toBe(403);
  });

  it('T2-11: „Strategisch“ festlegen nur mit Token und Begründung; danach entschieden', async () => {
    const accept = (token: string, reason = 'Alpen hält seine Zusagen, wir planen gemeinsam.') =>
      call(janLuka.id, 'POST', `/mappe/segment/${alpen}/vorschlag`, {
        decision: 'uebernehmen',
        reason,
        token,
      });
    expect((await accept('0190a0a0-0000-7000-8000-00000000dead')).status).toBe(403);
    const { decide: token } = segmentDecideTokenSchema.parse(
      (await call(janLuka.id, 'POST', `/mappe/segment/${alpen}/freigabe-token`)).body,
    );
    expect((await accept(token, '')).status).toBe(400);
    const decided = segmentMappeSchema.parse((await accept(token)).body);
    expect(decided).toMatchObject({
      state: 'decided',
      proposal: null,
      decision: { segment: 'Strategisch', by: 'Jan-Luka von Blittersdorff' },
    });
    expect((await drafts()).at(-1)?.status).toBe('accepted');
    const segments = relationshipSegmentsSchema.parse(
      (await call(janLuka.id, 'GET', '/beziehungen/segmente')).body,
    );
    expect(segments.summary.proposals).toEqual([]);
    const strategic = segments.fields.find((field) => field.name === 'Strategisch');
    expect(strategic?.suppliers.map((entry) => entry.name)).toContain('Alpen Kunststofftechnik');
    // Nach der neuen Entscheidung schlägt der Lauf nichts mehr vor
    expect(await app.app.get(SegmentSuggestService).processOrganization(hollmann.org.id)).toBe(0);
  });
});
