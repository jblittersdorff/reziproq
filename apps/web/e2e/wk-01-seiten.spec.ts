import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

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
    await page.screenshot({ path: `${process.env.UX_SHOTS}/wk-01-${name}.png`, fullPage });
  }
};

async function signIn(page: Page) {
  await routeToRealApi(page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

test('T4-01, T4-02: Ergebnisse (1440): 412 von 600 T€, Mappe Preis Leiterplatten oben, Wertarten getrennt, Quartale, Wertkonto je Beziehung', async ({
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
  // Als Nächstes: die Mappe in Prüfung; Jan-Luka gibt frei, also mit „Morgen erinnern“ (K4-c.5)
  const next = main.locator('[data-slot="next-step"]');
  await expect(next.getByRole('button', { name: 'Morgen erinnern' })).toBeVisible();
  await expect(next).toContainText('Als Nächstes · Controlling wartet seit Fr 20.11.');
  await expect(next).toContainText(
    /Wirkung „Preis Leiterplatten“ für Juli bis September freigeben: 24\sT€ EBIT/,
  );
  await expect(next).toContainText('8 % über Plan');
  await expect(next.getByRole('link', { name: 'Mappe öffnen' })).toHaveAttribute(
    'href',
    /^\/mappe\/wert\/[0-9a-f-]{36}$/,
  );
  // Zusammengefasst von Reziproq: Satz, Spiegel, Läuft, Prüfen, Potenzial
  const summary = main.locator('[data-slot="so-what"]');
  // K4-d.3b (E-K4-10, E-K4-22): mit der Schätzung für die Lieferanten
  await expect(summary).toContainText(
    /412\sT€ EBIT sind gesichert, 69 % des Jahresziels\. Eure Lieferanten haben 2026 geschätzt 120\sT€ bis 180\sT€ Wert von euch bekommen\./,
  );
  await expect(summary.getByRole('img', { name: /Wert für euch: 412\sT€ EBIT/ })).toBeVisible();
  await expect(summary).toContainText(/≈ 120\sT€ bis 180\sT€/);
  await expect(summary).toContainText(/Läuft\s*Guss: 180\sT€, 82 % des Ziels/);
  await expect(summary).toContainText(
    /Prüfen\s*Preis Leiterplatten Q3: 24\sT€ warten auf das Controlling/,
  );
  // K4-d.3b (Vorlage Uebersicht): alle offenen Potenziale, EBIT mittel oder hoch, Kessler ohne Plan
  await expect(summary).toContainText(
    /Potenzial\s*Wertfinder: 11 Potenziale, 0,6 bis 0,9 Mio\. € EBIT, davon 4 bei Kessler Präzision ohne freigegebenen Plan/,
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
    /Nordwerk Guss\s*Guss · 3 Initiativen · Ziel 120\sT€\s*96\sT€\s*≈ 30\sT€ bis 45\sT€/,
  );
  await expect(rows.nth(1)).toContainText(
    /Rheintal Elektronik\s*Leiterplatten · 3 Initiativen · Ziel 100\sT€ · Potenzial 123\sT€ bis 153\sT€\s*74\sT€/,
  );
  await expect(rows.nth(5)).toContainText(
    /Kessler Präzision\s*Drehteile · Ziel 250\sT€ · Potenzial 210\sT€ bis 320\sT€ · Plan nicht freigegeben\s*0\sT€/,
  );
  await expect(accounts.locator('[data-slot="row"]')).toContainText(
    /9 weitere Beziehungen\s*zusammen 140\sT€ EBIT gesichert/,
  );
  await expect(rows.nth(1)).toHaveAttribute('href', /^\/beziehungen\/.+\/wert$/);
  // K4-d.3b (KN-16): rechts die Reibung der Beziehung mit den meisten Eilabrufen
  await expect(main.getByRole('region', { name: 'Reibung' })).toContainText(
    /23 Eilabrufe bei Rheintal Elektronik, geschätzt 70\sT€ bis 100\sT€ Kosten dort/,
  );
  // Rechts: gebucht in offenen Monaten, Initiativen nach Reife
  await expect(main).toContainText(
    /Oktober bis heute\s*24\sT€ EBIT aus Bestellungen und Preisen gerechnet/,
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

test('T4-03, T4-04: Wertkonto Rheintal (1440): aus Ergebnisse, 74 von 100 T€, gebucht je Initiative, in Prüfung, Potenziale, „Was Rheintal sieht“', async ({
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
  await expect(summary).toContainText(
    /74\sT€ von 100\sT€ sind gesichert\. Für Rheintal Elektronik ist 2026 deutlich weniger herausgekommen als für euch\./,
  );
  await expect(summary).toContainText(
    /Gesichert\s*Preis Leiterplatten 56\sT€, Logistik bündeln 12\sT€, Fehlerkosten senken 6\sT€/,
  );
  await expect(summary).toContainText(/Prüfen\s*Preis Leiterplatten Juli bis September: 24\sT€/);
  // K4-d.3b (Vorlage W-Initiative): Spiegel mit Schätzung und Ausgleich aus dem Wertfinder
  await expect(summary).toContainText(/≈ 20\sT€ bis 35\sT€/);
  await expect(summary).toContainText(
    /Ausgleich\s*Prognose gegen Preis und Lieferzeit bringt Rheintal Elektronik geschätzt 7\sT€ bis 37\sT€ netto/,
  );
  await expect(
    main.getByRole('region', { name: 'Reibung · was Rheintal Elektronik Geld kostet' }),
  ).toContainText(
    /23 Eilabrufe in 12 Monaten, geschätzt 70\sT€ bis 100\sT€ Kosten bei Rheintal Elektronik\./,
  );
  await expect(main.getByRole('region', { name: 'Was der Wertfinder geprüft hat' })).toContainText(
    /9 Hebel · 4 Marktsignale · 2 Datenlücken/,
  );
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
  // K4-d.2 (Vorlage W-Initiative): Prognose, Kupfer, Starrflex (niedrig), Konsignationslager (Cash)
  await expect(potentials.getByRole('link')).toHaveCount(4);
  await expect(potentials).toContainText(
    /Preisgleitklausel Kupfer\s*Sicherheit mittel\s*60\sT€ bis 90\sT€ EBIT/,
  );
  // K4-c.6 (E-K4-19): Zielkarte im Wertkonto
  await expect(main.getByRole('region', { name: 'Ziel 2026' })).toContainText(/100\sT€ EBIT/);
  await expect(main).toContainText(/Was Rheintal Elektronik sieht\s*nie Zahlen/);
  await expect(main).toContainText(
    'Nie eure Werte, Rechenwege, Spannen oder die Schätzung für Rheintal Elektronik.',
  );
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'wertkonto-1440');
  // K4-d.3b (T4-04, E-K0-01): das Potenzial öffnet als Blatt mit Rechenweg der Wert-Engine
  await potentials.getByRole('link', { name: /Prognose gegen Preis und Lieferzeit/ }).click();
  await expect(page).toHaveURL(/\/beziehungen\/[0-9a-f-]+\/wert\?potenzial=[0-9a-f-]+$/);
  const sheet = page.getByRole('dialog', { name: 'Prognose gegen Preis und Lieferzeit' });
  await expect(sheet.getByRole('region', { name: 'Rechenweg · Wert-Engine' })).toContainText(
    /Eilabrufe in 12 Monaten/,
  );
  await expect(sheet.getByRole('region', { name: 'Nutzen für beide Seiten' })).toContainText(
    /Für Rheintal Elektronik, geschätzt/,
  );
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'wertkonto-potenzial-1440');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/beziehungen\/[0-9a-f-]+\/wert$/);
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

// K4-c.3 (Vorlage W-Pruefung): die Mappe „Wirkung freigeben“; ändert den Stand, deshalb zuletzt
// K4-c.6 (E-K4-19, nach Regeln): Einstellungen „Wert“ mit Jahresziel und Empfänger Controlling
// K4-d.4 (E-K4-23, nach Vorlagen K1-Mappe und K1-Warum): Wertpotenzial fürs JBP aus Heute, Ansicht
// Alles (Rang 4 nach der Punktzahl), mit Mappe und Warum; nur lesen, der Stand bleibt
for (const width of [1440, 390]) {
  test(`Mappe Wertpotenzial fürs JBP (${width}): aus Heute, Empfehlung, Spiegel, Optionen, Warum mit Rechenweg`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 900 : 1100 });
    await signIn(page);
    await page.goto('/heute?ansicht=alles');
    const main = page.locator('#inhalt');
    await main
      .getByRole('link', { name: /Wertpotenzial fürs JBP: Prognose gegen Preis und Lieferzeit/ })
      .click();
    await expect(page).toHaveURL(/\/mappe\/potenzial\/[0-9a-f-]+$/);
    await expect(
      main.getByRole('heading', { level: 1, name: 'Wertpotenzial fürs JBP entscheiden' }),
    ).toBeVisible();
    await expect(main.locator('header')).toContainText(
      'Rheintal Elektronik · Leiterplatten · JBP am Freitag, 04.12.',
    );
    await expect(main.locator('[data-slot="next-step"]')).toContainText(
      'Als Thema ins JBP übernehmen und Rheintal Elektronik vorab um eine Kostenspanne bitten',
    );
    await expect(main.locator('[data-slot="so-what"]')).toContainText(
      'Prognose gegen Preis bringt beiden Seiten mehr als eine reine Preisrunde.',
    );
    await expect(main.getByRole('region', { name: 'Optionen' })).toContainText(
      /B · Erst mit Rheintal Elektronik sprechen\s*Gespräch vor dem 27\.11\., dann entscheiden\s*kostet 4 Tage/,
    );
    await expect(main.getByRole('region', { name: 'So geht es weiter' })).toContainText(
      /Reziproq findet das Potenzial\s*23\.11\., 06:10 · Wertfinder/,
    );
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `potenzial-mappe-${width}`);
    await main.getByRole('link', { name: /Herleitung und Quellen · 4/ }).click();
    await expect(page).toHaveURL(/\/warum\/[0-9a-f-]+$/);
    await expect(main.getByRole('heading', { level: 1, name: /^Warum 63\sT€\?$/ })).toBeVisible();
    await expect(main.getByRole('region', { name: 'Rechenweg · Wert-Engine' })).toContainText(
      /4,2 Mio\. €.*× 1,5 %.*= 63\sT€ EBIT/,
    );
    await expect(
      main.getByRole('region', { name: 'Schätzung für Rheintal Elektronik · nur für dich' }),
    ).toContainText(/23.*≈ 70\sT€ bis 100\sT€.*≈ \+7\sT€ bis 37\sT€/);
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `potenzial-warum-${width}`);
  });
}

for (const width of [1440, 390]) {
  test(`Einstellungen Wert (${width}): ohne Jahresziel die Summe der Ziele, Empfänger Nina Graf, ohne seitliches Scrollen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    await page.goto('/einstellungen/wert');
    const main = page.locator('#inhalt');
    await expect(main.getByRole('heading', { level: 1, name: 'Wert' })).toBeVisible();
    await expect(main.getByRole('region', { name: 'Jahresziel EBIT 2026' })).toContainText(
      'Ohne Jahresziel zählt Ergebnisse die Ziele je Beziehung zusammen.',
    );
    await expect(main.getByRole('region', { name: 'Empfänger Controlling' })).toContainText(
      'Nina Graf',
    );
    // K4-f.2 (WB-01, E-K4-32): Empfängerin des Wertberichts; ändern dürfen Admins
    await expect(main.getByRole('region', { name: 'Empfänger Wertbericht' })).toContainText(
      'Mara Weiß',
    );
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `einstellungen-${width}`);
  });
}

// WB-01 (K4-f.2, nach Vorlage K4-Wertbericht): Bericht Oktober als Entwurf am 23.11. (E-K0-34) aus
// Ergebnisse; Jan-Luka liest, Sara Ost sendet (E-K4-32)
for (const width of [1440, 390]) {
  test(`T4-10: Wertbericht Oktober (${width}): Entwurf mit Kernaussage und fünf Punkten, wer sendet, ohne seitliches Scrollen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 900 : 1100 });
    await signIn(page);
    if (width === 1440) {
      await page.goto('/wert');
      const report = page.locator('#inhalt').getByRole('region', { name: 'Wertbericht' });
      await expect(report).toContainText(
        /Wertbericht Oktober\s*Entwurf von Reziproq für Mara Weiß · bis Mo\.?, 30\.11\./,
      );
      await report.getByRole('link').click();
      await expect(page).toHaveURL(/\/wert\/bericht\/2026-10$/);
    } else {
      await page.goto('/wert/bericht/2026-10');
    }
    const main = page.locator('#inhalt');
    await expect(
      main.getByRole('heading', { level: 1, name: 'Wertbericht Oktober 2026' }),
    ).toBeVisible();
    await expect(main).toContainText(
      '69 % des Jahresziels gesichert. Bis zum Jahresende fehlen 188 T€; 24 T€ sind in Prüfung.',
    );
    await expect(main).toContainText(
      /1 · Gesichert\s*412 T€ EBIT, 109 T€ mehr als im Bericht September/,
    );
    // Inventar T4-10 (Vorlage K4-Wertbericht): die offene Strategie als Entscheidung
    await expect(main).toContainText(
      /4 · Entscheidung nötig\s*Strategie Leiterplatten freigeben, 210 bis 310 T€ EBIT hängen daran/,
    );
    await expect(main).toContainText(/5 · Gegenseitigkeit\s*Lieferanten haben 2026 geschätzt/);
    await expect(main).toContainText(/Sara Ost sendet bis Mo\.?, 30\.11\. an Mara Weiß\./);
    await expect(main.getByRole('region', { name: 'Frühere Berichte' })).toContainText(
      /September 2026\s*gesendet 05\.10\.2026 an Mara Weiß/,
    );
    await expect(main.getByRole('button', { name: 'Senden' })).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `wertbericht-${width}`);
  });
}

