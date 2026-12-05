import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// DM-01 Drehbuch K5 „Deal Rheintal“ (SI-01, K5-g.4) gegen die echte API mit Hollmann, zweimal
// hintereinander (T5-22). Jeder Durchlauf lädt über die Regie den Stand vor Schritt 5 (Mandat
// Rheintal gilt, Do 10.12., 08:40 hat Rheintal vorgeschlagen und die Spanne geteilt): beim ersten Mal
// entsteht er aus den Schritten, beim zweiten kommt er als Schnappschuss in unter 10 Sekunden zurück
// (T5-SI3). Dann zwei Fenster: Jan-Luka nimmt links in der Mappe mit Bedingung an, der Simulator
// bestätigt als Kim Kaiser, die Prüfpunkte stehen auf 6 von 6. Beide Durchläufe enden gleich.

test.use({ locale: 'de-DE', colorScheme: 'light' });
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };
type ApiEnv = { DEMO_SESSIONS: string; WEB_APP_URL: string };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: ApiEnv | undefined;
let envBefore: ApiEnv | undefined;
const rheintal = '4e0a0000-0000-7000-8000-000000000301';
/** Den Stand aus den Schritten zu erzeugen, rückt die Uhr mit allen Läufen um 17 Tage vor */
const buildTimeout = 600_000;
/**
 * E-K5-31: `pnpm demo:aufzeichnen` spielt das Drehbuch mit dem Modell und hält die Personen je
 * Zusage fest. Nur Schritt 5 läuft im Modus Aufzeichnen, damit der Aufbau des Stands kein Modell
 * aufruft; Durchlauf 2 spielt die Aufzeichnung ab und muss gleich enden.
 */
const recording = process.env.REZIPROQ_AUFZEICHNEN === '1';
const k5Features = ['deal_followups'];

test.beforeAll(async () => {
  test.setTimeout(600_000);
  process.env.NODE_ENV = 'test';
  process.env.ZITADEL_ISSUER = 'https://zitadel.test';
  process.env.ZITADEL_PROJECT_ID = 'test-project';
  const db = await import('../../../packages/db/src/index.js');
  process.env.DATABASE_URL = db.testDatabaseUrl(db.databaseUrl());
  process.env.API_DATABASE_URL = db.testDatabaseUrl(db.apiDatabaseUrl());
  await db.ensureTestDatabase(db.databaseUrl());
  unlock = await lockHollmann(db);
  const { startTestApp } = (await import(
    new URL('../../api/dist/testing/test-app.js', import.meta.url).href
  )) as { startTestApp: () => Promise<BrowserTestApp> };
  apiEnv = (
    (await import(new URL('../../api/dist/config/env.js', import.meta.url).href)) as {
      env: ApiEnv;
    }
  ).env;
  envBefore = { DEMO_SESSIONS: apiEnv.DEMO_SESSIONS, WEB_APP_URL: apiEnv.WEB_APP_URL };
  apiEnv.DEMO_SESSIONS = 'true';
  apiEnv.WEB_APP_URL = 'http://localhost:5174';
  testApp = await startTestApp();
  await db.seedHollmann(testApp.adminDb, { nodeEnv: 'test' });
  // Der Stand soll in diesem Lauf aus den Schritten entstehen
  await testApp.adminDb.execute(db.sql`delete from demo_snapshot where key = 'k5_vor5'`);
  if (recording) {
    await testApp.adminDb.execute(
      db.sql`delete from model_call_recording where feature in ${k5Features}`,
    );
  }
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  if (apiEnv && envBefore) Object.assign(apiEnv, envBefore);
  if (!testApp) return;
  try {
    const adminDb = testApp.adminDb;
    await cleanUpHollmann(
      await import('../../../packages/db/src/index.js'),
      adminDb,
      async (orgs) => {
        if (recording && orgs.length > 0) await writeRecordings(adminDb, orgs);
      },
    );
  } finally {
    await testApp.close();
    await unlock?.();
  }
});

async function useRealApi(context: BrowserContext, page: Page) {
  await fakeZitadel(page);
  await context.route('**/api/**', async (route) => {
    if (!testApp) throw new Error('Die API für den Test läuft nicht.');
    const url = new URL(route.request().url());
    const postData = route.request().postDataBuffer();
    try {
      const response = await route.fetch({
        timeout: buildTimeout,
        url: `${testApp.baseUrl}${url.pathname}${url.search}`,
        ...(postData ? { postData } : {}),
        headers: await route.request().allHeaders(),
      });
      await route.fulfill({ response });
    } catch {
      await route.abort().catch(() => undefined);
    }
  });
}

