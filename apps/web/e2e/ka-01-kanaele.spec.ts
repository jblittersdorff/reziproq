import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// KA-01 Kanäle (K7-f, nach Vorlage K7-Kanaele) gegen die echte API mit Hollmann: was in welchem
// Kanal ankommt, was dort geht und was nur in Reziproq; Leitplanke. Sara Ost (Admin) schaltet
// „Freigaben im Chat“ aus (E-K7-2), danach hat der Chat keine Karte. Jan-Luka sieht den Stand der
// Organisation als Text, schaltet Sprache für sich aus (T7-13), danach kommt dort nichts an.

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
      path: `${process.env.UX_SHOTS}/ka-01-kanaele-${name}.png`,
      fullPage: true,
    });
  }
};

test('Kanäle (1440, Admin): was wo geht, Freigaben im Chat ausschalten', async ({
  context,
  page,
}) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto('/einstellungen');
  await page.getByRole('link', { name: /Kanäle/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kanäle' })).toBeVisible();
  const main = page.locator('#inhalt');
  await expect(main).toContainText('Zusammengefasst von Reziproq');
  await expect(main).toContainText('Was gegenüber Lieferanten bindet, geht nur in Reziproq.');
  await expect(main).toContainText('Nur in Reziproq: Antworten mit Zusagen oder Preisen senden');
  await expect(main).toContainText(
    'Nur in Reziproq: Deal annehmen, Zusagen im Namen von Hollmann Antriebe, Mandate ändern',
  );
  await expect(main).toContainText('Nur in Reziproq: jede Freigabe');
  await expect(main).toContainText('Leitplanke');
  await expect(main).toContainText('Nutzer · zentral verteilt');
  await expect(main.getByRole('link', { name: /Mein Agent/ })).toBeVisible();
  const releases = page.getByRole('switch', { name: 'Freigaben im Chat' });
  await expect(releases).toBeChecked();
  await shot(page, '1440');
  await releases.click();
  await expect(main).toContainText('Gespeichert.');
  await expect(releases).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Freigaben im Chat' })).not.toBeChecked();
  // Ohne Freigaben im Chat: die Vorschau des Chats zeigt den Hinweis und keine Karte
  await page.goto('/demo/chat');
  const chat = page.getByRole('region', { name: 'Chat' });
  await expect(chat).toContainText('Guten Morgen.');
  await expect(chat.getByRole('button', { name: 'Freigeben' })).toHaveCount(0);
});

test('Kanäle (390, ohne Admin): Stand als Text, Sprache für sich aus', async ({
  context,
  page,
}) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 390, height: 900 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto('/einstellungen/kanaele');
  const main = page.locator('#inhalt');
  await expect(main).toContainText('Diese Schalter stellen Admins ein.');
  await expect(page.getByRole('switch', { name: 'Chat-App' })).toHaveCount(0);
  const voice = page.getByRole('switch', { name: 'Sprache für dich' });
  await expect(voice).toBeChecked();
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, '390');
  await voice.click();
  await expect(main).toContainText('Gespeichert.');
  await expect(voice).not.toBeChecked();
  await page.goto('/sprache');
  await page.getByLabel('Oder tippen').fill('Was steht heute an?');
  await page.getByRole('button', { name: 'Fragen' }).click();
  await expect(page.locator('#inhalt')).toContainText(
    'Sprache ist für dich oder deine Organisation aus. Hier kommt nichts an.',
  );
});
