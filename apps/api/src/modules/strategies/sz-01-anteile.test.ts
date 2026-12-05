import { type Database, hollmannPeople, sql } from '@reziproq/db';
import { demoSignalResultSchema, shareFolderSchema, strategyViewSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// SZ-01 (K8-c.1, K8-c.2): Nach der Freigabe der Strategie V3 und „Erstmuster Moldau verschoben“
// legt der Morgenlauf die Mappe „Anteile Leiterplatten 2028 anpassen“ an (E-K8-15): Optionen A bis C
// mit Versorgung, Einzelquelle und EBIT nebeneinander, B empfohlen, A verletzt Regeln (T8-04, T8-SZ1);
// das Fokus-Thema beim Lead zeigt auf die Mappe; entscheiden nur der Lead mit Token (T8-05).

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const version3 = '4e0a0000-0000-7000-8000-000000003010';

describe('SZ-01 Anteile anpassen', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let runId = '';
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
    const parts = strategyViewSchema.parse(
      (await call(janLuka.id, 'GET', `/warengruppen/${leiterplatten}/strategie/teile`)).body,
    );
    for (const item of parts.parts[2]?.items.filter((entry) => entry.state === 'vorschlag') ?? []) {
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
    expect(
      (
        await call(saraOst.id, 'POST', `/mappe/strategie/${version3}/beschluss`, {
          decision: 'freigegeben',
          board: 'Leitungsgremium Einkauf',
          decidedAt: '2026-11-22T10:00:00.000Z',
          note: 'Freigegeben',
          token,
        })
      ).status,
    ).toBe(200);
    demoSignalResultSchema.parse(
      (await call(janLuka.id, 'POST', '/demo/regie/signal', { key: 'erstmuster_moldau' })).body,
    );
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('E-K8-15: die gefährdete H2 legt die Mappe an; das Fokus-Thema beim Lead zeigt darauf', async () => {
    const [run] = (
      await db.execute<{ id: string }>(sql`
        select r.id from scenario_run r join hypothesis h on h.id = r.trigger_hypothesis_id
        where h.version_id = ${version3} and h.code = 'H2'`)
    ).rows;
    expect(run).toBeDefined();
    runId = run?.id ?? '';
    expect((await call(saraOst.id, 'GET', '/heute')).status).toBe(200);
    const topics = (
      await db.execute<{ title: string; href: string | null }>(sql`
        select title, href from focus_item where user_id = ${saraOst.id} and state = 'open'`)
    ).rows;
    expect(topics).toContainEqual({
      title: 'Anteile Leiterplatten 2028 anpassen',
      href: `/mappe/anteile/${runId}`,
    });
  });

  it('T8-04, T8-SZ1: Optionen A bis C nebeneinander, B empfohlen, A verletzt Regeln', async () => {
    const folder = shareFolderSchema.parse(
      (await call(saraOst.id, 'GET', `/mappe/anteile/${runId}`)).body,
    );
    expect(folder).toMatchObject({ year: 2028, demandCents: 940_000_000, canDecide: true });
    expect(folder.rules.map((rule) => rule.kind)).toEqual([
      'versorgung_min',
      'anteil_max',
      'einzelquelle_max',
      'erstmuster_wochen_min',
    ]);
    expect(
      folder.options.map((option) => [
        option.key,
        option.supply,
        option.singleSource,
        option.violated.length > 0,
        option.recommended,
      ]),
    ).toEqual([
      ['A', 86, 21, true, false],
      ['B', 97, 14, false, true],
      ['C', 99, 9, false, false],
    ]);
    expect(folder.trigger).toMatchObject({ code: 'H2' });
    expect(folder.cascade.map((entry) => [entry.kind, entry.person?.name])).toEqual([
      ['mandat', 'Jan-Luka von Blittersdorff'],
      ['plan', 'Tom Berg'],
      ['jbp', 'Jan-Luka von Blittersdorff'],
      ['anfrage', 'Paul Hahn'],
      ['strategie', 'Sara Ost'],
    ]);
    expect(folder.stress.map((entry) => [entry.title, entry.supply, entry.verdict])).toEqual([
      ['Donau Print fällt schon Q3/2027 aus', 93, 'knapp'],
      ['Kupfer +15 % statt +8 %', 97, 'haelt'],
      ['Bedarf 2028 +10 %', 89, 'knapp'],
    ]);
    expect(JSON.stringify(folder)).not.toMatch(/"score"|"total"/);
  });

  it('T8-05: nur der Lead mit Token, nie eine Option mit verletzter Regel, nur einmal', async () => {
    expect((await call(janLuka.id, 'POST', `/mappe/anteile/${runId}/token`)).status).toBe(403);
    const token = async () =>
      (
        (await call(saraOst.id, 'POST', `/mappe/anteile/${runId}/token`)).body as {
          confirm: string;
        }
      ).confirm;
    expect(
      (
        await call(saraOst.id, 'POST', `/mappe/anteile/${runId}/entscheiden`, {
          option: 'A',
          token: await token(),
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await call(saraOst.id, 'POST', `/mappe/anteile/${runId}/entscheiden`, {
          option: 'B',
          token: 'falsch',
        })
      ).status,
    ).toBe(403);
    const decided = shareFolderSchema.parse(
      (
        await call(saraOst.id, 'POST', `/mappe/anteile/${runId}/entscheiden`, {
          option: 'B',
          token: await token(),
        })
      ).body,
    );
    expect(decided.decision).toMatchObject({
      option: 'B',
      by: 'Sara Ost',
      validUntil: '2028-12-31',
    });
    expect(decided.canDecide).toBe(false);
    expect(
      (
        await call(saraOst.id, 'POST', `/mappe/anteile/${runId}/entscheiden`, {
          option: 'C',
          token: await token(),
        })
      ).status,
    ).toBe(409);
  });
});
