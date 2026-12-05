import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// WT-01 (K8-a.3, Vorlagen K8-Warengruppe, K8-Hypothese, K8-Mobil) gegen die echte API mit Hollmann:
// Regie „Stand laden: nach Freigabe“ (Strategie Leiterplatten V3 gilt seit Mi 09.12.), Sprung auf
// Mo 18.01.2027 mit allen Morgenläufen, Signal „Erstmuster Moldau verschoben“. Die Warengruppe zeigt
// Pipeline, sieben Hypothesen und die Ziele mit Wächter; H2 ist gefährdet, A1 verletzt mit der Mail
// von Moldau als Beleg; Tom Berg hat das Fokus-Thema in Heute (Telefon).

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
      path: `${process.env.UX_SHOTS}/wt-01-${name}.png`,
      fullPage: true,
    });
  }
};

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';

test('Warengruppe und Hypothese (1440): Pipeline, H2 gefährdet, Beleg aus der Mail', async ({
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
  await page.goto('/demo');
  await page.getByLabel('Station').selectOption('2027-01-18');
  await page.getByRole('button', { name: 'Auf Datum springen' }).click();
  await expect(page.getByText(/Mo 18\.01\., 07:30/).first()).toBeVisible({ timeout: slow });
  await page.getByRole('button', { name: 'Erstmuster Moldau verschoben' }).click();
  await expect(page.getByText(/^Erstmuster Moldau verschoben: Mail in der Akte/)).toBeVisible({
    timeout: 60_000,
  });

  await page.goto(`/warengruppen/${leiterplatten}`);
  const main = page.locator('#inhalt');
  await expect(main).toContainText('Zusammengefasst von Reziproq');
  await expect(main).toContainText(
    'Die Strategie läuft: 107 bis 137 T€ EBIT sind beschlossen. Eine von 7 Hypothesen wackelt.',
  );
  await expect(main).toContainText('1 · Potenzial');
  await expect(main).toContainText('210 bis 310 T€');
  await expect(main).toContainText('Nur EBIT 2027.');
  await expect(main).toContainText('Hypothesen der Strategie · 7');
  await expect(main).toContainText('H1 · Laminat direkt kaufen senkt die Kosten');
  await expect(main).toContainText('0,9 Mio. € × 3 bis 7 % = 27 bis 63 T€ EBIT');
  await expect(main).toContainText('Ziele · Wächter · 7');
  await expect(main).toContainText(
    'Hypothese H2 gefährdet: Moldau PCB übernimmt 20 % der Leiterplatten bis 2028',
  );
  await shot(page, 'warengruppe-1440');

  await main.getByRole('link', { name: /H2 · Moldau PCB übernimmt 20 %/ }).click();
  await expect(page).toHaveURL(/\/hypothesen\/H2$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Moldau PCB übernimmt 20 % der Leiterplatten bis 2028',
  );
  await expect(main).toContainText('verantwortlich Tom Berg');
  await expect(main).toContainText(
    'Eine von 3 Annahmen ist verletzt. Die Sicherheit sinkt von mittel auf niedrig.',
  );
  await expect(main).toContainText('A1 · Erstmuster Starrflex freigegeben bis 31.03.2027');
  await expect(main).toContainText('Mail von Jana Svobodová vom 15.01.2027');
  await expect(main).toContainText('verletzt');
  await expect(main).toContainText('A3 · Vorserie mit höchstens 30 ppm');
  await expect(main).toContainText('mittel → niedrig');
  await expect(main).toContainText('Ziel Kapazität für den Anlauf 2028');
  await expect(main).toContainText('Nur für euch');
  await shot(page, 'hypothese-1440');
});

test('Heute und Hypothese (390): Fokus bei Tom Berg, ohne seitliches Scrollen', async ({
  context,
  page,
}) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 390, height: 900 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-tom-berg');
  await page.goto('/heute?ansicht=alles');
  await expect(
    page
      .locator('#inhalt')
      .getByRole('link', { name: /H2.*Moldau PCB übernimmt 20 %/ })
      .first(),
  ).toBeVisible();
  await shot(page, 'heute-390');
  await page.goto(`/warengruppen/${leiterplatten}/hypothesen/H2`);
  await expect(page.locator('#inhalt')).toContainText('A1 · Erstmuster Starrflex');
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'hypothese-390');
  await page.goto(`/warengruppen/${leiterplatten}`);
  await expect(page.locator('#inhalt')).toContainText('Hypothesen der Strategie · 7');
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'warengruppe-390');
});
