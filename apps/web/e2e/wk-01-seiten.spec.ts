import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { lockHollmann } from './hollmann-lock.js';

// WK-01 (K4-b.3, K4-b.4): Ergebnisse und Wertkonto gegen die echte API im Demo-Mandanten Hollmann
// (Mo 23.11.2026), als Jan-Luka über die Demo-Sitzung (E-K0-05). Zahlen der Vorlagen Uebersicht,
// A-Uebersicht und W-Initiative; gesichert zählt im Zeitraum der Bestätigung (E-K4-9), je Wertart
// ohne Summe (T4-12). Bei 1440 und 390 px ohne seitliches Scrollen; mit UX_SHOTS entstehen Bilder.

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
  // Vier Dateien mit Hollmann warten nacheinander auf dieselbe Sperre (hollmann-lock.ts)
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
  unlock = await lockHollmann(db);
  await db.ensureApiRole(db.databaseUrl(), db.apiDatabaseUrl());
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
    await page.screenshot({ path: `${process.env.UX_SHOTS}/wk-01-${name}.png`, fullPage });
  }
};

async function signIn(page: Page) {
  await routeToRealApi(page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

test('Ergebnisse (1440): 412 von 600 T€, Mappe Preis Leiterplatten oben, Wertarten getrennt, Quartale, Wertkonto je Beziehung', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signIn(page);
  await page.goto('/wert');
  const main = page.locator('#inhalt');
  await expect(main.getByRole('heading', { level: 1, name: 'Ergebnisse' })).toBeVisible();
  await expect(main.locator('header')).toContainText(
    'Hollmann Antriebe · 2026 · Stand Mo 23.11. · nur vom Controlling bestätigte Werte zählen als gesichert',
  );
  // Als Nächstes: die Mappe in Prüfung (bis K4-c die Freigabe der Initiative)
  const next = main.locator('[data-slot="next-step"]');
  await expect(next).toContainText('Als Nächstes · Controlling wartet seit Fr 20.11.');
  await expect(next).toContainText(
    /Wirkung „Preis Leiterplatten“ für Juli bis September freigeben: 24\sT€ EBIT/,
  );
  await expect(next).toContainText('8 % über Plan');
  await expect(next.getByRole('link', { name: 'Freigabe öffnen' })).toHaveAttribute(
    'href',
    /\/lieferanten\/.+\/wirkung\/initiativen\/.+\/freigabe$/,
  );
  // Zusammengefasst von Reziproq: Satz, Spiegel, Läuft, Prüfen, Potenzial
  const summary = main.locator('[data-slot="so-what"]');
  await expect(summary).toContainText(/412\sT€ EBIT sind gesichert, 69 % des Jahresziels\./);
  await expect(summary.getByRole('img', { name: /Wert für euch: 412\sT€ EBIT/ })).toBeVisible();
  await expect(summary).toContainText('noch keine Schätzung');
  await expect(summary).toContainText(/Läuft\s*Guss: 180\sT€, 82 % des Ziels/);
  await expect(summary).toContainText(
    /Prüfen\s*Preis Leiterplatten Q3: 24\sT€ warten auf das Controlling/,
  );
  await expect(summary).toContainText(
    /Potenzial\s*Wertfinder: 2 Potenziale, 123\sT€ bis 153\sT€ EBIT/,
  );
  // Drei Wertarten nebeneinander, nie addiert (T4-12)
  const tiles = main.locator('[data-slot="tile"]');
  await expect(tiles).toHaveCount(3);
  await expect(tiles.nth(0)).toContainText(
    /EBIT gesichert\s*412\sT€\s*von 600\sT€ Ziel · 24\sT€ in Prüfung/,
  );
  await expect(tiles.nth(1)).toContainText(/Kostenvermeidung\s*85\sT€\s*2 Initiativen/);
  await expect(tiles.nth(2)).toContainText(
    /Cash, einmalig\s*120\sT€\s*1 Initiative · Working Capital/,
  );
  await expect(main).toContainText(
    'Die drei Wertarten stehen nebeneinander und werden nie addiert.',
  );
  await expect(main).not.toContainText(/617|618/);
  // EBIT je Quartal der Bestätigung (E-K4-9)
  const quarters = main.locator('[data-slot="chart-card"]');
  await expect(quarters).toContainText('EBIT gesichert je Quartal · 2026');
  await expect(quarters).toContainText(
    /Q1\s*64\sT€\s*Q2\s*98\sT€\s*Q3\s*141\sT€\s*Q4 bis heute\s*109\sT€/,
  );
  // Wertkonto je Beziehung: mit Ziel nach gesichert, die übrigen zusammen
  const accounts = main.getByRole('region', { name: 'Wertkonto je Beziehung' });
  const rows = accounts.getByRole('link');
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(0)).toContainText(
    /Nordwerk Guss\s*Guss · 3 Initiativen · Ziel 120\sT€\s*96\sT€/,
  );
  await expect(rows.nth(1)).toContainText(
    /Rheintal Elektronik\s*Leiterplatten · 3 Initiativen · Ziel 100\sT€ · Potenzial 123\sT€ bis 153\sT€\s*74\sT€/,
  );
  await expect(rows.nth(5)).toContainText(
    /Kessler Präzision\s*Drehteile · Ziel 250\sT€ · Plan nicht freigegeben\s*0\sT€/,
  );
  await expect(accounts.locator('[data-slot="row"]')).toContainText(
    /9 weitere Beziehungen\s*zusammen 140\sT€ EBIT gesichert/,
  );
  await expect(rows.nth(1)).toHaveAttribute('href', /^\/beziehungen\/.+\/wert$/);
  // Rechts: gebucht in offenen Monaten, Initiativen nach Reife
  await expect(main).toContainText(
    /Oktober bis heute\s*25\sT€ EBIT aus Bestellungen und Preisen gerechnet/,
  );
  await expect(main).toContainText(
    /R4 Umgesetzt\s*17\s*R5 Realisiert\s*3\s*R5 vergibt das Controlling\./,
  );
  // Keine Terminschiene (WK-01)
  await expect(main.getByRole('list', { name: /Termine und Fristen/ })).toHaveCount(0);
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'ergebnisse-1440');
});

