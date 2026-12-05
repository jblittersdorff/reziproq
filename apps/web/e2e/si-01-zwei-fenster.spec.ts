import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// SI-01 (K5-g.2) gegen die echte API mit Hollmann: Zwei Fenster nach Vorlage K5-Zwei-Fenster. Die
// Regie lässt Rheintal vorschlagen (Simulator als Kim Kaiser, Spanne geteilt). Links nimmt Jan-Luka
// in der Mappe mit Bedingung an; der Simulator bestätigt als Kim Kaiser, und die Bestätigung erscheint
// links ohne Neuladen in unter 2 Sekunden nach der Bestätigung (T5-23). Rechts steht nie Mandat,
// Zielkorridor oder Hollmanns Schätzung, links nie Rheintals Herleitung oder Untergrenze (T5-SI2).

test.use({ locale: 'de-DE', colorScheme: 'light' });
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };
type ApiEnv = { DEMO_SESSIONS: string; WEB_APP_URL: string };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: ApiEnv | undefined;
let envBefore: ApiEnv | undefined;
const hollmann = '4e0a0000-0000-7000-8000-000000000301';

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
  // Das Mandat Rheintal gilt (wie nach Drehbuch K2): verbindlich höchstens 3 Monate
  await testApp.adminDb.execute(db.sql`
    update mandate set status = 'confirmed', confirmed_at = now(),
      confirmed_by = 'hollmann-jan-luka', confirmed_by_name = 'Jan-Luka'
    where relationship_id = ${hollmann} and status = 'draft'`);
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  if (apiEnv && envBefore) Object.assign(apiEnv, envBefore);
  if (!testApp) return;
  try {
    await cleanUpHollmann(await import('../../../packages/db/src/index.js'), testApp.adminDb);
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
    await page.screenshot({ path: `${process.env.UX_SHOTS}/si-01-${name}.png`, fullPage: true });
  }
};

test('Zwei Fenster: Jan-Luka nimmt links an, der Simulator bestätigt rechts, links erscheint es live', async ({
  context,
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

  // Schritt 2: Regie „Rheintal schlägt Deal vor“ (Simulator als Kim Kaiser)
  await page.keyboard.press('Alt+KeyD');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
  await page.getByRole('button', { name: 'Rheintal schlägt Deal vor' }).click();
  await expect(page.getByText(/^Rheintal hat „Prognose gegen Preis“ vorgeschlagen/)).toBeVisible();

  let confirmedAt = 0;
  page.on('response', async (response) => {
    if (!response.url().includes('/api/demo/regie/simulator')) return;
    const body = (await response.json().catch(() => null)) as { action?: string } | null;
    if (body?.action === 'bestaetigung') confirmedAt = Date.now();
  });
  await page.goto('/demo/zwei-fenster');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
  await expect(page.getByText(/^Drehbuch „Deal Rheintal“ · Schritt 4 von 6/)).toBeVisible();
  const left = page.frameLocator('iframe[name="reziproq-links"]');
  const right = page.frameLocator('iframe[name="reziproq-rechts"]');
  await expect(left.getByRole('heading', { level: 1, name: 'Heute' })).toBeVisible();
  await expect(right.getByRole('heading', { level: 1, name: 'Heute' })).toBeVisible();
  await shot(page, 'zwei-fenster-start');

  // T5-SI2: rechts nichts vom Mandat, links nichts von Rheintals Herleitung
  const rightText = async () => (await right.locator('body').textContent()) ?? '';
  const leftText = async () => (await left.locator('body').textContent()) ?? '';
  expect(await rightText()).not.toMatch(/Mandat|Zielkorridor/);
  expect(await leftText()).not.toMatch(/Untergrenze|Herleitung/);

  // Links: Mappe „Deal entscheiden“ und Annahme mit Bedingung
  const leftMain = left.locator('#inhalt');
  await leftMain
    .getByText(/Deal Rheintal Elektronik.* entscheiden/)
    .first()
    .click();
  await expect(leftMain.getByRole('heading', { level: 1 })).toHaveText(
    /Deal Rheintal Elektronik.* entscheiden/,
  );
  await leftMain.getByRole('button', { name: 'Mit Bedingung annehmen' }).click();
  // „beantwortet“ steht nur kurz da, wenn der Simulator sofort bestätigt; dann gleich „gilt“
  await expect(leftMain.getByText(/beantwortet|gilt/).first()).toBeVisible();

  // Der Simulator bestätigt als Kim Kaiser; links erscheint „gilt“ ohne Neuladen (T5-23)
  await expect(left.locator('#inhalt').getByText('gilt').first()).toBeVisible({ timeout: 6000 });
  const shownAt = Date.now();
  // T5-23: zwischen der Bestätigung durch den Simulator und der Anzeige links unter 2 Sekunden. Die
  // Antwort der Regie-Leiste kann nach der Anzeige ankommen (unter Last); dann ist der Abstand negativ
  await expect.poll(() => confirmedAt, { timeout: 10_000 }).toBeGreaterThan(0);
  expect(shownAt - confirmedAt).toBeLessThan(2000);
  await expect(page.getByText(/^Drehbuch „Deal Rheintal“ · Schritt 6 von 6/)).toBeVisible({
    timeout: 6000,
  });
  expect(await rightText()).not.toMatch(/Mandat|Zielkorridor/);
  await shot(page, 'zwei-fenster-bestaetigt');
});
