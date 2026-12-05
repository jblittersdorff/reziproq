import { type Database, hollmann, hollmannPeople, sql, supplierPeople } from '@reziproq/db';
import { calendarChannelViewSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// KA-01 Kalender (K7-c, T7-09): Der Abschnitt „Briefing von Reziproq“ im Termin gibt es nur für die
// eigene Organisation; der Lieferant erreicht ihn nicht, und seine Sicht auf den Termin enthält weder
// Briefing noch Ziele. Der Aufruf läuft über den Kanal Kalender (Prüfung, Aktion, Verknüpfung).

const rheintal = '4e0a0000-0000-7000-8000-000000000301';
const jbp = hollmann.jbpMeeting.id;

describe('KA-01 Kalender', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const { janLuka } = hollmannPeople;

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
    // Drehbuch K7 Schritt 3: Do 03.12.; unterwegs bereitet Reziproq das Briefing zum JBP vor
    const jumped = await call(janLuka.id, 'POST', '/demo/regie/zeit', {
      aktion: 'datum',
      datum: '2026-12-03',
    });
    expect(jumped.status).toBe(200);
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('T7-09: Briefing im Termin nur für Hollmann, über den Kanal Kalender', async () => {
    const view = calendarChannelViewSchema.parse(
      (await call(janLuka.id, 'GET', `/kanaele/kalender/${jbp}`)).body,
    );
    expect(view.meeting).toMatchObject({
      id: jbp,
      relationship: { id: rheintal, name: 'Rheintal Elektronik' },
    });
    expect(view.briefing?.goals.length).toBeGreaterThan(0);
    const goals = view.briefing?.goals.map((goal) => goal.title) ?? [];
    const [counts] = (
      await db.execute<{ actions: number; links: number }>(sql`
        select (select count(*)::int from channel_action
            where tool = 'calendar.attach_briefing' and object_id = ${jbp}) as actions,
          (select count(*)::int from channel_link
            where channel = 'kalender' and object_id = ${jbp}) as links`)
    ).rows;
    expect(counts).toEqual({ actions: 1, links: 1 });

    // Der Lieferant erreicht den Abschnitt nicht; seine Sicht auf den Termin nennt keine Ziele
    const kim = supplierPeople.kimKaiser.id;
    expect((await call(kim, 'GET', `/kanaele/kalender/${jbp}`)).status).toBe(404);
    const theirs = await call(kim, 'GET', `/kunden/${rheintal}/termine/${jbp}`);
    expect(theirs.status).toBe(200);
    const text = JSON.stringify(theirs.body);
    for (const goal of goals) expect(text).not.toContain(goal);
    expect(text).not.toMatch(/Briefing von Reziproq/);
  });
});
