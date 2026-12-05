import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// AU-01 KN-14 (K5-f.2) gegen die echte API mit Hollmann: Jan-Luka hat seit 19.10. 46 Routineantworten
// entschieden, 45 unverändert (Empfang 24 von 24, Termin 21 von 22). Heute legt das Angebot an; Mein
// Agent zeigt „Angebot von Reziproq“, die Mappe „Mehr Spielraum für Routineantworten?“ folgt der
// Vorlage K5-Autonomie. Annehmen hebt die eigene Stufe auf Erledigen. Bei 1440 und 390 px ohne
// seitliches Scrollen; mit UX_SHOTS entstehen Bilder.

test.use({ locale: 'de-DE', colorScheme: 'light' });
// Ein Worker für die ganze Datei: Hollmann hat feste IDs in der gemeinsamen Testdatenbank
test.describe.configure({ mode: 'serial' });

type Database = import('../../../packages/db/src/client.js').Database;
type BrowserTestApp = { adminDb: Database; baseUrl: string; close: () => Promise<void> };

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: { DEMO_SESSIONS: string } | undefined;
let demoSessionsBefore = 'false';
/** Beziehung Hollmann – Rheintal */
const rheintal = '4e0a0000-0000-7000-8000-000000000301';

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
  // 46 entschiedene Routineantworten von Jan-Luka seit 19.10.: Empfang 24 von 24, Termin 21 von 22
  const janLuka = db.hollmannPeople.janLuka.id;
  const start = Date.parse('2026-10-19T08:00:00.000Z');
  for (let index = 0; index < 46; index += 1) {
    const receipt = index < 24;
    const at = new Date(start + index * 18 * 3_600_000).toISOString();
    await testApp.adminDb.execute(db.sql`
      insert into ai_draft (org_id, relationship_id, kind, object_type, object_id, content, model,
        status, edited, created_by, created_at, decided_by, decided_at)
      values (${db.hollmann.org.id}, ${rheintal},
        ${receipt ? 'routine_receipt' : 'routine_meeting'}, 'filed_mail', gen_random_uuid(),
        'Hallo Kim, danke, ist angekommen. Viele Grüße Jan-Luka', 'none', 'accepted',
        ${index === 45}, ${janLuka}, ${at}::timestamptz, ${janLuka}, ${at}::timestamptz)`);
  }
});

test.afterAll(async () => {
  // Aufräumen der Demo-Daten dauert unter Last länger als die üblichen 30 s
  test.setTimeout(120_000);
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
    await page.screenshot({ path: `${process.env.UX_SHOTS}/au-01-${name}.png`, fullPage: true });
  }
};

async function signInAs(page: Page, person: string) {
  await page.goto(`/demo/als/${person}`);
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

test('Verdiente Autonomie: Angebot aus Heute und Mein Agent, Mappe nach K5-Autonomie, Annehmen', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await routeToRealApi(page);
  await signInAs(page, 'hollmann-jan-luka');
  const main = page.locator('#inhalt');
  // Heute rechnet das Angebot und zeigt es als Entscheidung
  await page.goto('/heute?ansicht=alles');
  await expect(main.getByText('Mehr Spielraum für Routineantworten?').first()).toBeVisible();

  await page.goto('/mein-agent');
  const offer = main.getByRole('region', { name: 'Angebot von Reziproq' });
  await expect(offer.getByRole('link', { name: /Routineantworten selbst senden/ })).toContainText(
    '98 % unverändert in 8 Wochen',
  );
  await expect(main.getByText(/Angebot liegt vor/)).toBeVisible();
  await offer.getByRole('link', { name: /Routineantworten selbst senden/ }).click();

  await expect(main.getByRole('heading', { level: 1 })).toHaveText(
    'Mehr Spielraum für Routineantworten?',
  );
  await expect(
    main.getByRole('heading', { name: 'Routineantworten selbst senden statt nur vorbereiten' }),
  ).toBeVisible();
  await expect(
    main.getByText('45 von 46 Entwürfen hast du in 8 Wochen unverändert gesendet.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    main.getByText(/98 % deiner Routineantworten gingen unverändert raus/),
  ).toBeVisible();
  for (const [kind, count] of [
    ['Empfang bestätigen', '24 von 24'],
    ['Termin bestätigen', '21 von 22'],
  ] as const) {
    await expect(main.getByRole('listitem').filter({ hasText: kind })).toContainText(count);
  }
  await expect(
    main.getByText('Reziproq sendet selbst, gekennzeichnet „Von Reziproq für Hollmann Antriebe“'),
  ).toBeVisible();
  // Seit acht Wochen vor heute (im Demo am Mo 14.12. ist das der 19.10.)
  await expect(main.getByText(/^46 Entwürfe seit \d\d\.\d\d\., einer geändert$/)).toBeVisible();
  await expect(main.getByText('40 von 40 Testfällen bestanden, Stand heute')).toBeVisible();
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'mappe-1440');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await sideScroll(page)).toBe(0);
  await shot(page, 'mappe-390');
  await page.setViewportSize({ width: 1440, height: 1100 });

  // Annehmen hebt die eigene Stufe auf Erledigen
  await main.getByRole('button', { name: 'Annehmen' }).click();
  await expect(main.getByText(/angenommen\. Es gilt „Erledigen“/)).toBeVisible();
  await main.getByRole('link', { name: 'Zu Mein Agent' }).click();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Mein Agent');
  await expect(main.getByRole('region', { name: 'Angebot von Reziproq' })).toHaveCount(0);
  const level = main.getByRole('group', {
    name: 'Wie viel Reziproq bei „Routineantworten“ selbst tut',
  });
  await expect(level.getByRole('radio', { name: 'Erledigen' })).toBeChecked();
});
