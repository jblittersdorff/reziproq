import { type Database, hollmannPeople, sql, supplierPeople } from '@reziproq/db';
import { categorySteeringSchema, hypothesisViewSchema, strategyViewSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// WT-01 (K8-a.1): Die Freigabe der Strategie Leiterplatten V3 legt sieben Hypothesen mit Annahmen an
// (E-K8-8, T8-01); die Pipeline rechnet je Wertart, Potenzial nur aus hoch und mittel (T8-03);
// ohne Annahme lässt sich keine Hypothese speichern; Lieferanten erreichen nichts davon (T8-14).

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const version3 = '4e0a0000-0000-7000-8000-000000003010';

describe('WT-01 Hypothesen aus der Freigabe', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const { janLuka, jonasFeld, saraOst } = hollmannPeople;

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

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    // Drehbuch K6 bis zur Freigabe: Hebel übernehmen, Teile 3 und 4 bestätigen, Sara Ost hält fest
    const view = strategyViewSchema.parse(
      (await call(janLuka.id, 'GET', `/warengruppen/${leiterplatten}/strategie/teile`)).body,
    );
    for (const item of view.parts[2]?.items.filter((entry) => entry.state === 'vorschlag') ?? []) {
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
    const token = (
      (await call(saraOst.id, 'POST', `/mappe/strategie/${version3}/token`)).body as {
        confirm: string;
      }
    ).confirm;
    const decided = await call(saraOst.id, 'POST', `/mappe/strategie/${version3}/beschluss`, {
      decision: 'freigegeben',
      board: 'Leitungsgremium Einkauf',
      decidedAt: '2026-12-09T10:40:00.000Z',
      note: 'Freigegeben',
      token,
    });
    expect(decided.status).toBe(200);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('E-K8-8, T8-01: sieben Hypothesen, jede mit Annahmen mit Regel, Quelle und Frist', async () => {
    const steering = categorySteeringSchema.parse(
      (await call(saraOst.id, 'GET', `/warengruppen/${leiterplatten}/steuerung`)).body,
    );
    expect(steering.version).toMatchObject({ id: version3, year: 2027, version: 3 });
    expect(steering.hypotheses.map((row) => [row.code, row.claim, row.certainty])).toEqual([
      ['H1', 'Laminat direkt kaufen senkt die Kosten', 'mittel'],
      ['H2', 'Moldau PCB übernimmt 20 % der Leiterplatten bis 2028', 'mittel'],
      ['H3', 'Bündeln sichert Kapazität 2028 bei Rheintal', 'mittel'],
      ['H4', 'Ausschreibung Mehrlagen bringt 2 bis 3 %', 'mittel'],
      ['H5', 'Kupferklausel mit Basis 10/2026', 'hoch'],
      ['H6', 'Starrflex auf Marktstandard', 'niedrig'],
      ['H7', 'Prognose gegen Preis bringt Nachlass bei Rheintal', 'hoch'],
    ]);
    expect(steering.hypotheses.every((row) => row.assumptions.total >= 1)).toBe(true);
    const [orphans] = (
      await db.execute<{ n: number }>(sql`
        select count(*)::int as n from hypothesis h
        where h.version_id = ${version3}
          and not exists (select 1 from assumption a where a.hypothesis_id = h.id)`)
    ).rows;
    expect(orphans?.n).toBe(0);
    const rules = (
      await db.execute<{ source: string | null; label: string | null; due_on: string }>(sql`
        select a.rule ->> 'source' as source, a.rule ->> 'label' as label, a.due_on::text
        from assumption a join hypothesis h on h.id = a.hypothesis_id
        where h.version_id = ${version3}`)
    ).rows;
    expect(rules.length).toBe(10);
    expect(rules.every((rule) => rule.source && rule.label && rule.due_on)).toBe(true);
  });

  it('T8-03: Pipeline nur EBIT, Potenzial 210 bis 310 T€ aus hoch und mittel, beschlossen 107 bis 137', async () => {
    const steering = categorySteeringSchema.parse(
      (await call(saraOst.id, 'GET', `/warengruppen/${leiterplatten}/steuerung`)).body,
    );
    expect(steering.pipeline).toEqual([
      {
        valueType: 'ebit',
        potential: { lowCents: 20_562_000, highCents: 30_762_000 },
        decided: { lowCents: 10_662_000, highCents: 13_662_000 },
        implemented: { lowCents: 0, highCents: 0 },
        secured: { lowCents: 0, highCents: 0 },
      },
    ]);
    const moldau = steering.hypotheses.find((row) => row.code === 'H2');
    expect(moldau?.effects.map((effect) => effect.kind)).toEqual(['versorgung', 'einzelquelle']);
    expect(JSON.stringify(steering.pipeline)).not.toMatch(/versorgung|einzelquelle/);
  });

  it('Hypothese H2: Annahmen, verantwortlich Tom Berg, Ziel und Aussagen, Verlauf ab der Freigabe', async () => {
    const view = hypothesisViewSchema.parse(
      (await call(saraOst.id, 'GET', `/warengruppen/${leiterplatten}/hypothesen/H2`)).body,
    );
    expect(view.owner?.name).toBe('Tom Berg');
    expect(view.assumptions.map((entry) => [entry.code, entry.rule.source, entry.dueOn])).toEqual([
      ['A1', 'termin', '2027-03-31'],
      ['A2', 'lieferantenplan', '2027-06-30'],
      ['A3', 'kennzahl', '2027-06-30'],
    ]);
    expect(view.goals.map((goal) => goal.title)).toEqual(['Kapazität für den Anlauf 2028']);
    expect(view.items.map((item) => item.code ?? item.title)).toEqual([
      'Neue Lieferanten einführen',
      'O1',
      'W1',
    ]);
    expect(view.history).toMatchObject([{ from: null, to: 'mittel', reason: 'freigabe' }]);
    expect(view.proposal).toBeNull();
  });

  it('T8-01: ohne Annahme lässt sich eine Hypothese nicht speichern; mit einer schon', async () => {
    const path = `/warengruppen/${leiterplatten}/hypothesen/H6`;
    const empty = await call(saraOst.id, 'PUT', path, {
      claim: 'Starrflex auf Marktstandard',
      breaksIf: null,
      assumptions: [],
    });
    expect(empty.status).toBe(400);
    const saved = await call(saraOst.id, 'PUT', path, {
      claim: 'Starrflex auf Marktstandard',
      breaksIf: 'Engineering die Sonderanforderungen nicht streicht',
      assumptions: [
        {
          code: 'A1',
          text: 'Engineering bestätigt den Marktstandard bis 30.06.2027',
          rule: { source: 'lieferantenplan', label: 'Engineering', op: 'vorhanden' },
          dueOn: '2027-06-30',
        },
      ],
    });
    expect(saved.status).toBe(200);
    // Ohne Rolle in der Warengruppe und nicht verantwortlich: nicht ändern
    expect(
      (
        await call(janLuka.id, 'PUT', path, {
          claim: 'x',
          breaksIf: null,
          assumptions: [
            {
              code: 'A1',
              text: 'x',
              rule: { source: 'lieferantenplan', label: 'x', op: 'vorhanden' },
              dueOn: '2027-06-30',
            },
          ],
        })
      ).status,
    ).toBe(403);
  });

  it('T8-14: Lieferanten erreichen weder Steuerung noch Hypothese', async () => {
    const kim = supplierPeople.kimKaiser.id;
    // Kein Zugang: ohne Recht auf Warengruppen (403) oder nicht gefunden (404)
    for (const path of ['steuerung', 'hypothesen/H2']) {
      const { status } = await call(kim, 'GET', `/warengruppen/${leiterplatten}/${path}`);
      expect([403, 404]).toContain(status);
    }
    expect(
      (
        await call(kim, 'PUT', `/warengruppen/${leiterplatten}/hypothesen/H2`, {
          claim: 'x',
          breaksIf: null,
          assumptions: [
            {
              code: 'A1',
              text: 'x',
              rule: { source: 'lieferantenplan', label: 'x', op: 'vorhanden' },
              dueOn: '2027-06-30',
            },
          ],
        })
      ).status,
    ).toBe(403);
  });
});
