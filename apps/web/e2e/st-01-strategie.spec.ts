import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// ST-01 (K6-a, nach Vorlage K6-Strategie) gegen die echte API mit Hollmann am Mo 23.11.: Jan-Luka
// öffnet die Strategie Leiterplatten 2027 (Version 3 im Entwurf), übernimmt die zwei vorgeschlagenen
// Hebel; Teil 3 wartet dann auf Lead oder Commodity Manager. Jonas Feld bestätigt Teil 3, danach ist
// Teil 4 dran. Auf 390 px eine Liste der Teile, ein Teil als eigene Ansicht. Mit UX_SHOTS entstehen
// Bilder.

test.use({ locale: 'de-DE', colorScheme: 'light' });
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: { DEMO_SESSIONS: string } | undefined;
let demoSessionsBefore = 'false';
const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
const page_ = `/warengruppen/${leiterplatten}/strategie`;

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
    await page.screenshot({ path: `${process.env.UX_SHOTS}/st-01-${name}.png`, fullPage: true });
  }
};

test('Strategie (390): Liste der Teile, Teil 3 als eigene Ansicht', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto(page_);
  const main = page.locator('#inhalt');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Strategie Leiterplatten 2027');
  const parts = main.getByRole('region', { name: 'Teile der Strategie' });
  await expect(parts).toContainText('1 · Rahmen und Ziele');
  await expect(parts).toContainText('bestätigt 14.11.');
  await expect(parts).toContainText('4 · Umsetzung');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'liste-390');
  await parts.getByRole('link', { name: /3 · Richtung/ }).click();
  await expect(main.getByRole('region', { name: /3 · Richtung/ })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Hebel · 4' })).toContainText('Bedarfe bündeln');
  // Die rechte Spalte steht darunter
  await expect(main.getByRole('region', { name: 'Fragen an das Team · 2' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'teil-3-390');
});

// Z (Inventar Kapitel 6): Die Inhalte der früheren Schritt-Seiten WG-Aufsetzen bis WG-Vergaben stehen
// als Aussagen in den vier Teilen; jeder Teil als eigene Ansicht über ?teil=
test('T6-01, T6-02, T6-03, T6-04, T6-05, T6-06, T6-07, T6-08, T6-09, T4-11: Teile 1 bis 4 tragen die Inhalte der früheren Schritt-Seiten (1440)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signInAs(page, 'hollmann-jan-luka');
  const main = page.locator('#inhalt');
  const part = async (number: 1 | 2 | 3 | 4, name: RegExp) => {
    await page.goto(`${page_}?teil=${number}`);
    const region = main.getByRole('region', { name }).first();
    await expect(region).toBeVisible({ timeout: 30_000 });
    return region;
  };
  // Teil 1: Team mit Rollen, Produktgruppen, Meilensteine (T6-01); Ziele mit Ist, Soll und Termin,
  // zurückgestellte Ziele mit Grund und die Begründung der Auswahl (T6-02)
  const frame = await part(1, /1 · Rahmen und Ziele/);
  await expect(frame).toContainText('Commodity Manager');
  await expect(frame).toContainText('Produktgruppen');
  await expect(frame).toContainText('Mehrlagen-Leiterplatten');
  await expect(frame).toContainText('Meilensteine');
  await expect(frame).toContainText('Ziele · Ist → nächstes Jahr → Ziel');
  await expect(frame).toContainText('Reklamationen halbieren');
  await expect(frame).toContainText('Zurückgestellt');
  await expect(frame).toContainText('zurückgestellt: ');
  // Teil 2 Lage: intern (T6-03), Lieferanten mit Segmenten und Umsatzverteilung (T6-04, T4-11),
  // Markt mit Kräften heute und in 3 bis 5 Jahren (T6-05)
  const situation = await part(2, /2 · Lage/);
  await expect(situation).toContainText(
    'Umsatz 2026 nach Produktgruppe: Mehrlagen 58 %, HDI 18 %, Einfache 15 %, Starrflex 9 %',
  );
  await expect(situation).toContainText(
    'Bedarf nach Business Unit: Antriebe 61 %, Steuerungen 29 %, Service 10 %',
  );
  await expect(situation).toContainText('Mindestanforderungen: IPC-6012 Klasse 3');
  await expect(situation).toContainText('Unterscheidungsmerkmale: bis 16 Lagen');
  await expect(situation).toContainText(
    'Segmente aus der Bewertungsrunde: Rheintal strategisch, Saar Circuits Leistung',
  );
  await expect(situation).toContainText('Umsatzverteilung: Rheintal 38 %, Saar Circuits 27 %');
  await expect(situation).toContainText('Finanzielle Stabilität: Donau Print kritisch');
  await expect(situation).toContainText('Kapazität laut Vertrag und Abruf: Rheintal zu 90 %');
  await expect(situation).toContainText('Verhandlungsmacht der Lieferanten');
  await expect(situation).toContainText(/heute .+ · in 3 bis 5 Jahren /);
  // Teil 3 Richtung: Stärken bis Risiken mit Paarungen und Hebeln (T6-06), Supplier Map (T6-09)
  const direction = await part(3, /3 · Richtung/);
  await expect(direction).toContainText('S · Stärken');
  await expect(direction).toContainText('Guter Draht zu den Laminat-Herstellern');
  await expect(direction).toContainText('T · Risiken');
  await expect(direction).toContainText('S2 · T2');
  await expect(direction).toContainText(/Supplier Map · Anteil und Soll-Typ bis 2028/);
  // Teil 4 Umsetzung: Initiativen je Hebel mit Wert (T6-07), Vergaben mit Prüffragen (T6-08)
  const execution = await part(4, /4 · Umsetzung/);
  await expect(execution).toContainText('Initiativen');
  await expect(execution).toContainText('Laminat direkt');
  await expect(execution).toContainText('Vergaben');
  await expect(execution).toContainText('Mehrlagen-Leiterplatten');
  await expect(execution).toContainText('Prüffragen: ');
  await page.waitForLoadState('networkidle');
  await shot(page, 'teil-4-1440');
});

