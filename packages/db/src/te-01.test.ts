import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedBuyers, seedSupplierOrg } from './seed.js';
import { withTenant } from './tenant.js';
import { createTempDatabase } from './testing/temp-database.js';

// TE-01 Termin als Objekt (K3-a, E-K3-8) in der Datenbank: Agenda mit Uhrzeit, Minuten, wer führt
// und Thema; Ziele und die Verknüpfung Agendapunkt → Ziel sieht nur der Käufer (T3-03).

const buyer = seedBuyers.testOem.id;
const supplier = seedSupplierOrg.id;

describe('TE-01 Termin-Daten', () => {
  let temp: Awaited<ReturnType<typeof createTempDatabase>>;
  let relationshipId: string;
  let meetingId: string;
  let itemId: string;

  const asBuyer = <T extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
    withTenant(
      temp.db,
      { userId: 'demo-test-oem-1', organizationId: buyer },
      async (tx) => (await tx.execute<T>(query)).rows,
    );
  const asSupplier = <T extends Record<string, unknown>>(query: ReturnType<typeof sql>) =>
    withTenant(
      temp.db,
      { userId: 'demo-test-lieferant-1', organizationId: supplier, customerOrganizationId: buyer },
      async (tx) => (await tx.execute<T>(query)).rows,
    );

  beforeAll(async () => {
    temp = await createTempDatabase({ from: 'seeded' });
    const relationship = await temp.db.execute<{ id: string }>(
      sql`select id from relationship where buyer_org_id = ${buyer} and supplier_org_id = ${supplier}`,
    );
    relationshipId = relationship.rows[0]?.id as string;
    const meeting = await temp.db.execute<{ id: string }>(sql`
      insert into meeting (relationship_id, owner_org_id, visibility, type, title, starts_at,
        duration_minutes, created_by, created_by_name, agenda_shared_at, contributions_due)
      values (${relationshipId}, ${buyer}, 'shared', 'quarterly_review', 'Jahresgespräch', '2026-12-03T08:00:00Z',
        180, 'demo-test-oem-1', 'Test', '2026-11-26T08:00:00Z', '2026-12-01T16:00:00Z')
      returning id`);
    meetingId = meeting.rows[0]?.id as string;
    const item = await temp.db.execute<{ id: string }>(sql`
      insert into meeting_agenda_item (relationship_id, owner_org_id, visibility, meeting_id, title,
        position, starts_at, minutes, leads)
      values (${relationshipId}, ${buyer}, 'shared', ${meetingId}, 'Kapazität 2028', 1, '09:30', 30,
        '[{"name":"Jan-Luka","side":"buyer"},{"name":"Tom Weber","side":"supplier"}]')
      returning id`);
    itemId = item.rows[0]?.id as string;
    await asBuyer(sql`
      with goal as (
        insert into meeting_goal (relationship_id, meeting_id, position, title, achieved_when, origin)
        values (${relationshipId}, ${meetingId}, 1, 'Kapazität 2028 gesichert',
          'Zusage über 120 % der Menge 2027', 'reziproq')
        returning id)
      insert into meeting_agenda_goal (relationship_id, agenda_item_id, goal_id)
      select ${relationshipId}, ${itemId}, id from goal`);
  });

  afterAll(async () => {
    await temp.drop();
  });

  it('Agendapunkte tragen Uhrzeit, Minuten und wer führt, beide Seiten lesen sie', async () => {
    const query = sql`select title, to_char(starts_at, 'HH24:MI') as at, minutes, leads
      from meeting_agenda_item where meeting_id = ${meetingId}`;
    const expected = [
      {
        title: 'Kapazität 2028',
        at: '09:30',
        minutes: 30,
        leads: [
          { name: 'Jan-Luka', side: 'buyer' },
          { name: 'Tom Weber', side: 'supplier' },
        ],
      },
    ];
    expect(await asBuyer(query)).toEqual(expected);
    expect(await asSupplier(query)).toEqual(expected);
    const meeting = await asSupplier<{ shared: string; due: string }>(
      sql`select agenda_shared_at::text as shared, contributions_due::text as due from meeting where id = ${meetingId}`,
    );
    expect(meeting).toHaveLength(1);
  });

  it('T3-03: Ziele und welches Ziel ein Punkt verfolgt, sieht nur der Käufer', async () => {
    const goals = sql`select title, achieved_when, origin from meeting_goal where meeting_id = ${meetingId}`;
    const links = sql`select goal_id from meeting_agenda_goal where agenda_item_id = ${itemId}`;
    expect(await asBuyer(goals)).toEqual([
      {
        title: 'Kapazität 2028 gesichert',
        achieved_when: 'Zusage über 120 % der Menge 2027',
        origin: 'reziproq',
      },
    ]);
    expect(await asBuyer(links)).toHaveLength(1);
    expect(await asSupplier(goals)).toEqual([]);
    expect(await asSupplier(links)).toEqual([]);
    await expect(
      asSupplier(sql`insert into meeting_goal (relationship_id, meeting_id, position, title)
        values (${relationshipId}, ${meetingId}, 2, 'Eigenes Ziel')`),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
  });

  it('Minuten und wer führt sind geprüft; ein Punkt verfolgt höchstens ein Ziel', async () => {
    await expect(
      temp.db.execute(sql`update meeting_agenda_item set minutes = 0 where id = ${itemId}`),
    ).rejects.toMatchObject({ cause: { constraint: 'meeting_agenda_item_minutes' } });
    await expect(
      temp.db.execute(
        sql`update meeting_agenda_item set leads = '{"name":"x"}' where id = ${itemId}`,
      ),
    ).rejects.toMatchObject({ cause: { constraint: 'meeting_agenda_item_leads' } });
    await expect(
      asBuyer(sql`
        with goal as (
          insert into meeting_goal (relationship_id, meeting_id, position, title)
          values (${relationshipId}, ${meetingId}, 2, 'Zweites Ziel') returning id)
        insert into meeting_agenda_goal (relationship_id, agenda_item_id, goal_id)
        select ${relationshipId}, ${itemId}, id from goal`),
    ).rejects.toMatchObject({ cause: { constraint: 'meeting_agenda_goal_once' } });
  });
});
