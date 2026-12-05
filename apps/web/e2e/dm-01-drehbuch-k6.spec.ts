import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// DM-01 Drehbuch K6 „Strategie wirkt“ (K6-e.3) gegen die echte API mit Hollmann ab Mo 23.11. Das
// Mandat Rheintal gilt (wie nach Drehbuch K2). 1 Warengruppen: Leiterplatten bei 41 % des Ziels,
// zwei Hebel offen. 2 Regie „Kupferpreis +8 %“: Wirkung je Beziehung, Vorschläge übernehmen schreibt
// T3 in die Strategie. 3 Die zwei Hebel übernehmen; Jonas Feld bestätigt Teil 3 und Teil 4. 4 Regie
// Mi 09.12., Sara Ost hält die Freigabe fest (≈ 210 bis 310 T€). 5 Jan-Luka übernimmt den
// Mandat-Vorschlag Rheintal; die anderen drei liegen bei Paul Hahn. 6 Regie Do 10.12.: Rheintal
// schlägt den Deal vor, die Prüfung läuft gegen das neue Mandat. Notfall: „Stand laden: nach
// Freigabe“ entsteht beim ersten Mal aus den Schritten und kommt danach als Schnappschuss zurück.

test.use({ locale: 'de-DE', colorScheme: 'light' });
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };
type ApiEnv = { DEMO_SESSIONS: string; WEB_APP_URL: string };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: ApiEnv | undefined;
let envBefore: ApiEnv | undefined;
const rheintal = '4e0a0000-0000-7000-8000-000000000301';
const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';
/** Uhr vorrücken mit allen Läufen und den Stand aus den Schritten erzeugen dauert bis zu Minuten */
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
      env: ApiEnv;
    }
  ).env;
  envBefore = { DEMO_SESSIONS: apiEnv.DEMO_SESSIONS, WEB_APP_URL: apiEnv.WEB_APP_URL };
  apiEnv.DEMO_SESSIONS = 'true';
  apiEnv.WEB_APP_URL = 'http://localhost:5174';
  testApp = await startTestApp();
  await db.seedHollmann(testApp.adminDb, { nodeEnv: 'test' });
  // Das Mandat Rheintal gilt (wie nach Drehbuch K2)
  await testApp.adminDb.execute(db.sql`
    update mandate set status = 'confirmed', confirmed_at = now(),
      confirmed_by = 'hollmann-jan-luka', confirmed_by_name = 'Jan-Luka'
    where relationship_id = ${rheintal} and status = 'draft'`);
});

