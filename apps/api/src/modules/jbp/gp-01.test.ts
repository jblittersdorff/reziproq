import {
  type Database,
  hollmannPeople,
  hollmannSuppliers,
  sql,
  supplierPeople,
} from '@reziproq/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hollmannTimeout, seedHollmannExclusive } from '../../testing/hollmann.js';
import { startTestApp } from '../../testing/test-app.js';

// GP-01 (K4-e.1, E-K4-28, Vorlage P-Freigabe) gegen Hollmann: Der Gemeinsame Plan Rheintal 2026 gilt
// als Version 2, intern freigegeben von Mara Weiß (Sponsorin) am 09.01.2026 und von Rheintal (Kim
// Kaiser) am 12.01.2026; Version 1 (2025) und Version 2 sind eingefroren, Version 2 mit dem Inhalt.
describe('GP-01 Gemeinsamer Plan Rheintal im Seed (Hollmann)', () => {
  let app: Awaited<ReturnType<typeof startTestApp>>;
  let db: Database;
  let release: (() => Promise<void>) | undefined;
  const rheintal =
    hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId ?? '';

  beforeAll(async () => {
    app = await startTestApp();
    db = app.adminDb;
    release = await seedHollmannExclusive(db);
  }, hollmannTimeout);

  afterAll(async () => {
    await release?.();
    await app.close();
  });

  it('Version 2 gilt für 2026, beide Seiten haben freigegeben, Versionen 1 und 2 eingefroren', async () => {
    const [plan] = (
      await db.execute<{ version: number; year: number; status: string }>(sql`
        select version, year, status from jbp where relationship_id = ${rheintal}
        order by version desc limit 1`)
    ).rows;
    expect(plan).toEqual({ version: 2, year: 2026, status: 'approved' });
    const approvals = (
      await db.execute<{ version: number; side: string; user_name: string; day: string }>(sql`
        select a.version, a.side, a.user_name,
          to_char(a.decided_at at time zone 'Europe/Berlin', 'YYYY-MM-DD') as day
        from jbp_approval a join jbp p on p.id = a.jbp_id
        where p.relationship_id = ${rheintal} order by a.version, a.decided_at`)
    ).rows;
    expect(approvals).toEqual([
      { version: 1, side: 'buyer', user_name: hollmannPeople.maraWeiss.name, day: '2025-01-14' },
      { version: 1, side: 'supplier', user_name: supplierPeople.kimKaiser.name, day: '2025-01-17' },
      { version: 2, side: 'buyer', user_name: hollmannPeople.maraWeiss.name, day: '2026-01-09' },
      { version: 2, side: 'supplier', user_name: supplierPeople.kimKaiser.name, day: '2026-01-12' },
    ]);
    const versions = (
      await db.execute<{ version: number; year: number; initiatives: number }>(sql`
        select v.version, v.year, jsonb_array_length(v.content -> 'initiatives') as initiatives
        from jbp_version v where v.relationship_id = ${rheintal} order by v.version`)
    ).rows;
    expect(versions.map((row) => [row.version, row.year])).toEqual([
      [1, 2025],
      [2, 2026],
    ]);
    // Version 2 trägt die Initiativen 2026 (Preis Leiterplatten, Logistik bündeln, Fehlerkosten …)
    expect(versions[1]?.initiatives).toBeGreaterThanOrEqual(3);
  });
});
