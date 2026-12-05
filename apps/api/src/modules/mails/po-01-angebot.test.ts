import { type Database, hollmannPeople, sql } from '@reziproq/db';
import { demoSignalResultSchema, mailCommitmentsViewSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// PO-01 Ablauf 7 (K7-b.1, T7-12): Regie „Mail Kupferangebot“ wie im Betrieb über die Eingangsadresse.
// Lea Brandt schlägt Basis November vor; vereinbart ist Oktober (Zusage aus dem JBP, sonst die
// Notiz in der Akte). Reziproq nennt die Abweichung mit Betrag und Rechenweg aus den Marktdaten
// (3,1 Mio. € × 12 % × 5 % ≈ 19 T€) und entwirft eine Antwort mit Verweis auf die Basis Oktober.

const rheintal = '4e0a0000-0000-7000-8000-000000000301';
const hollmannOrg = '4e0a0000-0000-7000-8000-000000000001';

describe('PO-01 Angebot prüfen', () => {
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
  const latestDraft = async () => {
    const [row] = (
      await db.execute<{ id: string }>(sql`
        select id from ai_draft where kind = 'commitment_from_mail' and relationship_id = ${rheintal}
        order by created_at desc, id desc limit 1`)
    ).rows;
    return mailCommitmentsViewSchema.parse(
      (await call(janLuka.id, 'GET', `/postfach/entwuerfe/${row?.id}`)).body,
    );
  };
  const play = async () =>
    demoSignalResultSchema.parse(
      (await call(janLuka.id, 'POST', '/demo/regie/signal', { key: 'mail_kupferangebot' })).body,
    );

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

  it('ohne Zusage: gegen die Notiz in der Akte, Basis November statt Oktober', async () => {
    expect((await play()).status).not.toBe('failed');
    const view = await latestDraft();
    expect(view.offer).toMatchObject({
      status: 'abweichung',
      material: 'Kupfer',
      offeredBase: '2026-11-01',
      agreedBase: '2026-10-01',
      agreedFrom: { kind: 'notiz' },
      source: 'Kupferindex (Demo-Daten)',
      changePercent: 5,
      costSharePercent: 12,
      volumeCents: 310_000_000,
      amountCents: 1_860_000,
    });
    expect(view.reply.text).toContain('Basis Oktober 2026');
    // Der Novemberwert der Kupferkurve ist endgültig 105 (E-K7-8)
    const [point] = (
      await db.execute<{ value: string }>(sql`
        select p.value::text as value from market_series_point p
        join market_source s on s.id = p.source_id
        where s.name = 'Kupferindex (Demo-Daten)' and p.period = '2026-11-01'`)
    ).rows;
    expect(Number(point?.value)).toBe(105);
  });

  it('T7-12: mit der Zusage aus dem JBP gegen die Zusage; Reziproq sendet nichts', async () => {
    // Wie nach dem Protokoll des JBP (Drehbuch K3): Zusage von Lea Brandt bis 19.12.
    await db.execute(sql`
      insert into commitment (relationship_id, owner_org_id, visibility, side, title, owner_name,
        due_on, status, created_by, created_by_name)
      values (${rheintal}, ${hollmannOrg}, 'shared', 'supplier',
        'Angebot Preisgleitklausel Kupfer, Basis 10/2026', 'Lea Brandt', '2026-12-19', 'open',
        ${janLuka.id}, 'Jan-Luka')`);
    await play();
    const view = await latestDraft();
    expect(view.offer).toMatchObject({
      status: 'abweichung',
      agreedFrom: { kind: 'zusage', title: 'Angebot Preisgleitklausel Kupfer, Basis 10/2026' },
      amountCents: 1_860_000,
    });
    expect(view.status).toBe('draft');
    expect(view.outcome).toBeNull();
  });
});
