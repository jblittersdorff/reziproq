import { randomUUID } from 'node:crypto';

// E2E-Tests gegen die echte API mit dem Demo-Mandanten Hollmann (feste IDs). Seit E-K0-38 bekommt
// jede Datei ihre eigene Datenbank, eine Kopie der migrierten Vorlage `reziproq_e2e_vorlage`: So
// laufen die Dateien parallel statt nacheinander. Unter der Sitzungssperre läuft nur, was nicht
// parallel gehen darf: Vorlage migrieren, Rolle setzen (zwei gleichzeitige ALTER ROLE scheitern),
// kopieren.

type Db = typeof import('../../../packages/db/src/index.js');

/**
 * Legt die eigene Datenbank der Datei an und stellt DATABASE_URL und API_DATABASE_URL auf sie (die
 * Test-API liest sie beim Start). Die zurückgegebene Funktion löscht die Kopie; erst nach
 * testApp.close() aufrufen. Der Name bleibt für Aufrufer gleich wie vor E-K0-38.
 */
export async function lockHollmann(db: Db): Promise<() => Promise<void>> {
  const adminUrl = new URL(db.databaseUrl());
  const apiUrl = new URL(db.apiDatabaseUrl());
  const at = (url: URL, name: string) => {
    const next = new URL(url);
    next.pathname = `/${name}`;
    return next.toString();
  };
  const name = `reziproq_e2e_${randomUUID().replaceAll('-', '')}`;
  const server = db.createDatabase(at(adminUrl, 'postgres'));
  const lock = db.createDatabase(adminUrl.toString());
  const client = await lock.pool.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [db.hollmannLockKey]);
    try {
      await db.ensureTestDatabase(at(adminUrl, 'reziproq_e2e_vorlage'));
      await db.ensureApiRole(adminUrl.toString(), apiUrl.toString());
      await server.pool.query(`create database ${name} template reziproq_e2e_vorlage`);
    } finally {
      await client.query('select pg_advisory_unlock($1)', [db.hollmannLockKey]);
    }
  } finally {
    client.release();
    await lock.pool.end();
  }
  process.env.DATABASE_URL = at(adminUrl, name);
  process.env.API_DATABASE_URL = at(apiUrl, name);
  return async () => {
    process.env.DATABASE_URL = adminUrl.toString();
    process.env.API_DATABASE_URL = apiUrl.toString();
    try {
      // pool.end() der API meldet „fertig“, bevor sich ihre Verbindungen bei Postgres abgemeldet
      // haben. Erst warten, bis keine mehr zählt: Mit FORCE gekappt meldeten sie einen Fehler ohne
      // Handler, und Playwright rechnete ihn dem Test zu, der gerade lief (E-K0-38).
      for (let waited = 0; waited < 15_000; waited += 100) {
        const open = await server.pool.query(
          'select count(*)::int as count from pg_stat_activity where datname = $1',
          [name],
        );
        if (open.rows[0]?.count === 0) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await server.pool.query(`drop database if exists ${name} with (force)`);
    } finally {
      await server.pool.end();
    }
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
