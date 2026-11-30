import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { lockHollmann } from './hollmann-lock.js';
import { relationshipList } from './relationships.js';

// BZ-01 (K2-b.4, K2-b.5): Seite Lieferanten mit den Linsen Liste und Segmente, gegen die echte API
// im Demo-Mandanten Hollmann (Mo 23.11.2026), als Jan-Luka über die Demo-Sitzung (E-K0-05). T2-01
// bis T2-03 in der Oberfläche, bei 1440 und 390 px ohne seitliches Scrollen; mit UX_SHOTS entstehen
// Bilder.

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
  // Vier Dateien mit Hollmann warten nacheinander auf dieselbe Sperre (hollmann-lock.ts)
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
  unlock = await lockHollmann(db);
  await db.ensureApiRole(db.databaseUrl(), db.apiDatabaseUrl());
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

async function openList(page: Page) {
  await routeToRealApi(page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.goto('/beziehungen');
  await expect(page.locator('#inhalt h1')).toHaveText('Lieferanten');
  await expect(relationshipList(page).getByRole('link').first()).toBeVisible();
}

const names = (page: Page) =>
  relationshipList(page)
    .locator('a[href^="/beziehungen/"] b')
    .evaluateAll((items) => items.map((item) => item.firstChild?.textContent?.trim()));

const sideOverflow = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((element) => element.getBoundingClientRect().right > window.innerWidth + 1)
      .map(
        (element) => `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 60)}`,
      )
      .slice(-5),
  );

test('T2-01: 16 Beziehungen; nach Aufmerksamkeit stehen Rheintal, Silesia, Kessler oben', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openList(page);
  await expect(page.locator('#inhalt header')).toContainText(
    /16 Beziehungen · 30,1\sMio\.\s€ Spend 2026 · 46 Lieferanten im Portfolio/,
  );
  await expect(page.getByRole('group', { name: 'Filter' }).getByRole('button')).toHaveText([
    'Alle · 16',
    'Meine · 6',
    'Strategisch · 8',
    'Offene Zusagen · 11',
    'Mehr Filter',
  ]);
  expect((await names(page)).slice(0, 3)).toEqual([
    'Rheintal Elektronik',
    'Silesia Guss',
    'Kessler Präzision',
  ]);
  // Acht Zeilen, die übrigen acht unter „8 weitere Beziehungen“ (Vorlage Lieferanten)
  expect(await names(page)).toHaveLength(8);
  await expect(relationshipList(page).getByRole('button', { name: /8 weitere/ })).toBeVisible();
  const rheintal = relationshipList(page).getByRole('link', { name: /Rheintal Elektronik/ });
  await expect(rheintal).toContainText(
    /Leiterplatten · Deutschland · 4,2\sMio\.\s€ · 1 Zusage überfällig/,
  );
  await expect(relationshipList(page).getByRole('link', { name: /Silesia Guss/ })).toContainText(
    'Liefertreue 86 %',
  );
  await expect(
    relationshipList(page).getByRole('link', { name: /Kessler Präzision/ }),
  ).toContainText('Segment strittig');
  // Das Wichtigste aus belegten Zahlen
  await expect(page.getByRole('region', { name: 'Das Wichtigste' })).toContainText(
    'Bei 2 Beziehungen haltet ihr eure Zusagen deutlich besser als der Lieferant. Pearl River Components, euer größter Lieferant, hat noch kein Segment.',
  );
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/bz-01-liste-1440.png`, fullPage: true });
  }
});

test('T2-02: Mini-Spiegel Rheintal 90 und 78 %; Pearl River „noch keine Zusagen“', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openList(page);
  await expect(
    relationshipList(page)
      .getByRole('img', { name: 'Zusagen gehalten: ihr 90 %, Rheintal Elektronik 78 %' })
      .first(),
  ).toBeVisible();
  await expect(
    relationshipList(page).getByRole('link', { name: /Pearl River Components/ }),
  ).toContainText('noch keine Zusagen');
});

test('Mehr Filter: Portfolio zeigt alle 46 Lieferanten (E-K2-10)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openList(page);
  await page.getByRole('button', { name: 'Mehr Filter' }).click();
  await page
    .getByRole('switch', { name: 'Auch 30 importierte Lieferanten ohne Anbindung zeigen' })
    .click();
  await expect(page).toHaveURL(/portfolio=1/);
  await expect(page.getByRole('button', { name: 'Alle · 46' })).toBeVisible();
});

test('Auf dem Telefon: Segment und Grund in der grauen Zeile, kleiner Spiegel, kein seitliches Scrollen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openList(page);
  const rheintal = relationshipList(page).getByRole('link', { name: /Rheintal Elektronik/ });
  await expect(rheintal).toContainText('Strategisch · 1 Zusage überfällig');
  await expect(page.locator('#inhalt header')).toContainText(/16 Beziehungen · 30,1\sMio\.\s€/);
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/bz-01-liste-390.png`, fullPage: true });
  }
});

