import {
  type Database,
  hollmann,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import { searchResultsSchema } from '@reziproq/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// LP-01 Sicherheit (K5-a.2, T5-14, T5-15) gegen Hollmann: Rheintal Elektronik hat zwei Kunden in
// Reziproq, Hollmann Antriebe und Halder Maschinenbau. Kim Kaiser (Rheintal) sucht je Akte: In der
// Akte Halder erscheint nichts aus der Akte Hollmann, in der Akte Hollmann nur Geteiltes, nie eine
// interne Initiative von Hollmann („Zielpreis Hollmann“, Kurzfall „Privat bleibt privat“, DM-01).
// Ohne Kunde gibt es keine Treffer. Die Grenze setzt die Datenbank: Die Sitzung trägt den Kunden
// (customerOrganizationId), die Zeilenrechte zeigen nur seine Beziehung.
describe('LP-01 Getrennte Akten beim Lieferanten (Hollmann, Halder)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const kim = supplierPeople.kimKaiser.id;
  const hollmannAkte =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';
  let halderAkte = '';

  const search = async (q: string, kunde?: string) => {
    const query = new URLSearchParams({ q, ...(kunde ? { kunde } : {}) });
    const response = await fetch(`${app.baseUrl}/api/suche?${query}`, {
      headers: { authorization: `Bearer ${await app.signToken({ subject: kim })}` },
    });
    expect(response.status).toBe(200);
    const results = searchResultsSchema.parse(await response.json());
    return [...results.initiatives, ...results.actions].map((hit) => hit.title);
  };

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
    const [halder] = (
      await db.execute<{ id: string }>(sql`select r.id from relationship r
        where r.buyer_org_id = ${hollmann.halder.id}
          and r.supplier_org_id = (select supplier_org_id from relationship where id = ${hollmannAkte})`)
    ).rows;
    halderAkte = halder?.id ?? '';
    // Eine Initiative nur für Hollmann (intern, E-K4-34) mit dem Wort aus dem Drehbuch
    const [plan] = (
      await db.execute<{
        id: string;
      }>(sql`select id from jbp where relationship_id = ${hollmannAkte}
        order by version desc limit 1`)
    ).rows;
    await db.execute(sql`insert into initiative (relationship_id, owner_org_id, visibility, jbp_id,
        title, goal, benefit_buyer, benefit_supplier, owner_buyer_name, owner_supplier_name,
        starts_on, ends_on, created_by, created_by_name)
      values (${hollmannAkte}, ${hollmann.org.id}, 'internal', ${plan?.id}, 'Zielpreis Hollmann',
        'Zielpreis Leiterplatten intern', 'Preis', 'Planung', 'Jan-Luka', '–', '2026-11-23',
        '2027-12-31', 'test', 'Test')`);
  }, hollmannTimeout);

  afterAll(async () => {
    await db.execute(sql`delete from initiative where title = 'Zielpreis Hollmann'`);
    await release?.();
    await app.close();
  });

  it('Rheintal hat zwei Akten: Hollmann und Halder', () => {
    expect(hollmannAkte).not.toBe('');
    expect(halderAkte).not.toBe('');
    expect(halderAkte).not.toBe(hollmannAkte);
  });

  it('T5-15: in der Akte Halder nichts aus der Akte Hollmann, in der Akte Hollmann das Geteilte', async () => {
    expect(await search('Leiterplatten', hollmannAkte)).toContain('Preis Leiterplatten');
    expect(await search('Leiterplatten', halderAkte)).toEqual([]);
  });

  it('T5-14: eine interne Initiative von Hollmann findet Rheintal in keiner Akte', async () => {
    expect(await search('Zielpreis', hollmannAkte)).toEqual([]);
    expect(await search('Zielpreis', halderAkte)).toEqual([]);
    // Zur Probe: Hollmann selbst findet sie
    const response = await fetch(`${app.baseUrl}/api/suche?q=Zielpreis`, {
      headers: {
        authorization: `Bearer ${await app.signToken({ subject: hollmannPeople.janLuka.id })}`,
      },
    });
    const own = searchResultsSchema.parse(await response.json());
    expect(own.initiatives.map((hit) => hit.title)).toContain('Zielpreis Hollmann');
  });

  it('ohne Kunde keine Treffer; ein fremder Kunde ist unbekannt', async () => {
    expect(await search('Leiterplatten')).toEqual([]);
    const query = new URLSearchParams({
      q: 'Leiterplatten',
      kunde: '4e0a0000-0000-7000-8000-000000000999',
    });
    const response = await fetch(`${app.baseUrl}/api/suche?${query}`, {
      headers: { authorization: `Bearer ${await app.signToken({ subject: kim })}` },
    });
    expect(response.status).toBe(404);
  });
});
