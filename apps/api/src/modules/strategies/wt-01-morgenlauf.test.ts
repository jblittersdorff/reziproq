import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import {
  categorySteeringSchema,
  demoSignalResultSchema,
  doneListSchema,
  hypothesisViewSchema,
  strategyViewSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// WT-01 Ablauf (K8-a.2): Regie „Erstmuster Moldau verschoben“ (Drehbuch K8 Schritt 1) und der
// 06:00-Lauf: A1 von H2 verletzt, Sicherheit mittel → niedrig, Fokus bei Lead und verantwortlicher
// Person, Beleg in Erledigt (T8-02); Anheben nur als Vorschlag mit Bestätigung (T8-WT1); gleiche
// Daten ergeben denselben Stand (T8-WT2); der Zielwächter folgt der gefährdeten Hypothese.

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const version3 = '4e0a0000-0000-7000-8000-000000003010';
const h2Title = 'Hypothese H2 gefährdet: Moldau PCB übernimmt 20 % der Leiterplatten bis 2028';

describe('WT-01 Morgenlauf', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const { janLuka, jonasFeld, saraOst, tomBerg, paulHahn } = hollmannPeople;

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
  const view = async (subject: string, code: string) =>
    hypothesisViewSchema.parse(
      (await call(subject, 'GET', `/warengruppen/${leiterplatten}/hypothesen/${code}`)).body,
    );
  /** Titel der Fokus-Themen der Person nach der Triage von Heute */
  const focusTitles = async (userId: string) => {
    expect((await call(userId, 'GET', '/heute')).status).toBe(200);
    return (
      await db.execute<{ title: string }>(sql`
        select title from focus_item where user_id = ${userId} and state = 'open'`)
    ).rows.map((row) => row.title);
  };
  const states = async () =>
    (
      await db.execute<{ h: string; a: string; state: string | null }>(sql`
        select h.code as h, a.code as a,
          (select c.state from assumption_check c where c.assumption_id = a.id
            order by c.checked_at desc, c.id desc limit 1) as state
        from assumption a join hypothesis h on h.id = a.hypothesis_id
        where h.version_id = ${version3} order by h.code, a.code`)
    ).rows;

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
    const decided = await call(saraOst.id, 'POST', `/mappe/strategie/${version3}/beschluss`, {
      decision: 'freigegeben',
      board: 'Leitungsgremium Einkauf',
      decidedAt: '2026-11-22T10:00:00.000Z',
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

  it('T8-02: Erstmuster verschoben → A1 verletzt, H2 niedrig und gefährdet, Fokus und Erledigt', async () => {
    const played = demoSignalResultSchema.parse(
      (await call(janLuka.id, 'POST', '/demo/regie/signal', { key: 'erstmuster_moldau' })).body,
    );
    expect(played).toMatchObject({ status: 'applied', objectType: 'hypothesis' });
    const h2 = await view(saraOst.id, 'H2');
    expect(h2).toMatchObject({ certainty: 'niedrig', state: 'gefaehrdet' });
    expect(h2.assumptions.map((entry) => [entry.code, entry.state])).toEqual([
      ['A1', 'verletzt'],
      ['A2', 'offen'],
      ['A3', 'offen'],
    ]);
    expect(h2.history[0]).toMatchObject({
      from: 'mittel',
      to: 'niedrig',
      reason: 'Annahme A1 verletzt',
    });
    // Fokus bei Lead (Sara Ost) und verantwortlicher Person (Tom Berg), nicht bei Jan-Luka; beim
    // Lead führt das Thema seit K8-c.2 in die Mappe „Anteile anpassen“ (E-K8-15)
    expect(await focusTitles(saraOst.id)).toContain('Anteile Leiterplatten 2028 anpassen');
    expect(await focusTitles(tomBerg.id)).toContain(h2Title);
    expect(await focusTitles(janLuka.id)).not.toContain(h2Title);
    // Beleg in Erledigt, ohne Rücknahme
    const done = doneListSchema.parse((await call(tomBerg.id, 'GET', '/erledigt')).body);
    expect(done.rows.find((row) => row.action === 'hypothesis_check')).toMatchObject({
      hypothesis: {
        code: 'H2',
        from: 'mittel',
        to: 'niedrig',
        evidence: expect.stringContaining('31.05.2027'),
      },
      href: `/warengruppen/${leiterplatten}/hypothesen/H2`,
      undo: { possible: false },
    });
    // Zielwächter: Kapazität 2028 hängt an der gefährdeten Hypothese
    const steering = categorySteeringSchema.parse(
      (await call(saraOst.id, 'GET', `/warengruppen/${leiterplatten}/steuerung`)).body,
    );
    expect(
      steering.goals.find((goal) => goal.title === 'Kapazität für den Anlauf 2028'),
    ).toMatchObject({ state: 'gefaehrdet', reason: 'hypothese_gefaehrdet' });
  });

  it('T8-WT1: der Lauf hebt nie an; den Vorschlag bestätigt nur die verantwortliche Person', async () => {
    // Belege für H1 (Paul Hahn): zwei Hersteller freigegeben, Vorlauf 4 Monate
    await db.execute(sql`
      insert into kpi_reading (org_id, material_group_id, key, measured_on, value, source)
      values (${hollmann.org.id}, ${leiterplatten}, 'laminat_hersteller', '2026-11-20', 2,
          'Freigaben Qualität'),
        (${hollmann.org.id}, ${leiterplatten}, 'laminat_vorlauf_monate', '2026-11-20', 4,
          'Marktsignal Laminat')`);
    expect(
      (await call(janLuka.id, 'POST', '/demo/regie/zeit', { aktion: 'neuer_tag' })).status,
    ).toBe(200);
    const h1 = await view(saraOst.id, 'H1');
    expect(h1.certainty).toBe('mittel');
    expect(h1.proposal).toMatchObject({ from: 'mittel', to: 'hoch', status: 'vorgeschlagen' });
    expect(h1.canConfirm).toBe(false);
    const changeId = h1.proposal?.id ?? '';
    // Der Lead ist nicht verantwortlich: keine Bestätigung
    expect(
      (
        await call(saraOst.id, 'POST', `/warengruppen/${leiterplatten}/hypothesen/H1/sicherheit`, {
          changeId,
          decision: 'bestaetigen',
        })
      ).status,
    ).toBe(403);
    expect((await view(paulHahn.id, 'H1')).canConfirm).toBe(true);
    const confirmed = hypothesisViewSchema.parse(
      (
        await call(paulHahn.id, 'POST', `/warengruppen/${leiterplatten}/hypothesen/H1/sicherheit`, {
          changeId,
          decision: 'bestaetigen',
        })
      ).body,
    );
    expect(confirmed).toMatchObject({ certainty: 'hoch', proposal: null });
    expect(confirmed.history[0]).toMatchObject({
      from: 'mittel',
      to: 'hoch',
      confirmedBy: 'Paul Hahn',
    });
  });

  it('T8-WT2: gleiche Daten ergeben am nächsten Morgen denselben Stand', async () => {
    const before = await states();
    expect(before.length).toBe(10);
    expect(
      (await call(janLuka.id, 'POST', '/demo/regie/zeit', { aktion: 'neuer_tag' })).status,
    ).toBe(200);
    expect(await states()).toEqual(before);
  });
});