test('Ergebnisse: Zeitraum Quartal und Seit Start stehen in der Adresse', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page);
  await page.goto('/wert');
  const main = page.locator('#inhalt');
  await main.locator('label', { hasText: 'Quartal' }).click();
  await expect(page).toHaveURL(/zeitraum=quartal/);
  await expect(main.locator('[data-slot="so-what"]')).toContainText(
    /109\sT€ EBIT sind in diesem Quartal gesichert\./,
  );
  await main.locator('label', { hasText: 'Seit Start' }).click();
  await expect(page).toHaveURL(/zeitraum=seit-start/);
  await expect(main.locator('[data-slot="so-what"]')).toContainText(
    /412\sT€ EBIT sind seit Start gesichert\./,
  );
});

test('Ergebnisse (390): nach Vorlage A-Uebersicht, ohne seitliches Scrollen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page);
  await page.goto('/wert');
  const main = page.locator('#inhalt');
  await expect(main.locator('header')).toContainText('2026 · Stand 23.11.');
  const next = main.locator('[data-slot="next-step"]');
  await expect(next).toContainText('Als Nächstes · Controlling wartet');
  await expect(next).toContainText(/Wirkung Preis Leiterplatten Q3 freigeben: 24\sT€/);
  await expect(main.locator('[data-slot="so-what"]')).toContainText(
    /EBIT gesichert, 69 % des Ziels · Kostenvermeidung 85\sT€ und Cash 120\sT€ getrennt/,
  );
  await expect(main.locator('[data-slot="tile"]').first()).toBeHidden();
  await expect(
    main.getByRole('region', { name: 'Wertkonto je Beziehung' }).getByRole('link'),
  ).toHaveCount(6);
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'ergebnisse-390');
});

test('Wertkonto Rheintal (1440): aus Ergebnisse, 74 von 100 T€, gebucht je Initiative, in Prüfung, Potenziale, „Was Rheintal sieht“', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signIn(page);
  await page.goto('/wert');
  const main = page.locator('#inhalt');
  await main
    .getByRole('region', { name: 'Wertkonto je Beziehung' })
    .getByRole('link', { name: /Rheintal Elektronik/ })
    .click();
  await expect(page).toHaveURL(/\/beziehungen\/[0-9a-f-]+\/wert$/);
  await expect(
    main.getByRole('heading', { level: 1, name: 'Wertkonto Rheintal Elektronik' }),
  ).toBeVisible();
  await expect(main.getByRole('link', { name: /Ergebnisse/ }).first()).toHaveAttribute(
    'href',
    '/wert',
  );
  await expect(main.locator('header')).toContainText(
    '2026 · nur für euch · Rheintal Elektronik sieht übernommene Themen und Initiativen, nie eure Zahlen',
  );
  await expect(main.locator('[data-slot="next-step"]')).toContainText(
    /Wirkung „Preis Leiterplatten“ für Juli bis September freigeben: 24\sT€ EBIT/,
  );
  const summary = main.locator('[data-slot="so-what"]');
  await expect(summary).toContainText(/74\sT€ von 100\sT€ sind gesichert\./);
  await expect(summary).toContainText(
    /Gesichert\s*Preis Leiterplatten 56\sT€, Logistik bündeln 12\sT€, Fehlerkosten senken 6\sT€/,
  );
  await expect(summary).toContainText(/Prüfen\s*Preis Leiterplatten Juli bis September: 24\sT€/);
  await expect(summary).toContainText('noch keine Schätzung');
  const booked = main.getByRole('region', { name: 'Gebucht 2026 · EBIT' });
  await expect(booked.getByRole('link')).toHaveCount(4);
  await expect(booked.getByRole('link').nth(0)).toContainText(
    /Preis Leiterplatten\s*R4 Umgesetzt · \(Preis alt − Preis neu\) × Menge · Jan\. bis Juni bestätigt, 8 % über Plan\s*56\sT€/,
  );
  await expect(booked.getByRole('link').nth(1)).toContainText(
    /Logistik bündeln\s*R5 Realisiert · Zwei Lieferungen je Woche statt fünf\s*12\sT€/,
  );
  await expect(booked.getByRole('link').nth(3)).toContainText(
    /In Prüfung\s*Preis Leiterplatten Juli bis September\s*24\sT€/,
  );
  const potentials = main.getByRole('region', { name: /^Potenziale · Wertfinder vom/ });
  await expect(potentials.getByRole('link')).toHaveCount(2);
  await expect(potentials).toContainText(
    /Preisgleitklausel Kupfer\s*Sicherheit mittel\s*60\sT€ bis 90\sT€ EBIT/,
  );
  await expect(main).toContainText(/Was Rheintal Elektronik sieht\s*nie Zahlen/);
  await expect(main).toContainText(
    'Nie eure Werte, Rechenwege, Spannen oder die Schätzung für Rheintal Elektronik.',
  );
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'wertkonto-1440');
});

test('Wertkonto Rheintal (390): ohne seitliches Scrollen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signIn(page);
  await page.goto('/wert');
  await page
    .locator('#inhalt')
    .getByRole('region', { name: 'Wertkonto je Beziehung' })
    .getByRole('link', { name: /Rheintal Elektronik/ })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Wertkonto Rheintal Elektronik' }),
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'wertkonto-390');
});
