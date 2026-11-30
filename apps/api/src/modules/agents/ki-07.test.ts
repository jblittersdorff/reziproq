import { randomUUID } from 'node:crypto';
import { and, type Database, eq, schema, sql, withTenant } from '@reziproq/db';
import {
  agendaMinutes,
  agentRunDetailSchema,
  agentsResponseSchema,
  type BriefContent,
  type BriefPart,
  briefContentSchemas,
  briefParts,
  contributionMirror,
  hasBindingCommitment,
  meetingBriefSchema,
  meetingDetailSchema,
  replaceAgendaBlock,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteRelationships, insertRelationships } from '../../testing/relationships.js';
import { startTestApp } from '../../testing/test-app.js';
import { type BriefInputs, MeetingBriefService } from '../meetings/meeting-brief.service.js';
import { berlinDate } from '../today/berlin.js';
import { AgentRunner } from './agent-runner.js';
import { MeetingBriefWorker } from './meeting-brief.worker.js';

// Tests zu docs/specs/KI-07.md (Termin-Briefing): Vorlauf je Termintyp, acht Teile mit Quelle,
// Ziele mit „Erreicht, wenn …“, Agenda mit Zeiten und Teilnehmern, Fragen an das Team, Prüfsumme,
// geteilte Agenda ohne interne Texte, nichts für den Lieferanten.
describe('KI-07 Termin-Briefing', () => {
  const suffix = randomUUID().slice(0, 8);
  const orgs = { buyer: randomUUID(), supplier: randomUUID() };
  const users = {
    admin: `ki07-adm-${suffix}`,
    sro: `ki07-sro-${suffix}`,
    colleague: `ki07-col-${suffix}`,
    supplier: `ki07-sup-${suffix}`,
  };
  const relationshipId = randomUUID();
  const meetings = {
    jbp: randomUUID(),
    negotiation: randomUUID(),
    later: randomUUID(),
    outlook: randomUUID(),
  };
  const jbpId = randomUUID();
  const today = new Date();
  // Kalendertag in Berlin wie im Briefing-Job; zwischen 00:00 und 01:00 in Berlin ist in UTC noch
  // der Vortag
  const isoDay = (offset: number) => {
    const date = new Date(`${berlinDate(today)}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };
  const briefPath = (meetingId = meetings.jbp) =>
    `/suppliers/${relationshipId}/termine/${meetingId}/briefing`;
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let agentId: string;

  async function call(user: string, method: string, path: string, body?: unknown) {
    const response = await fetch(`${app.baseUrl}/api${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: user })}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  }

  async function process(runId: string) {
    const [run] = await db.select().from(schema.agentRun).where(eq(schema.agentRun.id, runId));
    if (!run?.jobTicket) throw new Error('Laufauftrag fehlt');
    await app.app.get(AgentRunner).process({
      orgId: run.orgId,
      userId: run.actingUserId,
      runId,
      ticket: run.jobTicket,
    });
  }

  const brief = async (user = users.sro, meetingId = meetings.jbp) =>
    meetingBriefSchema.parse((await call(user, 'GET', briefPath(meetingId))).body);
  const data = <P extends BriefPart>(value: Awaited<ReturnType<typeof brief>>, part: P) => {
    const entry = value.parts[part].draft ?? value.parts[part].accepted;
    return briefContentSchemas[part].parse(entry?.data) as BriefContent[P];
  };
  const runsOf = (meetingId: string) =>
    db
      .select({ id: schema.agentRun.id, actingUserId: schema.agentRun.actingUserId })
      .from(schema.agentRun)
      .where(eq(schema.agentRun.contextId, meetingId));

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    await db.insert(schema.organization).values([
      { id: orgs.buyer, name: `KI07 OEM ${suffix}` },
      { id: orgs.supplier, name: `KI07 Lieferant ${suffix}` },
    ]);
    await db
      .insert(schema.organizationFeature)
      .values({ organizationId: orgs.buyer, feature: 'buyer' });
    await db.insert(schema.appUser).values(
      Object.entries(users).map(([name, id]) => ({
        id,
        name: name === 'colleague' ? 'Jonas Feld' : name === 'sro' ? 'Sara Ost' : name,
        email: `${id}@example.com`,
        organizationId: name === 'supplier' ? orgs.supplier : orgs.buyer,
        orgRole: name === 'admin' || name === 'supplier' ? ('admin' as const) : ('member' as const),
        rolesImportedAt: new Date(),
      })),
    );
    await insertRelationships(db, [
      { id: relationshipId, buyer: orgs.buyer, supplier: orgs.supplier },
    ]);
    await db.insert(schema.relationshipMember).values([
      { relationshipId, orgId: orgs.buyer, userId: users.sro, teamRole: 'sro' },
      { relationshipId, orgId: orgs.buyer, userId: users.colleague, teamRole: 'member' },
    ]);
    await db.insert(schema.relationshipSpend).values([
      { relationshipId, year: today.getUTCFullYear() - 1, amountCents: 400_000_000 },
      { relationshipId, year: today.getUTCFullYear() - 2, amountCents: 360_000_000 },
    ]);
    const meeting = (
      id: string,
      type: 'jbp' | 'negotiation',
      offset: number,
      durationMinutes = 120,
    ) => ({
      id,
      relationshipId,
      ownerOrgId: orgs.buyer,
      type,
      title: type === 'jbp' ? 'JBP' : 'Verhandlung',
      startsAt: new Date(`${isoDay(offset)}T08:00:00Z`),
      durationMinutes,
      createdBy: users.sro,
      createdByName: 'Sara Ost',
    });
    await db
      .insert(schema.meeting)
      .values([
        meeting(meetings.jbp, 'jbp', 7),
        meeting(meetings.negotiation, 'negotiation', 3, 60),
        meeting(meetings.later, 'negotiation', 5, 60),
        meeting(meetings.outlook, 'jbp', 4, 90),
      ]);
    const participant = (name: string, ownerOrgId: string, position: number) => ({
      meetingId: meetings.jbp,
      relationshipId,
      ownerOrgId,
      name,
      position,
    });
    await db
      .insert(schema.meetingParticipant)
      .values([
        participant('Sara Ost', orgs.buyer, 1),
        participant('Jonas Feld', orgs.buyer, 2),
        participant('Tom Weber', orgs.supplier, 1),
      ]);
    await db.insert(schema.jbp).values({
      id: jbpId,
      relationshipId,
      ownerOrgId: orgs.buyer,
      status: 'approved',
      createdBy: users.sro,
      createdByName: 'Sara Ost',
    });
    await db.insert(schema.jbpTopic).values({
      relationshipId,
      ownerOrgId: orgs.supplier,
      jbpId,
      side: 'supplier',
      title: 'Planbarkeit der Abrufe',
      priority: 1,
      createdBy: users.supplier,
      createdByName: 'Tom Weber',
    });
    // Kennzahl hinter Plan: 300 Tage seit Anlage, Ziel in 60 Tagen, Fortschritt erst 13 %
    const scorecardId = randomUUID();
    await db
      .insert(schema.scorecard)
      .values({ id: scorecardId, relationshipId, ownerOrgId: orgs.buyer, jbpId });
    const kpiId = randomUUID();
    const created = new Date(today);
    created.setUTCDate(created.getUTCDate() - 300);
    await db.insert(schema.scorecardKpi).values({
      id: kpiId,
      relationshipId,
      ownerOrgId: orgs.buyer,
      scorecardId,
      name: 'Liefertreue',
      unit: '%',
      direction: 'higher',
      baseline: '80',
      target: '95',
      targetDate: isoDay(60),
      ownerSide: 'supplier',
      ownerName: 'Kim',
      benefitFor: 'both',
      createdAt: created,
    });
    await db.insert(schema.kpiValue).values({
      relationshipId,
      ownerOrgId: orgs.buyer,
      kpiId,
      period: `${isoDay(-20).slice(0, 7)}-01`,
      value: '82',
      source: 'manual',
      enteredBy: users.sro,
      enteredByName: 'Sara Ost',
    });
    const commitment = (
      title: string,
      dueOn: string,
      side: 'buyer' | 'supplier',
      ownerUserId: string | null = null,
    ) => ({
      relationshipId,
      ownerOrgId: orgs.buyer,
      jbpId,
      side,
      title,
      ownerUserId,
      ownerName: ownerUserId ? 'Jonas Feld' : 'Kim',
      dueOn,
      createdBy: users.sro,
      createdByName: 'Sara Ost',
    });
    await db
      .insert(schema.commitment)
      .values([
        commitment('Forecast teilen', isoDay(-3), 'buyer', users.colleague),
        commitment('Kapazitätsplan liefern', isoDay(-20), 'supplier'),
      ]);
    const list = agentsResponseSchema.parse((await call(users.admin, 'GET', '/ki/agenten')).body);
    agentId = list.agents[0]?.id ?? '';
    expect(list.agents[0]?.key).toBe('meeting_brief');
    expect(
      (await call(users.admin, 'PUT', `/ki/agenten/${agentId}/aktivierung`, { enabled: true }))
        .status,
    ).toBe(200);
  });

  afterAll(async () => {
    const ids = Object.values(orgs);
    await db.execute(sql`delete from value_opportunity where relationship_id = ${relationshipId}`);
    await db.execute(
      sql`delete from value_market_signal where relationship_id = ${relationshipId}`,
    );
    await db.execute(sql`delete from value_data_gap where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from ai_draft where org_id in ${ids}`);
    await db.execute(sql`delete from comment where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from commitment where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from task where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from meeting where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from kpi_value where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from scorecard_kpi where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from scorecard where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from commitment where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from jbp_topic where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from jbp where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from relationship_spend where relationship_id = ${relationshipId}`);
    await db.execute(sql`delete from agent where org_id in ${ids}`);
    await db.execute(sql`delete from model_call where org_id in ${ids}`);
    await deleteRelationships(db, ids);
    await db.execute(sql`delete from org_setting where org_id in ${ids}`);
    await db.execute(sql`delete from outbox_event where org_id in ${ids}`);
    await db.execute(sql`delete from app_user where organization_id in ${ids}`);
    await db.execute(sql`delete from organization where id in ${ids}`);
    await app.close();
  });

  it('JBP in sieben Tagen und Verhandlung in drei Tagen: je genau ein Lauf und eine Aufgabe für den SRO; ein Termin in vier Tagen startet sofort', async () => {
    const worker = app.app.get(MeetingBriefWorker);
    // MA-01 T1-MA4 (K1-f): In den KI-Einstellungen ausgeschaltet entsteht kein Lauf
    const briefOn = (enabled: boolean) =>
      db.execute(sql`
        update org_setting set value = jsonb_build_object('meeting_brief',
          jsonb_build_object('enabled', ${enabled}::boolean))
        where org_id = ${orgs.buyer} and key = 'ai_workers'`);
    await briefOn(false);
    expect(await worker.runDue([orgs.buyer], today)).toBe(0);
    expect(await runsOf(meetings.jbp)).toEqual([]);
    await briefOn(true);
    expect(await worker.runDue([orgs.buyer], today)).toBe(3);
    expect(await worker.runDue([orgs.buyer], today)).toBe(0);
    expect(await runsOf(meetings.jbp)).toEqual([
      expect.objectContaining({ actingUserId: users.sro }),
    ]);
    expect(await runsOf(meetings.negotiation)).toHaveLength(1);
    expect(await runsOf(meetings.outlook)).toHaveLength(1);
    // Verhandlung in fünf Tagen liegt außerhalb ihres Vorlaufs von drei Tagen
    expect(await runsOf(meetings.later)).toHaveLength(0);
    // ZQ-01 (K2-a.3): interne Aufgaben des Briefings, früher interne Maßnahmen
    const tasks = await db
      .select()
      .from(schema.task)
      .where(sql`${schema.task.relationshipId} = ${relationshipId}`);
    const titles = tasks.map((task) => task.title).sort();
    expect(titles).toEqual([
      'JBP vorbereiten: Briefing prüfen',
      'JBP vorbereiten: Briefing prüfen',
      'Verhandlung vorbereiten: Briefing prüfen',
    ]);
    expect(tasks.every((task) => task.ownerUserId === users.sro)).toBe(true);
    // Aufgaben sind immer intern (ZQ-01); es gibt sie nur in der Tabelle task
  });

  it('mit Testdaten entstehen alle acht Teile, jede Aussage mit Quelle; Kennzahl hinter Plan als Risiko', async () => {
    const [run] = await runsOf(meetings.jbp);
    await process(run?.id as string);
    const value = await brief();
    for (const part of briefParts) {
      const draft = value.parts[part].draft;
      expect(draft, part).not.toBeNull();
      expect(draft?.claims?.length, part).toBeGreaterThan(0);
      expect(
        draft?.claims?.every((claim) => claim.sources.length > 0),
        part,
      ).toBe(true);
    }
    expect(data(value, 'risks').risks.map((risk) => risk.text)).toContain(
      '„Liefertreue“ liegt bei 82 %, Ziel 95 %.',
    );
    expect(data(value, 'openPoints').points.map((point) => point.title)).toEqual([
      'Kapazitätsplan liefern',
      'Forecast teilen',
    ]);
    expect(value.freshness.unchanged).toBe(true);
  });

  it('jedes Ziel hat „Erreicht, wenn …“ und einen Verweis; die Agenda füllt die Dauer genau, nur Teilnehmer führen, jedes Ziel hat einen Punkt', async () => {
    const value = await brief();
    const goals = data(value, 'goals').goals;
    expect(goals.length).toBeGreaterThanOrEqual(2);
    expect(goals.length).toBeLessThanOrEqual(4);
    for (const goal of goals) {
      expect(goal.reachedWhen.length).toBeGreaterThan(10);
      expect(goal.ref.objectId).toBeTruthy();
    }
    const agenda = data(value, 'agenda');
    expect(agendaMinutes(agenda.items)).toBe(120);
    // Startzeiten: 08:00 UTC ist 09:00 oder 10:00 in Berlin; danach lückenlos
    const toMinutes = (time: string) => {
      const [h = 0, m = 0] = time.split(':').map(Number);
      return h * 60 + m;
    };
    agenda.items.forEach((item, index) => {
      const next = agenda.items[index + 1];
      if (next) expect(toMinutes(next.start) - toMinutes(item.start)).toBe(item.minutes);
    });
    expect(agenda.items[0]?.kind).toBe('welcome');
    expect(agenda.items.at(-1)?.title).toBe('Zusagen und nächste Schritte');
    expect(agenda.items.some((item) => item.kind === 'break')).toBe(true);
    const participants = ['Sara Ost', 'Jonas Feld', 'Tom Weber'];
    expect(
      agenda.items.every((item) => item.leads.every((lead) => participants.includes(lead))),
    ).toBe(true);
    for (const goal of goals) {
      expect(agenda.items.some((item) => item.goalKey === goal.key)).toBe(true);
    }
    expect(
      agenda.items.filter((item) => item.kind === 'topic').every((item) => item.goalKey !== null),
    ).toBe(true);
  });

  it('Antwortvorschläge enthalten keine Mengen-, Preis- oder Terminzusage', async () => {
    const value = await brief();
    const answers = data(value, 'expectedQuestions').questions.map((question) => question.answer);
    expect(answers.length).toBeGreaterThan(0);
    expect(answers.some(hasBindingCommitment)).toBe(false);
    // Testfälle der Prüfung selbst
    expect(hasBindingCommitment('Wir liefern 5.000 Stück pro Monat.')).toBe(true);
    expect(hasBindingCommitment('Der Preis sinkt um 3 %.')).toBe(true);
    expect(hasBindingCommitment('Lieferung bis 15.12. zugesagt.')).toBe(true);
    expect(hasBindingCommitment('Wir prüfen das gemeinsam nach dem Termin.')).toBe(false);
  });

  it('„Senden“ macht aus einer internen Frage eine Aufgabe beim Adressaten; die Antwort steht im nächsten Lauf als Quelle', async () => {
    const value = await brief();
    const question = data(value, 'internalQuestions').questions.find((entry) =>
      entry.text.includes('Forecast teilen'),
    );
    expect(question?.addressee).toEqual({ userId: users.colleague, name: 'Jonas Feld' });
    const sent = await call(users.sro, 'POST', `${briefPath()}/fragen/${question?.key}/senden`);
    expect(sent.status).toBe(200);
    const after = meetingBriefSchema.parse(sent.body);
    const actionId = data(after, 'internalQuestions').questions.find(
      (entry) => entry.key === question?.key,
    )?.actionId;
    // Die Frage ist eine Aufgabe (immer intern), die Antwort ein Kommentar daran
    const [task] = await db
      .select()
      .from(schema.task)
      .where(eq(schema.task.id, actionId as string));
    expect(task).toMatchObject({ ownerUserId: users.colleague });
    await db.insert(schema.comment).values({
      relationshipId,
      ownerOrgId: orgs.buyer,
      visibility: 'internal',
      objectType: 'task',
      objectId: actionId as string,
      authorId: users.colleague,
      authorName: 'Jonas Feld',
      body: 'Forecast geht am Freitag raus.',
    });
    // Die Antwort ist eine neue Eingabe: Der Lauf von Hand startet.
    const started = await call(users.sro, 'POST', `/ki/agenten/${agentId}/starten`, {
      relationshipId,
      meetingId: meetings.jbp,
      isTest: false,
    });
    expect(started.status).toBe(201);
    await process(agentRunDetailSchema.parse(started.body).run.id);
    const next = await brief();
    const answered = data(next, 'internalQuestions').questions.find((entry) =>
      entry.text.includes('Forecast teilen'),
    );
    expect(answered).toMatchObject({ actionId, answer: 'Forecast geht am Freitag raus.' });
    expect(
      next.parts.internalQuestions.draft?.claims?.some((claim) =>
        claim.text.includes('Antwort: Forecast geht am Freitag raus.'),
      ),
    ).toBe(true);
  });

  it('ohne Änderung der Eingaben startet kein neuer Lauf; ein zweiter Lauf ersetzt nur offene Entwürfe', async () => {
    const before = await brief();
    expect(before.freshness.unchanged).toBe(true);
    const again = await call(users.sro, 'POST', `/ki/agenten/${agentId}/starten`, {
      relationshipId,
      meetingId: meetings.jbp,
      isTest: false,
    });
    expect(again.status).toBe(409);
    expect((again.body as { code: string }).code).toBe('briefing_aktuell');
    // Ziele übernehmen, dann ändert sich eine Eingabe: neuer Lauf, die übernommenen Ziele bleiben
    const goals = before.parts.goals.draft;
    expect((await call(users.sro, 'POST', `${briefPath()}/${goals?.id}/uebernehmen`)).status).toBe(
      200,
    );
    await db.insert(schema.commitment).values({
      relationshipId,
      ownerOrgId: orgs.buyer,
      jbpId,
      side: 'supplier',
      title: 'Muster liefern',
      ownerName: 'Kim',
      dueOn: isoDay(2),
      createdBy: users.sro,
      createdByName: 'Sara Ost',
    });
    const changed = await brief();
    expect(changed.freshness.unchanged).toBe(false);
    const started = await call(users.sro, 'POST', `/ki/agenten/${agentId}/starten`, {
      relationshipId,
      meetingId: meetings.jbp,
      isTest: false,
    });
    expect(started.status).toBe(201);
    await process(agentRunDetailSchema.parse(started.body).run.id);
    const after = await brief();
    expect(after.parts.goals.accepted?.id).toBe(goals?.id);
    expect(after.parts.risks.draft?.id).not.toBe(before.parts.risks.draft?.id);
    const [old] = await db
      .select({ status: schema.aiDraft.status, reason: schema.aiDraft.dismissReason })
      .from(schema.aiDraft)
      .where(eq(schema.aiDraft.id, before.parts.risks.draft?.id as string));
    expect(old).toEqual({ status: 'discarded', reason: 'neuer Lauf' });
  });

  it('TE-01 (K3-b.1, E-K3-12, E-K3-13): Übernehmen schreibt Ziele und Agenda in den Termin und teilt nichts; der Lieferant sieht nichts davon', async () => {
    const supplierAgenda = async () =>
      meetingDetailSchema.parse(
        (await call(users.supplier, 'GET', `/kunden/${relationshipId}/termine/${meetings.jbp}`))
          .body,
      ).agenda;
    const before = (await supplierAgenda()).length;
    const value = await brief();
    const goalsDraft = value.parts.goals.draft;
    const agendaDraft = value.parts.agenda.draft;
    expect(
      (await call(users.sro, 'POST', `${briefPath()}/${goalsDraft?.id}/uebernehmen`)).status,
    ).toBe(200);
    const accepted = meetingBriefSchema.parse(
      (await call(users.sro, 'POST', `${briefPath()}/${agendaDraft?.id}/uebernehmen`)).body,
    );
    // Ziele: privat im Termin, in der Reihenfolge des Briefings
    const goals = data(value, 'goals').goals;
    expect(accepted.goals.map((goal) => [goal.title, goal.achievedWhen, goal.origin])).toEqual(
      goals.map((goal) => [goal.title, goal.reachedWhen, 'reziproq']),
    );
    // Agenda: intern, mit Beginn, Minuten, wer führt und dem Ziel je Punkt
    const items = data(value, 'agenda').items;
    expect(accepted.agenda.map((item) => [item.start, item.minutes, item.title])).toEqual(
      items.map((item) => [item.start, item.minutes, item.title]),
    );
    expect(accepted.agenda.every((item) => !item.shared)).toBe(true);
    expect(accepted.agendaShared).toBe(false);
    expect(accepted.agenda.map((item) => item.goal)).toEqual(
      items.map((item) => {
        const index = goals.findIndex((goal) => goal.key === item.goalKey);
        return index >= 0 ? (accepted.goals[index]?.position ?? null) : null;
      }),
    );
    const led = accepted.agenda.find((item) => item.leads.length > 0);
    expect(led?.leads[0]?.side).toMatch(/^(buyer|supplier)$/);
    // Geteilt ist nichts: der Lieferant sieht dieselbe Agenda wie vorher, und Im Termin des
    // Käufers zeigt die interne Agenda nicht
    expect((await supplierAgenda()).length).toBe(before);
    const buyerDetail = meetingDetailSchema.parse(
      (await call(users.sro, 'GET', `/suppliers/${relationshipId}/termine/${meetings.jbp}`)).body,
    );
    expect(buyerDetail.agenda.length).toBe(before);
    const supplierText = (await supplierAgenda())
      .map((item) => `${item.title} ${item.detail ?? ''}`)
      .join('\n');
    for (const secret of goals.flatMap((goal) => [goal.title, goal.reachedWhen])) {
      expect(supplierText).not.toContain(secret);
    }
    // Agenda bearbeiten im Termin lässt die interne Agenda aus dem Briefing stehen
    await call(users.sro, 'PUT', `/suppliers/${relationshipId}/termine/${meetings.jbp}/agenda`, {
      items: ['Eigener Punkt'],
    });
    expect((await brief()).agenda.length).toBe(items.length);
    // BE-01 (K3-c.1, E-K3-17): Die Beiträge des Plans stehen intern im Termin, je Punkt und Seite
    // höchstens einer; Anfragen mit Person und Frist; der Lieferant sieht keinen davon
    const plans = items.flatMap((item) => item.contributions);
    expect(plans.length).toBeGreaterThan(0);
    expect(plans.some((plan) => plan.kind === 'request' && plan.person)).toBe(true);
    for (const item of items) {
      expect(new Set(item.contributions.map((plan) => plan.side)).size).toBe(
        item.contributions.length,
      );
    }
    const rows = await db.execute<{ status: string; visibility: string; due_at: Date | null }>(
      sql`select status, visibility, due_at from contribution where meeting_id = ${meetings.jbp}`,
    );
    expect(rows.rows).toHaveLength(plans.length);
    expect(rows.rows.every((row) => row.visibility === 'internal')).toBe(true);
    expect(rows.rows.filter((row) => row.status === 'offen').every((row) => row.due_at)).toBe(true);
    expect(accepted.contributions).toHaveLength(plans.length);
    expect(accepted.mirror).toEqual(contributionMirror(accepted.contributions));
    const visible = await withTenant(
      app.adminDb,
      { userId: users.supplier, organizationId: orgs.supplier, customerOrganizationId: orgs.buyer },
      (tx) => tx.execute(sql`select id from contribution where meeting_id = ${meetings.jbp}`),
    );
    expect(visible.rows).toEqual([]);
    // Die Verknüpfung Punkt → Ziel steht privat, je Punkt mit Ziel eine Zeile
    const links = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from meeting_agenda_goal g
          join meeting_agenda_item a on a.id = g.agenda_item_id where a.meeting_id = ${meetings.jbp}`,
    );
    expect(links.rows[0]?.n).toBe(items.filter((item) => item.goalKey).length);
    // Der Lieferant sieht das Briefing nie
    expect((await call(users.supplier, 'GET', briefPath())).status).toBe(403);
    expect(
      (
        await call(
          users.supplier,
          'GET',
          `/kunden/${relationshipId}/termine/${meetings.jbp}/briefing`,
        )
      ).status,
    ).toBe(404);
    const supplierRows = await db.execute<{ n: string }>(
      sql`select count(*)::text as n from ai_draft where org_id = ${orgs.supplier}`,
    );
    expect(supplierRows.rows[0]?.n).toBe('0');
  });

  it('„In Outlook-Einladung einfügen“ ändert nur den Agendablock der Beschreibung', () => {
    const first = replaceAgendaBlock('Hallo zusammen,\nbitte Unterlagen mitbringen.', '10:00 A');
    expect(first).toContain('Hallo zusammen,\nbitte Unterlagen mitbringen.');
    expect(first).toContain('10:00 A');
    const second = replaceAgendaBlock(`${first}\n\nViele Grüße`, '10:00 B');
    expect(second).toContain('10:00 B');
    expect(second).not.toContain('10:00 A');
    expect(second.startsWith('Hallo zusammen,\nbitte Unterlagen mitbringen.')).toBe(true);
    expect(second.endsWith('Viele Grüße')).toBe(true);
  });

  it('E-K3-4 (K3-b.1): beim JBP beträgt der Vorlauf 10 Tage; ein JBP in 11 Tagen wartet', async () => {
    const worker = app.app.get(MeetingBriefWorker);
    const tenDays = randomUUID();
    const elevenDays = randomUUID();
    const jbp = (id: string, offset: number) => ({
      id,
      relationshipId,
      ownerOrgId: orgs.buyer,
      type: 'jbp' as const,
      title: `JBP in ${offset} Tagen`,
      startsAt: new Date(`${isoDay(offset)}T08:00:00Z`),
      durationMinutes: 120,
      createdBy: users.sro,
      createdByName: 'Sara Ost',
    });
    await db.insert(schema.meeting).values([jbp(tenDays, 10), jbp(elevenDays, 11)]);
    try {
      await worker.runDue([orgs.buyer], today);
      expect(await runsOf(tenDays)).toHaveLength(1);
      expect(await runsOf(elevenDays)).toHaveLength(0);
    } finally {
      await db.execute(sql`delete from task where relationship_id = ${relationshipId}
        and title like 'JBP in %'`);
    }
  });

  it('Admins ändern den Vorlauf je Termintyp; andere nicht', async () => {
    expect(
      (await call(users.sro, 'PUT', '/einstellungen/termin-briefing', { leadDays: { jbp: 10 } }))
        .status,
    ).toBe(403);
    const saved = await call(users.admin, 'PUT', '/einstellungen/termin-briefing', {
      leadDays: { jbp: 10, other: 2 },
    });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({
      leadDays: { jbp: 10, other: 2, negotiation: 3, escalation: 0, quarterly_review: 7 },
    });
  });

  // K2-c.6a: Der Wertfinder (KI-11) legt seine Datenlücken bei jedem Lauf neu an. Ohne neuen Inhalt
  // bleibt das Briefing aktuell, sonst startete „Briefing JBP“ in der Akte nach jedem „Wert finden“
  // einen neuen Lauf.
  it('„Wert finden“ ohne neuen Inhalt lässt das Briefing aktuell; neue Datenlücken nicht', async () => {
    const findValue = async () => {
      const run = await call(users.sro, 'POST', `/suppliers/${relationshipId}/wertpotenziale/lauf`);
      expect(run.status).toBe(201);
    };
    const openGaps = () =>
      db
        .select({ id: schema.valueDataGap.id, description: schema.valueDataGap.description })
        .from(schema.valueDataGap)
        .where(
          and(
            eq(schema.valueDataGap.relationshipId, relationshipId),
            eq(schema.valueDataGap.status, 'open'),
          ),
        )
        .orderBy(schema.valueDataGap.createdAt, schema.valueDataGap.id);
    const startBrief = () =>
      call(users.sro, 'POST', `/ki/agenten/${agentId}/starten`, {
        relationshipId,
        meetingId: meetings.jbp,
        isTest: false,
      });

    expect((await brief()).freshness.unchanged).toBe(true);
    // Erster Lauf: Ohne Warengruppe fehlen Eingaben; die Datenlücken sind neue Eingaben
    await findValue();
    const gaps = await openGaps();
    expect(gaps.length).toBeGreaterThan(0);
    expect((await brief()).freshness.unchanged).toBe(false);
    const started = await startBrief();
    expect(started.status).toBe(201);
    await process(agentRunDetailSchema.parse(started.body).run.id);
    expect((await brief()).freshness.unchanged).toBe(true);

    // Zweiter Lauf ohne neuen Inhalt: dieselben Lücken mit neuen IDs, das Briefing bleibt aktuell
    await findValue();
    const again = await openGaps();
    expect(again.map((gap) => gap.description)).toEqual(gaps.map((gap) => gap.description));
    expect(again.some((gap) => gaps.some((earlier) => earlier.id === gap.id))).toBe(false);
    expect((await brief()).freshness.unchanged).toBe(true);
    const repeat = await startBrief();
    expect(repeat.status).toBe(409);
    expect((repeat.body as { code: string }).code).toBe('briefing_aktuell');
  });

  it('die Prüfsumme zählt Wertpotenziale mit ihrem Inhalt statt der ID und Marktsignale gar nicht', () => {
    const service = app.app.get(MeetingBriefService);
    const chance = { id: randomUUID(), title: 'Indexklausel', low: 1_000_000, high: 2_500_000 };
    const inputs: BriefInputs = {
      meeting: {
        id: meetings.jbp,
        type: 'jbp',
        title: 'JBP',
        startsAt: `${isoDay(7)}T08:00:00.000Z`,
        durationMinutes: 120,
        participants: [{ name: 'Sara Ost', side: 'buyer' }],
      },
      supplier: 'Lieferant',
      team: [],
      spend: null,
      kpis: [],
      commitments: [],
      feedbackGaps: [],
      opportunities: [chance],
      dataGaps: [{ id: randomUUID(), description: 'Spend je Warengruppe fehlt' }],
      hints: [],
      topics: [],
      signals: [{ id: randomUUID(), title: 'Kupferpreis steigt' }],
      earlierQuestions: [],
      notes: 0,
      previousQuestions: [],
    };
    const before = service.checksum(inputs);
    // Wie ein neuer Lauf des Wertfinders mit demselben Ergebnis: neue IDs und ein weiteres Signal
    const rerun: BriefInputs = {
      ...inputs,
      opportunities: [{ ...chance, id: randomUUID() }],
      dataGaps: [{ id: randomUUID(), description: 'Spend je Warengruppe fehlt' }],
      signals: [...inputs.signals, { id: randomUUID(), title: 'Kupferpreis steigt' }],
    };
    expect(service.checksum(rerun)).toBe(before);
    // Ein anderer Wert ist eine neue Eingabe
    expect(
      service.checksum({ ...inputs, opportunities: [{ ...chance, high: 3_000_000 }] }),
    ).not.toBe(before);
  });
});