/** /portfolio leitet auf die Linse Segmente (K2-b.5) */
async function openSegments(page: Page) {
  await routeToRealApi(page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.goto('/portfolio');
  await expect(page).toHaveURL(/\/beziehungen\?linse=segmente$/);
  await expect(page.locator('#inhalt h1')).toHaveText('Lieferanten');
  await expect(page.getByRole('list', { name: 'Matrix der Segmente' })).toBeVisible();
  // K2-e.4: Als Nächstes der Linse ist die offene Segment-Mappe (Vorlage K2-Segmente)
  await expect(page.locator('[data-slot="next-card"]').getByRole('heading')).toHaveText(
    'Kessler Präzision: Qualität festlegen, dann steht das Segment',
  );
}

test('T2-03: Linse Segmente: Felder 9, 8, 9, 12; Kessler mit gelbem Rand; „Ohne Bewertung · 8“', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openSegments(page);
  await expect(page.locator('#inhalt header')).toContainText(
    '46 Lieferanten im Portfolio · 38 bewertet · Bewertungsrunde 2027 läuft bis Sa 19.12.',
  );
  const matrix = page.getByRole('list', { name: 'Matrix der Segmente' });
  await expect(matrix.locator('li b')).toHaveText([
    'Entwickeln · 9',
    'Strategisch · 8',
    'Hebeln · 9',
    'Absichern · 12',
  ]);
  // Gelber Rand (signal-amber) und das Wort „strittig“
  const kessler = matrix.locator('[data-disputed="true"]');
  await expect(kessler).toHaveCount(1);
  await expect(kessler).toContainText('Kessler Präzision · strittig');
  await expect(kessler.getByText('· strittig')).toBeVisible();
  expect(await kessler.evaluate((element) => getComputedStyle(element).boxShadow)).toContain(
    'rgb(201, 138, 18)',
  );
  await expect(matrix.locator('li').nth(1)).toContainText(
    /Rheintal Elektronik\s*Silesia Guss\s*Nordwerk Guss\s*und 5 weitere/,
  );
  await expect(page.getByRole('link', { name: /Ohne Bewertung · 8/ })).toContainText(
    /darunter Pearl River Components, 5,64\sMio\.\s€/,
  );
  // K2-e.4 (T2-I15, T2-I16): Karte der Runde mit Stand je Lieferant und wie die Runde entstand
  const round = page.locator('#runde');
  await expect(round).toContainText('12 von 18 Bewertungen');
  await expect(round).toContainText('6 Bewertende · Frist Sa 19.12.');
  await expect(round.getByRole('link', { name: /Rheintal Elektronik/ })).toContainText(
    '4 von 4 · entschieden: Strategisch',
  );
  await expect(round.getByRole('link', { name: /Kessler Präzision/ })).toContainText('entscheiden');
  await expect(round.getByRole('link', { name: /Baltic Logistics/ })).toContainText(
    '2 von 3 · deine fehlt, vorausgefüllt',
  );
  await expect(
    page.getByText('5 Fokuslieferanten, 2 von Hand ergänzt · bestätigt von Sara Ost'),
  ).toBeVisible();
  const summary = page.getByRole('region', { name: 'Das Wichtigste' });
  await expect(summary).toContainText(
    /8 Lieferanten im Segment „Strategisch“ tragen 18,4\sMio\.\s€, fast die Hälfte des bewerteten Spend\./,
  );
  await expect(
    summary.getByRole('link', { name: /Kessler Präzision: Spanne 3 Stufen bei Qualität/ }),
  ).toBeVisible();
  await expect(
    summary.getByRole('link', {
      name: /8 Lieferanten ohne Bewertung, darunter der größte: Pearl River/,
    }),
  ).toBeVisible();
  const spend = page.locator('section', { hasText: 'Spend 2026 nach Segment' });
  await expect(spend.locator('li')).toHaveText([
    /^Strategisch\s*18,4\sMio\.\s€$/,
    /^Hebeln\s*9,1\sMio\.\s€$/,
    /^Absichern\s*6,2\sMio\.\s€$/,
    /^Entwickeln\s*4,3\sMio\.\s€$/,
  ]);
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/bz-01-segmente-1440.png`,
      fullPage: true,
    });
  }
});

test('Ein Feld der Matrix öffnet die Liste mit demselben Segment über das Portfolio', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openSegments(page);
  await page
    .getByRole('list', { name: 'Matrix der Segmente' })
    .getByRole('link', { name: /Strategisch · 8/ })
    .click();
  await expect(page).toHaveURL(/segment=2-2&portfolio=1/);
  // Dieselben acht wie im Feld, mit den importierten Lieferanten ohne Anbindung
  await expect(page.getByRole('button', { name: 'Alle · 8' })).toBeVisible();
});

test('Linse Segmente auf dem Telefon: Matrix 2 × 2 ohne seitliches Scrollen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openSegments(page);
  await expect(page.locator('#inhalt header')).toContainText('46 im Portfolio · 38 bewertet');
  const fields = page.getByRole('list', { name: 'Matrix der Segmente' }).locator('li');
  await expect(fields).toHaveCount(4);
  // Der Name bleibt lesbar; „strittig“ tragen Rand und Legende, das Wort hören Screenreader
  const kessler = fields.locator('[data-disputed="true"]');
  await expect(kessler.getByText('Kessler Präzision')).toBeVisible();
  expect(
    await kessler
      .getByText('Kessler Präzision')
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  // Zwei Felder nebeneinander wie auf dem Desktop
  const [first, second] = await Promise.all([
    fields.nth(0).boundingBox(),
    fields.nth(1).boundingBox(),
  ]);
  expect(first && second && Math.abs(first.y - second.y)).toBeLessThan(2);
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/bz-01-segmente-390.png`,
      fullPage: true,
    });
  }
});

