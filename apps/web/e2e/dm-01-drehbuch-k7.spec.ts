import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// DM-01 Drehbuch K7 „Kanäle“ (K7-f) in einem Zug als Jan-Luka gegen die echte API mit Hollmann:
// 1 Sprache auf dem Telefon (Mo 23.11.): „Was steht heute an?“, „Gib die Wirkung frei.“ abgelehnt,
// die Mappe liegt oben; 2 Chat: Karte mit denselben Zahlen wie die Mappe, Freigeben, Erledigt;
// 3 Regie Do 03.12.: Termin JBP mit Briefing nur für Hollmann; 4 Regie Do 17.12. und „Mail
// Kupferangebot“: Abweichung ≈ 19 T€, Antwort als Entwurf; 5 Einstellung „Kanäle“: was nur in
// Reziproq geht. Die Schritte einzeln prüfen ka-01-sprache, ka-01-chat, ka-01-kalender, ka-01-mail
// und ka-01-kanaele.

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
      path: `${process.env.UX_SHOTS}/dm-01-drehbuch-k7-${name}.png`,
      fullPage: true,
    });
  }
};

async function jumpTo(page: Page, station: string, shown: RegExp) {
  await page.goto('/demo');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
  await page.getByLabel('Station').selectOption(station);
  await page.getByRole('button', { name: 'Auf Datum springen' }).click();
  await expect(page.getByText(shown).first()).toBeVisible({ timeout: slow });
}

test('Drehbuch K7: Sprache, Chat, Kalender, Mail, Einstellung Kanäle', async ({
  context,
  page,
}) => {
  test.setTimeout(slow);
  await useRealApi(context, page);
  await page.setViewportSize({ width: 390, height: 900 });
  await signInAs(page, 'hollmann-jan-luka');

  // 1 Sprache (Telefon)
  await page.goto('/sprache');
  const main = page.locator('#inhalt');
  const field = main.getByLabel('Oder tippen');
  const conversation = main.getByRole('list', { name: 'Sprache' });
  await field.fill('Was steht heute an?');
  await main.getByRole('button', { name: 'Fragen' }).click();
  await expect(conversation).toContainText(/Themen?: /);
  await field.fill('Gib die Wirkung frei.');
  await main.getByRole('button', { name: 'Fragen' }).click();
  await expect(conversation).toContainText('Freigaben gehen nicht per Sprache.');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, '1-sprache');

  // 2 Chat: dieselben Zahlen wie die Mappe, Freigeben, Erledigt
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/demo/chat');
  const chat = page.getByRole('region', { name: 'Chat' });
  await expect(chat).toContainText('Guten Morgen.');
  await expect(chat).toContainText('23.990 €');
  await chat.getByRole('button', { name: 'Freigeben' }).click();
  await expect(chat).toContainText(/Freigegeben von Jan-Luka.* um \d\d:\d\d\./);
  await page.goto('/erledigt');
  await expect(page.locator('#inhalt')).toContainText(
    'Wirkung „Preis Leiterplatten“ freigegeben, über Chat',
  );
  await shot(page, '2-chat');

  // 3 Kalender: Regie Do 03.12., Briefing im Termin nur für Hollmann
  await jumpTo(page, '2026-12-03', /Do 03\.12\., 07:30/);
  await page.goto('/demo/kalender');
  const briefing = page.getByRole('region', { name: 'Briefing von Reziproq' });
  await expect(briefing).toContainText(
    /Briefing von Reziproq · nur für Hollmann Antriebe sichtbar/,
  );
  await expect(page.getByRole('link', { name: 'Präsentation' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Im Termin führen' })).toBeVisible();
  await shot(page, '3-kalender');

  // 4 Mail: Regie Do 17.12. und „Mail Kupferangebot“
  await jumpTo(page, '2026-12-17', /Do 17\.12\., 07:30/);
  await page.getByRole('button', { name: 'Mail Kupferangebot' }).click();
  await expect(page.getByText(/^Mail Kupferangebot ist da/)).toBeVisible({ timeout: 60_000 });
  await page.goto('/demo/mail');
  const panel = page.getByRole('complementary', { name: 'Reziproq' });
  await expect(panel).toContainText('Basis November statt Oktober');
  await expect(panel).toContainText('≈ 19 T€');
  await expect(panel).toContainText('Antwort an Lea Brandt');
  await expect(panel).toContainText('Reziproq sendet hier nichts im Namen von Hollmann Antriebe.');
  await shot(page, '4-mail');

  // 5 Einstellung „Kanäle“: was wo geht und was nur in Reziproq
  await page.goto('/einstellungen/kanaele');
  await expect(page.getByRole('heading', { level: 1, name: 'Kanäle' })).toBeVisible();
  const settings = page.locator('#inhalt');
  await expect(settings).toContainText('Was gegenüber Lieferanten bindet, geht nur in Reziproq.');
  await expect(settings).toContainText(
    'Nur in Reziproq: Deal annehmen, Zusagen im Namen von Hollmann Antriebe, Mandate ändern',
  );
  await expect(settings).toContainText('Leitplanke');
  await shot(page, '5-kanaele');
  // Erst enden, wenn keine Anfrage mehr läuft: sonst speichert die Triage von Heute (Seitenleiste)
  // noch, während afterAll Hollmann abräumt, und die Zeilenrechte weisen das Fokus-Thema ab.
  await page.waitForLoadState('networkidle');
});
