import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// RV-01 (K8-f, Vorlage K8-Review) gegen die echte API mit Hollmann: Regie „Stand laden: nach
// Freigabe“, Station Mi 03.03.2027 (10 Arbeitstage vor dem Review am 17.03.); der Morgenlauf hat die
// Vorlage entworfen. Sara Ost öffnet „Review Leiterplatten Q1 vorbereiten“ aus Heute: eine
// Entscheidung (Saar Circuits 45 ppm im Februar), Pipeline nur EBIT; sie prüft und sendet mit Token.

test.use({ locale: 'de-DE', colorScheme: 'light' });
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: { DEMO_SESSIONS: string } | undefined;
let demoSessionsBefore = 'false';
const slow = 600_000;

test.beforeAll(async () => {
  test.setTimeout(slow);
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
      env: { DEMO_SESSIONS: string };
    }
  ).env;
  demoSessionsBefore = apiEnv.DEMO_SESSIONS;
  apiEnv.DEMO_SESSIONS = 'true';
  testApp = await startTestApp();
  await db.seedHollmann(testApp.adminDb, { nodeEnv: 'test' });
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  if (apiEnv) apiEnv.DEMO_SESSIONS = demoSessionsBefore;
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
        timeout: slow,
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

async function signInAs(page: Page, person: string) {
  await page.goto(`/demo/als/${person}`);
  await expect(page).not.toHaveURL(/\/demo\/als\//);
}

const sideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = async (page: Page, name: string) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/rv-01-${name}.png`,
      fullPage: true,
    });
  }
};

test('Review (1440, 390): Vorlage aus Heute, eine Entscheidung, prüfen und senden', async ({
  context,
  page,
}) => {
  test.setTimeout(1_800_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto('/demo');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
  await page.getByRole('button', { name: 'Stand laden: nach Freigabe (Strategie wirkt)' }).click();
  await page.getByRole('button', { name: 'Ja, laden' }).click();
  await expect(page.getByText(/Stand nach der Freigabe .*geladen/)).toBeVisible({ timeout: slow });
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto('/demo');
  await page.getByLabel('Station').selectOption('2027-03-03');
  await page.getByRole('button', { name: 'Auf Datum springen' }).click();
  await expect(page.getByText(/Mi 03\.03\., 07:30/).first()).toBeVisible({ timeout: 1_500_000 });

  await page.goto('/heute?ansicht=alles');
  await page
    .locator('#inhalt')
    .getByRole('link', { name: /Review Leiterplatten Q1 vorbereiten/ })
    .first()
    .click({ timeout: 60_000 });
  await expect(page).toHaveURL(/\/mappe\/review\//);
  const main = page.locator('#inhalt');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Review Leiterplatten Q1 vorbereiten',
  );
  await expect(main).toContainText('Saar Circuits: 45 ppm im Februar, Plan 30');
  await expect(main).toContainText('Anteil 2028 von 23 auf 20 % senken');
  await expect(main).toContainText('Wert-Pipeline · EBIT');
  await expect(main).toContainText('Was Reziproq nicht entscheidet');
  await page.waitForLoadState('networkidle');
  await shot(page, 'mappe-1440');
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'mappe-390');
  await page.setViewportSize({ width: 1440, height: 1100 });
  await main.getByRole('button', { name: 'Prüfen und senden' }).click();
  await expect(main).toContainText(/Gesendet von Sara Ost am/, { timeout: 30_000 });
});
