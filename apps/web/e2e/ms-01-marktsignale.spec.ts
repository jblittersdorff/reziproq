import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// MS-01 (K6-e.2, nach Vorlage K6-Signal) gegen die echte API mit Hollmann am Mo 23.11.: Die Regie
// spielt „Kupferpreis +8 %“ ein, der 06:00-Lauf erkennt das Signal. Es steht in der Liste der
// Warengruppen; das Blatt über der Warengruppe zeigt die Wirkung je Beziehung, den Rechenweg und die
// Vorschläge. Jan-Luka übernimmt sie: Risiko T3 steht in Teil 3 der Strategie. Mit UX_SHOTS
// entstehen Bilder.

test.use({ locale: 'de-DE', colorScheme: 'light' });
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: { DEMO_SESSIONS: string } | undefined;
let demoSessionsBefore = 'false';
const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';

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
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ms-01-${name}.png`, fullPage: true });
  }
};

test('Marktsignal (1440): Regie „Kupferpreis +8 %“, Liste, Blatt mit Rechenweg, Vorschläge übernehmen', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signInAs(page, 'hollmann-jan-luka');
  await page.keyboard.press('Alt+KeyD');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
  await page.getByRole('button', { name: 'Kupferpreis +8 %' }).click();
  await expect(page.getByText(/^Kupferpreis \+8 %: Reziproq hat das Signal/)).toBeVisible();

  await page.goto('/warengruppen');
  const main = page.locator('#inhalt');
  const signals = main.getByRole('region', { name: 'Marktsignale · 3' });
  await expect(signals).toContainText(
    'Leiterplatten · trifft Rheintal Elektronik und Saar Circuits',
  );
  await expect(signals).toContainText('Laminat: 5 Monate Vorlauf');
  await shot(page, 'liste-1440');
  await signals.getByRole('link', { name: /Kupfer \+8 % seit Oktober/ }).click();
  await expect(page).toHaveURL(new RegExp(`/warengruppen/${leiterplatten}\\?signal=`));

  const sheet = page.getByRole('dialog', { name: 'Kupfer +8 % seit Oktober' });
  await expect(sheet).toContainText(
    'Kupferindex (Demo-Daten) · erkannt Mo 23.11., 06:00 · Warengruppe Leiterplatten',
  );
  await expect(sheet).toContainText(
    'Kupfer macht rund 12 % der Kosten einer Leiterplatte aus. Plus 8 % heißen etwa 1 % Preisdruck.',
  );
  const effects = sheet.getByRole('region', { name: 'Was es je Beziehung bedeutet' });
  await expect(effects).toContainText(
    'Kupferklausel kommt bis 19.12., Basis 10/2026, Schwelle 5 %: greift ab Januar mit ≈ +0,4 % · ≈ 11 T€ im Jahr',
  );
  await expect(effects).toContainText(
    'keine Klausel · Nachforderung im Q1 möglich, ≈ 15 bis 25 T€',
  );
  await expect(effects).toContainText('Festpreis bis 06/2027');
  await expect(effects).toContainText('läuft aus, finanziell kritisch: Kupfer erhöht den Druck');
  const calc = sheet.getByRole('region', { name: 'Rechenweg' });
  await expect(calc).toContainText('3,1 Mio. € × 12 % × (8 − 5) %');
  await expect(calc).toContainText('≈ 11 T€');
  await expect(calc).toContainText('2,2 Mio. € × 12 % × 8 %, Spanne für Verhandlung');
  const proposals = sheet.getByRole('region', { name: 'Was Reziproq vorschlägt · 3' });
  await expect(proposals).toContainText('Rheintal Elektronik: an Basis 10/2026 festhalten');
  await expect(proposals).toContainText('Saar Circuits: Klausel in die Ausschreibung Mehrlagen');
  await expect(proposals).toContainText('Strategie: Risiko T3 „Kupfer steigt“');
  await expect(proposals).toContainText('Teil 3 · Entwurf für Version 3');
  await expect(sheet.getByRole('region', { name: 'Woher Marktsignale kommen' })).toContainText(
    'Reziproq teilt sie nie mit Lieferanten',
  );
  await shot(page, 'blatt-1440');

  await sheet.getByRole('button', { name: 'Vorschläge übernehmen' }).click();
  await expect(sheet).toContainText(/Übernommen von Jan-Luka.* am 23\.11\. · steht in Version 3/);
  await expect(sheet.getByRole('button', { name: 'Vorschläge übernehmen' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Marktsignal schließen' }).click();
  await expect(page).toHaveURL(new RegExp(`/warengruppen/${leiterplatten}$`));
  // An der Warengruppe stehen nur neue Signale; in der Strategie steht T3 in Teil 3
  await expect(main.getByRole('region', { name: 'Marktsignale · 1' })).toContainText(
    'Laminat: 5 Monate Vorlauf',
  );
  await page.goto(`/warengruppen/${leiterplatten}/strategie?teil=3`);
  await expect(main).toContainText('Kupfer steigt');
});

test('Marktsignal (390): das Blatt ohne seitliches Scrollen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signInAs(page, 'hollmann-jan-luka');
  const [row] = (
    await testApp!.adminDb.execute(
      (
        await import('../../../packages/db/src/index.js')
      ).sql`
        select id from market_signal where material_group_id = ${leiterplatten} and kind = 'rohstoff'`,
    )
  ).rows as { id: string }[];
  await page.goto(`/warengruppen/${leiterplatten}?signal=${row?.id}`);
  const sheet = page.getByRole('dialog', { name: 'Kupfer +8 % seit Oktober' });
  await expect(sheet.getByRole('region', { name: 'Rechenweg' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'blatt-390');
});
