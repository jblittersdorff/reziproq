import {
  type Database,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import {
  todayAllSchema,
  todayPageSchema,
  valuePotentialFolderSchema,
  whyViewSchema,
} from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// WK-01 (K4-d.4, E-K4-23, Vorlagen Main, K1-Mappe und K1-Warum) gegen Hollmann am Mo 23.11.:
// „Wertpotenzial fürs JBP: Prognose gegen Preis und Lieferzeit“ steht bei Jan-Luka (SRO Rheintal) in
// Heute, mit dem Satz aus Rechenweg und Termin (G-6). Mappe und Warum lesen das Potenzial: 63 T€ für
// uns, für Rheintal netto 7 bis 37 T€ aus 23 Eilabrufen zu 3.044 bis 4.348 €, JBP am 04.12. mit
// Beiträgen bis 27.11. „Als Thema übernehmen“ legt das Thema im Gemeinsamen Plan an; danach ist das
// Fokus-Thema weg. Rheintal sieht nichts davon.
describe('WK-01 Wertpotenzial fürs JBP (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  let potential = '';
  const janLuka = hollmannPeople.janLuka.id;
  const rheintal =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';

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
  const today = async () => todayPageSchema.parse((await call(janLuka, 'GET', '/heute')).body);
  const potentialTopic = async () =>
    todayAllSchema
      .parse((await call(janLuka, 'GET', '/heute/alles')).body)
      .forYou.find((entry) => entry.item?.kind === 'value_potential');
  const folder = async () =>
    valuePotentialFolderSchema.parse(
      (await call(janLuka, 'GET', `/wert/potenziale/${potential}`)).body,
    );

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const [row] = (
      await db.execute<{ id: string }>(sql`select id from value_opportunity
        where relationship_id = ${rheintal} and template_key = 'forecast_sharing'
          and status = 'new'`)
    ).rows;
    potential = row?.id ?? '';
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('Heute: Wertpotenzial fürs JBP mit dem Satz der Vorlage Main, heute fällig, Art Wert', async () => {
    const page = await today();
    // E-K4-23: Rangfolge nach der Punktzahl (E-K0-17): vorn der überfällige Anruf und die
    // Erwähnung von Nils Ott, dann „Wirkung freigeben“ und das Wertpotenzial (beide heute fällig,
    // gleiche Punktzahl, das ältere zuerst); die Vorlage Main zeigt das Wertpotenzial vorn
    expect([page.next, ...page.more].map((entry) => entry?.item?.kind)).toEqual([
      'call',
      'mention',
      'value_release',
    ]);
    expect(page.openFocus).toBe(8);
    const topic = await potentialTopic();
    expect(topic).toMatchObject({
      rank: 4,
      title: 'Wertpotenzial fürs JBP: Prognose gegen Preis und Lieferzeit',
      sentence:
        'Unsere Eilabrufe kosten Rheintal Elektronik geschätzt 70 bis 100 T€ im Jahr. Als Thema im JBP am 04.12. bringt das uns 63 T€ EBIT und Rheintal Elektronik netto 7 bis 37 T€.',
      kind: 'decision',
      art: 'wert',
      dueDate: '2026-11-23',
      href: `/mappe/potenzial/${potential}`,
      counterpart: 'Rheintal Elektronik',
    });
  });

  it('Mappe: Wert für beide, Rechenweg, Eilabrufe, JBP mit Frist, Lauf vom 23.11.', async () => {
    const data = await folder();
    expect(data).toMatchObject({
      relationshipId: rheintal,
      supplier: 'Rheintal Elektronik',
      materialGroup: 'Leiterplatten',
      statement: 'Prognose gegen Preis bringt beiden Seiten mehr als eine reine Preisrunde.',
      rushCost: { low: 7_001_200, high: 10_000_400 },
      rate: { source: 'Branchenwerte Eilfertigung Leiterplatten 2025', version: 1 },
      topic: null,
      canDecide: true,
      proposal: { title: 'Prognose gegen Preis und Lieferzeit' },
    });
    expect(data.potential).toMatchObject({
      status: 'new',
      buyer: { low: 6_300_000, high: 6_300_000 },
      supplier: { low: 701_200, high: 3_700_400 },
      confidence: 'medium',
    });
    expect(data.potential.steps.map((step) => [step.key, step.low])).toEqual([
      ['annual_volume_cents', '420000000'],
      ['price_concession', '0.015'],
      ['rush_orders', '23'],
      ['cost_per_rush_cents', '304400'],
    ]);
    expect(data.meeting?.startsAt.slice(0, 10)).toBe('2026-12-04');
    expect(data.meeting?.contributionsDue?.slice(0, 10)).toBe('2026-11-27');
    expect(data.run).toMatchObject({ trigger: 'schedule', steps: 14, costMicrocents: 21_000_000 });
    expect(data.run?.at).toBe('2026-11-23T05:10:00.000Z');
    // Rheintal sieht nur Titel und Text, ohne Zahl in Euro; mit der Bitte um eine Kostenspanne
    expect(data.proposal.description).toContain('Was kosten euch Eilabrufe heute?');
    expect(data.proposal.description).not.toMatch(/€|T€/);
  });

  it('Warum: zum Fokus-Thema und zum Potenzial die Herleitung des Potenzials', async () => {
    const topic = await potentialTopic();
    for (const id of [topic?.id, potential]) {
      expect(whyViewSchema.parse((await call(janLuka, 'GET', `/warum/${id}`)).body)).toEqual({
        kind: 'potential',
        potentialId: potential,
      });
    }
  });

  it('Rheintal sieht das Potenzial nicht', async () => {
    const kim = supplierPeople.kimKaiser.id;
    expect([403, 404]).toContain((await call(kim, 'GET', `/wert/potenziale/${potential}`)).status);
  });

  it('„Als Thema übernehmen“: Thema im Gemeinsamen Plan, Fokus-Thema weg, Mappe nennt das Thema', async () => {
    const { proposal } = await folder();
    const adopted = await call(
      janLuka,
      'POST',
      `/suppliers/${rheintal}/wertpotenziale/${potential}/uebernehmen`,
      proposal,
    );
    expect(adopted.status).toBeLessThan(300);
    const data = await folder();
    expect(data.potential.status).toBe('adopted');
    expect(data.topic?.title).toBe('Prognose gegen Preis und Lieferzeit');
    const page = await today();
    expect(page.openFocus).toBe(7);
    expect([page.next, ...page.more].map((entry) => entry?.item?.kind)).not.toContain(
      'value_potential',
    );
    // Das Thema ist geteilt: Rheintal sieht Titel und Text, keine Zahl
    const [topic] = (
      await db.execute<{ owner_org_id: string; description: string }>(sql`
        select owner_org_id, description from jbp_topic where id = ${data.topic?.id}`)
    ).rows;
    expect(topic?.description).toContain('Eilabrufe');
    expect(topic?.description).not.toMatch(/€/);
  });
});