test('T6-12, T6-14: Strategie (1440): Hebel übernehmen, Jonas Feld bestätigt Teil 3, dann ist Teil 4 dran', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto(page_);
  const main = page.locator('#inhalt');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Strategie Leiterplatten 2027');
  await expect(main).toContainText(
    'Version 3 · Entwurf · fortgeschrieben aus Version 2 vom 30.10. · Freigabe Mi 09.12.',
  );
  const switcher = main.getByRole('navigation', { name: 'Teile der Strategie' });
  await expect(switcher).toContainText('Rahmen und Ziele');
  await expect(switcher.getByRole('link', { name: /Richtung/ })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expect(main).toContainText('Als Nächstes · Team · bis Fr 04.12.');
  await expect(
    main.getByRole('heading', { name: 'Zwei vorgeschlagene Hebel prüfen' }),
  ).toBeVisible();
  await expect(main.getByRole('region', { name: 'Seit Version 2 geändert · 3' })).toContainText(
    'Hebel „Bedarfe bündeln“',
  );
  await expect(main.getByRole('region', { name: 'Fragen an das Team · 2' })).toContainText(
    'an Jonas Feld · für „Bedarfe bündeln“',
  );
  await expect(main).toContainText('Was Reziproq nicht entscheidet');
  await expect(main).toContainText('Fortgeschrieben 20.11.');
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'entwurf-1440');

  const levers = main.getByRole('region', { name: 'Hebel · 4' });
  await levers.getByRole('button', { name: '„Bedarfe bündeln“ übernehmen' }).click();
  await expect(main.getByRole('status')).toContainText('„Bedarfe bündeln“ übernommen.');
  await levers
    .getByRole('button', { name: '„Anforderungen auf Marktstandard“ übernehmen' })
    .click();
  await expect(main.getByRole('status')).toContainText(
    '„Anforderungen auf Marktstandard“ übernommen.',
  );
  // Jan-Luka darf nicht bestätigen: Teil 3 wartet auf Lead oder Commodity Manager
  await expect(
    main.getByRole('heading', { name: 'Teil 3 „Richtung“ wartet auf Bestätigung' }),
  ).toBeVisible();
  await expect(levers.getByRole('button', { name: /übernehmen/ })).toHaveCount(0);

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await signInAs(page, 'hollmann-jonas-feld');
  await page.goto(page_);
  await main.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(main.getByRole('status')).toContainText('Teil 3 bestätigt.');
  await expect(switcher.getByRole('link', { name: /Umsetzung/ })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expect(main.getByRole('heading', { name: 'Teil 4 „Umsetzung“ bestätigen' })).toBeVisible();
  await shot(page, 'teil-3-bestaetigt-1440');
});

