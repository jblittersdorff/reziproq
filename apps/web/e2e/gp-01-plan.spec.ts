import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// GP-01 (K4-e.3 bis K4-e.6, nach Vorlage P-Freigabe) gegen die echte API mit Hollmann am Mo 23.11.:
// Seite des Gemeinsamen Plans Rheintal ohne Kopf der Akte (E-K0-25). Version 2 (2026) gilt,
// freigegeben von Mara Weiß und Kim Kaiser; drei laufende Initiativen, ein Thema von Rheintal,
// Scorecard im Plan. Bei 1440 und 390 px ohne seitliches Scrollen; mit UX_SHOTS entstehen Bilder.

test.use({ locale: 'de-DE', colorScheme: 'light' });
// Ein Worker für die ganze Datei: Hollmann hat feste IDs in der gemeinsamen Testdatenbank
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: { DEMO_SESSIONS: string } | undefined;
let demoSessionsBefore = 'false';

test.beforeAll(async () => {
  // Eigene Kopie der Datenbank je Datei; nur das Anlegen wartet kurz auf eine Sperre (E-K0-38)
  test.setTimeout(600_000);
  process.env.NODE_ENV = 'test';
  process.env.ZITADEL_ISSUER = 'https://zitadel.test';
  process.env.ZITADEL_PROJECT_ID = 'test-project';
  const db = await import('../../../packages/db/src/index.js');
  // In die Testdatenbank, nie in die lokale Entwicklungsdatenbank (wie die API-Tests)
  process.env.DATABASE_URL = db.testDatabaseUrl(db.databaseUrl());
  process.env.API_DATABASE_URL = db.testDatabaseUrl(db.apiDatabaseUrl());
  await db.ensureTestDatabase(db.databaseUrl());
  // Hollmann hat feste IDs: Dateien mit Hollmann laufen nacheinander, schon ab dem Einrichten der
  // Rolle (zwei gleichzeitige ALTER ROLE scheitern)
  // E-K0-38: eigene Kopie der Datenbank je Datei, Rolle gesetzt (hollmann-lock.ts)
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
    // Erst nach dem Schließen der API die eigene Datenbank löschen
    await unlock?.();
  }
});

// Anfragen, die beim Ende eines Tests noch laufen (etwa „Als Nächstes“), nicht als Fehler werten
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

/** Jede Anfrage der App geht an die echte API, mit dem Token der Demo-Sitzung aus dem Browser */
async function routeToRealApi(page: Page) {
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
}

const sideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const shot = async (page: Page, name: string, fullPage = true) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/gp-01-${name}.png`, fullPage });
  }
};

async function signIn(page: Page) {
  await routeToRealApi(page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

const rheintal = '4e0a0000-0000-7000-8000-000000000301';

for (const width of [1440, 390]) {
  test(`T4-05: Gemeinsamer Plan Rheintal (${width}): Version 2 gilt, Initiativen, Themen, Freigaben, ohne seitliches Scrollen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 900 : 1100 });
    await signIn(page);
    await page.goto(`/beziehungen/${rheintal}/plan`);
    const main = page.locator('#inhalt');
    await expect(
      main.getByRole('heading', { level: 1, name: 'Gemeinsamer Plan 2026' }),
    ).toBeVisible();
    await expect(main.locator('header')).toContainText(
      'Version 2 · gilt · freigegeben 12.01.2026 von beiden Seiten',
    );
    await expect(main.getByRole('link', { name: /Rheintal Elektronik/ }).first()).toHaveAttribute(
      'href',
      `/beziehungen/${rheintal}`,
    );
    const initiatives = main.getByRole('region', { name: 'Initiativen 2026 · 3' });
    await expect(initiatives).toContainText(/Preis Leiterplatten\s*Sara Ost · Tom Weber/);
    const topics = main.getByRole('region', { name: 'Themen ohne Initiative' });
    await expect(topics).toContainText(
      /Prognosen früher teilen\s*von Rheintal Elektronik, Kim Kaiser/,
    );
    // Z-b (Vorlage P-Freigabe): geparkte Themen mit der Version, seit der sie ruhen
    await expect(topics).toContainText(/Verpackung ohne Einweg\s*geparkt seit Version 1/);
    await expect(main.getByRole('region', { name: 'Freigabe' })).toContainText(
      /Interne Freigabe\s*Sponsor Mara Weiß · 09\.01\.2026/,
    );
    await expect(main.getByRole('region', { name: 'Scorecard im Plan' })).toContainText(
      /4 Kennzahlen/,
    );
    // E-K4-30 (K4-e.6): Bearbeiten auf den bisherigen Seiten, frühere Versionen bleiben lesbar
    await expect(main.getByRole('region', { name: 'Im Plan arbeiten' })).toContainText(
      /Themen sammeln und parken\s*Initiative anlegen\s*Freigaben und neue Version/,
    );
    await expect(main.getByRole('link', { name: /Alle Versionen/ })).toHaveAttribute(
      'href',
      `/lieferanten/${rheintal}/plan/versionen`,
    );
    await expect(main).not.toContainText(/T€|EBIT/);
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `plan-${width}`);
  });
}

