import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// DM-01 Drehbuch K8 „Warengruppe steuert sich“ (K8-g) in einem Zug gegen die echte API mit Hollmann:
// Stand nach Freigabe; Di 22.12. Rheintal bestätigt die Kupferklausel (E-K8-25); Mo 18.01.
// Erstmuster Moldau verschoben, Hypothese H2, Anteile B entschieden; Jan-Luka übernimmt das Mandat
// Rheintal aus Kurz prüfen; Mi 03.02. Angebote Mehrlagen; in zwei Fenstern gibt Jonas Feld den
// Rahmen für Saar frei, die Agenten verhandeln, der Simulator bestätigt als Lena Schuster; Fr 05.02.
// Sara Ost vergibt A (110 T€); Fr 26.02. Rheintal legt den Kapazitätsplan vor (E-K8-25); Mi 03.03.
// Review-Vorlage für das Gremium mit nur einer Entscheidung.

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
      path: `${process.env.UX_SHOTS}/dm-01-k8-${name}.png`,
      fullPage: true,
    });
  }
};

const leiterplatten = '4e0a0000-0000-7000-8000-000000000101';

async function jump(page: Page, station: string, clock: RegExp) {
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto('/demo');
  await page.getByLabel('Station').selectOption(station);
  await page.getByRole('button', { name: 'Auf Datum springen' }).click();
  await expect(page.getByText(clock).first()).toBeVisible({ timeout: 1_200_000 });
}

async function regie(page: Page, button: string, played: RegExp) {
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto('/demo');
  await page.getByRole('button', { name: button }).click();
  await expect(page.getByText(played)).toBeVisible({ timeout: 120_000 });
}