// K6-b.1 (E-K6-11, E-K6-12): Jonas Feld beantwortet seine Frage; Paul Hahn schreibt Guss fort
test('Fragen beantworten und Entwurf fortschreiben (1440)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signInAs(page, 'hollmann-jonas-feld');
  await page.goto(page_);
  const main = page.locator('#inhalt');
  const questions = main.getByRole('region', { name: 'Fragen an das Team · 2' });
  await questions
    .getByLabel('Antwort auf „Wie viel Kapazität 2028 braucht ihr bei Rheintal genau?“')
    .fill('Etwa 1,2 Mio. Platinen, zweite SMT-Linie ab Q1 2028');
  await questions.getByRole('button', { name: 'Antworten' }).first().click();
  await expect(main.getByRole('status')).toContainText('Antwort gespeichert.');
  await expect(questions).toContainText(
    'Antwort: Etwa 1,2 Mio. Platinen, zweite SMT-Linie ab Q1 2028 · beantwortet von Jonas Feld',
  );

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await signInAs(page, 'hollmann-paul-hahn');
  await page.goto('/warengruppen/4e0a0000-0000-7000-8000-000000000102/strategie');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Strategie Guss 2027');
  await main.getByRole('button', { name: 'Entwurf fortschreiben' }).click();
  await expect(main.getByRole('status')).toContainText('Version 2 als Entwurf angelegt.');
  await expect(main).toContainText('Version 2 · Entwurf · fortgeschrieben aus Version 1');
  await shot(page, 'fortschreiben-1440');
});

// K6-b.2 (T6-22, E-K6-10, Vorlage K6-Autor): Max Klein lässt die Strategie Logistik entwerfen
test('T6-11: Strategie entwerfen lassen (1440): Blatt nennt, was fehlt; Entwurf aus den Daten', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signInAs(page, 'hollmann-max-klein');
  await page.goto('/warengruppen/4e0a0000-0000-7000-8000-000000000107/strategie');
  const main = page.locator('#inhalt');
  await expect(main).toContainText('Für Logistik gibt es noch keine Strategie');
  await main.getByRole('button', { name: 'Entwurf erstellen lassen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Strategie für Logistik entwerfen lassen' });
  const data = sheet.getByRole('region', { name: 'Welche Daten bereitliegen' });
  await expect(data).toContainText(/Spend 2025 und 2026[\s\S]*vorhanden/);
  await expect(data).toContainText(/Kostenaufschlüsselung[\s\S]*fehlt/);
  // Was der Autor je Teil tut, sein Rahmen, Dauer und Team (T6-11)
  await expect(sheet.getByRole('region', { name: 'Was Reziproq je Teil tut' })).toContainText(
    'Supplier Map mit den Anteilen von heute als Vorschlag',
  );
  await expect(sheet.getByRole('region', { name: 'Was Reziproq nicht entscheidet' })).toContainText(
    'Segmente, Soll-Typ, Verantwortliche und die Freigabe',
  );
  await expect(sheet.getByRole('region', { name: 'Dauer' })).toBeVisible();
  await expect(sheet.getByRole('region', { name: 'Team' })).toBeVisible();
  await shot(page, 'entwerfen-1440');
  await sheet.getByRole('button', { name: 'Entwurf starten' }).click();
  await expect(main.getByRole('status')).toContainText('Entwurf von Reziproq angelegt.');
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Strategie Logistik 2027');
  await expect(main).toContainText('Version 1 · Entwurf');
  await expect(main.getByRole('region', { name: /^Fragen an das Team · / })).toContainText(
    'Max Klein',
  );
});

