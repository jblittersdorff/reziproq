import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { lockHollmann } from './hollmann-lock.js';

// PR-01 Im Termin (K3-e.1, T3-10) als E2E-Test gegen die echte API im Demo-Mandanten Hollmann:
// Jan-Luka gibt die Agenda des JBP Rheintal frei; die Uhr steht auf Fr 04.12., 10:36. Im Termin hält
// er die Entscheidung zur Prognose mit privater Notiz und die Zusage von Tom Weber fest. Jeder Punkt
// zeigt Zeit, Person, Punkt und Seite; einen Knopf „Maßnahme“ gibt es nicht. Telefonbreite ohne
// Seitwärtsscrollen.

test.use({
  locale: 'de-DE',
  colorScheme: 'light',
  viewport: { width: 1440, height: 1000 },
  actionTimeout: 15_000,
});
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };
type ApiEnv = { DEMO_SESSIONS: string; WEB_APP_URL: string };

/** JBP mit Rheintal Elektronik im Seed (hollmann.ts, nid 501) */
const jbp = '4e0a0000-0000-7000-8000-000000000501';
let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: ApiEnv | undefined;
let envBefore: ApiEnv | undefined;

test.beforeAll(async () => {
  // Die Dateien mit Hollmann warten nacheinander auf dieselbe Sperre (hollmann-lock.ts)
  test.setTimeout(600_000);
  process.env.NODE_ENV = 'test';
  process.env.ZITADEL_ISSUER = 'https://zitadel.test';
  process.env.ZITADEL_PROJECT_ID = 'test-project';
  const db = await import('../../../packages/db/src/index.js');
  process.env.DATABASE_URL = db.testDatabaseUrl(db.databaseUrl());
  process.env.API_DATABASE_URL = db.testDatabaseUrl(db.apiDatabaseUrl());
  await db.ensureTestDatabase(db.databaseUrl());
  unlock = await lockHollmann(db);
  await db.ensureApiRole(db.databaseUrl(), db.apiDatabaseUrl());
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
});

test.afterAll(async () => {
  if (apiEnv && envBefore) Object.assign(apiEnv, envBefore);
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

/** Jede Anfrage an die echte API */
async function useRealApi(context: BrowserContext, page: Page) {
  await fakeZitadel(page);
  await context.route('**/api/**', async (route) => {
    if (!testApp) throw new Error('Die API für den Test läuft nicht.');
    const url = new URL(route.request().url());
    const postData = route.request().postDataBuffer();
    try {
      const response = await route.fetch({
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

const shot = async (page: Page, name: string, fullPage = true) => {
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/pr-01-${name}.png`, fullPage });
  }
};

/** Demo-Uhr aller Organisationen der Demo */
async function clock(at: string) {
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { hollmann, sql } = await import('../../../packages/db/src/index.js');
  await testApp.adminDb.execute(sql`update organization set demo_now = ${at}::timestamptz
    where id in (select app_demo_orgs_von(${hollmann.org.id}::uuid))`);
}

test('K3-e.1: im Termin Entscheidung und Zusage festhalten', async ({ page, context }) => {
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto(`/termine/${jbp}?phase=vorbereiten`);
  const main = page.locator('#inhalt');

  await test.step('Agenda freigeben, dann springt die Uhr auf Fr 04.12., 10:36', async () => {
    await main
      .locator('[data-slot="next-card"]')
      .getByRole('button', { name: 'Agenda freigeben' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Agenda freigeben' });
    await dialog.getByRole('button', { name: 'Freigeben' }).click();
    await expect(main.getByRole('region', { name: 'Agenda · geteilt' })).toBeVisible();
    await clock('2026-12-04T09:36:00Z');
    await page.goto(`/termine/${jbp}`);
    const phases = main.getByRole('navigation', { name: 'Phase des Termins' });
    await expect(phases.getByRole('link', { name: 'Im Termin (jetzt)' })).toHaveAttribute(
      'aria-current',
      'step',
    );
  });

  await test.step('Vier Knöpfe, kein „Maßnahme“; Punkt 3 ist dran', async () => {
    const kinds = main.getByRole('group', { name: 'Art des Punkts' });
    await expect(kinds.getByRole('radio')).toHaveCount(4);
    for (const name of ['Zusage', 'Entscheidung', 'Offene Frage', 'Änderung']) {
      await expect(kinds.getByText(name, { exact: true })).toBeVisible();
    }
    await expect(main.getByText(/Maßnahme/)).toHaveCount(0);
    await expect(main.getByText('zu Punkt 3')).toBeVisible();
    const agenda = main.getByRole('region', { name: 'Agenda' });
    await expect(agenda.getByText('Prognose, Preis und Lieferzeit')).toBeVisible();
    await expect(agenda.getByText('jetzt dran')).toBeVisible();
  });

  await test.step('Entscheidung mit privater Notiz festhalten', async () => {
    await main.getByRole('group', { name: 'Art des Punkts' }).getByText('Entscheidung').click();
    await main
      .getByLabel('Was ist entschieden')
      .fill('Hollmann teilt ab Januar eine rollierende Prognose für 12 Monate.');
    await main.getByLabel('Wer entschied').selectOption({ label: 'Sara Ost' });
    await main.getByRole('button', { name: 'Private Notiz' }).click();
    await main.getByLabel('Notiz, nur für euch').fill('Abweichung auf 15 % begrenzen.');
    await main.getByRole('button', { name: 'Festhalten' }).click();
    const list = main.getByRole('region', { name: 'Festgehalten · 1' });
    await expect(list.getByText('Sara Ost · beide Seiten · Punkt 3 · 10:36')).toBeVisible();
    await expect(list.getByText('Abweichung auf 15 % begrenzen.')).toBeVisible();
  });

  await test.step('Zusage von Tom Weber bis 12.12. festhalten, sie steht als Entwurf', async () => {
    await clock('2026-12-04T09:41:00Z');
    await main.getByRole('group', { name: 'Art des Punkts' }).getByText('Zusage').click();
    await main
      .getByLabel('Neue Zusage')
      .fill('Rheintal prüft 1,5 % Preis und 6 Wochen Lieferzeit ab Q2 2027');
    await main.getByLabel('Wer', { exact: true }).selectOption({ label: 'Tom Weber' });
    await main.getByLabel('Bis', { exact: true }).fill('2026-12-12');
    await main.getByRole('button', { name: 'Festhalten' }).click();
    const list = main.getByRole('region', { name: 'Festgehalten · 2' });
    await expect(list.getByText('Zusage · Entwurf')).toBeVisible();
    await expect(
      list.getByText('Rheintal Elektronik · Tom Weber · bis 12.12.2026 · Punkt 3 · 10:41'),
    ).toBeVisible();
    const sofar = main.getByRole('region', { name: 'Bisher im Termin' });
    await expect(sofar).toContainText('Zusagen1');
    await expect(sofar).toContainText('Entscheidungen1');
  });

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.waitForLoadState('networkidle');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, `im-termin-${width}`);
  }
});