async function openFolder(page: Page) {
  await signIn(page);
  await page.goto('/wert');
  await page.locator('[data-slot="next-step"]').getByRole('link', { name: 'Mappe öffnen' }).click();
  await expect(page).toHaveURL(/\/mappe\/wert\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Wirkung „Preis Leiterplatten“ Juli bis September freigeben',
    }),
  ).toBeVisible();
}

test('Mappe Wirkung freigeben (390): ohne seitliches Scrollen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openFolder(page);
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'mappe-390');
});

test('Mappe Wirkung freigeben (1440): Rechenweg aus der Engine, Empfehlung, Optionen; An das Controlling geben', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openFolder(page);
  const main = page.locator('#inhalt');
  await expect(main.locator('header')).toContainText(
    /Rheintal Elektronik · 24,0\sT€ EBIT · danach entscheidet das Controlling über R5/,
  );
  await expect(main.getByRole('link', { name: /Wertkonto Rheintal Elektronik/ })).toHaveAttribute(
    'href',
    /^\/beziehungen\/.+\/wert$/,
  );
  const next = main.locator('[data-slot="next-step"]');
  await expect(next).toContainText('Als Nächstes · Empfehlung von Reziproq');
  await expect(next).toContainText(
    'Freigeben: Die Rechnung stimmt, der September liegt knapp unter Plan',
  );
  await expect(next).toContainText(
    'Gerechnet nach Version 1 der Rechenregel mit eingefrorener Baseline. Der Nachweis (Neuer Rahmenvertrag seit Januar 2026) liegt vor. Achtung: Die Ersparnis je Stück sinkt seit Juli.',
  );
  const summary = main.locator('[data-slot="so-what"]');
  await expect(summary).toContainText(
    /Preis Leiterplatten bringt im dritten Quartal 24,0\sT€, 8 % über Plan\./,
  );
  await expect(summary).toContainText(
    /Regel\s*\(Preis alt − Preis neu\) × Menge, Baseline 12,34\s€ je Stück, eingefroren 10\.01\./,
  );
  await expect(summary).toContainText(
    'Nachweis' + 'Neuer Rahmenvertrag seit Januar 2026, Sara Ost, 01.02.',
  );
  await expect(summary).toContainText(/Achtung\s*Ersparnis je Stück sinkt von 0,39\s€ auf 0,31\s€/);
  const circuit = main.getByRole('region', { name: 'Rechenweg · Monatswerte' });
  await expect(circuit.locator('[data-slot="row"]')).toHaveCount(4);
  await expect(circuit.locator('[data-slot="row"]').nth(0)).toContainText(
    /Juli\s*11,95\s€ × 21\.000 Stück · Plan 7\.000\s€\s*8\.190\s€/,
  );
  await expect(circuit.locator('[data-slot="row"]').nth(3)).toContainText(
    /Summe\s*Plan 22\.300\s€\s*23\.990\s€/,
  );
  const options = main.getByRole('region', { name: 'Optionen' });
  await expect(options).toContainText(
    /A · An das Controlling geben\s*24,0\sT€ EBIT, Wertart EBIT, GuV-Zeile Materialaufwand\s*Empfohlen/,
  );
  await expect(options).toContainText(/B · Zurückstellen\s*mit Grund, Sara Ost bekommt ihn/);
  await expect(options).toContainText(
    /C · Rechenregel ändern\s*neue Version, alte Monate bleiben nach Version 1/,
  );
  const steps = main.getByRole('region', { name: 'So geht es weiter' });
  await expect(steps).toContainText(/Wert-Engine rechnet\s*02\.10\. · Juli bis September/);
  await expect(steps).toContainText(/Controlling bestätigt\s*Nina Graf, dann gesichert/);
  await expect(steps).toContainText(/Wertkonto und Ergebnisse\s*412\sT€ → 436\sT€ EBIT/);
  await expect(main).toContainText(
    'Rheintal Elektronik sieht die Initiative und ihren Stand, nie diesen Betrag und nie die Rechnung.',
  );
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'mappe-1440');
  // A · An das Controlling geben: freigegeben, Nina Graf bekommt den Link
  await next.getByRole('button', { name: 'An das Controlling geben' }).click();
  await expect(main).toContainText('An das Controlling gegeben. Nina Graf bekommt den Link.');
  await expect(
    main.getByRole('heading', {
      level: 1,
      name: 'Wirkung „Preis Leiterplatten“ Juli bis September beim Controlling',
    }),
  ).toBeVisible();
  await expect(main.locator('[data-slot="next-step"]')).toHaveCount(0);
  await shot(page, 'mappe-freigegeben-1440');
});

