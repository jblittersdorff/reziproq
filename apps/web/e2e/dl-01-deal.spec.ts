import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// DL-01 (K5-c.2) gegen die echte API mit Hollmann: Kim Kaiser schlägt den Deal „Prognose gegen
// Preis“ vor (Vorlage L5-Deal-Mappe), Jan-Luka nimmt mit Bedingung an, Kim bestätigt; danach gilt
// der Deal auf beiden Seiten gleich, mit Verlauf, Kennzeichnung und den Zusagen daraus (K5-c.3,
// Vorlage K5-Deal). Bei 1440 und 390 px ohne seitliches Scrollen; mit UX_SHOTS entstehen Bilder.

test.use({ locale: 'de-DE', colorScheme: 'light' });
// Ein Worker für die ganze Datei: Hollmann hat feste IDs in der gemeinsamen Testdatenbank
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: { DEMO_SESSIONS: string } | undefined;
let demoSessionsBefore = 'false';
/** Beziehung Hollmann – Rheintal (dieselbe ID auf beiden Seiten) */
const hollmann = '4e0a0000-0000-7000-8000-000000000301';
/** Beziehung Halder – Rheintal, im beforeAll ermittelt */
let halder = '';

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
  // K5-e.4: die Akte Halder desselben Lieferanten, für die Vorlage in einer anderen Akte
  const [halderRow] = (
    await testApp.adminDb.execute<{ id: string }>(db.sql`
      select h.id from relationship r
      join relationship h on h.supplier_org_id = r.supplier_org_id
        and h.buyer_org_id = ${db.hollmann.halder.id}
      where r.id = ${hollmann}`)
  ).rows;
  halder = halderRow?.id ?? '';
  // K5-d.1: Das Mandat für Rheintal gilt (wie nach Drehbuch K2): verbindlich höchstens 3 Monate
  await testApp.adminDb.execute(db.sql`
    update mandate set status = 'confirmed', confirmed_at = now(),
      confirmed_by = 'hollmann-jan-luka', confirmed_by_name = 'Jan-Luka'
    where relationship_id = ${hollmann} and status = 'draft'`);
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
    await page.screenshot({ path: `${process.env.UX_SHOTS}/dl-01-${name}.png`, fullPage: true });
  }
};

