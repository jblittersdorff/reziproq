import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// DM-01, Drehbuch K4 „Monat vorspulen“ (K4-f.5, T4-20) als E2E-Test gegen die echte API im
// Demo-Mandanten Hollmann, Rolle Jan-Luka ab Mo 23.11., 07:30. Schritt 1: Ergebnisse mit 412 T€
// EBIT gesichert (69 % von 600). Schritt 2: Mappe „Preis Leiterplatten“ Juli bis September aus
// Ergebnisse, an das Controlling geben. Schritt 3: Wertkonto Rheintal, „Prognose gegen Preis“ als
// Initiative anlegen, Baseline 12,34 € eingefroren; Rheintal sieht das Thema ohne Zahl. Schritt 4:
// Regie „Monat vorspulen“ (Mo 21.12., 07:30; ERP-Abschluss Oktober und November, Controlling bestätigt
// Q3, zwei Eilabrufe). Schritt 5: 436 T€ gesichert (73 %), die Mappe Oktober bis November wartet.
// Schritt 6: Wertbericht November als Entwurf, senden bleibt beim Menschen. Derselbe Stand ein
// zweites Mal über „Stand laden: Mo 21.12.“ (E-K4-36), ein drittes Mal aus dem Schnappschuss.

test.use({
  locale: 'de-DE',
  colorScheme: 'light',
  viewport: { width: 1440, height: 1000 },
  actionTimeout: 15_000,
});
// Ein Worker für die ganze Datei: Hollmann hat feste IDs in der gemeinsamen Testdatenbank
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };
type ApiEnv = { DEMO_SESSIONS: string; WEB_APP_URL: string };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: ApiEnv | undefined;
let envBefore: ApiEnv | undefined;

test.beforeAll(async () => {
  // Eigene Kopie der Datenbank je Datei; nur das Anlegen wartet kurz auf eine Sperre (E-K0-38)
  test.setTimeout(600_000);
  process.env.NODE_ENV = 'test';
  process.env.ZITADEL_ISSUER = 'https://zitadel.test';
  process.env.ZITADEL_PROJECT_ID = 'test-project';
  const db = await import('../../../packages/db/src/index.js');
  process.env.DATABASE_URL = db.testDatabaseUrl(db.databaseUrl());
  process.env.API_DATABASE_URL = db.testDatabaseUrl(db.apiDatabaseUrl());
  await db.ensureTestDatabase(db.databaseUrl());
  // E-K0-38: eigene Kopie der Datenbank je Datei, Rolle gesetzt (hollmann-lock.ts)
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
  // Der Stand „21.12.“ soll in diesem Lauf aus den Schritten entstehen
  await testApp.adminDb.execute(db.sql`delete from demo_snapshot where key = 'k4_2112'`);
});

test.afterAll(async () => {
  if (apiEnv && envBefore) Object.assign(apiEnv, envBefore);
  if (!testApp) return;
  try {
    await cleanUpHollmann(await import('../../../packages/db/src/index.js'), testApp.adminDb);
  } finally {
    await testApp.close();
    // Erst nach dem Schließen der API die eigene Datenbank löschen
    await unlock?.();
  }
});