// Zuletzt, weil es den Stand ändert: Kessler ist danach nicht mehr strittig
test('K2-e.3b: Klären öffnet die Segment-Mappe; „3 festlegen“ mit Begründung, danach ohne gelben Rand (T2-11)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openSegments(page);
  const summary = page.getByRole('region', { name: 'Das Wichtigste' });
  await summary
    .getByRole('link', { name: /Kessler Präzision: Spanne 3 Stufen bei Qualität/ })
    .click();
  await expect(page).toHaveURL(/\/mappe\/segment\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Kessler Präzision: Qualität festlegen',
  );
  const card = page.locator('[data-slot="next-card"]');
  await expect(card.getByRole('heading')).toHaveText('Qualität mit 3 festlegen');
  await expect(card).toContainText('Mit 3 bleibt Kessler Präzision in „Entwickeln“.');
  await expect(page.getByText('Ida Roth, Qualität · 2')).toBeVisible();
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/bz-01-segment-mappe-1440.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/bz-01-segment-mappe-390.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1440, height: 1100 });
  await card.getByRole('link', { name: '3 festlegen' }).click();
  const form = page.getByRole('region', { name: 'Festlegen' });
  await form.getByLabel('Begründung').fill('Wie empfohlen; die Reklamationen gehen wir im JBP an.');
  await form.getByRole('button', { name: 'Qualität 3 festlegen' }).click();
  await expect(page.getByText('Qualität 3 festgelegt: Entwickeln')).toBeVisible();
  // Matrix ohne gelben Rand (DM-01, Zusatzfall „Kessler entscheiden“)
  await page.goto('/beziehungen?linse=segmente');
  const matrix = page.getByRole('list', { name: 'Matrix der Segmente' });
  await expect(matrix.getByText('Kessler Präzision')).toBeVisible();
  await expect(matrix.locator('[data-disputed="true"]')).toHaveCount(0);
  // K2-e.4: Als Nächstes rückt zur eigenen Bewertung; Kessler zählt zu den vollständigen
  await expect(page.locator('[data-slot="next-card"]').getByRole('heading')).toHaveText(
    'Deine Bewertung von Baltic Logistics prüfen',
  );
  await expect(page.locator('#runde').getByText('3 weitere', { exact: true })).toBeVisible();
  await expect(page.locator('#runde').getByText('davon 1 vollständig')).toBeVisible();
});