test.afterAll(async () => {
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
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

const shot = async (page: Page, name: string) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/drehbuch-k6-${name}.png`,
      fullPage: true,
    });
  }
};

/** Regie: auf eine Station springen (07:30), mit allen Läufen dazwischen */
async function jumpTo(page: Page, station: string, clock: string) {
  await page.goto('/demo');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
  await page.getByLabel('Station').selectOption(station);
  await page.getByRole('button', { name: 'Auf Datum springen' }).click();
  await expect(page.getByText(new RegExp(clock)).first()).toBeVisible({ timeout: slow });
}

test('Drehbuch K6 „Strategie wirkt“: Signal, Hebel, Freigabe, Mandat, Deal gegen das neue Mandat', async ({
  context,
  page,
}) => {
  test.setTimeout(1_200_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await useRealApi(context, page);
  const main = page.locator('#inhalt');

  // 1 Warengruppen (Mo 23.11.)
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto('/warengruppen');
  await expect(main).toContainText('Leiterplatten bei 41 %');
  await expect(
    main.getByRole('heading', {
      name: 'Zwei Hebel prüfen, dann geht die Strategie am Mi 09.12. ins Gremium',
    }),
  ).toBeVisible();

  // 2 Regie „Kupferpreis +8 %“; Vorschläge übernehmen schreibt T3 in die Strategie
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Kupferpreis +8 %' }).click();
  await expect(page.getByText(/^Kupferpreis \+8 %: Reziproq hat das Signal/)).toBeVisible();
  await page.goto('/warengruppen');
  await main.getByRole('link', { name: /Kupfer \+8 % seit Oktober/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Kupfer +8 % seit Oktober' });
  await expect(sheet).toContainText('≈ 11 T€ im Jahr');
  await expect(sheet).toContainText('≈ 15 bis 25 T€');
  await expect(sheet).toContainText('Kupferindex (Demo-Daten)');
  await shot(page, 'signal');
  await sheet.getByRole('button', { name: 'Vorschläge übernehmen' }).click();
  await expect(sheet).toContainText('steht in Version 3');

  // 3 Die zwei vorgeschlagenen Hebel übernehmen; Jonas Feld bestätigt Teil 3 und Teil 4
  await page.goto(`/warengruppen/${leiterplatten}/strategie`);
  const levers = main.getByRole('region', { name: 'Hebel · 4' });
  await levers.getByRole('button', { name: '„Bedarfe bündeln“ übernehmen' }).click();
  await expect(main.getByRole('status')).toContainText('„Bedarfe bündeln“ übernommen.');
  await levers
    .getByRole('button', { name: '„Anforderungen auf Marktstandard“ übernehmen' })
    .click();
  await expect(main.getByRole('status')).toContainText(
    '„Anforderungen auf Marktstandard“ übernommen.',
  );
  await expect(main).toContainText('Kupfer steigt');
  await signInAs(page, 'hollmann-jonas-feld');
  await page.goto(`/warengruppen/${leiterplatten}/strategie`);
  await main.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(main.getByRole('status')).toContainText('Teil 3 bestätigt.');
  await expect(main.getByRole('heading', { name: 'Teil 4 „Umsetzung“ bestätigen' })).toBeVisible();
  await main.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(
    main.getByRole('heading', { name: 'Alle vier Teile bestätigt: Strategie freigeben' }),
  ).toBeVisible();

  // 4 Regie Mi 09.12.; Sara Ost hält die Freigabe fest
  await jumpTo(page, '2026-12-09', 'Mi 09\\.12\\., 07:30');
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto(`/warengruppen/${leiterplatten}/strategie`);
  await main.getByRole('link', { name: 'Mappe öffnen' }).click();
  await expect(main.getByRole('region', { name: /^Wert der Strategie/ })).toContainText(
    '≈ 210 bis 310 T€',
  );
  await shot(page, 'freigabe');
  await main.getByRole('button', { name: 'Freigegeben festhalten' }).click();
  await expect(main.getByRole('status')).toContainText('Strategie freigegeben. Sie gilt ab jetzt.');

  // 5 Jan-Luka: Mandat Rheintal anpassen; die anderen drei Vorschläge liegen bei Paul Hahn
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto('/heute?ansicht=alles');
  await main
    .getByRole('link', { name: /Mandat Rheintal Elektronik an die Strategie anpassen/ })
    .first()
    .click();
  await expect(main.getByRole('region', { name: /^Punkte · 3 von 7 ändern sich/ })).toBeVisible();
  const others = main.getByRole('region', { name: 'Die anderen Vorschläge · 3' });
  await expect(others).toContainText('Saar Circuits');
  await expect(others).toContainText('bei Paul Hahn');
  await shot(page, 'mandat');
  await main.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(main.getByRole('status')).toContainText('Übernommen. Das neue Mandat gilt.');

  // 6 Regie Do 10.12.: Rheintal schlägt den Deal vor; geprüft wird gegen das neue Mandat
  await jumpTo(page, '2026-12-10', 'Do 10\\.12\\., 07:30');
  await page.getByRole('button', { name: 'Rheintal schlägt Deal vor' }).click();
  await expect(page.getByText(/^Rheintal hat „Prognose gegen Preis“ vorgeschlagen/)).toBeVisible();
  await page.goto('/heute?ansicht=alles');
  await main
    .getByText(/Deal Rheintal Elektronik.* entscheiden/)
    .first()
    .click();
  await expect(main).toContainText('Mandat Version 2');
  await shot(page, 'deal');
});

test('Notfall „Stand laden: nach Freigabe“: aus den Schritten, danach als Schnappschuss', async ({
  context,
  page,
}) => {
  test.setTimeout(1_200_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-jan-luka');
  for (const built of [true, false]) {
    await page.goto('/demo');
    await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
    await page
      .getByRole('button', { name: 'Stand laden: nach Freigabe (Strategie wirkt)' })
      .click();
    const started = Date.now();
    await page.getByRole('button', { name: 'Ja, laden' }).click();
    await expect(
      page.getByText(
        built
          ? 'Stand nach der Freigabe aus den Schritten erzeugt und geladen, Uhr auf Mi 09.12., 11:40.'
          : 'Stand nach der Freigabe geladen, Uhr auf Mi 09.12., 11:40.',
      ),
    ).toBeVisible({ timeout: built ? slow : 60_000 });
    if (!built) expect((Date.now() - started) / 1000).toBeLessThan(10);
    await signInAs(page, 'hollmann-jan-luka');
    await page.goto('/heute?ansicht=alles');
    await expect(
      page
        .locator('#inhalt')
        .getByRole('link', { name: /Mandat Rheintal Elektronik an die Strategie anpassen/ })
        .first(),
    ).toBeVisible();
  }
});
