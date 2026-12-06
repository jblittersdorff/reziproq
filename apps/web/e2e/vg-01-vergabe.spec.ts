import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// VG-01 (K8-d, Vorlagen K8-Warengruppe, K8-Vergabe, K8-Vergabe-Mappe) gegen die echte API mit
// Hollmann: Regie „Stand laden: nach Freigabe“; Jonas Feld findet die Vergabe Mehrlagen an der
// Warengruppe und sendet die Anfragen mit Token; Regie „Angebote Mehrlagen eingegangen“; die Seite
// zeigt die Angebote gegen heute und gegen Soll; Sara Ost vergibt A in der Mappe; Jonas Feld sendet
// Zuschläge und Absage.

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
      path: `${process.env.UX_SHOTS}/vg-01-${name}.png`,
      fullPage: true,
    });
  }
};

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';

test('Vergabe (1440): Anfragen senden, Angebote gegen Soll, A vergeben, Zuschläge senden', async ({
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

  // Jonas Feld: Vergabe an der Warengruppe, Anfragen senden
  await signInAs(page, 'hollmann-jonas-feld');
  await page.goto(`/warengruppen/${leiterplatten}`);
  const main = page.locator('#inhalt');
  await expect(main).toContainText('Vergaben · 1 in Vorbereitung', { timeout: 30_000 });
  await main.getByRole('link', { name: /Rahmenvertrag Mehrlagen 2027 bis 2029/ }).click();
  await expect(page).toHaveURL(/\/vergaben\//);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Rahmenvertrag Mehrlagen 2027 bis 2029',
  );
  await expect(main).toContainText('Anfragen an 4 Lieferanten senden');
  await expect(main).toContainText('Donau Print');
  await expect(main).toContainText('Ausstieg laut Strategie V3');
  await expect(main).toContainText('Getrennt je Bieter');
  await page.waitForLoadState('networkidle');
  await shot(page, 'vergabe-vorbereitet-1440');
  await main.getByRole('button', { name: 'Anfragen senden' }).click();
  await expect(main).toContainText('4 Anfragen gesendet', { timeout: 30_000 });
  const vergabe = page.url();

  // Regie: Angebote Mehrlagen eingegangen
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Angebote Mehrlagen eingegangen' }).click();
  await expect(
    page.getByText(/^Angebote Mehrlagen eingegangen: Anfragen vom 20\.01\./),
  ).toBeVisible({
    timeout: 60_000,
  });
  await page.goto(vergabe);
  await expect(main).toContainText(
    '4 Angebote. Moldau PCB liegt unter Soll, hat aber nur 0,4 Mio. € frei. Saar Circuits liegt noch 6,6 % über Soll.',
    { timeout: 30_000 },
  );
  await expect(main).toContainText('−2,1 %');
  await expect(main).toContainText('+6,6 %');
  await page.waitForLoadState('networkidle');
  await shot(page, 'vergabe-angebote-1440');

  // Sara Ost: Mappe aus Heute, A vergeben
  await page.goto('/heute?ansicht=alles');
  await page
    .locator('#inhalt')
    .getByRole('link', { name: /Mehrlagen vergeben/ })
    .first()
    .click({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/mappe\/vergabe\//);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mehrlagen vergeben');
  await expect(main).toContainText('A · Drei Lieferanten');
  await expect(main).toContainText('104 T€');
  await expect(main).toContainText('Regel verletzt');
  await expect(main).toContainText('gegen H2');
  await expect(main).toContainText('Was aus A folgt');
  await page.waitForLoadState('networkidle');
  await shot(page, 'mappe-1440');
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'mappe-390');
  await page.setViewportSize({ width: 1440, height: 1100 });
  await main.getByRole('button', { name: 'A vergeben' }).click();
  await expect(main).toContainText(/Vergeben: A, von Sara Ost am/, { timeout: 30_000 });

  // Jonas Feld: Zuschläge und Absage senden
  await signInAs(page, 'hollmann-jonas-feld');
  await page.goto(vergabe);
  await main.getByRole('button', { name: 'Zuschläge und Absagen senden' }).click();
  await expect(main.getByText('gesendet').first()).toBeVisible({ timeout: 30_000 });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'vergabe-390');
});
