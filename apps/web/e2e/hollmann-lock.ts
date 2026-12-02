// E2E-Tests gegen die echte API mit dem Demo-Mandanten Hollmann (feste IDs in der gemeinsamen
// Testdatenbank) laufen nacheinander: dieselbe Sitzungssperre wie in den API-Tests
// (apps/api/src/testing/hollmann.ts), vom Einspielen bis zum Aufräumen.

type Db = typeof import('../../../packages/db/src/index.js');

/** Wartet auf die Sperre; die zurückgegebene Funktion gibt sie frei. */
export async function lockHollmann(db: Db): Promise<() => Promise<void>> {
  const lock = db.createDatabase(db.databaseUrl());
  const client = await lock.pool.connect();
  await client.query('select pg_advisory_lock($1)', [db.hollmannLockKey]);
  return async () => {
    await client.query('select pg_advisory_unlock($1)', [db.hollmannLockKey]);
    client.release();
    await lock.pool.end();
  };
}

type Database = import('../../../packages/db/src/client.js').Database;

/**
 * Räumt Hollmann nach den Tests auf (K4-d.4). Späte Anfragen der Seite, etwa Heute, das Fokus-Themen
 * speichert, können dabei noch laufen. Dann bricht Postgres eine Seite mit einem Deadlock ab (40P01),
 * oder eine späte Zeile hält eine Organisation fest (23503); das Aufräumen wiederholt sich bis zu
 * dreimal. `before` läuft einmal vor dem Leeren, mit den Organisationen der Demo.
 */
export async function cleanUpHollmann(
  db: Db,
  adminDb: Database,
  before?: (orgs: string[]) => Promise<void>,
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const orgs = (
        await adminDb.execute<{ id: string }>(
          db.sql`select app_demo_orgs_von(${db.hollmann.org.id}::uuid) as id`,
        )
      ).rows.map((row) => row.id);
      if (attempt === 1) await before?.(orgs);
      await adminDb.execute(db.sql`select app_demo_leeren(${db.hollmann.org.id}::uuid)`);
      if (orgs.length > 0) {
        await adminDb.execute(db.sql`delete from organization where id in ${orgs}`);
      }
      return;
    } catch (error) {
      const failure = error as { code?: string; cause?: { code?: string } };
      const code = failure.cause?.code ?? failure.code;
      if (attempt >= 3 || (code !== '40P01' && code !== '23503')) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
  }
}
