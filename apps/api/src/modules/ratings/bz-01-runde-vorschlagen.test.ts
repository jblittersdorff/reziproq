import { randomUUID } from 'node:crypto';
import { and, type Database, eq, schema, sql } from '@reziproq/db';
import {
  defaultSegmentCriteria,
  defaultSegmentTypes,
  type OrgRole,
  reviewStackSchema,
  roundProposalContentSchema,
  segmentRoundSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteRelationships, insertRelationships } from '../../testing/relationships.js';
import { startTestApp } from '../../testing/test-app.js';
import { berlinDate } from '../today/berlin.js';
import { RatingPrefillService } from './rating-prefill-run.js';

// BZ-01 (K2-e.4c, E-K2-26 bis E-K2-29, T2-I15): Entwurf „Runde vorschlagen“ an einem eigenen
// Test-Mandanten. Fällig sind ein Fokuslieferant mit Segment älter als 12 Monate, ein aktiver ohne
// Bewertung ab 300 T€ und einer mit Segment älter als 2 Jahre; ein weiterer Fokuslieferant hat nur
// eine bewertende Person und bleibt mit Grund draußen. Übernehmen startet die Runde mit Einladungen,
// Anpassen legt sie als Entwurf an.
describe('BZ-01 Runde vorschlagen (K2-e.4c)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  const run = randomUUID().slice(0, 8);
  const org = randomUUID();
  const suppliers = Array.from({ length: 5 }, () => randomUUID());
  const relationships = suppliers.map(() => randomUUID());
  const [focusDue, focusFresh, unrated, stale, focusAlone] = relationships as [
    string,
    string,
    string,
    string,
    string,
  ];
  const users = {
    admin: `rvs-admin-${run}`,
    quality: `rvs-quality-${run}`,
    engineering: `rvs-engineering-${run}`,
    member: `rvs-member-${run}`,
  };
  let unit = '';

  const call = async (user: string, method: string, path: string, body?: unknown) => {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: user })}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  };
  const person = (id: string, role: OrgRole, fn: 'purchasing' | 'quality' | 'engineering') => ({
    id,
    name: `Person ${id}`,
    givenName: 'Pat',
    email: `${id}@example.com`,
    organizationId: org,
    orgRole: role,
    defaultFunction: fn,
    rolesImportedAt: new Date(),
  });
  const decision = (relationshipId: string, decidedAt: string) => ({
    relationshipId,
    scope: 'total' as const,
    istImpactLevel: 1,
    istQualityLevel: 1,
    sollImpactLevel: 1,
    sollQualityLevel: 1,
    reason: 'Runde',
    modelVersion: 1,
    decidedBy: users.admin,
    decidedAt: new Date(`${decidedAt}T12:00:00Z`),
    version: 1,
    origin: 'round' as const,
  });
  const drafts = () =>
    db
      .select({ id: schema.aiDraft.id, status: schema.aiDraft.status })
      .from(schema.aiDraft)
      .where(and(eq(schema.aiDraft.orgId, org), eq(schema.aiDraft.kind, 'round_proposal')));
  const stack = async (user = users.admin) =>
    reviewStackSchema.parse((await call(user, 'GET', '/kurz-pruefen')).body);
  const plus = (days: number) => {
    const value = new Date(`${berlinDate(new Date())}T12:00:00Z`);
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  };

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    const year = Number(berlinDate(new Date()).slice(0, 4));
    await db
      .insert(schema.organization)
      .values([
        { id: org, name: `RVS-OEM ${run}` },
        ...suppliers.map((id, index) => ({ id, name: `RVS-Lieferant ${run} ${index + 1}` })),
      ]);
    await db.insert(schema.organizationFeature).values({ organizationId: org, feature: 'buyer' });
    await db
      .insert(schema.appUser)
      .values([
        person(users.admin, 'admin', 'purchasing'),
        person(users.quality, 'member', 'quality'),
        person(users.engineering, 'member', 'engineering'),
        person(users.member, 'member', 'purchasing'),
      ]);
    await insertRelationships(
      db,
      suppliers.map((supplier, index) => ({
        id: relationships[index] as string,
        buyer: org,
        supplier,
        ...(relationships[index] === unrated ? { spend: [{ year, amountCents: 500_000_00 }] } : {}),
      })),
    );
    await db.insert(schema.relationshipSide).values(
      [focusDue, focusFresh, focusAlone].map((relationshipId) => ({
        relationshipId,
        orgId: org,
        isFocus: true,
        focusReason: 'Test',
      })),
    );
    const [row] = await db
      .insert(schema.businessUnit)
      .values({ orgId: org, name: 'Antrieb', code: `RVS-${run}` })
      .returning({ id: schema.businessUnit.id });
    unit = row?.id as string;
    await db
      .insert(schema.relationshipBusinessUnit)
      .values(relationships.map((relationshipId) => ({ relationshipId, businessUnitId: unit })));
    // Je Lieferant zwei Bewertende aus dem Team, außer focusAlone mit nur einer Person
    await db.insert(schema.relationshipMember).values(
      relationships.flatMap((relationshipId) => [
        {
          relationshipId,
          orgId: org,
          userId: users.admin,
          teamRole: 'sro' as const,
          function: 'purchasing' as const,
        },
        ...(relationshipId === focusAlone
          ? []
          : [
              {
                relationshipId,
                orgId: org,
                userId: relationshipId === stale ? users.engineering : users.quality,
                teamRole: 'member' as const,
                function:
                  relationshipId === stale ? ('engineering' as const) : ('quality' as const),
              },
            ]),
      ]),
    );
    const [model] = await db
      .insert(schema.segmentModel)
      .values({
        orgId: org,
        version: 1,
        status: 'active',
        lowMax: 33,
        midMax: 66,
        activatedAt: new Date(),
      })
      .returning({ id: schema.segmentModel.id });
    await db
      .insert(schema.segmentCriterion)
      .values(
        defaultSegmentCriteria.map((criterion) => ({ ...criterion, modelId: model?.id as string })),
      );
    await db
      .insert(schema.segmentType)
      .values(defaultSegmentTypes.map((type) => ({ ...type, modelId: model?.id as string })));
    // Fokus fällig (14 Monate), Fokus frisch (3 Monate), älter als 2 Jahre, Fokus allein (13 Monate)
    await db
      .insert(schema.segmentDecision)
      .values([
        decision(focusDue, plus(-430)),
        decision(focusFresh, plus(-90)),
        decision(stale, plus(-800)),
        decision(focusAlone, plus(-400)),
      ]);
  });

  afterAll(async () => {
    await db.execute(sql`delete from ai_source where org_id = ${org}`);
    await db.execute(sql`delete from ai_draft where org_id = ${org}`);
    await db.execute(sql`delete from agent_run where org_id = ${org}`);
    await deleteRelationships(db, [org, ...suppliers]);
    await db.execute(sql`delete from segment_model where org_id = ${org}`);
    await db.delete(schema.appUser).where(sql`${schema.appUser.id} in ${Object.values(users)}`);
    await db
      .delete(schema.organization)
      .where(sql`${schema.organization.id} in ${[org, ...suppliers]}`);
    await app.close();
  });

  it('E-K2-26: unter drei fälligen Lieferanten entsteht kein Entwurf', async () => {
    const prefill = app.app.get(RatingPrefillService);
    // Ohne den Lieferanten mit altem Segment sind nur zwei fällig
    await db
      .update(schema.segmentDecision)
      .set({ decidedAt: new Date() })
      .where(eq(schema.segmentDecision.relationshipId, stale));
    expect(await prefill.proposeRound(org)).toBe(0);
    await db
      .update(schema.segmentDecision)
      .set({ decidedAt: new Date(`${plus(-800)}T12:00:00Z`) })
      .where(eq(schema.segmentDecision.relationshipId, stale));
  });

  it('E-K2-27, E-K2-28: drei fällige mit Grund und Bewertenden; wer nur eine Person hat, bleibt draußen', async () => {
    const prefill = app.app.get(RatingPrefillService);
    expect(await prefill.proposeRound(org)).toBe(1);
    // Danach 30 Tage kein zweiter
    expect(await prefill.proposeRound(org)).toBe(0);
    const [row] = await db
      .select({ content: schema.aiDraft.content, createdBy: schema.aiDraft.createdBy })
      .from(schema.aiDraft)
      .where(and(eq(schema.aiDraft.orgId, org), eq(schema.aiDraft.kind, 'round_proposal')));
    expect(row?.createdBy).toBe(users.admin);
    const content = roundProposalContentSchema.parse(JSON.parse(row?.content ?? '{}'));
    expect(content.dueDate).toBe(plus(42));
    expect(content.name).toMatch(/^Bewertungsrunde \S+ \d{4}$/);
    expect(
      content.suppliers.map((entry) => [
        entry.relationshipId,
        entry.reason,
        entry.assignments.map((slot) => slot.raterUserId).sort(),
      ]),
    ).toEqual([
      [focusDue, 'focus', [users.admin, users.quality].sort()],
      [unrated, 'unrated', [users.admin, users.quality].sort()],
      [stale, 'stale', [users.admin, users.engineering].sort()],
    ]);
    expect(content.skipped).toEqual([
      expect.objectContaining({ relationshipId: focusAlone, reason: 'focus', raters: 1 }),
    ]);
  });

  it('T2-I15: In Kurz prüfen des Admins mit Gründen; andere sehen ihn nicht', async () => {
    const item = (await stack()).items.find((entry) => entry.kind === 'round_proposal');
    expect(item).toMatchObject({ adjust: 'round', canAccept: true, relationshipId: null });
    expect(item?.title).toMatch(/^Bewertungsrunde \S+ \d{4} vorschlagen: 3 Lieferanten bis /);
    expect(item?.lines).toEqual([
      expect.stringMatching(/^1 Fokuslieferant mit Segment älter als 12 Monate: RVS-Lieferant/),
      expect.stringMatching(/^1 ohne Bewertung über 300 T€: RVS-Lieferant/),
      expect.stringMatching(/^1 mit Segment älter als 2 Jahre: RVS-Lieferant/),
      '3 Bewertende aus den Teams, je Lieferant mindestens 2',
      expect.stringMatching(/^Nicht dabei, weil weniger als 2 Bewertende: RVS-Lieferant/),
      expect.stringMatching(/^Frist \d{2}\.\d{2}\.\d{4}$/),
    ]);
    expect(item?.sources).toEqual(expect.arrayContaining(['Segmente', 'Spend', 'Teams']));
    expect((await stack(users.member)).items.some((entry) => entry.kind === 'round_proposal')).toBe(
      false,
    );
  });

  it('E-K2-28: Übernehmen startet die Runde mit Einladungen und „Wie die Runde entstand“', async () => {
    const item = (await stack()).items.find((entry) => entry.kind === 'round_proposal');
    expect(
      await call(users.admin, 'POST', `/kurz-pruefen/${item?.id}`, { decision: 'uebernehmen' }),
    ).toMatchObject({ status: 200, body: { state: 'accepted' } });
    const [round] = await db
      .select()
      .from(schema.segmentationRound)
      .where(eq(schema.segmentationRound.orgId, org));
    expect(round).toMatchObject({
      status: 'open',
      origin: 'reziproq',
      createdBy: users.admin,
      modelVersion: 1,
      dueDate: plus(42),
    });
    const assignments = await db
      .select({ relationshipId: schema.ratingAssignment.relationshipId })
      .from(schema.ratingAssignment)
      .where(eq(schema.ratingAssignment.roundId, round?.id as string));
    expect(assignments).toHaveLength(6);
    const invitations = await db
      .select({ recipient: schema.outboxEvent.emailRecipient })
      .from(schema.outboxEvent)
      .where(
        and(
          eq(schema.outboxEvent.objectId, round?.id as string),
          eq(schema.outboxEvent.emailTemplate, 'invitation'),
        ),
      );
    expect(invitations.map((entry) => entry.recipient).sort()).toEqual(
      [users.admin, users.engineering, users.quality].map((id) => `${id}@example.com`).sort(),
    );
    const card = segmentRoundSchema.parse(
      (await call(users.admin, 'GET', '/beziehungen/segmente/runde')).body,
    );
    expect(card.round?.origin).toEqual({
      kind: 'reziproq',
      by: `Person ${users.admin}`,
      reasons: [
        { key: 'focus', count: 1 },
        { key: 'unrated', count: 1 },
        { key: 'stale', count: 1 },
      ],
    });
    expect((await drafts()).map((entry) => entry.status)).toEqual(['accepted']);
  });

  it('E-K2-28: Anpassen legt die Runde als Entwurf an und führt in den bisherigen Ablauf', async () => {
    // Die Runde ist zu; nach der Pause entsteht wieder ein Vorschlag
    await db
      .update(schema.segmentationRound)
      .set({ status: 'closed', closedAt: new Date() })
      .where(eq(schema.segmentationRound.orgId, org));
    await db.execute(
      sql`update ai_draft set created_at = now() - interval '40 days' where org_id = ${org}`,
    );
    expect(await app.app.get(RatingPrefillService).proposeRound(org)).toBe(1);
    const item = (await stack()).items.find((entry) => entry.kind === 'round_proposal');
    const result = await call(users.admin, 'POST', `/kurz-pruefen/${item?.id}`, {
      decision: 'uebernehmen',
      asDraft: true,
    });
    expect(result).toMatchObject({
      status: 200,
      body: {
        state: 'accepted',
        href: expect.stringMatching(/^\/portfolio\/runden\/[0-9a-f-]{36}$/),
      },
    });
    const id = (result.body as { href: string }).href.split('/').at(-1) as string;
    const [round] = await db
      .select({ status: schema.segmentationRound.status })
      .from(schema.segmentationRound)
      .where(eq(schema.segmentationRound.id, id));
    expect(round?.status).toBe('draft');
    const invitations = await db
      .select({ id: schema.outboxEvent.id })
      .from(schema.outboxEvent)
      .where(
        and(
          eq(schema.outboxEvent.objectId, id),
          eq(schema.outboxEvent.emailTemplate, 'invitation'),
        ),
      );
    expect(invitations).toHaveLength(0);
  });
});
