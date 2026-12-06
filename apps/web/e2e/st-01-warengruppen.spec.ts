import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// ST-01 (K6-f, nach den Vorlagen WG-Uebersicht und WG-Start) gegen die echte API mit Hollmann am
// Mo 23.11.: Jan-Luka öffnet Warengruppen (Stand der Strategie je Warengruppe, Wert gegen Ziel, Als
// Nächstes für Leiterplatten) und die Warengruppe Leiterplatten (Supplier Map, Lieferanten mit Mandat,
// Ziele, Team). Bei 1440 und 390 px ohne seitliches Scrollen; mit UX_SHOTS entstehen Bilder.

test.use({ locale: 'de-DE', colorScheme: 'light' });
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: { DEMO_SESSIONS: string } | undefined;
let demoSessionsBefore = 'false';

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
      env: { DEMO_SESSIONS: string };
    }
  ).env;
  demoSessionsBefore = apiEnv.DEMO_SESSIONS;
  apiEnv.DEMO_SESSIONS = 'true';
  testApp = await startTestApp();
  await db.seedHollmann(testApp.adminDb, { nodeEnv: 'test' });
});

test.afterAll(async () => {
  if (apiEnv) apiEnv.DEMO_SESSIONS = demoSessionsBefore;
  if (!testApp) return;
  try {
    await cleanUpHollmann(await import('../../../packages/db/src/index.js'), testApp.adminDb);
  } finally {
    await testApp.close();
    await unlock?.();
  }
});

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function signInAs(page: Page, person: string) {
  await fakeZitadel(page);
  await page.route('**/api/**', async (route) => {
    if (!testApp) throw new Error('Die API für den Test läuft nicht.');
    const url = new URL(route.request().url());
    const postData = route.request().postDataBuffer();
    const response = await route.fetch({
      url: `${testApp.baseUrl}${url.pathname}${url.search}`,
      ...(postData ? { postData } : {}),
      headers: await route.request().allHeaders(),
    });
    await route.fulfill({ response });
  });
  await page.goto(`/demo/als/${person}`);
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

const sideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = async (page: Page, name: string) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/st-01-wg-${name}.png`, fullPage: true });
  }
};

for (const width of [1440, 390]) {
  test(`T4-09, T6-13, T6-14: Warengruppen und Leiterplatten (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 900 : 1100 });
    await signInAs(page, 'hollmann-jan-luka');
    await page.goto('/warengruppen');
    const main = page.locator('#inhalt');
    await expect(main.getByRole('heading', { level: 1, name: 'Warengruppen' })).toBeVisible();
    await expect(main).toContainText('9 Warengruppen');
    await expect(main).toContainText('Als Nächstes · Leiterplatten · Team · bis Fr 04.12.');
    await expect(
      main.getByRole('heading', {
        name: 'Zwei Hebel prüfen, dann geht die Strategie am Mi 09.12. ins Gremium',
      }),
    ).toBeVisible();
    await expect(main).toContainText('Guss liegt bei 82 % des Ziels');
    const list = main.getByRole('region', { name: 'Warengruppen · 9' });
    await expect(list).toContainText('Freigabe 09.12.');
    await expect(list).toContainText(/Guss[\s\S]*Strategie gilt · Review 15\.02\./);
    await expect(list).toContainText('Entwurf von Reziproq, 5 Fragen ans Team');
    await expect(list).toContainText('noch keine Strategie');
    // T6-13: Termine rechts (bei 390 px darunter)
    await expect(main.getByRole('list', { name: 'Termine' })).toContainText(
      'Freigabe Leiterplatten',
    );
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `liste-${width}`);

    await list.getByRole('link', { name: /Leiterplatten/ }).click();
    await expect(main.getByRole('heading', { level: 1, name: 'Leiterplatten' })).toBeVisible();
    await expect(main).toContainText('Lead Sara Ost');
    await expect(main).toContainText('Strategie 2027 Version 3 im Entwurf');
    const suppliers = main.getByRole('region', { name: /^Lieferanten · / });
    await expect(suppliers).toContainText('38 % → 52 % · Hoher Impact · stark');
    await expect(suppliers).toContainText('Mandat im Entwurf');
    await expect(main.getByRole('region', { name: /^Ziele · 7/ })).toContainText(
      'Reklamationen halbieren',
    );
    await expect(main).toContainText('74 T€ von 180 T€ EBIT');
    await expect(main.getByRole('region', { name: /^Team · / })).toContainText('Commodity Manager');
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `leiterplatten-${width}`);
  });
}