test('Drehbuch K8: Warengruppe steuert sich', async ({ context, page }) => {
  test.setTimeout(3_000_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Stand laden: nach Freigabe (Strategie wirkt)' }).click();
  await page.getByRole('button', { name: 'Ja, laden' }).click();
  await expect(page.getByText(/Stand nach der Freigabe .*geladen/)).toBeVisible({ timeout: slow });
  const main = page.locator('#inhalt');

  // 1 · Di 22.12.: Rheintal bestätigt die Kupferklausel (E-K8-25, Zusage aus dem JBP im Stand);
  // Mo 18.01.: Erstmuster Moldau verschoben; Fokus „Anteile Leiterplatten 2028 anpassen“
  await jump(page, '2026-12-22', /Di 22\.12\., 07:30/);
  await regie(page, 'Rheintal bestätigt die Kupferklausel', /^Lea Brandt hat die Zusage/);
  await jump(page, '2027-01-18', /Mo 18\.01\., 07:30/);
  await regie(
    page,
    'Erstmuster Moldau verschoben',
    /^Erstmuster Moldau verschoben: Mail in der Akte/,
  );
  await page.goto(`/warengruppen/${leiterplatten}`);
  await expect(main).toContainText('H2', { timeout: 30_000 });
  await expect(main).toContainText('gefährdet');
  // Vorlage K8-Warengruppe: H5 bestätigt, H3 im Plan (Kapazitätsplan bis 28.02. erwartet)
  await expect(
    main.getByRole('link', { name: /H5 · Kupferklausel mit Basis 10\/2026/ }),
  ).toContainText('bestätigt');
  await expect(
    main.getByRole('link', { name: /H3 · Bündeln sichert Kapazität 2028 bei Rheintal/ }),
  ).toContainText('im Plan');
  // 2 · Hypothese H2: Annahme verletzt
  await page.goto(`/warengruppen/${leiterplatten}/hypothesen/H2`);
  await expect(main).toContainText('verletzt', { timeout: 30_000 });
  // 3 · Mappe „Anteile anpassen“: B entscheiden
  await page.goto('/heute?ansicht=alles');
  await main
    .getByRole('link', { name: /Anteile Leiterplatten 2028 anpassen/ })
    .first()
    .click({ timeout: 30_000 });
  await expect(main).toContainText('B · Rheintal überbrückt');
  await main.getByRole('button', { name: 'B entscheiden' }).click();
  await expect(main).toContainText(/Entschieden: B, von Sara Ost am/, { timeout: 30_000 });
  await shot(page, 'anteile');

  // 4 · Jan-Luka: Kurz prüfen, Mandat Rheintal übernehmen
  await signInAs(page, 'hollmann-jan-luka');
  await page.goto('/kurz-pruefen');
  await expect(main).toContainText('Aus der Entscheidung „Anteile Leiterplatten 2028“', {
    timeout: 30_000,
  });
  await shot(page, 'weitergabe');

  // 5 · Mi 03.02.: Angebote Mehrlagen gegen heute und gegen Soll
  await jump(page, '2027-02-03', /Mi 03\.02\., 07:30/);
  await regie(page, 'Angebote Mehrlagen eingegangen', /^Angebote Mehrlagen eingegangen: Anfragen/);
  await signInAs(page, 'hollmann-jonas-feld');
  await page.goto(`/warengruppen/${leiterplatten}`);
  await main.getByRole('link', { name: /Rahmenvertrag Mehrlagen 2027 bis 2029/ }).click({
    timeout: 30_000,
  });
  await expect(main).toContainText('+6,6 %', { timeout: 30_000 });
  const vergabe = page.url();
  await shot(page, 'vergabe');

  // 6 · Zwei Fenster (DM-01, SI-01): links Jonas Feld in der Vergabe, rechts Lena Schuster in der
  // Anfrage von Saar. Jonas gibt den Rahmen frei, die Agenten verhandeln, der Simulator bestätigt als
  // Lena Schuster; rechts weder Soll-Kosten noch Rahmen, andere Bieter oder Rang
  await signInAs(page, 'hollmann-sara-ost');
  await page.goto('/demo/zwei-fenster?drehbuch=k8');
  await expect(
    page.getByText(/^Drehbuch „Warengruppe steuert sich“, Verhandlung · Schritt 2 von 4/),
  ).toBeVisible({ timeout: 60_000 });
  const left = page.frameLocator('iframe[name="reziproq-links"]').locator('#inhalt');
  const right = page.frameLocator('iframe[name="reziproq-rechts"]').locator('#inhalt');
  await expect(left).toContainText('+6,6 %', { timeout: 60_000 });
  await expect(right).toContainText('Rahmenvertrag Mehrlagen 2027 bis 2029', { timeout: 60_000 });
  await left.getByRole('button', { name: 'Rahmen ansehen' }).click();
  const sheet = page
    .frameLocator('iframe[name="reziproq-links"]')
    .getByRole('dialog', { name: 'Verhandlung der Agenten · Saar Circuits' });
  await sheet.getByRole('button', { name: 'Rahmen freigeben' }).click();
  await expect(sheet).toContainText(
    '−4,5 % bleibt; Ausschuss-Programm mit Ziel 3 % bis Q4/2027 angenommen',
    { timeout: 60_000 },
  );
  await expect(right.getByText('bestätigt', { exact: true }).first()).toBeVisible({
    timeout: 60_000,
  });
  // Daten, nicht Wörter: Der Kasten „Was ihr nie erfahrt“ nennt Rang und Soll-Kosten selbst
  expect((await right.textContent()) ?? '').not.toMatch(/über Soll|Rang \d|Rheintal|Moldau|Weser/);
  await shot(page, 'zwei-fenster');

  // 7 · Fr 05.02.: A vergeben, 110 T€ EBIT im Jahr
  await jump(page, '2027-02-05', /Fr 05\.02\., 07:30/);
  await page.goto('/heute?ansicht=alles');
  await main
    .getByRole('link', { name: /Mehrlagen vergeben/ })
    .first()
    .click({ timeout: 30_000 });
  await expect(main).toContainText('110 T€', { timeout: 30_000 });
  await expect(main).toContainText('3,3 %');
  await main.getByRole('button', { name: 'A vergeben' }).click();
  await expect(main).toContainText(/Vergeben: A, von Sara Ost am/, { timeout: 30_000 });
  await shot(page, 'vergabe-mappe');
  await signInAs(page, 'hollmann-jonas-feld');
  await page.goto(vergabe);
  await main.getByRole('button', { name: 'Zuschläge und Absagen senden' }).click();
  await expect(main.getByText('gesendet').first()).toBeVisible({ timeout: 30_000 });

  // 8 · Fr 26.02.: Rheintal legt den Kapazitätsplan vor (E-K8-25); Mi 03.03.: Review-Vorlage für
  // das Gremium am 17.03.
  await jump(page, '2027-02-26', /Fr 26\.02\., 07:30/);
  await regie(page, 'Rheintal legt den Kapazitätsplan vor', /^Mia Kuhn hat den Kapazitätsplan/);
  await jump(page, '2027-03-03', /Mi 03\.03\., 07:30/);
  await page.goto('/heute?ansicht=alles');
  await main
    .getByRole('link', { name: /Review Leiterplatten Q1 vorbereiten/ })
    .first()
    .click({ timeout: 60_000 });
  await expect(main).toContainText('Saar Circuits: 45 ppm im Februar, Plan 30', {
    timeout: 30_000,
  });
  await expect(main).toContainText('Moldau PCB: Erstmuster erst 31.05.');
  await expect(main).toContainText('H4 · Ausschreibung Mehrlagen bringt 2 bis 3 %');
  // Vorlage K8-Review: eine Entscheidung; H3 und H5 mit allen Annahmen im Plan
  await expect(main).toContainText('Zur Entscheidung · 1');
  await expect(main).not.toContainText('gefährdet: Bündeln');
  await expect(main).not.toContainText('gefährdet: Kupferklausel');
  for (const claim of [/H3 · Bündeln sichert/, /H5 · Kupferklausel mit Basis/]) {
    await expect(main.getByRole('link', { name: claim })).toContainText('alle Annahmen im Plan');
  }
  await page.waitForLoadState('networkidle');
  await shot(page, 'review');
});