// K4-f.3 (E-K4-34, Drehbuch K4 Schritt 3, nach Regeln mit dem Text der Vorlage W-Initiative): im
// Wertkonto Rheintal das Potenzial „Prognose gegen Preis“ als Initiative anlegen, Baseline 12,34 €
// je Stück aus „Preis Leiterplatten“ einfrieren. Der Plan 2026 gilt: Die Initiative ist intern.
// Ändert den Stand, deshalb ganz am Ende.
async function openPotential(page: Page) {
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
  await page
    .getByRole('region', { name: /^Potenziale · Wertfinder vom/ })
    .getByRole('link', { name: /Prognose gegen Preis und Lieferzeit/ })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Prognose gegen Preis und Lieferzeit' });
  await expect(
    sheet.getByRole('heading', {
      name: 'Prognose gegen Preis und Lieferzeit als Initiative anlegen und die Baseline einfrieren',
    }),
  ).toBeVisible();
  return sheet;
}

test('Potenzial als Initiative (390): Als Nächstes und Entwurf im Blatt, ohne seitliches Scrollen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const sheet = await openPotential(page);
  await expect(sheet.locator('[data-slot="ai-draft"]')).toContainText('12,34 €');
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'potenzial-initiative-390');
});

test('T4-06: Potenzial als Initiative (1440): anlegen, Baseline eingefroren, Initiative nur für euch', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  const sheet = await openPotential(page);
  await expect(sheet.locator('[data-slot="next-card"]')).toContainText(
    'Reziproq hat die Initiative mit Rechenregel und Baseline 12,34 € je Stück vorbereitet.',
  );
  const draft = sheet.locator('[data-slot="ai-draft"]');
  await expect(draft).toContainText('(Preis alt − Preis neu) × Menge');
  await expect(draft).toContainText('EBIT · GuV-Zeile Materialaufwand');
  await expect(draft).toContainText(/aus „Preis Leiterplatten“, Version 1, eingefroren am/);
  await expect(draft).toContainText('23.11.2026 bis 31.12.2027');
  await expect(draft).toContainText(
    'Nur ihr, bis ihr sie im nächsten Plan teilt. Der Plan 2026 bleibt, wie er freigegeben ist; Rheintal Elektronik sieht das Thema ohne Zahl.',
  );
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'potenzial-initiative-1440');

  await sheet.getByRole('button', { name: 'Als Initiative anlegen' }).click();
  await expect(
    sheet.getByRole('heading', { name: 'Initiative angelegt, Baseline eingefroren' }),
  ).toBeVisible();
  await expect(sheet.locator('[data-slot="next-card"]')).toContainText(
    'Sie steht im Wertkonto, nur für euch. Rheintal Elektronik sieht das Thema ohne Zahl.',
  );
  await shot(page, 'potenzial-initiative-angelegt-1440');
  await sheet.getByRole('link', { name: 'Initiative ansehen' }).click();
  await expect(page).toHaveURL(/\/beziehungen\/[0-9a-f-]+\/initiativen\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Prognose gegen Preis und Lieferzeit' }),
  ).toBeVisible();
  const main = page.locator('#inhalt');
  await expect(main).toContainText(
    'Initiative · November 2026 bis Dezember 2027 · nur für euch, Rheintal Elektronik sieht das Thema',
  );
  await expect(
    main.getByRole('region', { name: 'Ziel und Nutzen · nur für euch, bis ihr sie im Plan teilt' }),
  ).toBeVisible();
  await expect(main).toContainText('(Preis alt − Preis neu) × Menge');
  await expect(main).toContainText(
    'Wirkung eingerichtet; gebucht wird ab dem ersten Monat mit Werten.',
  );
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'initiative-intern-1440');
});
