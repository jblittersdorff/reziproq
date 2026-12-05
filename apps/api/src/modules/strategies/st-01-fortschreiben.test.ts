import { type Database, hollmannPeople } from '@reziproq/db';
import { strategyReadinessSchema, strategyViewSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// ST-01 (K6-b.1, E-K6-11, E-K6-12): Fragen an das Team beantworten (die angefragte Person, Lead oder
// Commodity Manager; „Weiß ich nicht“ gilt) und „Entwurf fortschreiben“ aus der geltenden Version.

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const guss = '4e0a0000-0000-7000-8000-000000000102';
const logistik = '4e0a0000-0000-7000-8000-000000000107';

describe('ST-01 Fragen beantworten und Entwurf fortschreiben', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const { janLuka, jonasFeld, paulHahn, maxKlein } = hollmannPeople;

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
  }, hollmannTimeout);

  afterAll(async () => {
    try {
      await release?.();
    } finally {
      await app.close();
    }
  });

  it('die angefragte Person antwortet, „Weiß ich nicht“ gilt; andere nicht', async () => {
    const view = strategyViewSchema.parse(
      (await call(janLuka.id, 'GET', `/warengruppen/${leiterplatten}/strategie/teile`)).body,
    );
    const toJonas = view.questions.find((question) => question.to.name === 'Jonas Feld');
    const toSara = view.questions.find((question) => question.to.name === 'Sara Ost');
    expect(toJonas?.canAnswer).toBe(false);
    // Jan-Luka ist weder gefragt noch Lead: keine Antwort
    expect(
      (
        await call(
          janLuka.id,
          'POST',
          `/warengruppen/${leiterplatten}/strategie/fragen/${toSara?.id}/antworten`,
          { answer: 'Ab Q3' },
        )
      ).status,
    ).toBe(403);
    const answered = await call(
      jonasFeld.id,
      'POST',
      `/warengruppen/${leiterplatten}/strategie/fragen/${toJonas?.id}/antworten`,
      { answer: 'Etwa 1,2 Mio. Platinen, zweite SMT-Linie ab Q1 2028' },
    );
    expect(answered.status).toBe(200);
    const after = strategyViewSchema.parse(answered.body);
    expect(after.questions.find((question) => question.id === toJonas?.id)).toMatchObject({
      answer: 'Etwa 1,2 Mio. Platinen, zweite SMT-Linie ab Q1 2028',
      unknown: false,
      answeredBy: 'Jonas Feld',
      canAnswer: false,
    });
    // Als Commodity Manager darf Jonas auch die Frage an Sara beantworten, hier mit „Weiß ich nicht“
    const unknown = strategyViewSchema.parse(
      (
        await call(
          jonasFeld.id,
          'POST',
          `/warengruppen/${leiterplatten}/strategie/fragen/${toSara?.id}/antworten`,
          { unknown: true },
        )
      ).body,
    );
    expect(unknown.questions.find((question) => question.id === toSara?.id)).toMatchObject({
      answer: null,
      unknown: true,
    });
    expect(
      (
        await call(
          jonasFeld.id,
          'POST',
          `/warengruppen/${leiterplatten}/strategie/fragen/${toSara?.id}/antworten`,
          { answer: 'doch' },
        )
      ).status,
    ).toBe(409);
  });

  it('Entwurf fortschreiben: neue Version aus der geltenden, nur Lead oder CM, nur einmal', async () => {
    const before = strategyViewSchema.parse(
      (await call(paulHahn.id, 'GET', `/warengruppen/${guss}/strategie/teile`)).body,
    );
    expect(before.version).toMatchObject({ version: 1, status: 'freigegeben' });
    expect(before.can.continue).toBe(true);
    expect(
      (await call(janLuka.id, 'POST', `/warengruppen/${guss}/strategie/fortschreiben`)).status,
    ).toBe(403);
    const created = await call(
      paulHahn.id,
      'POST',
      `/warengruppen/${guss}/strategie/fortschreiben`,
    );
    expect(created.status).toBe(200);
    const draft = strategyViewSchema.parse(created.body);
    expect(draft.version).toMatchObject({
      version: 2,
      status: 'entwurf',
      previous: { version: 1 },
    });
    expect(draft.parts.map((part) => part.state)).toEqual([
      'jetzt',
      'entwurf',
      'entwurf',
      'entwurf',
    ]);
    const items = (data: typeof draft) => data.parts.flatMap((part) => part.items);
    expect(items(draft).map((item) => item.body.title)).toEqual(
      items(before).map((item) => item.body.title),
    );
    expect(items(draft).every((item) => item.state === 'gewaehlt')).toBe(true);
    expect(
      (await call(paulHahn.id, 'POST', `/warengruppen/${guss}/strategie/fortschreiben`)).status,
    ).toBe(409);
    // Leiterplatten hat schon einen Entwurf
    expect(
      (await call(jonasFeld.id, 'POST', `/warengruppen/${leiterplatten}/strategie/fortschreiben`))
        .status,
    ).toBe(409);
  });

  it('Strategie entwerfen lassen: Bereitschaft nennt, was fehlt; der Entwurf kommt aus den Daten (T6-22, E-K6-10)', async () => {
    const readiness = strategyReadinessSchema.parse(
      (await call(maxKlein.id, 'GET', `/warengruppen/${logistik}/strategie/bereitschaft`)).body,
    );
    expect(readiness).toMatchObject({ year: 2027, canStart: true, blocked: null });
    expect(readiness.items.map((item) => [item.key, item.present])).toEqual([
      ['spend', true],
      ['rating', expect.any(Boolean)],
      ['parent', false],
      ['costs', false],
      ['roadmap', false],
    ]);
    const asJanLuka = strategyReadinessSchema.parse(
      (await call(janLuka.id, 'GET', `/warengruppen/${logistik}/strategie/bereitschaft`)).body,
    );
    expect(asJanLuka).toMatchObject({ canStart: false, blocked: 'keine_berechtigung' });
    expect(
      (await call(janLuka.id, 'POST', `/warengruppen/${logistik}/strategie/entwerfen`)).status,
    ).toBe(403);

    const created = await call(
      maxKlein.id,
      'POST',
      `/warengruppen/${logistik}/strategie/entwerfen`,
    );
    expect(created.status).toBe(200);
    const draft = strategyViewSchema.parse(created.body);
    expect(draft.version).toMatchObject({ version: 1, status: 'entwurf', previous: null });
    const items = draft.parts.flatMap((part) => part.items);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.origin === 'reziproq' && item.state === 'vorschlag')).toBe(
      true,
    );
    expect(items.every((item) => item.sources.length > 0)).toBe(true);
    expect(draft.questions.length).toBeGreaterThanOrEqual(3);
    expect(draft.questions.every((question) => question.to.name === 'Max Klein')).toBe(true);
    expect(
      (await call(maxKlein.id, 'POST', `/warengruppen/${logistik}/strategie/entwerfen`)).status,
    ).toBe(409);
    const leiterplattenReady = strategyReadinessSchema.parse(
      (await call(jonasFeld.id, 'GET', `/warengruppen/${leiterplatten}/strategie/bereitschaft`))
        .body,
    );
    expect(leiterplattenReady.blocked).toBe('entwurf_offen');
  });
});
