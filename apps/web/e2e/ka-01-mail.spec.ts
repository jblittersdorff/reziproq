import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// KA-01 Mail (K7-b.2, nach Vorlage K7-Mail) und DM-01 Drehbuch K7 Schritt 4 gegen die echte API mit
// Hollmann. Wie nach Drehbuch K3 liegt die Zusage „Angebot Preisgleitklausel Kupfer, Basis 10/2026“
// von Lea Brandt bis 19.12. offen. Regie Do 17.12., „Mail Kupferangebot“: Reziproq ordnet zu, prüft
// das Angebot gegen die Zusage (Basis November statt Oktober, ≈ 19 T€), bucht die Zusage als erfüllt
// und legt eine Antwort als Entwurf bereit. Die Vorschau des Mailprogramms zeigt den Seitenbereich.

test.use({ locale: 'de-DE', colorScheme: 'light' });
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: { DEMO_SESSIONS: string } | undefined;
let demoSessionsBefore = 'false';
const rheintal = '4e0a0000-0000-7000-8000-000000000301';
const hollmannOrg = '4e0a0000-0000-7000-8000-000000000001';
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
  // Wie nach dem Protokoll des JBP (Drehbuch K3): die Zusage von Lea Brandt bis 19.12.
  await testApp.adminDb.execute(db.sql`
    insert into commitment (relationship_id, owner_org_id, visibility, side, title, owner_name,
      due_on, status, created_by, created_by_name)
    values (${rheintal}, ${hollmannOrg}, 'shared', 'supplier',
      'Angebot Preisgleitklausel Kupfer, Basis 10/2026', 'Lea Brandt', '2026-12-19', 'open',
      'hollmann-jan-luka', 'Jan-Luka')`);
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

const sideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = async (page: Page, name: string) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ka-01-${name}.png`, fullPage: true });
  }
};

test('T7-05: Mail (1440): Regie Do 17.12., Mail Kupferangebot, Seitenbereich nach K7-Mail', async ({
  context,
  page,
}) => {
  test.setTimeout(slow);
  await page.setViewportSize({ width: 1440, height: 900 });
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto('/demo');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
  await page.getByLabel('Station').selectOption('2026-12-17');
  await page.getByRole('button', { name: 'Auf Datum springen' }).click();
  await expect(page.getByText(/Do 17\.12\., 07:30/).first()).toBeVisible({ timeout: slow });
  await page.getByRole('button', { name: 'Mail Kupferangebot' }).click();
  await expect(page.getByText(/^Mail Kupferangebot ist da/)).toBeVisible({ timeout: 60_000 });

  await page.goto('/demo/mail');
  const inbox = page.getByRole('region', { name: 'Posteingang' });
  await expect(inbox.getByRole('heading', { level: 2 })).toHaveText(
    'Angebot Preisgleitklausel Kupfer',
  );
  await expect(inbox).toContainText('Als Basis schlagen wir den November 2026 vor');
  await expect(inbox).toContainText('Lea Brandt · Rheintal Elektronik');
  await expect(inbox).not.toContainText('Ursprüngliche Nachricht');
  const panel = inbox.getByRole('complementary', { name: 'Reziproq' });
  await expect(panel).toContainText('Rheintal Elektronik');
  await expect(panel).toContainText('zugeordnet · samt Anhang im Verlauf');
  await expect(panel).toContainText(
    'Das Angebot weicht von der Zusage im JBP ab: Basis November statt Oktober.',
  );
  await expect(panel).toContainText('Kupfer Oktober bis November');
  await expect(panel).toContainText('+5 %');
  await expect(panel).toContainText('3,1 Mio. € × 12 % × 5 %');
  await expect(panel).toContainText('≈ 19 T€');
  await expect(panel).toContainText('Vorbereitet · 2');
  await expect(panel).toContainText('Zusage „Angebot Preisgleitklausel Kupfer bis 19.12.“ erfüllt');
  await expect(panel).toContainText('gebucht, in Erledigt zurücknehmbar');
  await expect(panel).toContainText('Antwort an Lea Brandt');
  await expect(panel).toContainText('freundlich auf Basis Oktober aus dem Protokoll verweisen');
  await expect(panel).toContainText('Reziproq sendet hier nichts im Namen von Hollmann Antriebe.');
  await shot(page, 'vorschau-1440');

  // Antwort prüfen öffnet den Entwurf in Reziproq; nichts ist gesendet
  await panel.getByRole('link', { name: 'Antwort prüfen' }).click();
  await expect(page).toHaveURL(/\/mappe\/mail\//);
  await expect(page.locator('#inhalt')).toContainText('Geprüft von Reziproq');
  await expect(page.locator('#inhalt')).toContainText('Basis Oktober 2026');

  // Erledigt nennt die gebuchte Zusage mit der Mail als Beleg
  await page.goto('/erledigt');
  await expect(page.locator('#inhalt')).toContainText(
    'Zusage „Angebot Preisgleitklausel Kupfer, Basis 10/2026“ als erfüllt gebucht, Beleg: Mail von Lea Brandt',
  );
});

test('Mail (390): Vorschau ohne seitliches Scrollen, Seitenbereich unter der Mail', async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto('/demo/mail');
  const panel = page.getByRole('complementary', { name: 'Reziproq' });
  await expect(panel).toContainText('≈ 19 T€');
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'vorschau-390');
});