/** Jede Anfrage an die echte API; „Monat vorspulen“ führt vier Wochen Läufe aus (bis Minuten) */
async function useRealApi(context: BrowserContext, page: Page) {
  await fakeZitadel(page);
  await context.route('**/api/**', async (route) => {
    if (!testApp) throw new Error('Die API für den Test läuft nicht.');
    const url = new URL(route.request().url());
    const postData = route.request().postDataBuffer();
    try {
      const response = await route.fetch({
        timeout: forwardTimeout,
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

/** Vorspulen und Stand erzeugen: allein etwa 100 s, neben den anderen E2E-Dateien bis zu Minuten */
const forwardTimeout = 600_000;

let shots = false;
const shot = async (page: Page, name: string) => {
  if (shots && process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/drehbuch-k4-${name}.png` });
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

async function reset(page: Page) {
  await regie(page);
  await page.getByRole('button', { name: 'Zurücksetzen', exact: true }).click();
  await page.getByRole('button', { name: 'Ja, zurücksetzen' }).click();
  // Zurücksetzen spielt den ganzen Stand der Demo neu ein; unter Last dauert das mehr als 5 s
  await expect(page.getByText('Zurückgesetzt auf Mo 23.11., 07:30.')).toBeVisible({
    timeout: 30_000,
  });
  await signInAs(page, 'hollmann-jan-luka');
}

/** Satz von Reziproq in Ergebnisse: die Zahl, die das Drehbuch zweimal gleich verlangt */
async function resultsStatement(page: Page) {
  await page.goto('/wert');
  const main = page.locator('#inhalt');
  await expect(main.getByRole('heading', { level: 1, name: 'Ergebnisse' })).toBeVisible();
  const summary = main.locator('[data-slot="so-what"]');
  await expect(summary).toContainText(/T€ EBIT sind gesichert/);
  return (await summary.textContent()) ?? '';
}

async function script(page: Page) {
  const seen: Record<string, string> = {};

  await test.step('Schritt 1: Ergebnisse, 412 T€ EBIT gesichert (69 % von 600)', async () => {
    const statement = await resultsStatement(page);
    expect(statement).toMatch(/412\sT€ EBIT sind gesichert, 69 % des Jahresziels\./);
    seen.before = statement.match(/\d+\sT€ EBIT sind gesichert, \d+ % des Jahresziels/)?.[0] ?? '';
    await shot(page, '1-ergebnisse');
  });

  await test.step('Schritt 2: Mappe Preis Leiterplatten Q3 an das Controlling geben', async () => {
    const main = page.locator('#inhalt');
    await main
      .locator('[data-slot="next-step"]')
      .getByRole('link', { name: 'Mappe öffnen' })
      .click();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Wirkung „Preis Leiterplatten“ Juli bis September freigeben',
      }),
    ).toBeVisible();
    await expect(main.getByRole('region', { name: 'Rechenweg · Monatswerte' })).toContainText(
      /Summe\s*Plan 22\.300\s€\s*23\.990\s€/,
    );
    await main
      .locator('[data-slot="next-step"]')
      .getByRole('button', { name: 'An das Controlling geben' })
      .click();
    await expect(main).toContainText('An das Controlling gegeben. Nina Graf bekommt den Link.');
    await shot(page, '2-mappe-freigegeben');
  });

  await test.step('Schritt 3: Wertkonto Rheintal, Potenzial als Initiative mit Baseline 12,34 €', async () => {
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
    await expect(sheet.locator('[data-slot="next-card"]')).toContainText(
      'Reziproq hat die Initiative mit Rechenregel und Baseline 12,34 € je Stück vorbereitet.',
    );
    await sheet.getByRole('button', { name: 'Als Initiative anlegen' }).click();
    await expect(
      sheet.getByRole('heading', { name: 'Initiative angelegt, Baseline eingefroren' }),
    ).toBeVisible();
    await expect(sheet.locator('[data-slot="next-card"]')).toContainText(
      'Rheintal Elektronik sieht das Thema ohne Zahl.',
    );
    await shot(page, '3-initiative');
    await page.keyboard.press('Escape');
    // „Was Rheintal sieht“: Themen und Initiativen, nie Zahlen (E-K0-31)
    await expect(page.locator('#inhalt')).toContainText(
      'Übernommene Themen und Initiativen mit Nutzen für beide Seiten.',
    );
  });

  await test.step('Schritt 4: Regie „Monat vorspulen“ bis Mo 21.12., 07:30', async () => {
    await regie(page);
    await page.getByRole('button', { name: 'Monat vorspulen (bis Mo 21.12.)' }).click();
    // Vier Wochen mit allen Läufen der Demo: allein etwa 100 s, neben den anderen E2E-Dateien mehr
    await expect(
      page.getByText(
        'Uhr auf Mo 21.12., 07:30. 2 Monate aus dem ERP abgeschlossen, 2 Eilabrufe Rheintal, das Controlling hat Q3 bestätigt.',
      ),
    ).toBeVisible({ timeout: forwardTimeout });
    await expect(page.getByRole('button', { name: 'Monat vorspulen (bis Mo 21.12.)' })).toHaveCount(
      0,
    );
    await shot(page, '4-regie');
    await signInAs(page, 'hollmann-jan-luka');
  });

  return { before: seen.before ?? '', ...(await afterForward(page)) };
}

/** Schritte 5 und 6: nach dem Vorspulen, gleich ob über die Oberfläche oder „Stand laden“ */
async function afterForward(page: Page) {
  let after = '';
  await test.step('Schritt 5: 436 T€ gesichert (73 %), die Mappe Oktober bis November wartet', async () => {
    const statement = await resultsStatement(page);
    expect(statement).toMatch(/436\sT€ EBIT sind gesichert, 73 % des Jahresziels\./);
    after = statement.match(/\d+\sT€ EBIT sind gesichert, \d+ % des Jahresziels/)?.[0] ?? '';
    await expect(page.locator('#inhalt').locator('[data-slot="next-step"]')).toContainText(
      /Oktober bis November/,
    );
    await shot(page, '5-ergebnisse');
  });

  await test.step('Schritt 6: Wertbericht November als Entwurf; senden bleibt beim Menschen', async () => {
    await page.goto('/wert/bericht/2026-11');
    const main = page.locator('#inhalt');
    await expect(
      main.getByRole('heading', { level: 1, name: 'Wertbericht November 2026' }),
    ).toBeVisible();
    await expect(main).toContainText('Entwurf von Reziproq');
    // Jan-Luka liest; senden darf Sara Ost (E-K4-32)
    await expect(main.getByRole('button', { name: 'Senden' })).toHaveCount(0);
    await expect(main).toContainText('Sara Ost');
    await shot(page, '6-wertbericht');
  });
  return { after };
}

/** Regie „Stand laden: Mo 21.12.“ mit Nachfrage; `built`: entsteht er dabei neu */
async function loadStand(page: Page, built: boolean) {
  await regie(page);
  await page.getByRole('button', { name: 'Stand laden: Mo 21.12.' }).click();
  await page.getByRole('button', { name: 'Ja, laden' }).click();
  await expect(
    page.getByText(
      built
        ? 'Stand vom 21.12. aus den Schritten 2 bis 4 erzeugt und geladen, Uhr auf Mo 21.12., 07:30.'
        : 'Stand vom 21.12. geladen, Uhr auf Mo 21.12., 07:30.',
    ),
  ).toBeVisible({ timeout: built ? forwardTimeout : 60_000 });
  await signInAs(page, 'hollmann-jan-luka');
}

// T4-20 und T1-DM3: Durchlauf 1 über die Oberfläche (Schritte 1 bis 6). Durchlauf 2 lädt den Stand
// „21.12.“: Die Regie führt dieselben Schritte 2 bis 4 über dieselben Dienste aus und spult vor
// (E-K4-36); Schritte 5 und 6 müssen denselben Stand zeigen. Durchlauf 3 spielt den gespeicherten
// Schnappschuss nur noch ein. So spult der Test zweimal statt dreimal vor (E-K0-38).
test('Drehbuch K4 „Monat vorspulen“: zweimal derselbe Stand, über die Oberfläche und über Stand laden', async ({
  page,
  context,
}) => {
  test.setTimeout(1_800_000);
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-jan-luka');

  shots = true;
  let first: { before: string; after: string } = { before: '', after: '' };
  await test.step('Durchlauf 1: Schritte 1 bis 6 über die Oberfläche', async () => {
    await reset(page);
    first = await script(page);
  });
  shots = false;

  await test.step('Durchlauf 2: Stand laden erzeugt den Stand aus den Schritten 2 bis 4', async () => {
    await reset(page);
    const statement = await resultsStatement(page);
    expect(statement).toContain(first.before);
    await loadStand(page, true);
    expect(await afterForward(page)).toEqual({ after: first.after });
  });

  await test.step('Durchlauf 3: Stand laden spielt den Schnappschuss ein', async () => {
    await reset(page);
    await loadStand(page, false);
    expect(await afterForward(page)).toEqual({ after: first.after });
  });
  await context.unrouteAll({ behavior: 'ignoreErrors' });
});
