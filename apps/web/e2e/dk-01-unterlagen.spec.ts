import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { lockHollmann } from './hollmann-lock.js';

// KI-18 schlank (K3-d.1, T3-07, E-K3-23) als E2E-Test gegen die echte API im Demo-Mandanten
// Hollmann: Jan-Luka gibt die Agenda des JBP Rheintal frei und lädt den Kapazitätsplan von Rheintal
// (PPTX, 6 Folien, eine ausgeblendet, Folie 3 mit Hausschrift) in Vorbereiten hoch. Reziproq liest
// ihn und ordnet ihn Punkt 6 zu; privat mit Schloss, umhängbar. Telefonbreite ohne Seitwärtsscrollen.

test.use({
  locale: 'de-DE',
  colorScheme: 'light',
  viewport: { width: 1440, height: 1000 },
  actionTimeout: 15_000,
});
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };
type ApiEnv = { DEMO_SESSIONS: string; WEB_APP_URL: string };

/** JBP mit Rheintal Elektronik im Seed (hollmann.ts, nid 501) */
const jbp = '4e0a0000-0000-7000-8000-000000000501';
let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: ApiEnv | undefined;
let envBefore: ApiEnv | undefined;

test.beforeAll(async () => {
  // Die Dateien mit Hollmann warten nacheinander auf dieselbe Sperre (hollmann-lock.ts)
  test.setTimeout(600_000);
  process.env.NODE_ENV = 'test';
  process.env.ZITADEL_ISSUER = 'https://zitadel.test';
  process.env.ZITADEL_PROJECT_ID = 'test-project';
  const db = await import('../../../packages/db/src/index.js');
  process.env.DATABASE_URL = db.testDatabaseUrl(db.databaseUrl());
  process.env.API_DATABASE_URL = db.testDatabaseUrl(db.apiDatabaseUrl());
  await db.ensureTestDatabase(db.databaseUrl());
  unlock = await lockHollmann(db);
  await db.ensureApiRole(db.databaseUrl(), db.apiDatabaseUrl());
  const { startTestApp } = (await import(
    new URL('../../api/dist/testing/test-app.js', import.meta.url).href
  )) as { startTestApp: () => Promise<BrowserTestApp> };
  apiEnv = (
    (await import(new URL('../../api/dist/config/env.js', import.meta.url).href)) as {
      env: ApiEnv;
    }
  ).env;
  envBefore = { DEMO_SESSIONS: apiEnv.DEMO_SESSIONS, WEB_APP_URL: apiEnv.WEB_APP_URL };
  apiEnv.DEMO_SESSIONS = 'true';
  apiEnv.WEB_APP_URL = 'http://localhost:5174';
  testApp = await startTestApp();
  await db.seedHollmann(testApp.adminDb, { nodeEnv: 'test' });
});

test.afterAll(async () => {
  if (apiEnv && envBefore) Object.assign(apiEnv, envBefore);
  if (!testApp) return;
  try {
    const { hollmann, sql } = await import('../../../packages/db/src/index.js');
    const orgs = (
      await testApp.adminDb.execute<{ id: string }>(
        sql`select app_demo_orgs_von(${hollmann.org.id}::uuid) as id`,
      )
    ).rows.map((row) => row.id);
    await testApp.adminDb.execute(sql`select app_demo_leeren(${hollmann.org.id}::uuid)`);
    if (orgs.length > 0) {
      await testApp.adminDb.execute(sql`delete from organization where id in ${orgs}`);
    }
  } finally {
    await unlock?.();
    await testApp.close();
  }
});

/** Jede Anfrage an die echte API */
async function useRealApi(context: BrowserContext, page: Page) {
  await fakeZitadel(page);
  await context.route('**/api/**', async (route) => {
    if (!testApp) throw new Error('Die API für den Test läuft nicht.');
    const url = new URL(route.request().url());
    const postData = route.request().postDataBuffer();
    try {
      const response = await route.fetch({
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

const shot = async (page: Page, name: string, fullPage = true) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/dk-01-${name}.png`, fullPage });
  }
};

test('K3-d.1: Unterlage hochladen, Reziproq ordnet sie Punkt 6 zu', async ({ page, context }) => {
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto(`/termine/${jbp}?phase=vorbereiten`);
  const main = page.locator('#inhalt');

  await test.step('Agenda freigeben (Drehbuch K3 Schritt 2), damit die Punkte im Termin stehen', async () => {
    await main
      .locator('[data-slot="next-card"]')
      .getByRole('button', { name: 'Agenda freigeben' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Agenda freigeben' });
    await dialog.getByRole('button', { name: 'Freigeben' }).click();
    await expect(main.getByRole('region', { name: 'Agenda · geteilt' })).toBeVisible();
  });

  await test.step('Kapazitätsplan hochladen: Punkt 6, zugeordnet von Reziproq, Folie 3 prüfen', async () => {
    const group = main.getByRole('region', { name: 'Unterlagen' });
    // K3-d.2: Den Qualitätsbericht aus dem Seed hat Reziproq mit der Agenda Punkt 2 zugeordnet
    await expect(group).toContainText('PDF · 4 Seiten · Punkt 2 · zugeordnet von Reziproq');
    const { rheintalCapacityPlan } = (await import(
      new URL('../../api/dist/testing/sample-files.js', import.meta.url).href
    )) as { rheintalCapacityPlan: () => Uint8Array };
    await group.locator('input[type="file"]').setInputFiles({
      name: 'Rheintal_Kapazitaet_2028.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      buffer: Buffer.from(rheintalCapacityPlan()),
    });
    await expect(group).toContainText('Kapazitätsplan 2028');
    await expect(group).toContainText(
      'PowerPoint · 5 von 6 Folien · Punkt 6 · zugeordnet von Reziproq · Folie 3: Schrift ersetzt, prüfen',
    );
    await expect(group.getByText('privat', { exact: true })).toBeVisible();
    await expect(group.getByLabel('Punkt für Kapazitätsplan 2028')).toHaveValue(/.+/);
  });

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.waitForLoadState('networkidle');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
    await main.getByRole('region', { name: 'Unterlagen' }).scrollIntoViewIfNeeded();
    await shot(page, `unterlagen-${width}`, false);
  }
});