// K4-e.6 (E-K4-30): Die alte Adresse des Plans führt auf den Gemeinsamen Plan
test('alte Adresse /lieferanten/<id>/plan führt auf den Gemeinsamen Plan', async ({ page }) => {
  await signIn(page);
  await page.goto(`/lieferanten/${rheintal}/plan`);
  await expect(page).toHaveURL(new RegExp(`/beziehungen/${rheintal}/plan$`));
  await expect(
    page.locator('#inhalt').getByRole('heading', { level: 1, name: 'Gemeinsamer Plan 2026' }),
  ).toBeVisible();
});

// K4-e.4 (nach Vorlage P-Initiative): Initiative aus dem Plan, Wirkung privat aus dem Wertkonto
for (const width of [1440, 390]) {
  test(`Initiative Preis Leiterplatten (${width}): Ziel und Nutzen, Meilensteine, Wirkung privat, Verlauf`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 900 : 1100 });
    await signIn(page);
    await page.goto(`/beziehungen/${rheintal}/plan`);
    const main = page.locator('#inhalt');
    await main
      .getByRole('region', { name: 'Initiativen 2026 · 3' })
      .getByRole('link', { name: /Preis Leiterplatten/ })
      .click();
    await expect(page).toHaveURL(/\/beziehungen\/[0-9a-f-]+\/initiativen\/[0-9a-f-]+$/);
    await expect(
      main.getByRole('heading', { level: 1, name: 'Preis Leiterplatten' }),
    ).toBeVisible();
    await expect(main.locator('header')).toContainText(
      'Initiative im Gemeinsamen Plan · Januar bis Dezember 2026 · geteilt mit Rheintal Elektronik',
    );
    await expect(
      main.getByRole('region', { name: 'Ziel und Nutzen · beide Seiten sehen das' }),
    ).toContainText(/Verantwortlich\s*Sara Ost · Tom Weber/);
    await expect(main).toContainText(/Jan\. bis Juni bestätigt, 8 % über Plan\s*56\sT€/);
    await expect(main).toContainText(/Juli bis September in Prüfung\s*24\sT€/);
    // E-K4-30: Bearbeiten und die Wirkung im Detail auf den bisherigen Seiten
    await expect(
      main.getByRole('link', { name: 'Meilensteine und Status bearbeiten' }),
    ).toHaveAttribute('href', /\/lieferanten\/[0-9a-f-]+\/plan\/initiativen\/[0-9a-f-]+$/);
    await expect(main.getByRole('link', { name: /Wirkung im Detail/ })).toHaveAttribute(
      'href',
      /\/lieferanten\/[0-9a-f-]+\/wirkung\/initiativen\/[0-9a-f-]+$/,
    );
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `initiative-${width}`);
  });
}
