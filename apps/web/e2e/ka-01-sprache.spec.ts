import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// KA-01 Sprache (K7-e, nach Vorlage K7-Sprache-Mobil) und DM-01 Drehbuch K7 Schritt 1 gegen die
// echte API mit Hollmann am Mo 23.11., auf Telefonbreite: „Was steht heute an?“ nennt die Themen
// aus Heute; „Gib die Wirkung frei.“ lehnt Reziproq ab und legt die Mappe nach oben, ein Tipp
// öffnet sie. Getippt statt gesprochen (dieselbe Anfrage); die Abschrift bleibt nirgends.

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

const sideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = async (page: Page, name: string) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/ka-01-sprache-${name}.png`,
      fullPage: true,
    });
  }
};

test('Sprache (390): Was steht heute an? Gib die Wirkung frei.', async ({ context, page }) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 390, height: 900 });
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto('/sprache');
  const main = page.locator('#inhalt');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Sprache');
  const field = main.getByLabel('Oder tippen');
  await field.fill('Was steht heute an?');
  await main.getByRole('button', { name: 'Fragen' }).click();
  const conversation = main.getByRole('list', { name: 'Sprache' });
  await expect(conversation).toContainText(/Themen?: /);
  await expect(conversation.getByRole('link', { name: 'Heute öffnen' })).toBeVisible();

  await field.fill('Gib die Wirkung frei.');
  await main.getByRole('button', { name: 'Fragen' }).click();
  await expect(conversation).toContainText(
    'Freigaben gehen nicht per Sprache. Ich habe dir die Mappe nach oben gelegt; ein Tipp genügt.',
  );
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, '390');
  await conversation.getByRole('link', { name: 'Mappe öffnen' }).click();
  await expect(page).toHaveURL(/\/mappe\//);
});
