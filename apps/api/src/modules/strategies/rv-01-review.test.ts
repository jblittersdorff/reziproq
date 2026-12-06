import { type Database, hollmann, hollmannPeople, sql } from '@reziproq/db';
import {
  demoSignalResultSchema,
  reviewPackViewSchema,
  reviewStackSchema,
  sentenceBacked,
  sourcingListSchema,
  strategyViewSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TenantDatabase } from '../../common/database.module.js';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';
import { ReviewPackService } from './review-pack.service.js';

// RV-01 (K8-f): Review Leiterplatten Q1 am Mi 17.03.2027 nach dem Drehbuch K8 (Moldau verschoben,
// Anteile B, Vergabe A). Die Vorlage entsteht 10 Arbeitstage vorher (Mi 03.03.), enthält nur
// Abweichungen und Entscheidungen und bleibt Entwurf, bis der Lead sendet (T8-13); jede Zahl steht in
// den Fakten (T8-RV1); Entschiedenes steht nur unter „Zur Kenntnis“ (T8-RV2).

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const version3 = '4e0a0000-0000-7000-8000-000000003010';

describe('RV-01 Review nach Ausnahme', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let packId = '';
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
  const token = async (subject: string, path: string) =>
    ((await call(subject, 'POST', path)).body as { confirm: string }).confirm;
  const draft = (today: string) =>
    app.app
      .get(TenantDatabase)
      .run({ userId: 'system:review-test', organizationId: hollmann.org.id }, (tx) =>
        app.app.get(ReviewPackService).draftDue(tx, hollmann.org.id, today),
      );

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const signal = async (key: string) =>
      demoSignalResultSchema.parse(
        (await call(janLuka.id, 'POST', '/demo/regie/signal', { key })).body,
      );
    await signal('kupferpreis_plus_8');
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
    await call(saraOst.id, 'POST', `/mappe/strategie/${version3}/beschluss`, {
      decision: 'freigegeben',
      board: 'Leitungsgremium Einkauf',
      decidedAt: '2026-11-22T10:00:00.000Z',
      note: 'Freigegeben',
      token: await token(saraOst.id, `/mappe/strategie/${version3}/token`),
    });
    // Drehbuch K8 Schritt 1 bis 3: Moldau verschoben, Anteile B entschieden
    await signal('erstmuster_moldau');
    const [run] = (
      await db.execute<{ id: string }>(sql`
        select r.id from scenario_run r join hypothesis h on h.id = r.trigger_hypothesis_id
        where h.version_id = ${version3} and h.code = 'H2'`)
    ).rows;
    await call(saraOst.id, 'POST', `/mappe/anteile/${run?.id}/entscheiden`, {
      option: 'B',
      token: await token(saraOst.id, `/mappe/anteile/${run?.id}/token`),
    });
    // Sara Ost übernimmt aus Kurz prüfen den Entwurf der Strategie Version 4 (K8-c.3)
    const stack = reviewStackSchema.parse((await call(saraOst.id, 'GET', '/kurz-pruefen')).body);
    const strategy = stack.items.find((item) => item.cascade?.kind === 'strategie');
    await call(saraOst.id, 'POST', `/kurz-pruefen/${strategy?.id}`, { decision: 'uebernehmen' });
    // Schritt 5 und 7: Angebote, Vergabe A
    const eventId =
      sourcingListSchema.parse(
        (await call(jonasFeld.id, 'GET', `/warengruppen/${leiterplatten}/vergaben`)).body,
      ).events[0]?.id ?? '';
    await signal('angebote_mehrlagen');
    await call(saraOst.id, 'POST', `/mappe/vergabe/${eventId}/vergeben`, {
      option: 'A',
      token: await token(saraOst.id, `/mappe/vergabe/${eventId}/token`),
    });
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T8-13: die Vorlage entsteht 10 Arbeitstage vor dem Review, einmal, als Entwurf beim Lead', async () => {
    expect(await draft('2027-03-02')).toBe(0);
    expect(await draft('2027-03-03')).toBe(1);
    expect(await draft('2027-03-04')).toBe(0);
    const [row] = (
      await db.execute<{ id: string; state: string; review_on: string }>(sql`
        select id, state, review_on::text as review_on from review_pack
        where material_group_id = ${leiterplatten}`)
    ).rows;
    expect(row).toMatchObject({ state: 'entwurf', review_on: '2027-03-17' });
    packId = row?.id ?? '';
    expect((await call(saraOst.id, 'GET', '/heute')).status).toBe(200);
    const titles = (
      await db.execute<{ title: string; href: string | null }>(sql`
        select title, href from focus_item where user_id = ${saraOst.id} and state = 'open'`)
    ).rows;
    expect(titles).toContainEqual({
      title: 'Review Leiterplatten Q1 vorbereiten',
      href: `/mappe/review/${packId}`,
    });
  });

  it('T8-RV1, T8-RV2: Zahlen aus der Engine; zur Entscheidung nur Offenes, Entschiedenes zur Kenntnis', async () => {
    const view = reviewPackViewSchema.parse(
      (await call(saraOst.id, 'GET', `/mappe/review/${packId}`)).body,
    );
    const content = view.content;
    expect(content).toMatchObject({
      title: 'Review Leiterplatten Q1',
      board: 'Leitungsgremium Einkauf',
      reviewOn: '2027-03-17',
      sendBy: '2027-03-10',
    });
    // Jede Zahl der Kernaussage steht in den Fakten; die Pipeline zeigt nur EBIT
    expect(sentenceBacked(content.statement, view.facts)).toBe(true);
    expect(content.statement).toMatch(
      /^Die Strategie liegt im Plan: \d+ bis \d+ T€ EBIT sind beschlossen\./,
    );
    expect(content.pipeline.map((stage) => stage.stage)).toEqual([
      'potenzial',
      'beschlossen',
      'umgesetzt',
      'gesichert',
    ]);
    expect(
      content.decisions.map((item) => [item.title, item.options.map((option) => option.text)]),
    ).toEqual([
      [
        'Saar Circuits: 45 ppm im Februar, Plan 30',
        [
          'Qualitätsplan mit 8D und Programm gegen die Ursache, Prüfpunkt Juni',
          'Anteil 2028 von 23 auf 20 % senken',
        ],
      ],
    ]);
    // H2 ist gefährdet, aber am 18.01. entschieden: nur zur Kenntnis
    expect(content.decisions.some((item) => item.key.includes('H2'))).toBe(false);
    expect(content.notes).toHaveLength(1);
    expect(content.notes[0]?.title).toMatch(/^Moldau PCB: Erstmuster erst 31\.05\./);
    expect(content.notes[0]?.detail).toMatch(/: Rheintal überbrückt · Versorgung 2028 97 %$/);
    expect(content.hypotheses.find((entry) => entry.code === 'H4')).toMatchObject({
      state: 'bestaetigt',
    });
    expect(content.nextVersion?.version).toBe(4);
    expect(content.nextVersion?.changes.map((change) => change.title)).toEqual([
      'H2 angepasst',
      'Supplier Map',
      'H4 bestätigt',
    ]);
    expect(view).toMatchObject({ state: 'entwurf', canSend: true, canRecord: false });
  });

  it('T8-13: senden nur der Lead mit Token; im Termin hält er die Beschlüsse fest', async () => {
    expect((await call(jonasFeld.id, 'POST', `/mappe/review/${packId}/token`)).status).toBe(403);
    expect(
      (await call(saraOst.id, 'POST', `/mappe/review/${packId}/senden`, { token: 'falsch' }))
        .status,
    ).toBe(403);
    const sent = reviewPackViewSchema.parse(
      (
        await call(saraOst.id, 'POST', `/mappe/review/${packId}/senden`, {
          token: await token(saraOst.id, `/mappe/review/${packId}/token`),
        })
      ).body,
    );
    expect(sent).toMatchObject({ state: 'gesendet', sent: { by: 'Sara Ost' }, canRecord: true });
    const key = sent.content.decisions[0]?.key ?? '';
    const decided = reviewPackViewSchema.parse(
      (
        await call(saraOst.id, 'POST', `/mappe/review/${packId}/beschluesse`, {
          decisions: [{ key, option: 'A', note: 'Prüfpunkt im Juni' }],
        })
      ).body,
    );
    expect(decided.state).toBe('beschlossen');
    expect(decided.content.decisions[0]).toMatchObject({ chosen: 'A', note: 'Prüfpunkt im Juni' });
    const tasks = (
      await db.execute<{ title: string }>(sql`
        select title from task where title like 'Review Leiterplatten Q1:%'`)
    ).rows;
    expect(tasks).toEqual([
      {
        title:
          'Review Leiterplatten Q1: Qualitätsplan mit 8D und Programm gegen die Ursache, Prüfpunkt Juni',
      },
    ]);
  });
});
