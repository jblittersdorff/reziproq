import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// KA-01 Chat (K7-d, nach Vorlage K7-Teams) und DM-01 Drehbuch K7 Schritt 2 gegen die echte API mit
// Hollmann am Mo 23.11.: Tageslage von 06:30 mit demselben Satz wie Heute, Karte „Wirkung ‚Preis
// Leiterplatten‘ Juli bis September freigeben“ mit 8.190 + 8.050 + 7.750 = 23.990 € wie in der Mappe;
// Freigeben mit Token, die Bestätigung erscheint im Chat, Erledigt nennt die Freigabe über den Chat.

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
      path: `${process.env.UX_SHOTS}/ka-01-chat-${name}.png`,
      fullPage: true,
    });
  }
};

test('Chat (1440): Tageslage, Karte mit Rechenweg wie in der Mappe, Freigeben', async ({
  context,
  page,
}) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto('/demo/chat');
  const chat = page.getByRole('region', { name: 'Chat' });
  await expect(chat).toContainText('Reziproq · Heute, 06:30');
  await expect(chat).toContainText('Guten Morgen.');
  await expect(chat.getByRole('link', { name: 'Heute öffnen' })).toBeVisible();
  await expect(chat).toContainText(
    'Wirkung „Preis Leiterplatten“ Juli bis September freigeben: 24 T€ EBIT',
  );
  await expect(chat).toContainText('8.190 €');
  await expect(chat).toContainText('8.050 €');
  await expect(chat).toContainText('7.750 €');
  await expect(chat).toContainText('23.990 €');
  await expect(chat).toContainText('Baseline 12,34 € je Stück');
  await shot(page, '1440');
  await chat.getByRole('button', { name: 'Freigeben' }).click();
  await expect(chat).toContainText(
    /Freigegeben von Jan-Luka.* um \d\d:\d\d\. Nachweis ist beim Controlling\./,
  );
  await expect(chat.getByRole('button', { name: 'Freigeben' })).toHaveCount(0);
  await page.goto('/erledigt');
  await expect(page.locator('#inhalt')).toContainText(
    'Wirkung „Preis Leiterplatten“ freigegeben, über Chat',
  );
});

test('Chat (390): Vorschau ohne seitliches Scrollen', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto('/demo/chat');
  await expect(page.getByRole('region', { name: 'Chat' })).toContainText('Guten Morgen.');
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, '390');
});
