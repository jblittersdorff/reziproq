import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// LA-01 KN-50 (K5-e.5, T5-LA4) gegen die echte API mit Hollmann: Kim Kaiser sieht auf Heute den
// Entwurf der Selbstauskunft für Halder (Vorlage L5-Heute), prüft ihn in Kurz prüfen (je Antwort die
// Fundstelle, drei Fragen offen und markiert) und sendet ihn an Halder. Mein Agent und Erledigt
// zeigen die Aufgaben des Lieferanten. Bei 1440 und 390 px ohne seitliches Scrollen; mit UX_SHOTS
// entstehen Bilder.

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
  // Aufräumen der Demo-Daten dauert unter Last länger als die üblichen 30 s
  test.setTimeout(120_000);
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

// Anfragen, die beim Ende eines Tests noch laufen, nicht als Fehler werten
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

const shot = async (page: Page, name: string) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/la-01-${name}.png`, fullPage: true });
  }
};

async function signInAs(page: Page, person: string) {
  await page.goto(`/demo/als/${person}`);
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

test('Selbstauskunft: Kim prüft die vorausgefüllten Antworten mit Fundstelle und sendet sie an Halder', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await routeToRealApi(page);
  await signInAs(page, 'rheintal-kim-kaiser');
  await page.goto('/heute');
  const main = page.locator('#inhalt');

  // Heute (Vorlage L5-Heute): Kurz prüfen mit dem Entwurf, darunter Erledigt im Hintergrund
  const review = main.getByRole('region', { name: /^Kurz prüfen · 1 Entwurf/ });
  await expect(review).toBeVisible();
  await expect(
    review.getByRole('link', { name: /Selbstauskunft für Halder Maschinenbau/ }),
  ).toContainText('Halder Maschinenbau · 31 von 34 Fragen aus euren Unterlagen vorausgefüllt');
  await expect(main.getByRole('link', { name: /Erledigt im Hintergrund · 0/ })).toBeVisible();
  await shot(page, 'heute-1440');

  await review.getByRole('link', { name: 'Durchgehen' }).click();
  await expect(page).toHaveURL(/\/kurz-pruefen$/);
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Kurz prüfen');
  await expect(
    main.getByRole('heading', { level: 2, name: 'Selbstauskunft für Halder Maschinenbau' }),
  ).toBeVisible();
  await expect(main.getByText('Halder Maschinenbau · Selbstauskunft')).toBeVisible();
  await expect(
    main.getByText('31 von 34 Fragen aus euren Unterlagen vorausgefüllt, je mit Fundstelle.'),
  ).toBeVisible();
  await expect(main.getByText('Erbeten von Henrik Lang, bis Fr 11.12.')).toBeVisible();
  // T5-LA4: offene Fragen bleiben leer und markiert
  await expect(
    main.getByText('3 Fragen offen: bleiben leer, bis du sie beantwortest'),
  ).toBeVisible();
  for (const open of [
    'Zertifizierung nach ISO 27001',
    'Zertifizierung nach ISO 45001',
    'Audit durch Dritte zu Sozialstandards',
  ]) {
    await expect(main.getByText(open, { exact: true }).first()).toBeVisible();
  }
  // Je Antwort die Fundstelle, eingeklappt je Abschnitt
  await main.getByText('Qualität · 8 von 8').click();
  await expect(main.getByText('Ja, ISO 9001:2015, gültig bis 14.03.2028')).toBeVisible();
  await expect(main.getByText('Quelle: ISO-9001-Zertifikat, Seite 1')).toBeVisible();
  // Rechts: was Senden bewirkt; nie automatisch
  await expect(
    page.getByText(
      'Halder Maschinenbau bekommt die Antworten in eurer gemeinsamen Akte; offene Fragen bleiben leer.',
    ),
  ).toBeVisible();
  await expect(main.getByText('Eure Unterlagen (23), Fundstelle je Antwort')).toBeVisible();
  // Senden nur mit dem Knopf: Enter übernimmt hier nicht
  await main.getByText('Qualität · 8 von 8').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { sql } = await import('../../../packages/db/src/index.js');
  const responses = async () =>
    (
      await testApp?.adminDb.execute<{ n: number }>(
        sql`select count(*)::int as n from self_assessment_response`,
      )
    )?.rows[0]?.n;
  expect(await responses()).toBe(0);
  await expect(main.getByText('Senden nur mit dem Knopf · V verwirft')).toBeVisible();
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'kurz-pruefen-1440');

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'kurz-pruefen-390');
  await page.setViewportSize({ width: 1440, height: 1100 });

  // Senden nur durch Kim
  await main.getByRole('button', { name: 'An Halder Maschinenbau senden' }).click();
  await expect(main.getByText('Alles geprüft. 1 von 1 übernommen.')).toBeVisible();
  await expect(
    main.getByText(
      'Gesendetes sieht der Kunde in eurer gemeinsamen Akte. Alles andere bleibt bei euch.',
    ),
  ).toBeVisible();
  expect(await responses()).toBe(1);

  // Mein Agent beim Lieferanten: die Aufgaben aus LA-01
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', {
      name: 'Mein Agent',
    })
    .click();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Mein Agent');
  const tasks = main.getByRole('region', { name: 'Aufgaben von Reziproq' });
  await expect(tasks.getByText('Reibung und Deals', { exact: true })).toBeVisible();
  await expect(tasks.getByText('Formulare und Selbstauskünfte', { exact: true })).toBeVisible();
  await expect(main.getByText('Senden an den Kunden')).toBeVisible();
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'mein-agent-1440');

  // Erledigt beim Lieferanten: die eigenen Aufgaben
  await page.goto('/erledigt');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Erledigt im Hintergrund');
  await expect(
    main.getByText('Formulare und Selbstauskünfte', { exact: true }).first(),
  ).toBeVisible();
  expect(await sideScroll(page)).toBe(0);
});
