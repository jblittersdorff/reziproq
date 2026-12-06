import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// VG-01 (K8-e, Vorlagen K8-Verhandlung und L8-Angebot) gegen die echte API mit Hollmann: Regie
// „Stand laden: nach Freigabe“, Jonas Feld sendet die Anfragen, Regie „Angebote Mehrlagen
// eingegangen“ (Rahmen für Saar als Entwurf, Saar lässt die Verhandlung zu); Jonas Feld gibt den
// Rahmen frei, die Agenten verhandeln zwei Runden und warten; Lena Schuster bestätigt bei Saar das
// Angebot mit Token.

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
      path: `${process.env.UX_SHOTS}/vg-01-verhandlung-${name}.png`,
      fullPage: true,
    });
  }
};

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';

test('Verhandlung (1440, 390): Rahmen freigeben, zwei Runden, Saar bestätigt', async ({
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

  await signInAs(page, 'hollmann-jonas-feld');
  await page.goto(`/warengruppen/${leiterplatten}`);
  const main = page.locator('#inhalt');
  await main.getByRole('link', { name: /Rahmenvertrag Mehrlagen 2027 bis 2029/ }).click({
    timeout: 30_000,
  });
  await main.getByRole('button', { name: 'Anfragen senden' }).click();
  await expect(main).toContainText('4 Anfragen gesendet', { timeout: 30_000 });
  const vergabe = page.url();

  await signInAs(page, 'hollmann-sara-ost');
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Angebote Mehrlagen eingegangen' }).click();
  await expect(
    page.getByText(/^Angebote Mehrlagen eingegangen: Anfragen vom 20\.01\./),
  ).toBeVisible({
    timeout: 60_000,
  });

  // Jonas Feld gibt den Rahmen für Saar frei; die Agenten verhandeln zwei Runden
  await signInAs(page, 'hollmann-jonas-feld');
  await page.goto(vergabe);
  await expect(main).toContainText('Verhandlung mit Saar Circuits freigeben', { timeout: 30_000 });
  await main.getByRole('button', { name: 'Rahmen ansehen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Verhandlung der Agenten · Saar Circuits' });
  await expect(sheet).toContainText('Rahmen · Entwurf von Reziproq');
  await sheet.getByRole('button', { name: 'Rahmen freigeben' }).click();
  await expect(sheet).toContainText(
    '−4,5 % bleibt; Ausschuss-Programm mit Ziel 3 % bis Q4/2027 angenommen',
    { timeout: 60_000 },
  );
  await expect(sheet).toContainText('−6 % angefragt');
  await expect(sheet).toContainText('Reziproq für Saar Circuits');
  await expect(sheet).toContainText('Was kein Agent je sagt');
  await expect(sheet.getByRole('button', { name: 'Runde 3 freigeben' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await shot(page, 'blatt-1440');
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'blatt-390');
  await page.setViewportSize({ width: 1440, height: 1100 });
  // VG-01 „Rahmen ändern“ (Z-b): im Blatt; die Agenten warten, bis der Rahmen wieder frei ist
  await sheet.getByRole('button', { name: 'Rahmen ändern' }).click();
  const form = sheet.getByRole('form', { name: 'Rahmen ändern' });
  await form.getByRole('checkbox', { name: 'Material' }).check();
  await form.getByRole('button', { name: 'Rahmen speichern' }).click();
  await expect(sheet).toContainText(
    'Rahmen geändert. Die Agenten warten, bis du ihn mit Token freigibst.',
  );
  await shot(page, 'blatt-geaendert-1440');
  await sheet.getByRole('button', { name: 'Rahmen freigeben' }).click();
  await expect(sheet).toContainText(/Rahmen · freigegeben von Jonas Feld/, { timeout: 60_000 });
  await expect(sheet.getByRole('button', { name: 'Runde 3 freigeben' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Schließen' }).click();
  await expect(main).toContainText('Saar Circuits: Runde 2 von 3 zwischen den Agenten');

  // Lena Schuster bei Saar: Anfrage, Verlauf, Angebot bestätigen
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { sql } = await import('../../../packages/db/src/index.js');
  const saar = await testApp.adminDb.execute<{ id: string }>(sql`
    select r.id from relationship r join organization o on o.id = r.supplier_org_id
    where o.name = 'Saar Circuits' limit 1`);
  await signInAs(page, 'saar-lena-schuster');
  await page.goto(`/kunden/${saar.rows[0]?.id}`);
  await page
    .locator('#inhalt')
    .getByRole('link', { name: /Rahmenvertrag Mehrlagen 2027 bis 2029/ })
    .click({ timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Anfrage Rahmenvertrag Mehrlagen 2027 bis 2029',
  );
  await expect(main).toContainText(
    'Angebot bestätigen: −4,5 % bei 1,2 Mio. € im Jahr, mit Ausschuss-Programm mit Ziel 3 % bis Q4/2027',
  );
  await expect(main).toContainText('Was ihr nie erfahrt');
  await expect(main).not.toContainText('Rheintal');
  await page.waitForLoadState('networkidle');
  await shot(page, 'anfrage-1440');
  await main.getByRole('button', { name: 'Angebot bestätigen' }).click();
  await expect(main.getByText('bestätigt', { exact: true }).first()).toBeVisible({
    timeout: 30_000,
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'anfrage-390');
});
