import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// WZ-01 (K8-b.3, E-K8-13, T8-16) gegen die echte API mit Hollmann: In Teil 2 der Strategie
// Leiterplatten fragt Sara Ost die Roadmap bei Rheintal an. Reziproq legt den Entwurf an; im Blatt
// prüft sie den Text mit der Leitplanke und gibt ihn frei, erst dann geht der Link hinaus. Den Link
// selbst prüft der API-Test (wz-01-roadmap.test.ts).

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
      path: `${process.env.UX_SHOTS}/wz-01-roadmap-${name}.png`,
      fullPage: true,
    });
  }
};

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';

test('Roadmap-Anfrage (1440): Entwurf von Reziproq, prüfen, freigeben', async ({
  context,
  page,
}) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto(`/warengruppen/${leiterplatten}/strategie?teil=2`);
  const main = page.locator('#inhalt');
  await expect(main).toContainText('Roadmaps der Lieferanten');
  await main.getByRole('button', { name: 'Roadmap bei Rheintal Elektronik anfragen' }).click();
  await expect(main).toContainText('Entwurf von Reziproq liegt bereit.');
  await expect(main).toContainText('Entwurf von Reziproq, noch nicht gesendet');
  await main.getByRole('button', { name: 'Prüfen und senden' }).click();
  const sheet = page.getByRole('dialog', { name: 'Roadmap-Anfrage an Rheintal Elektronik' });
  await expect(sheet).toContainText('Der Text nennt nie Anteile, Hypothesen oder Soll-Kosten.');
  await expect(sheet.getByLabel('Text an den Lieferanten')).toHaveValue(
    /Kapazitäts- und Technologie-Roadmap/,
  );
  await shot(page, 'blatt-1440');
  await sheet.getByRole('button', { name: 'Freigeben und senden' }).click();
  await expect(main).toContainText('Freigegeben. Der Link ist unterwegs.');
  await expect(main).toContainText(/Angefragt bei .*, Antwort bis/);
});

test('Roadmaps in Teil 2 (390): ohne seitliches Scrollen', async ({ context, page }) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 390, height: 900 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto(`/warengruppen/${leiterplatten}/strategie?teil=2`);
  await expect(page.locator('#inhalt')).toContainText('Roadmaps der Lieferanten');
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'teil2-390');
});
