import { type Database, hollmannPeople, sql } from '@reziproq/db';
import {
  demoSignalResultSchema,
  reviewStackSchema,
  shareFolderSchema,
  strategyViewSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// SZ-01 (K8-c.1, K8-c.2): Nach der Freigabe der Strategie V3 und „Erstmuster Moldau verschoben“
// legt der Morgenlauf die Mappe „Anteile Leiterplatten 2028 anpassen“ an (E-K8-15): Optionen A bis C
// mit Versorgung, Einzelquelle und EBIT nebeneinander, B empfohlen, A verletzt Regeln (T8-04, T8-SZ1);
// das Fokus-Thema beim Lead zeigt auf die Mappe; entscheiden nur der Lead mit Token (T8-05).
// K8-c.3 (T8-SZ2, E-K8-16): Nach B liegt je Folge ein Entwurf bei der zuständigen Person, mit der
// Entscheidung als Herkunft; nichts gilt automatisch.

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const version3 = '4e0a0000-0000-7000-8000-000000003010';

describe('SZ-01 Anteile anpassen', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let runId = '';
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

  it('T8-SZ2: je Folge ein Entwurf in Kurz prüfen bei der zuständigen Person, mit der Entscheidung als Herkunft', async () => {
    const origin = /^Entscheidung B vom \d\d\.\d\d\. \(Anteile Leiterplatten 2028\)$/;
    const drafts = (
      await db.execute<{ id: string; created_by: string; status: string; content: string }>(sql`
        select id, created_by, status, content from ai_draft
        where kind = 'cascade_draft' and object_id = ${runId} order by review_order`)
    ).rows;
    const contents = drafts.map(
      (draft) => JSON.parse(draft.content) as { kind: string; origin: string },
    );
    expect(drafts.map((draft, index) => [contents[index]?.kind, draft.created_by])).toEqual([
      ['mandat', janLuka.id],
      ['plan', tomBerg.id],
      ['jbp', janLuka.id],
      ['anfrage', paulHahn.id],
      ['strategie', saraOst.id],
    ]);
    for (const content of contents) expect(content.origin).toMatch(origin);
    // Nichts gilt automatisch: kein Vorschlag, keine Aufgabe, keine neue Version
    const [before] = (
      await db.execute<{ n: number }>(sql`
        select (select count(*)::int from mandate_proposal where from_share_decision is not null)
          + (select count(*)::int from task where origin = 'reziproq'
              and description like 'Aus der Entscheidung B%')
          + (select count(*)::int from strategy_version
              where material_group_id = ${leiterplatten} and version > 3) as n`)
    ).rows;
    expect(before?.n).toBe(0);

    // Kurz prüfen bei Jan-Luka: zwei der fünf Entwürfe, rechts alle mit Person und Stand
    const stack = reviewStackSchema.parse((await call(janLuka.id, 'GET', '/kurz-pruefen')).body);
    const mine = stack.items.filter((item) => item.cascade);
    expect(mine.map((item) => item.title)).toEqual([
      'Mandat Rheintal Elektronik: Menge bis 56 % befristet bis 31.12.2028',
      'JBP-Thema Rheintal Elektronik: Kapazität 2028 plus 4 %',
    ]);
    const [mandate, jbp] = mine;
    expect(mandate?.cascade).toMatchObject({
      title: 'Anteile Leiterplatten 2028',
      by: 'Sara Ost',
      option: 'B',
      kind: 'mandat',
    });
    expect(
      mandate?.cascade?.entries.map((entry) => [entry.person, entry.mine, entry.current]),
    ).toEqual([
      ['Jan-Luka von Blittersdorff', true, true],
      ['Tom Berg', false, false],
      ['Jan-Luka von Blittersdorff', true, false],
      ['Paul Hahn', false, false],
      ['Sara Ost', false, false],
    ]);
    expect(mandate?.lines).toContainEqual(expect.stringMatching(/^Grund: Entscheidung B vom /));
    expect(mandate?.sources).toContainEqual(expect.stringMatching(/^Mappe Anteile /));

    // Übernehmen legt an, was der Entwurf vorschlägt, und führt dorthin
    const decide = async (subject: string, id: string, body: unknown) =>
      (await call(subject, 'POST', `/kurz-pruefen/${id}`, body)).body as { href?: string };
    const accepted = await decide(janLuka.id, mandate?.id ?? '', { decision: 'uebernehmen' });
    expect(accepted.href).toMatch(/^\/mappe\/mandat\//);
    const proposals = (
      await db.execute<{ owner_user_id: string; state: string; reason: string | null }>(sql`
        select p.owner_user_id, p.state,
          (select x ->> 'reason' from jsonb_array_elements(p.points) x
            where x ->> 'key' = 'menge') as reason
        from mandate_proposal p join share_decision d on d.id = p.from_share_decision
        where d.scenario_run_id = ${runId}`)
    ).rows;
    expect(proposals).toEqual([
      {
        owner_user_id: janLuka.id,
        state: 'offen',
        reason: expect.stringMatching(/^Entscheidung B vom \d\d\.\d\d\.: Rheintal überbrückt$/),
      },
    ]);
    // Tom Berg übernimmt den Lieferantenplan, Paul Hahn verwirft die Anfrage mit Grund
    const tomItem = reviewStackSchema
      .parse((await call(tomBerg.id, 'GET', '/kurz-pruefen')).body)
      .items.find((item) => item.cascade?.kind === 'plan');
    expect((await decide(tomBerg.id, tomItem?.id ?? '', { decision: 'uebernehmen' })).href).toMatch(
      /\/umsetzung\/massnahmen$/,
    );
    const paulItem = reviewStackSchema
      .parse((await call(paulHahn.id, 'GET', '/kurz-pruefen')).body)
      .items.find((item) => item.cascade?.kind === 'anfrage');
    await decide(paulHahn.id, paulItem?.id ?? '', {
      decision: 'verwerfen',
      reason: 'Weser hat für Starrflex keine Kapazität',
    });
    const tasks = (
      await db.execute<{ owner_user_id: string; description: string; origin: string }>(sql`
        select owner_user_id, description, origin from task
        where description like 'Aus der Entscheidung B%'`)
    ).rows;
    expect(tasks).toEqual([
      {
        owner_user_id: tomBerg.id,
        description: expect.stringMatching(
          /^Aus der Entscheidung B vom \d\d\.\d\d\. \(Anteile Leiterplatten 2028\), entworfen von Reziproq\.$/,
        ),
        origin: 'reziproq',
      },
    ]);
    // Sara Ost übernimmt die Strategie: Entwurf der Version 4, V3 gilt weiter
    const saraItem = reviewStackSchema
      .parse((await call(saraOst.id, 'GET', '/kurz-pruefen')).body)
      .items.find((item) => item.cascade?.kind === 'strategie');
    expect((await decide(saraOst.id, saraItem?.id ?? '', { decision: 'uebernehmen' })).href).toBe(
      `/warengruppen/${leiterplatten}/strategie`,
    );
    const versions = (
      await db.execute<{ version: number; status: string; note: string | null }>(sql`
        select version, status, continued_note as note from strategy_version
        where material_group_id = ${leiterplatten} and version >= 3 order by version`)
    ).rows;
    expect(versions).toMatchObject([
      { version: 3, status: 'freigegeben' },
      { version: 4, status: 'entwurf', note: expect.stringMatching(/^Entscheidung B vom /) },
    ]);

    // Die Mappe zeigt je Folge den Stand; der JBP-Entwurf liegt weiter bei Jan-Luka
    const folder = shareFolderSchema.parse(
      (await call(saraOst.id, 'GET', `/mappe/anteile/${runId}`)).body,
    );
    expect(folder.cascade.map((entry) => [entry.kind, entry.person?.name, entry.state])).toEqual([
      ['mandat', 'Jan-Luka von Blittersdorff', 'uebernommen'],
      ['plan', 'Tom Berg', 'uebernommen'],
      ['jbp', 'Jan-Luka von Blittersdorff', 'offen'],
      ['anfrage', 'Paul Hahn', 'verworfen'],
      ['strategie', 'Sara Ost', 'uebernommen'],
    ]);
    expect(jbp?.id).toBeDefined();
  });

  it('E-K8-16: liegt ein Entwurf eine Woche, erinnert Reziproq; nach 10 Tagen erfährt es der Lead', async () => {
    const [open] = (
      await db.execute<{ id: string; subject: string }>(sql`
        select id, subject from ai_draft
        where kind = 'cascade_draft' and status = 'draft' and object_id = ${runId}`)
    ).rows;
    expect(open?.subject).toBe('JBP-Thema Rheintal Elektronik: Kapazität 2028 plus 4 %');
    const reminders = async (subject: string) => {
      expect((await call(subject, 'GET', '/heute')).status).toBe(200);
      return (
        await db.execute<{ title: string; href: string | null }>(sql`
          select title, href from focus_item where user_id = ${subject} and state = 'open'
            and (title like 'Entwurf aus der Entscheidung prüfen:%'
              or title like 'Entwurf bei % liegt noch:%')`)
      ).rows;
    };
    expect(await reminders(janLuka.id)).toEqual([]);
    // Die Demo-Uhr des Mandanten ist nicht die der Datenbank ohne Sitzung: vom Anlegen aus rechnen
    await db.execute(sql`
      update ai_draft set created_at = created_at - interval '8 days' where id = ${open?.id}`);
    expect(await reminders(janLuka.id)).toEqual([
      {
        title: `Entwurf aus der Entscheidung prüfen: ${open?.subject}`,
        href: `/kurz-pruefen?entwurf=${open?.id}`,
      },
    ]);
    expect(await reminders(saraOst.id)).toEqual([]);
    await db.execute(sql`
      update ai_draft set created_at = created_at - interval '3 days' where id = ${open?.id}`);
    expect(await reminders(saraOst.id)).toEqual([
      {
        title: `Entwurf bei Jan-Luka von Blittersdorff liegt noch: ${open?.subject}`,
        href: `/mappe/anteile/${runId}`,
      },
    ]);
  });
});
