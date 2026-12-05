import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// SZ-01 (K8-c.2, Vorlagen K8-Anteile, K8-Szenarien, K8-Mobil) gegen die echte API mit Hollmann:
// Regie „Stand laden: nach Freigabe“, Station Mo 18.01.2027, „Erstmuster Moldau verschoben“. Sara
// Ost hat in Heute „Anteile Leiterplatten 2028 anpassen“; die Mappe zeigt A bis C nebeneinander, B
// empfohlen; das Blatt „Szenarien“ zeigt Rechner und Belastungsprobe; B entscheiden mit Token.
// K8-c.3 (Vorlage K8-Weitergabe): Jan-Luka hat danach zwei der fünf Entwürfe in Kurz prüfen, rechts
// alle mit Person; Übernehmen des Mandats führt in die Mappe des Mandats.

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
      path: `${process.env.UX_SHOTS}/sz-01-${name}.png`,
      fullPage: true,
    });
  }
};

test('Anteile anpassen (1440): Mappe, Szenarien, B entscheiden', async ({ context, page }) => {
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

  await page.goto('/heute?ansicht=alles');
  await page
    .locator('#inhalt')
    .getByRole('link', { name: /Anteile Leiterplatten 2028 anpassen/ })
    .first()
    .click({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/mappe\/anteile\//);
  const main = page.locator('#inhalt');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Anteile Leiterplatten 2028 anpassen',
  );
  await expect(main).toContainText('Ohne Änderung fehlen bis zu 14 % Kapazität.');
  await expect(main).toContainText('A · Abwarten');
  await expect(main).toContainText('86 % Versorgung 2028 · 21 % Einzelquelle');
  await expect(main).toContainText('B · Rheintal überbrückt');
  await expect(main).toContainText(
    '97 % Versorgung 2028 · 14 % Einzelquelle · −19 T€ EBIT im Jahr',
  );
  await expect(main).toContainText('C · Weser PCB als zweite Quelle');
  await expect(main).toContainText('Empfohlen');
  await expect(main).toContainText('Regel verletzt');
  await expect(main).toContainText('werden nie verrechnet');
  await expect(main).toContainText('Was aus B folgt · 5 Entwürfe für die Zuständigen');
  await shot(page, 'mappe-1440');

  await main.getByRole('button', { name: 'Szenarien rechnen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Anteile 2028 durchrechnen' });
  await expect(sheet).toContainText('Belastungsprobe für B');
  await expect(sheet).toContainText('Donau Print fällt schon Q3/2027 aus');
  await expect(sheet).toContainText('Was der Rechner nicht tut');
  await shot(page, 'szenarien-1440');
  await sheet.getByRole('button', { name: 'Schließen' }).click();

  await main.getByRole('button', { name: 'B entscheiden' }).click();
  await expect(main).toContainText(/Entschieden: B, von Sara Ost am/);
});

test('Anteile anpassen (390): Mappe ohne seitliches Scrollen', async ({ context, page }) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 390, height: 900 });
  await useRealApi(context, page);
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { sql } = await import('../../../packages/db/src/index.js');
  const runs = await testApp.adminDb.execute<{ id: string }>(
    sql`select id from scenario_run order by run_at desc limit 1`,
  );
  const runId = runs.rows[0]?.id;
  expect(runId).toBeDefined();
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto(`/mappe/anteile/${runId}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Anteile Leiterplatten 2028 anpassen',
  );
  await expect(page.locator('#inhalt')).toContainText(/Entschieden: B/);
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'mappe-390');
});

test('Weitergabe (1440, 390): Kurz prüfen bei Jan-Luka, Mandat übernehmen', async ({
  context,
  page,
}) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await useRealApi(context, page);
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { sql } = await import('../../../packages/db/src/index.js');
  const drafts = await testApp.adminDb.execute<{ id: string }>(sql`
    select id from ai_draft where kind = 'cascade_draft' and status = 'draft'
      and content::jsonb ->> 'kind' = 'mandat'
    order by created_at desc limit 1`);
  const draftId = drafts.rows[0]?.id;
  expect(draftId).toBeDefined();
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto(`/kurz-pruefen?entwurf=${draftId}`);
  const main = page.locator('#inhalt');
  await expect(main).toContainText(
    'Aus der Entscheidung „Anteile Leiterplatten 2028“ von Sara Ost',
    { timeout: 30_000 },
  );
  await expect(main).toContainText('2 von 5 Entwürfen sind für dich');
  await expect(main).toContainText(
    'Mandat Rheintal Elektronik: Menge bis 56 % befristet bis 31.12.2028',
  );
  await expect(main).toContainText('Rheintal Elektronik · Mandat · aus Entscheidung B');
  await expect(main).toContainText('Alle Entwürfe aus der Entscheidung · 5');
  await expect(main).toContainText('Tom Berg');
  await expect(main).toContainText('Paul Hahn');
  await expect(main).toContainText('Was Rheintal Elektronik sieht');
  await page.waitForLoadState('networkidle');
  await shot(page, 'weitergabe-1440');
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'weitergabe-390');
  await page.setViewportSize({ width: 1440, height: 1100 });
  await main.getByRole('button', { name: 'Übernehmen', exact: true }).first().click();
  await expect(page).toHaveURL(/\/mappe\/mandat\//, { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
});
