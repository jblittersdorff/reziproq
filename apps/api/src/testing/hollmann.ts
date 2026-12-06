import {
  createDatabase,
  type Database,
  databaseUrl,
  hollmann,
  hollmannLockKey,
  seedHollmann,
  sql,
} from '@reziproq/db';

// Der Demo-Mandant Hollmann hat feste IDs (DM-01). Die API-Testdateien laufen parallel auf
// reziproq_test; spielten zwei zugleich Hollmann ein, leerte die eine, was die andere gerade liest.
// Deshalb hält jede Datei eine Sitzungssperre auf eigener Verbindung, vom Einspielen bis zum Aufräumen.

/** Schlüssel der Sperre, derselbe wie in den E2E-Tests mit Hollmann */
const lockKey = hollmannLockKey;

/**
 * Zeitgrenze für beforeAll: Wer wartet, wartet, bis die anderen Dateien fertig sind. Seit dem Stand
 * „nach Runde 2“ (K8-g, rund 5 Minuten unter der Sperre) stehen im vollen Lauf mehrere Dateien
 * dahinter an; 3 Minuten reichten nicht mehr (Z).
 */
export const hollmannTimeout = 1_200_000;

/**
 * K3-f.3b: Antworten des Codes statt der Aufzeichnungen der KI (Modus fake) für alle Organisationen
 * der Demo. Für Tests der Regeln eines Workers; das Drehbuch prüft die Aufzeichnungen (E-K3-38).
 */
export async function useCodeAnswers(db: Database) {
  await db.execute(
    sql`update organization set ai_mode = 'fake'
      where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`,
  );
}

/** Spielt Hollmann exklusiv ein; die zurückgegebene Funktion räumt auf und gibt die Sperre frei. */
export async function seedHollmannExclusive(db: Database): Promise<() => Promise<void>> {
  const lock = createDatabase(databaseUrl());
  const client = await lock.pool.connect();
  const unlock = async () => {
    await client.query('select pg_advisory_unlock($1)', [lockKey]);
    client.release();
    await lock.pool.end();
  };
  await client.query('select pg_advisory_lock($1)', [lockKey]);
  try {
    await seedHollmann(db, { nodeEnv: 'test' });
  } catch (error) {
    await unlock();
    throw error;
  }
  return async () => {
    try {
      const orgs = (
        await db.execute<{ id: string }>(
          sql`select app_demo_orgs_von(${hollmann.org.id}::uuid) as id`,
        )
      ).rows.map((row) => row.id);
      await db.execute(sql`select app_demo_leeren(${hollmann.org.id}::uuid)`);
      if (orgs.length > 0) await db.execute(sql`delete from organization where id in ${orgs}`);
    } finally {
      await unlock();
    }
  };
}
