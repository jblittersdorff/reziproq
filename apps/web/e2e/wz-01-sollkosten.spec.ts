import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// WZ-01 (K8-b.2, Vorlagen K8-Warengruppe und K8-Soll-Kosten) gegen die echte API mit Hollmann:
// Regie „Stand laden: nach Freigabe“ (Kupfer November 108, Läufe bis Mi 09.12.). Die Warengruppe
// zeigt den Abstand zu den Soll-Kosten je Lieferant, das Blatt „Soll-Kosten Mehrlagen“ den Satz mit
// Abstand und Treibern, den Aufbau je dm², die Treiber bei Saar Circuits, die Datenbasis und die
// Regel „Wofür es genutzt wird“; auf dem Telefon ohne seitliches Scrollen.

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
      path: `${process.env.UX_SHOTS}/wz-01-${name}.png`,
      fullPage: true,
    });
  }
};

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';

test('Soll-Kosten (1440): Abstand an der Warengruppe, Blatt mit Treibern', async ({
  context,
  page,
}) => {
  test.setTimeout(1_200_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto('/demo');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
  await page.getByRole('button', { name: 'Stand laden: nach Freigabe (Strategie wirkt)' }).click();
  await page.getByRole('button', { name: 'Ja, laden' }).click();
  await expect(page.getByText(/Stand nach der Freigabe .*geladen/)).toBeVisible({ timeout: slow });
  await signInAs(page, 'hollmann-sara-ost');

  await page.goto(`/warengruppen/${leiterplatten}`);
  const main = page.locator('#inhalt');
  await expect(main).toContainText('Abstand zu den Soll-Kosten');
  await expect(main).toContainText('Saar Circuits');
  await expect(main).toContainText('+11 %');
  await expect(main).toContainText('Gewichtet über die Warengruppe 9 %.');
  await main.getByRole('link', { name: 'Kostenmodell öffnen' }).click();
  await expect(page).toHaveURL(/\?soll=mehrlagen$/);
  const sheet = page.getByRole('dialog', { name: 'Soll-Kosten Mehrlagen' });
  await expect(sheet).toContainText('312 von 1.420 Teilen');
  await expect(sheet).toContainText(
    'Saar Circuits liegt 11 % über Soll, vor allem wegen Galvanik und Ausschuss. Über die Warengruppe sind es 9 %.',
  );
  await expect(sheet).toContainText('Aufbau der Soll-Kosten je dm²');
  await expect(sheet).toContainText('38 %');
  await expect(sheet).toContainText('Treiber bei Saar Circuits');
  await expect(sheet).toContainText('6 % statt 3 %');
  await expect(sheet).toContainText('Donau Print läuft aus und ist nicht gerechnet.');
  await expect(sheet).toContainText('Wofür es genutzt wird');
  await shot(page, 'blatt-1440');
});

test('Soll-Kosten (390): Blatt ohne seitliches Scrollen', async ({ context, page }) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 390, height: 900 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto(`/warengruppen/${leiterplatten}?soll=mehrlagen`);
  await expect(page.getByRole('dialog', { name: 'Soll-Kosten Mehrlagen' })).toContainText(
    'Treiber bei Saar Circuits',
  );
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'blatt-390');
});
