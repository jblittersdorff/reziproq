import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// KA-01 Kalender (K7-c, nach Vorlage K7-Kalender) und DM-01 Drehbuch K7 Schritt 3 gegen die echte
// API mit Hollmann: Regie Do 03.12., die Vorschau des Kalenders zeigt den JBP mit Rheintal und den
// Abschnitt „Briefing von Reziproq“ nur für Hollmann, mit Briefing, Präsentation, Im Termin führen
// und dem Hinweis, was Rheintal sieht. Auf 390 px ohne seitliches Scrollen.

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
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ka-01-${name}.png`, fullPage: true });
  }
};

test('Kalender (1440): Regie Do 03.12., JBP mit Briefing nur für Hollmann', async ({
  context,
  page,
}) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto('/demo');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
  await page.getByLabel('Station').selectOption('2026-12-03');
  await page.getByRole('button', { name: 'Auf Datum springen' }).click();
  await expect(page.getByText(/Do 03\.12\., 07:30/).first()).toBeVisible({ timeout: slow });

  await page.goto('/demo/kalender');
  const calendar = page.getByRole('region', { name: 'Kalender' });
  await expect(calendar).toContainText('JBP');
  await expect(calendar.getByRole('heading', { level: 2 })).toContainText('JBP');
  await expect(calendar).toContainText('Online-Besprechung');
  const briefing = calendar.getByRole('region', { name: 'Briefing von Reziproq' });
  await expect(briefing).toContainText(
    /Briefing von Reziproq · nur für Hollmann Antriebe sichtbar/,
  );
  await expect(briefing).toContainText(/Ziel 1 · /);
  await expect(calendar.getByRole('link', { name: 'Briefing öffnen' })).toBeVisible();
  await expect(calendar.getByRole('link', { name: 'Präsentation' })).toBeVisible();
  await expect(calendar.getByRole('link', { name: 'Im Termin führen' })).toBeVisible();
  await expect(calendar).toContainText('Rheintal Elektronik sieht');
  await expect(calendar).toContainText(
    'Einladung mit Agenda; nie das Briefing, eure Ziele oder Werte',
  );
  await shot(page, 'kalender-1440');
  await calendar.getByRole('link', { name: 'Briefing öffnen' }).click();
  await expect(page).toHaveURL(/\/termine\/.*phase=vorbereiten/);
});

test('Kalender (390): Vorschau ohne seitliches Scrollen', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto('/demo/kalender');
  await expect(page.getByRole('region', { name: 'Briefing von Reziproq' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'kalender-390');
});
