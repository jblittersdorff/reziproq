import { randomUUID } from 'node:crypto';
import { type Database, hollmannPeople, schema, sql } from '@reziproq/db';
import { dealSchema, demoSimulatorStepSchema } from '@reziproq/shared';
import { MockLanguageModelV4 } from 'ai/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { ModelGateway } from '../ai-gateway/model-gateway.js';

// SI-01 (K5-g.1, E-K5-29): Der Simulator spielt Kim Kaiser nach dem Drehbuch „Deal Rheintal“. Er
// sendet den Vorschlag mit geteilter Spanne (Schritt 2) und bestätigt nach der Antwort von Hollmann
// (Schritt 5), mit genau ihren Rechten. Ist sie nicht am Zug, geschieht nichts; zweimal hintereinander
// geht nichts doppelt (T5-22). Außerhalb des Demo-Mandanten gibt es ihn nicht.

const rheintal = '4e0a0000-0000-7000-8000-000000000301';

describe('SI-01 Simulator spielt Kim Kaiser', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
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
  const step = async () =>
    demoSimulatorStepSchema.parse((await call(janLuka, 'POST', '/demo/regie/simulator')).body);

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    // Das Mandat Rheintal gilt (wie nach Drehbuch K2): verbindlich höchstens 3 Monate
    await db.execute(sql`
      update mandate set status = 'confirmed', confirmed_at = now(),
        confirmed_by = ${janLuka}, confirmed_by_name = 'Jan-Luka'
      where relationship_id = ${rheintal} and status = 'draft'`);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('Schritt 2: Vorschlag mit geteilter Spanne als Kim Kaiser; ein zweiter Zug ändert nichts', async () => {
    const first = await step();
    expect(first).toMatchObject({ action: 'vorschlag', status: 'vorgeschlagen' });
    const again = await step();
    expect(again).toMatchObject({ action: null, dealId: first.dealId, status: 'vorgeschlagen' });
    const deal = dealSchema.parse(
      (await call(janLuka, 'GET', `/beziehungen/${rheintal}/deals/${first.dealId}`)).body,
    );
    expect(deal.title).toBe('Prognose gegen Preis');
    // Der Vorschlag kommt von Kim Kaiser, als Mensch gekennzeichnet; die Spanne ist geteilt
    expect(deal.offers[0]).toMatchObject({ side: 'supplier', authorKind: 'mensch' });
    expect(deal.costRange).toMatchObject({ lowCents: 7_000_000, highCents: 10_000_000 });
    const [events] = (
      await db.execute<{ n: number }>(sql`
        select count(*)::int as n from demo_event where kind = 'simulator.vorschlag'`)
    ).rows;
    expect(events?.n).toBe(1);
  });

  it('Schritt 5: nach der Annahme mit Bedingung bestätigt Kim; der Deal gilt', async () => {
    const [deal] = (
      await db.execute<{ id: string }>(sql`
        select id from deal where relationship_id = ${rheintal} and title = 'Prognose gegen Preis'`)
    ).rows;
    const shown = dealSchema.parse(
      (await call(janLuka, 'GET', `/beziehungen/${rheintal}/deals/${deal?.id}`)).body,
    );
    const answered = await call(
      janLuka,
      'POST',
      `/beziehungen/${rheintal}/deals/${deal?.id}/antwort`,
      {
        kind: 'annahme_mit_bedingung',
        terms: [
          { side: 'supplier', text: 'Preis −1,5 % auf alle Teile', from: 'ab 01.04.2027' },
          { side: 'supplier', text: 'Lieferzeit 6 statt 8 Wochen', from: 'ab 01.04.2027' },
          {
            side: 'buyer',
            text: 'Prognose 12 Monate, davon 3 verbindlich',
            from: 'ab Januar 2027',
          },
          { side: 'buyer', text: 'Laminatbedarf für 6 Monate', from: null },
        ],
        reason: 'Verbindlich höchstens 3 Monate; dafür der Laminatbedarf für 6 Monate.',
        value: null,
        authorKind: 'mit_reziproq',
        token: shown.token,
      },
    );
    expect(answered.status).toBe(200);
    // K5-g.4 (E-K5-31): Titel und Person je Zusage schlägt das Modell vor (hier fest wie in den
    // Demo-Zahlen, Vorlage K5-Deal); eine Person, die es nicht gibt, ersetzt die Regel
    const gateway = app.app.get(ModelGateway);
    const proposal = {
      items: [
        { term: 0, title: 'Preis −1,5 % in der Preisliste', owner: 'Kim Kaiser' },
        { term: 1, title: 'Lieferzeit 6 Wochen', owner: 'Tom Weber' },
        { term: 2, title: 'Prognose 12 Monate teilen', owner: 'Ida Roth' },
        { term: 3, title: 'Laminatbedarf 6 Monate', owner: 'Niemand Unbekannt' },
      ],
    };
    gateway.testModel = new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: 'text', text: JSON.stringify(proposal) }],
        finishReason: { unified: 'stop', raw: undefined },
        usage: {
          inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 5, text: 5, reasoning: 0 },
        },
        warnings: [],
      }),
    });
    try {
      expect(await step()).toMatchObject({ action: 'bestaetigung', status: 'gilt' });
    } finally {
      gateway.testModel = null;
    }
    expect(await step()).toMatchObject({ action: null, status: 'gilt' });
    const commitments = (
      await db.execute<{ title: string; owner_name: string; side: string }>(sql`
        select title, owner_name, side from commitment
        where source_type = 'deal' and source_ref = ${deal?.id as string}
        order by title`)
    ).rows;
    expect(commitments).toEqual([
      // Keine Person aus der Liste: die Regel (wer für Hollmann zuletzt sendete), Text der Bedingung
      {
        title: 'Laminatbedarf für 6 Monate',
        owner_name: expect.stringMatching(/^Jan-Luka/),
        side: 'buyer',
      },
      { title: 'Lieferzeit 6 Wochen', owner_name: 'Tom Weber', side: 'supplier' },
      { title: 'Preis −1,5 % in der Preisliste', owner_name: 'Kim Kaiser', side: 'supplier' },
      { title: 'Prognose 12 Monate teilen', owner_name: 'Ida Roth', side: 'buyer' },
    ]);
  });

  it('T5-22: nur im Demo-Mandanten', async () => {
    const orgId = randomUUID();
    const outsider = `si01-${randomUUID().slice(0, 8)}`;
    await db.insert(schema.organization).values({ id: orgId, name: `SI01 ${outsider}` });
    await db.insert(schema.organizationFeature).values({ organizationId: orgId, feature: 'buyer' });
    await db.insert(schema.appUser).values({
      id: outsider,
      name: outsider,
      email: `${outsider}@example.com`,
      organizationId: orgId,
      orgRole: 'admin',
      rolesImportedAt: new Date(),
    });
    try {
      const response = await call(outsider, 'POST', '/demo/regie/simulator');
      expect([403, 404]).toContain(response.status);
    } finally {
      await db.execute(sql`delete from app_user where id = ${outsider}`);
      await db.execute(sql`delete from organization_feature where organization_id = ${orgId}`);
      await db.execute(sql`delete from organization where id = ${orgId}`);
    }
  });
});