const shot = async (page: Page, name: string) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/drehbuch-k5-${name}.png`,
      fullPage: true,
    });
  }
};

async function signInAs(page: Page, person: string) {
  await page.goto(`/demo/als/${person}`);
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

/** Regie „Stand laden: vor Schritt 5“; gibt die Dauer in Sekunden zurück */
async function loadStand(page: Page, built: boolean): Promise<number> {
  // Direkt in die Regie: auf der Seite „Zwei Fenster“ öffnet ⌥D sie nicht
  await page.goto('/demo');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
  await page.getByRole('button', { name: 'Stand laden: vor Schritt 5 (Deal Rheintal)' }).click();
  const started = Date.now();
  await page.getByRole('button', { name: 'Ja, laden' }).click();
  await expect(
    page.getByText(
      built
        ? 'Stand vor Schritt 5 aus den Schritten erzeugt und geladen, Uhr auf Do 10.12., 08:40.'
        : 'Stand vor Schritt 5 geladen, Uhr auf Do 10.12., 08:40.',
    ),
  ).toBeVisible({ timeout: built ? buildTimeout : 60_000 });
  const seconds = (Date.now() - started) / 1000;
  await signInAs(page, 'hollmann-jan-luka');
  return seconds;
}

/** Was am Ende in der Mitte steht: Status des Deals und die Zusagen daraus (ohne IDs) */
async function outcome() {
  const db = await import('../../../packages/db/src/index.js');
  const rows = (
    (await testApp?.adminDb.execute<{
      side: string;
      title: string;
      owner_name: string;
      due_on: string | null;
    }>(db.sql`
      select c.side, c.title, c.owner_name, c.due_on::text as due_on
      from commitment c join deal d on d.id = c.source_ref
      where c.source_type = 'deal' and d.relationship_id = ${rheintal}
        and d.title = 'Prognose gegen Preis'
      order by c.side, c.title`)) ?? { rows: [] }
  ).rows;
  return rows;
}

test('Drehbuch K5 „Deal Rheintal“ zweimal hintereinander gleich, Notfall-Stand in unter 10 Sekunden', async ({
  context,
  page,
}) => {
  test.setTimeout(1_200_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-jan-luka');
  const results: Awaited<ReturnType<typeof outcome>>[] = [];
  for (const round of [1, 2]) {
    await test.step(`Durchlauf ${round}`, async () => {
      const seconds = await loadStand(page, round === 1);
      // T5-SI3: aus dem Schnappschuss in unter 10 Sekunden spielbar
      if (round === 2) expect(seconds).toBeLessThan(10);

      if (recording && round === 1) await setMode('record');
      await page.goto('/demo/zwei-fenster');
      await expect(page.getByText(/^Drehbuch „Deal Rheintal“ · Schritt 4 von 6/)).toBeVisible();
      const left = page.frameLocator('iframe[name="reziproq-links"]');
      const right = page.frameLocator('iframe[name="reziproq-rechts"]');
      await expect(left.getByRole('heading', { level: 1, name: 'Heute' })).toBeVisible();
      await expect(right.getByRole('heading', { level: 1, name: 'Heute' })).toBeVisible();
      const leftMain = left.locator('#inhalt');
      await leftMain
        .getByText(/Deal Rheintal Elektronik.* entscheiden/)
        .first()
        .click();
      await expect(leftMain.getByRole('heading', { level: 1 })).toHaveText(
        /Deal Rheintal Elektronik.* entscheiden/,
      );
      await leftMain.getByRole('button', { name: 'Mit Bedingung annehmen' }).click();
      // Der Simulator bestätigt als Kim Kaiser; links „gilt“, die Prüfpunkte auf 6 von 6
      await expect(leftMain.getByText('gilt').first()).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText(/^Drehbuch „Deal Rheintal“ · Schritt 6 von 6/)).toBeVisible({
        timeout: 10_000,
      });
      if (recording && round === 1) await setMode('replay');
      await shot(page, `durchlauf-${round}`);
      // Die Zusagen legt der Lauf „Folgen aus Deals“ im Hintergrund an; unter Last dauert das
      await expect.poll(async () => (await outcome()).length, { timeout: 60_000 }).toBe(4);
      results.push(await outcome());
    });
  }
  // T5-22: zweimal hintereinander gleich
  expect(results[1]).toEqual(results[0]);
});

/** Modus der Modellantworten für alle Organisationen der Demo */
async function setMode(mode: 'record' | 'replay') {
  const db = await import('../../../packages/db/src/index.js');
  await testApp?.adminDb.execute(db.sql`
    update organization set ai_mode = ${mode}
    where id in (select app_demo_orgs_von(${db.hollmann.org.id}::uuid))`);
}

/** E-K5-31: die Antworten dieses Laufs nach packages/db/src/hollmann-aufzeichnungen-k5.ts */
async function writeRecordings(adminDb: Database, orgs: string[]) {
  const { recordingsSource, sql } = await import('../../../packages/db/src/index.js');
  const rows = (
    await adminDb.execute<{
      org_id: string;
      feature: string;
      input_hash: string;
      response: unknown;
      model_id: string;
    }>(sql`select org_id, feature, input_hash, response, model_id from model_call_recording
      where org_id in ${orgs} and feature in ${k5Features}`)
  ).rows;
  const file = fileURLToPath(
    new URL('../../../packages/db/src/hollmann-aufzeichnungen-k5.ts', import.meta.url),
  );
  writeFileSync(
    file,
    recordingsSource(
      'k5Recordings',
      rows.map((row) => ({
        orgId: row.org_id,
        feature: row.feature,
        inputHash: row.input_hash,
        response: row.response,
        modelId: row.model_id,
      })),
      { chapter: 'Drehbuch K5', recordedOn: new Date().toISOString().slice(0, 10) },
    ),
  );
  execFileSync('npx', ['biome', 'format', '--write', file], { stdio: 'inherit' });
}
