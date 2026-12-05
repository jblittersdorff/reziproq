import { type Database, hollmannPeople, sql } from '@reziproq/db';
import {
  mandateProposalPointSchema,
  mandateProposalViewSchema,
  mandateViewSchema,
  strategyFolderSchema,
  strategyViewSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// ST-01 (K6-c.2, T6-ST1, E-K6-2): Mappe „Strategie freigeben“. Freigegeben festhalten geht nur mit
// vier bestätigten Teilen, durch den Lead, mit Token; die vorige Version wird abgelöst.

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const version3 = '4e0a0000-0000-7000-8000-000000003010';

describe('ST-01 Strategie freigeben', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const { janLuka, jonasFeld, saraOst, paulHahn } = hollmannPeople;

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
  const decide = async (subject: string, token: string) =>
    call(subject, 'POST', `/mappe/strategie/${version3}/beschluss`, {
      decision: 'freigegeben',
      board: 'Leitungsgremium Einkauf',
      decidedAt: '2026-12-09T10:00:00.000Z',
      note: 'Zugestimmt',
      token,
    });
  const tokenOf = async (subject: string) =>
    (await call(subject, 'POST', `/mappe/strategie/${version3}/token`)) as {
      status: number;
      body: { confirm: string };
    };

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T6-ST1: nicht mit offenen Teilen, nur der Lead, nur mit Token; danach gilt Version 3', async () => {
    // Teile 3 und 4 sind offen: kein Beschluss
    const early = await tokenOf(saraOst.id);
    expect(early.status).toBe(200);
    expect((await decide(saraOst.id, early.body.confirm)).status).toBe(409);

    // Hebel übernehmen, Teile 3 und 4 bestätigen (Jonas Feld, Commodity Manager)
    const view = strategyViewSchema.parse(
      (await call(janLuka.id, 'GET', `/warengruppen/${leiterplatten}/strategie/teile`)).body,
    );
    for (const item of view.parts[2]?.items.filter((entry) => entry.state === 'vorschlag') ?? []) {
      await call(
        janLuka.id,
        'POST',
        `/warengruppen/${leiterplatten}/strategie/aussagen/${item.id}/entscheiden`,
        {
          decision: 'uebernehmen',
        },
      );
    }
    for (const part of [3, 4]) {
      const current = strategyViewSchema.parse(
        (await call(jonasFeld.id, 'GET', `/warengruppen/${leiterplatten}/strategie/teile`)).body,
      );
      const id = current.parts.find((entry) => entry.part === part)?.id;
      expect(
        (
          await call(
            jonasFeld.id,
            'POST',
            `/warengruppen/${leiterplatten}/strategie/teile/${id}/bestaetigen`,
          )
        ).status,
      ).toBe(200);
    }

    // Das Mandat Rheintal gilt (wie nach dem Drehbuch K2); der Vorschlag rechnet gegen das geltende
    const rheintal = '4e0a0000-0000-7000-8000-000000000301';
    const mandate = (await call(janLuka.id, 'GET', `/beziehungen/${rheintal}/mandat`)).body as {
      draft: { id: string } | null;
    };
    if (mandate.draft) {
      const token = (
        (
          await call(janLuka.id, 'POST', `/beziehungen/${rheintal}/mandat/token`, {
            versionId: mandate.draft.id,
          })
        ).body as { confirm: string }
      ).confirm;
      expect(
        (
          await call(janLuka.id, 'POST', `/beziehungen/${rheintal}/mandat/bestaetigen`, {
            versionId: mandate.draft.id,
            token,
          })
        ).status,
      ).toBe(200);
    }

    const folder = strategyFolderSchema.parse(
      (await call(saraOst.id, 'GET', `/mappe/strategie/${version3}`)).body,
    );
    expect(folder).toMatchObject({ allConfirmed: true, canRelease: true, decision: null });
    expect(folder.lead?.name).toBe('Sara Ost');
    // Nur der Lead: Jan-Luka bekommt keinen Token, ohne gültigen Token kein Beschluss
    expect((await tokenOf(janLuka.id)).status).toBe(403);
    expect((await decide(saraOst.id, '01a245a4-0000-7000-8000-000000000000')).status).toBe(403);

    const decided = await decide(saraOst.id, (await tokenOf(saraOst.id)).body.confirm);
    expect(decided.status).toBe(200);
    const after = strategyFolderSchema.parse(decided.body);
    expect(after.decision).toMatchObject({
      status: 'freigegeben',
      board: 'Leitungsgremium Einkauf',
      releasedBy: 'Sara Ost',
      releasedAt: '2026-12-09T10:00:00.000Z',
    });
    expect(after.canRelease).toBe(false);
    const valid = strategyViewSchema.parse(
      (await call(janLuka.id, 'GET', `/warengruppen/${leiterplatten}/strategie/teile`)).body,
    );
    expect(valid.version).toMatchObject({ version: 3, status: 'freigegeben' });
    expect(valid.versions.map((entry) => [entry.version, entry.status])).toEqual([
      [3, 'freigegeben'],
      [2, 'abgeloest'],
    ]);
  });

  it('MV-01: Mit der Freigabe entsteht je Lieferant ein Mandat-Vorschlag bei der zuständigen Person', async () => {
    const rows = (
      await db.execute<{ name: string; owner: string; state: string; points: unknown }>(sql`
        select o.name, u.name as owner, p.state, p.points
        from mandate_proposal p
        join relationship r on r.id = p.relationship_id
        join organization o on o.id = r.supplier_org_id
        join app_user u on u.id = p.owner_user_id
        where p.strategy_version_id = ${version3}
        order by o.name`)
    ).rows;
    expect(rows.map((row) => row.name)).toEqual([
      'Donau Print',
      'Moldau PCB',
      'Rheintal Elektronik',
      'Saar Circuits',
    ]);
    expect(rows.every((row) => row.state === 'offen')).toBe(true);
    const rheintal = rows.find((row) => row.name === 'Rheintal Elektronik');
    expect(rheintal?.owner).toBe('Jan-Luka von Blittersdorff');
    const points = z.array(mandateProposalPointSchema).parse(rheintal?.points);
    expect(points.map((point) => [point.key, point.status])).toEqual([
      ['ziel', 'geaendert'],
      ['menge', 'geaendert'],
      ['rohstoffe', 'neu'],
      ['preis', 'bleibt'],
      ['prognose', 'bleibt'],
      ['laufzeit', 'bleibt'],
      ['selbst', 'bleibt'],
    ]);
  });

  it('MV-01: Übernehmen schreibt eine neue Mandatsversion; Ablehnen braucht einen Grund; nur die zuständige Person', async () => {
    const ids = (
      await db.execute<{ id: string; name: string }>(sql`
        select p.id, o.name from mandate_proposal p
        join relationship r on r.id = p.relationship_id
        join organization o on o.id = r.supplier_org_id
        where p.strategy_version_id = ${version3}`)
    ).rows;
    const rheintalId = ids.find((row) => row.name === 'Rheintal Elektronik')?.id ?? '';
    const saarId = ids.find((row) => row.name === 'Saar Circuits')?.id ?? '';
    const view = mandateProposalViewSchema.parse(
      (await call(janLuka.id, 'GET', `/mappe/mandat/${rheintalId}`)).body,
    );
    expect(view).toMatchObject({
      canDecide: true,
      state: 'offen',
      supplier: 'Rheintal Elektronik',
    });
    expect(view.others.map((other) => other.supplier)).toEqual([
      'Donau Print',
      'Moldau PCB',
      'Saar Circuits',
    ]);
    // Paul Hahn ist für Rheintal nicht zuständig
    expect((await call(paulHahn.id, 'POST', `/mappe/mandat/${rheintalId}/token`)).status).toBe(403);
    const token = (
      (await call(janLuka.id, 'POST', `/mappe/mandat/${rheintalId}/token`)).body as {
        confirm: string;
      }
    ).confirm;
    const decided = await call(janLuka.id, 'POST', `/mappe/mandat/${rheintalId}/entscheiden`, {
      decision: 'uebernehmen',
      token,
    });
    expect(decided.status).toBe(200);
    expect(mandateProposalViewSchema.parse(decided.body).state).toBe('uebernommen');
    const rheintal = '4e0a0000-0000-7000-8000-000000000301';
    const mandate = mandateViewSchema.parse(
      (await call(janLuka.id, 'GET', `/beziehungen/${rheintal}/mandat`)).body,
    );
    expect(mandate.current?.goals.map((goal) => goal.key)).toContain('share');
    expect(mandate.current?.limits.map((limit) => limit.key)).toContain('copper_clause');
    expect(mandate.current?.sources.map((source) => source.type)).toContain('strategy');

    // Paul Hahn lehnt für Saar Circuits ab, mit Grund
    const saarToken = (
      (await call(paulHahn.id, 'POST', `/mappe/mandat/${saarId}/token`)).body as {
        confirm: string;
      }
    ).confirm;
    const declined = await call(paulHahn.id, 'POST', `/mappe/mandat/${saarId}/entscheiden`, {
      decision: 'ablehnen',
      reason: 'Saar bekommt die Mehrlagen-Ausschreibung',
      token: saarToken,
    });
    expect(declined.status).toBe(200);
    expect(mandateProposalViewSchema.parse(declined.body)).toMatchObject({
      state: 'abgelehnt',
      declineReason: 'Saar bekommt die Mehrlagen-Ausschreibung',
    });
  });

  it('E-K6-3: Nach 10 Tagen ohne Entscheidung steht der Vorschlag auch beim Lead', async () => {
    const dueOf = async (subject: string) =>
      (
        (await call(subject, 'GET', '/heute/alles')).body as {
          forYou: { item?: { kind?: string; supplier?: string } }[];
        }
      ).forYou
        .filter((topic) => topic.item?.kind === 'mandate_proposal')
        .map((topic) => topic.item?.supplier);
    // Donau Print und Moldau PCB liegen bei Paul Hahn; Sara Ost sieht sie erst nach 10 Tagen
    expect(await dueOf(paulHahn.id)).toEqual(expect.arrayContaining(['Donau Print', 'Moldau PCB']));
    expect(await dueOf(saraOst.id)).toEqual([]);
    await db.execute(sql`
      update mandate_proposal set created_at = created_at - interval '11 days'
      where strategy_version_id = ${version3} and state = 'offen'`);
    expect(await dueOf(saraOst.id)).toEqual(expect.arrayContaining(['Donau Print', 'Moldau PCB']));
  });
});