test('K2-e.4b: Vorschlag „Strategisch“ für Alpen Kunststofftechnik aus der Liste in die Segment-Mappe, festlegen mit Begründung (E-K2-23, E-K2-24)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openList(page);
  // Die graue Zeile und rechts „Vorschläge von Reziproq“ (Vorlage Lieferanten)
  await expect(
    relationshipList(page).getByRole('link', { name: /Alpen Kunststofftechnik/ }),
  ).toContainText('Vorschlag: Strategisch');
  await expect(page.getByText('Vorschläge von Reziproq · 2')).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Pearl River Components bewerten lassen/ }),
  ).toContainText('3 für die Runde vorgeschlagen');
  await page.getByRole('link', { name: /Alpen Kunststofftechnik wird „Strategisch“/ }).click();
  await expect(page).toHaveURL(/\/mappe\/segment\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Alpen Kunststofftechnik: Segment „Strategisch“ prüfen',
  );
  const card = page.locator('[data-slot="next-card"]');
  await expect(card).toContainText('Qualität 5 statt 3: 11 von 12 Zusagen in 12 Monaten gehalten.');
  await expect(page.getByText('3 → 5 · aus Zusagen')).toBeVisible();
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/bz-01-segment-vorschlag-1440.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/bz-01-segment-vorschlag-390.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 1440, height: 1100 });
  const form = page.getByRole('region', { name: 'Festlegen' });
  await form
    .getByLabel('Begründung')
    .fill('Alpen hält seine Zusagen; wir planen die Baureihe gemeinsam.');
  await form.getByRole('button', { name: '„Strategisch“ festlegen' }).click();
  await expect(page.getByText('Festgelegt: Strategisch')).toBeVisible();
  // Die Linse zeigt Alpen im Feld „Strategisch“, ohne Vorschlag
  await page.goto('/beziehungen?linse=segmente');
  const matrix = page.getByRole('list', { name: 'Matrix der Segmente' });
  await expect(matrix.locator('li').nth(1)).toContainText('Strategisch · 9');
  await expect(
    page
      .getByRole('region', { name: 'Das Wichtigste' })
      .getByText(/von „Entwickeln“ nach „Strategisch“/),
  ).toHaveCount(0);
});

test('K2-e.5b: Die alte Segmentierung leitet in die Segment-Mappe; dort Bewertungen je Kriterium und Verlauf (E-K2-32)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openList(page);
  // Die Zeile von Kessler führt in die Akte; ihre Adresse trägt die ID der Beziehung
  const href = await relationshipList(page)
    .getByRole('link', { name: /Kessler Präzision/ })
    .getAttribute('href');
  const id = href?.split('/').at(-1);
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  await page.goto(`/lieferanten/${id}/strategie/segmentierung/konsolidieren`);
  await expect(page).toHaveURL(new RegExp(`/mappe/segment/${id}$`));
  await expect(page.getByText('Bewertungen je Kriterium · Skala 1 bis 5')).toBeVisible();
  await expect(page.getByText('Verlauf der Entscheidungen')).toBeVisible();
  await expect(page.getByText('Version 2 · Entwickeln')).toBeVisible();
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/bz-01-segment-mappe-verlauf-1440.png`,
      fullPage: true,
    });
  }
  await page.setViewportSize({ width: 390, height: 900 });
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/bz-01-segment-mappe-verlauf-390.png`,
      fullPage: true,
    });
  }
});
