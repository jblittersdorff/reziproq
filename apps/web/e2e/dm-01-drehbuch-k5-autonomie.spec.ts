import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// DM-01 Drehbuch K5 „Autonomie wird verdient“ (K5-f.4, AU-01) gegen die echte API mit Hollmann,
// Rolle Jan-Luka: Regie „Annahmequote setzen“; Heute bietet „Mehr Spielraum für Routineantworten?“,
// die Mappe nimmt an. Regie spielt die Mail mit dem 8D-Bericht ein; Reziproq bestätigt den Empfang
// selbst, gekennzeichnet „Von Reziproq für Hollmann Antriebe“. Zurücknehmen in Erledigt setzt die
// Stufe auf Vorbereiten, und Heute sagt warum (T5-21). Mit UX_SHOTS entstehen Bilder.

test.use({ locale: 'de-DE', colorScheme: 'light' });
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };
type ApiEnv = { DEMO_SESSIONS: string; WEB_APP_URL: string };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: ApiEnv | undefined;
let envBefore: ApiEnv | undefined;

test.beforeAll(async () => {
  test.setTimeout(600_000);
  process.env.NODE_ENV = 'test';
  process.env.ZITADEL_ISSUER = 'https://zitadel.test';
  process.env.ZITADEL_PROJECT_ID = 'test-project';
  const db = await import('../../../packages/db/src/index.js');
  process.env.DATABASE_URL = db.testDatabaseUrl(db.databaseUrl());
  process.env.API_DATABASE_URL = db.testDatabaseUrl(db.apiDatabaseUrl());
  await db.ensureTestDatabase(db.databaseUrl());
  // E-K0-38: eigene Kopie der Datenbank je Datei (hollmann-lock.ts)
  unlock = await lockHollmann(db);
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
  // Aufräumen der Demo-Daten dauert unter Last länger als die üblichen 30 s
  test.setTimeout(120_000);
  if (apiEnv && envBefore) Object.assign(apiEnv, envBefore);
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

const shot = async (page: Page, name: string) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/drehbuch-k5-autonomie-${name}.png`,
      fullPage: true,
    });
  }
};

const regie = async (page: Page) => {
  await page.keyboard.press('Alt+KeyD');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
};

async function signInAs(page: Page, person: string) {
  await page.goto(`/demo/als/${person}`);
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

test('Drehbuch K5 „Autonomie wird verdient“: Angebot, Annehmen, Reziproq bestätigt selbst, Zurücknehmen setzt zurück', async ({
  context,
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-jan-luka');
  const main = page.locator('#inhalt');

  await test.step('Regie „Annahmequote setzen“; Heute bietet mehr Spielraum', async () => {
    await regie(page);
    await page.getByRole('button', { name: 'Annahmequote setzen' }).click();
    await expect(page.getByText(/^Annahmequote gesetzt: Jan-Luka hat 45 von 46/)).toBeVisible();
    await page.goto('/heute?ansicht=alles');
    const offer = main.getByRole('link', { name: /Mehr Spielraum für Routineantworten\?/ });
    await expect(offer).toBeVisible();
    await offer.click();
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(
      'Mehr Spielraum für Routineantworten?',
    );
    await shot(page, '1-mappe');
    await main.getByRole('button', { name: 'Annehmen' }).click();
    await expect(main.getByText(/angenommen\. Es gilt „Erledigen“/)).toBeVisible();
  });

  await test.step('Regie spielt die Mail mit dem 8D-Bericht ein; Reziproq bestätigt selbst', async () => {
    await regie(page);
    await page.getByRole('button', { name: 'Mail mit 8D-Bericht' }).click();
    await expect(page.getByText(/^Mail mit 8D-Bericht ist da/)).toBeVisible();
    await page.goto('/erledigt');
    await expect(
      main.getByRole('heading', { level: 1, name: 'Erledigt im Hintergrund' }),
    ).toBeVisible();
    const reply = main
      .locator('[data-slot="row"]')
      .filter({ hasText: 'Empfang bestätigt an Nils Ott („8D-Bericht Charge 4711“)' });
    await expect(reply).toHaveCount(1);
    await expect(reply).toContainText('als Nachricht von Reziproq');
    await shot(page, '2-erledigt');

    // T5-21: Zurücknehmen hält die Mail an und setzt die Stufe zurück
    await reply.getByRole('button', { name: 'Zurücknehmen' }).click();
    await expect(reply.getByText('zurückgenommen')).toBeVisible();
  });

  await test.step('Mein Agent wieder auf Vorbereiten; Heute sagt warum', async () => {
    await page.goto('/mein-agent');
    const level = main.getByRole('group', {
      name: 'Wie viel Reziproq bei „Routineantworten“ selbst tut',
    });
    await expect(level.getByRole('radio', { name: 'Vorbereiten' })).toBeChecked();
    await page.goto('/heute?ansicht=alles');
    await expect(
      main.getByRole('link', { name: /Routineantworten wieder auf Vorbereiten/ }),
    ).toBeVisible();
    await shot(page, '3-heute');
  });
});