// K6-b.3 (E-K6-7): alte Adressen der zehn Schritte und des Reviews führen auf die Strategie
test('alte Schritt- und Review-Adressen führen auf die Strategie', async ({ page }) => {
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto(`${page_}/6`);
  await expect(page).toHaveURL(/\/strategie$/);
  await expect(page.locator('#inhalt').getByRole('heading', { level: 1 })).toHaveText(
    'Strategie Leiterplatten 2027',
  );
  await page.goto(`/warengruppen/${leiterplatten}/review/4e0a0000-0000-7000-8000-000000000999`);
  await expect(page).toHaveURL(/\/strategie$/);
  await expect(page.locator('#inhalt').getByRole('heading', { level: 1 })).toHaveText(
    'Strategie Leiterplatten 2027',
  );
});

// K6-c.2 (T6-ST1, Vorlage K6-Freigabe): Jonas Feld bestätigt Teil 4; Sara Ost hält in der Mappe die
// Freigabe fest. Danach gilt Version 3, Version 2 ist abgelöst.
test('T6-10, T4-10: Strategie freigeben (1440): Mappe nach Vorlage K6-Freigabe, Beschluss mit Token', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signInAs(page, 'hollmann-jonas-feld');
  await page.goto(page_);
  const main = page.locator('#inhalt');
  await expect(main.getByRole('heading', { name: 'Teil 4 „Umsetzung“ bestätigen' })).toBeVisible();
  await main.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(
    main.getByRole('heading', { name: 'Alle vier Teile bestätigt: Strategie freigeben' }),
  ).toBeVisible();

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto(page_);
  await main.getByRole('link', { name: 'Mappe öffnen' }).click();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(
    'Strategie Leiterplatten freigeben',
  );
  await expect(main.getByRole('region', { name: /^Wert der Strategie/ })).toContainText(
    '≈ 210 bis 310 T€',
  );
  await expect(main.getByRole('region', { name: 'Unterschriften' })).toContainText('Jonas Feld');
  await expect(main.getByRole('region', { name: 'Mandat-Vorschläge · Vorschau' })).toContainText(
    'Rheintal Elektronik',
  );
  // T6-10: Zusammenfassung als Kernaussage (Heute, Ziel, Weg) und was danach passiert
  await expect(main).toContainText('Entwurf von Reziproq · aus euren bestätigten Teilen');
  await expect(main).toContainText('Weg');
  await expect(main.getByRole('region', { name: 'Was danach passiert' })).toContainText(
    'Lieferantenpläne und Vergaben',
  );
  await shot(page, 'freigabe-1440');
  await main.getByRole('button', { name: 'Freigegeben festhalten' }).click();
  await expect(main.getByRole('status')).toContainText('Strategie freigegeben. Sie gilt ab jetzt.');
  await expect(main).toContainText('Freigegeben am');
  await page.goto(page_);
  await expect(main).toContainText('Version 3 · gilt');
});

// K6-d.2 (MV-01, Vorlage K6-Mandat): Nach der Freigabe liegt der Vorschlag für Rheintal in Heute
// bei Jan-Luka; er übernimmt ihn, das neue Mandat gilt
test('Mandat an die Strategie anpassen (1440): aus Heute in die Mappe, Übernehmen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto('/heute?ansicht=alles');
  const main = page.locator('#inhalt');
  await main
    .getByRole('link', { name: /Mandat Rheintal Elektronik an die Strategie anpassen/ })
    .first()
    .click();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(
    'Mandat Rheintal Elektronik an die Strategie anpassen',
  );
  await expect(main.getByRole('region', { name: /^Punkte · / })).toContainText('Rohstoffe');
  await expect(main.getByRole('region', { name: 'Die anderen Vorschläge · 3' })).toContainText(
    'Saar Circuits',
  );
  await shot(page, 'mandat-1440');
  await main.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(main.getByRole('status')).toContainText('Übernommen. Das neue Mandat gilt.');
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
});