/** Demo-Sitzung als Person der Demo, z. B. rheintal-kim-kaiser oder hollmann-jan-luka */
async function signInAs(page: Page, person: string) {
  await page.goto(`/demo/als/${person}`);
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

test('Deal: Kim schlägt vor, Jan-Luka nimmt mit Bedingung an, Kim bestätigt; der Deal gilt', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await routeToRealApi(page);
  await signInAs(page, 'rheintal-kim-kaiser');
  await page.goto(`/kunden/${hollmann}`);
  const main = page.locator('#inhalt');
  await main.getByRole('link', { name: 'Deal vorschlagen' }).click();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(
    'Deal für Hollmann Antriebe vorschlagen',
  );
  await main.getByLabel('Worum geht es?').fill('Prognose gegen Preis');
  await main.getByLabel('Bedingung 1').fill('Preis −1,5 % auf alle Teile');
  await main.getByLabel('ab (optional) 1').fill('ab 01.04.2027');
  await main.getByRole('button', { name: 'Bedingung hinzufügen' }).click();
  await main.getByLabel('Wer leistet 2').selectOption('buyer');
  await main.getByLabel('Bedingung 2').fill('Prognose 12 Monate, davon 6 verbindlich');
  // K5-e.3 (Vorlage L5-Deal-Mappe): eure Rechnung live, nur für Rheintal
  const ownValue = main.getByRole('region', { name: 'Eure Rechnung' });
  await expect(ownValue).toContainText('Netto für euch ≈ +7 bis 37 T€ im Jahr.');
  await expect(ownValue).toContainText('Liegt über eurer Untergrenze.');
  await expect(ownValue).toContainText('B · auf eurer Untergrenze');
  await shot(page, 'vorschlag-1440');
  // K5-e.4 (T5-LA2): als Vorlage speichern; das Blatt zeigt vorher, was entfernt wird
  await main.getByRole('button', { name: 'Als Vorlage speichern' }).click();
  const templateSheet = page.getByRole('dialog', { name: 'Als Vorlage speichern' });
  await expect(templateSheet.getByRole('region', { name: 'Das wird entfernt' })).toContainText(
    '−1,5 %',
  );
  await expect(templateSheet.getByRole('region', { name: 'Das bleibt' })).toContainText(
    'Preis [Wert] auf alle Teile',
  );
  await templateSheet.getByRole('button', { name: 'Vorlage speichern' }).click();
  await expect(main.getByText('Vorlage gespeichert.', { exact: false })).toBeVisible();
  await main.getByRole('button', { name: 'Vorschlag an Hollmann Antriebe senden' }).click();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Deal: Prognose gegen Preis');
  await expect(main.getByRole('region', { name: 'Verlauf' })).toContainText(
    /Vorschlag[\s\S]*Mensch/,
  );
  const dealUrl = new URL(page.url()).pathname;
  const dealId = dealUrl.split('/').at(-1) ?? '';

  // K5-e.1 (LA-01 KN-49): Kim teilt freiwillig die Kostenspanne der Eilabrufe
  await main.getByLabel('Kosten im Jahr von (T€)').fill('70');
  await main.getByLabel('bis (T€)').fill('100');
  await main.getByRole('button', { name: 'Kostenspanne teilen' }).click();
  await expect(main.getByRole('region', { name: 'Eure Kostenspanne' })).toContainText(
    '≈ 70 bis 100 T€ im Jahr',
  );
  await expect(main.getByRole('button', { name: 'Kostenspanne zurückziehen' })).toBeVisible();

  // Hollmann: Deal in der Akte, Annahme mit Bedingung
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto(`/beziehungen/${hollmann}`);
  await main.getByRole('region', { name: 'Deals · 1' }).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/beziehungen/${hollmann}/deals/${dealId}$`));
  // K5-d.1: Mandat-Prüfung nur für Hollmann; 6 statt 3 Monate verbindlich liegt außerhalb
  const mandate = main.getByRole('region', { name: 'Mandat' });
  await expect(mandate).toContainText('Prognose 6 Monate verbindlich');
  await expect(mandate).toContainText('außerhalb · +3 Monate');
  // K5-e.1: Hollmann sieht nur die Spanne, die Wert-Engine rechnet mit ihr
  await expect(
    main.getByRole('region', { name: /Kostenspanne von Rheintal Elektronik/ }),
  ).toContainText('≈ 70 bis 100 T€ im Jahr');
  // K5-d.2: Optionen mit Wert für Hollmann und Spanne für Rheintal, A empfohlen
  const options = main.getByRole('region', { name: 'Optionen' });
  await expect(options).toContainText(
    /Reziproq rechnet mit der Spanne, die Rheintal Elektronik.* geteilt hat/,
  );
  await expect(options).toContainText('A · Annehmen mit Bedingung');
  await expect(options).toContainText('Empfohlen');
  await expect(options).toContainText('≈ +5 bis 35 T€');
  await expect(options).toContainText('B · Annehmen wie vorgeschlagen');
  await expect(options).toContainText('nur mit Sara Ost');
  await main.getByRole('button', { name: 'Antwort' }).click();
  await expect(main.getByRole('option', { name: 'Annahme · nur mit Sara Ost' })).toBeDisabled();

  // K5-d.3: Heute nennt den Deal; die Mappe (Vorlage K5-Deal-Mappe) sendet die Empfehlung A
  await page.goto('/heute?ansicht=alles');
  await expect(main.getByText(/Deal Rheintal Elektronik.* entscheiden/).first()).toBeVisible();
  await page.goto(`/mappe/deal/${dealId}`);
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(
    /Deal Rheintal Elektronik.* entscheiden/,
  );
  await expect(main.getByText('Als Nächstes · Empfehlung von Reziproq · im Mandat')).toBeVisible();
  await expect(main.getByText(/Der Deal bringt euch 63 T€ EBIT im Jahr/)).toBeVisible();
  await expect(main.getByRole('region', { name: 'Optionen' })).toContainText('Empfohlen');
  // K5-d.4: Varianten rechnen als Blatt (Vorlage K5-Szenarien)
  await main.getByRole('button', { name: 'Varianten rechnen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Varianten rechnen' });
  await expect(sheet).toContainText('Das ist die Empfehlung');
  await sheet.getByText('1,8 %', { exact: true }).click();
  await expect(sheet).toContainText('kann aber ins Minus rutschen');
  await expect(sheet).toContainText('+76 T€');
  // K5-g.3 (SI-01 KN-36): Probeverhandlung; der Simulator kennt nur das Geteilte
  const practice = sheet.getByRole('region', {
    name: 'Probeverhandlung · Simulator spielt Kim Kaiser',
  });
  await practice.getByRole('button', { name: 'Probe starten · 5 Min.' }).click();
  await expect(practice).toContainText('Eure Eilabrufe kosten uns 70 bis 100 T€ im Jahr');
  await practice.getByLabel('Deine Antwort').selectOption('1.8-3-v');
  await practice.getByRole('button', { name: 'Antworten' }).click();
  await expect(practice).toContainText('ist knapp. Ohne sichere Planung wird es für uns eng.');
  await practice.getByLabel('Deine Antwort').selectOption('1.5-3-v');
  await practice.getByRole('button', { name: 'Antworten' }).click();
  await expect(practice).toContainText('So landet ihr bei der Empfehlung.');
  await expect(practice.getByRole('status')).toHaveText(
    'Ihr seid euch einig. Das Gespräch kann so laufen.',
  );
  await practice.getByRole('button', { name: 'Gesprächsleitfaden' }).click();
  await expect(practice).toContainText('Grenze: verbindlich höchstens 3 Monate (Mandat).');
  // T5-SI1: nichts von Rheintals eigener Seite
  await expect(practice).not.toContainText('Untergrenze');
  await shot(page, 'varianten-1440');
  await sheet.getByRole('button', { name: 'Schließen' }).click();
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'mappe-1440');
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'mappe-390');
  await page.setViewportSize({ width: 1440, height: 1100 });
  await main.getByRole('button', { name: 'Mit Bedingung annehmen' }).click();
  await expect(page).toHaveURL(new RegExp(`/beziehungen/${hollmann}/deals/${dealId}$`));
  await expect(main.getByText('beantwortet').first()).toBeVisible();
  await expect(main.getByRole('region', { name: 'Verlauf' })).toContainText(
    /Annahme mit Bedingung[\s\S]*mit Reziproq/,
  );

  // Rheintal: Bedingungen bestätigen, danach gilt der Deal
  await signInAs(page, 'rheintal-kim-kaiser');
  await page.goto(dealUrl);
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Deal: Prognose gegen Preis');
  await expect(main.getByRole('region', { name: 'Mandat' })).toHaveCount(0);
  await expect(main.getByRole('region', { name: 'Optionen' })).toHaveCount(0);
  // K5-d.5 (Vorlage L5-Bestaetigen-Mobil): was Hollmann gegenüber dem Vorschlag ändert
  const changes = main.getByRole('region', { name: 'Hollmann Antriebe nimmt an, mit Bedingung' });
  await expect(changes).toContainText('3 statt 6 Monate verbindlich');
  await expect(changes).toContainText('dafür Bedarfsvorschau 6 Monate');
  await expect(changes).toContainText('Sonst wie euer Vorschlag');
  await expect(changes).toContainText('mit Reziproq');
  // K5-e.3 (Vorlage L5-Bestaetigen-Mobil): Lage zur eigenen Untergrenze, nur für Rheintal
  await expect(main.getByRole('region', { name: 'Eure Rechnung' })).toContainText(
    'Liegt über eurer Untergrenze. Mit der Vorschau netto ≈ +5 bis 35 T€ im Jahr.',
  );
  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'bestaetigen-390');
  await page.setViewportSize({ width: 1440, height: 1100 });
  await main.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(
    main.getByRole('region', { name: 'Vereinbart · Hollmann Antriebe sieht dasselbe' }),
  ).toContainText('Prognose 12 Monate, davon 3 verbindlich');
  await expect(main.getByRole('region', { name: 'Verlauf' })).toContainText(
    /Vorschlag[\s\S]*Annahme mit Bedingung[\s\S]*Bestätigt/,
  );
  // K5-c.3 (T5-DL3): je Bedingung eine Zusage, beim Käufer angelegt, auf beiden Seiten sichtbar
  await expect(main.getByRole('region', { name: 'Zusagen aus dem Deal · 3' })).toContainText(
    /Preis −1,5 % auf alle Teile[\s\S]*bis 01\.04\.[\s\S]*offen/,
  );
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'gilt-1440');

  // K5-d.4: Hollmann sieht am geltenden Deal „Nur für euch“ mit Wert und Schätzung
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto(`/beziehungen/${hollmann}/deals/${dealId}`);
  await expect(main.getByRole('region', { name: 'Nur für euch' })).toContainText(
    'Der Deal bringt euch 63 T€ EBIT im Jahr.',
  );
  await page.setViewportSize({ width: 390, height: 900 });
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'gilt-390');

  // K5-e.4 (T5-LA2): in der Akte Halder nur Aufbau und Text, keine Werte und nichts aus Hollmann
  await signInAs(page, 'rheintal-kim-kaiser');
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto(`/kunden/${halder}/deals/neu`);
  await main.getByLabel('Vorlage einsetzen').selectOption({ label: 'Prognose gegen Preis' });
  await expect(main.getByLabel('Bedingung 1')).toHaveValue('Preis [Wert] auf alle Teile');
  await expect(main.getByText('Bitte die Felder mit [Wert] oder [Datum]')).toBeVisible();
  await expect(main.getByRole('button', { name: /Vorschlag an Halder/ })).toBeDisabled();
  await expect(main.locator('form')).not.toContainText('Hollmann');
});
