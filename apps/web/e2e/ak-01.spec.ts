import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { lockHollmann } from './hollmann-lock.js';
import { relationshipList } from './relationships.js';

// AK-01 (K2-c.2): Akte Rheintal, Sicht Gemeinsam, gegen die echte API im Demo-Mandanten Hollmann
// (Mo 23.11.2026), als Jan-Luka über die Demo-Sitzung (E-K0-05). Die Zeile der Liste öffnet die Akte;
// der Umschalter setzt die Adresse (T2-04). Bei 1440 und 390 px ohne seitliches Scrollen; mit
// UX_SHOTS entstehen Bilder.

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

/** Aus der Liste in die Akte von Rheintal */
async function openAkte(page: Page) {
  await routeToRealApi(page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.goto('/beziehungen');
  await relationshipList(page)
    .getByRole('link', { name: /Rheintal Elektronik/ })
    .click();
  await expect(page).toHaveURL(/\/beziehungen\/[0-9a-f-]{36}$/);
  await expect(page.locator('#inhalt h1')).toHaveText('Rheintal Elektronik');
  await expect(page.getByRole('region', { name: 'Das Wichtigste' })).toBeVisible();
  // Als Nächstes zu Rheintal (am 23.11. „Ruf Nils Ott an“, E-K2-16)
  await expect(page.locator('[data-slot="next-card"]')).toBeVisible();
}

/** Zeilen je Sicht im Umschalter: die Vorlage A-Lieferant zeigt jede in einer Zeile */
const switchLines = (page: Page) =>
  page
    .getByRole('navigation', { name: 'Sicht auf die Beziehung' })
    .getByRole('link')
    .evaluateAll((links) =>
      links.map((link) => {
        const tops = new Set<number>();
        const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of range.getClientRects()) {
            if (rect.width > 0) tops.add(Math.round(rect.top));
          }
        }
        return tops.size;
      }),
    );

const sideOverflow = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((element) => element.getBoundingClientRect().right > window.innerWidth + 1)
      .map(
        (element) => `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 60)}`,
      )
      .slice(-5),
  );

test('Gemeinsam: Kopf, Spiegel 90 zu 78 %, sechs offene Zusagen, Scorecard und rechte Spalte', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openAkte(page);
  await expect(page.locator('[data-slot="akte-head"]')).toContainText(
    /Strategisch · Leiterplatten · 4,2\sMio\.\s€ Spend 2026 · Lead Sara Ost/,
  );
  await expect(page.getByRole('button', { name: 'Briefing JBP' })).toBeVisible();
  const summary = page.getByRole('region', { name: 'Das Wichtigste' });
  await expect(summary).toContainText(
    'Ihr haltet mehr Zusagen als Rheintal Elektronik. Überfällig ist „8D-Bericht Charge 4711“.',
  );
  await expect(
    summary.getByRole('img', {
      name: 'Gehaltene Zusagen 2026: ihr 90 %, Rheintal Elektronik 78 %',
    }),
  ).toBeVisible();
  const commitments = page.getByRole('region', { name: /Zusagen · 6 offen/ });
  // Sechs offene Zusagen; die Zeile der gehaltenen führt zur Liste (K2-c.7, E-K2-12)
  await expect(commitments.getByRole('link')).toHaveCount(7);
  await expect(
    commitments.getByRole('link', { name: /16 gehaltene Zusagen 2026/ }),
  ).toHaveAttribute('href', /\/umsetzung\/massnahmen\?status=kept&art=zusage$/);
  const card = page.getByRole('region', { name: /Scorecard 2026 · Kennzahlen Oktober/ });
  await expect(card.getByRole('link')).toHaveCount(4);
  await expect(card).toContainText('von beiden Seiten unterschrieben');
  await expect(page.getByRole('region', { name: 'Nächste Wochen' })).toContainText(
    'JBP mit Rheintal Elektronik',
  );
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/ak-01-gemeinsam-1440.png`,
      fullPage: true,
    });
  }
});

// K2-c.6a: Vor jeder Änderung (die Notiz in „Nur für dich“ ist eine neue Eingabe) ist das Briefing
// aus dem Seed aktuell; der Klick öffnet den Termin, ohne einen Lauf zu starten
test('K2-c.6a: „Briefing JBP“ öffnet das vorbereitete Briefing aus dem Seed ohne neuen Lauf', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openAkte(page);
  const starts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/starten')) {
      starts.push(request.url());
    }
  });
  await page
    .getByRole('navigation', { name: 'Aktionen von Reziproq' })
    .getByRole('button', { name: 'Briefing JBP' })
    .click();
  // TE-01 (K3-a.2): der Termin als Objekt, in der Phase Vorbereiten
  await expect(page).toHaveURL(/\/termine\/[0-9a-f-]{36}\?phase=vorbereiten$/);
  await expect(page.getByRole('heading', { level: 1 }).first()).toContainText(
    'JBP mit Rheintal Elektronik',
  );
  expect(starts).toEqual([]);
});

// K2-c.7 (E-K2-12, T2-15): Die bisherige Seite Aktivitäten leitet in den Verlauf. Die Akte springt
// dorthin und bleibt dort, auch wenn darüber noch Abschnitte laden.
test('K2-c.7: die alte Adresse Aktivitäten führt in den Verlauf der Akte', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAkte(page);
  const id = new URL(page.url()).pathname.split('/')[2] ?? '';
  await page.goto(`/lieferanten/${id}/aktivitaeten`);
  await expect(page).toHaveURL(new RegExp(`/beziehungen/${id}\\?sicht=privat#verlauf$`));
  const history = page.getByRole('region', { name: 'Verlauf · nur euer Team' });
  await expect(history).toBeVisible();
  await expect(page.locator('[data-slot="next-card"]')).toBeVisible();
  await expect.poll(async () => (await history.boundingBox())?.y ?? 9999).toBeLessThan(120);
});

test('T2-04: der Umschalter setzt die Adresse; ?sicht=privat und ?sicht=geteilt zeigen die anderen Sichten', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openAkte(page);
  const views = page.getByRole('navigation', { name: 'Sicht auf die Beziehung' });
  await views.getByRole('link', { name: /Nur für dich/ }).click();
  await expect(page).toHaveURL(/\?sicht=privat$/);
  await expect(page.getByRole('region', { name: 'Verlauf · nur euer Team' })).toBeVisible();
  await expect(page.locator('[data-slot="private-note"]')).toContainText(
    'Nur für dich und euer Team',
  );
  await views.getByRole('link', { name: /Von Rheintal Elektronik/ }).click();
  await expect(page).toHaveURL(/\?sicht=geteilt$/);
  await expect(page.getByRole('region', { name: /Von Rheintal Elektronik geteilt/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\?sicht=privat$/);
  await views.getByRole('link', { name: /Gemeinsam/ }).click();
  await expect(page).toHaveURL(/\/beziehungen\/[0-9a-f-]{36}$/);
});

test('Nur für dich (K2-c.3): Das Wichtigste, Segment, Verlauf mit neuer Notiz und Filter, Beziehungsnetz', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openAkte(page);
  await page
    .getByRole('navigation', { name: 'Sicht auf die Beziehung' })
    .getByRole('link', { name: /Nur für dich/ })
    .click();
  await expect(page).toHaveURL(/\?sicht=privat$/);
  // Vorlage K2-Akte-Privat: Sätze aus belegten Zahlen (G-6), privat gekennzeichnet
  const summary = page.getByRole('region', { name: 'Das Wichtigste' });
  await expect(summary).toContainText(
    'Rheintal Elektronik steht im Segment „Strategisch“, 25 Punkte über der Grenze. Mit Kim Kaiser und Nils Ott spricht bei euch noch niemand direkt.',
  );
  const segment = page.getByRole('region', { name: 'Segment und Bewertung' });
  await expect(
    segment.getByRole('link', { name: /Strategisch · 25 Punkte über der Grenze/ }),
  ).toBeVisible();
  await expect(segment).toContainText(
    // K2-e.1: Rheintal ist in der Runde 2027 mit vier Bewertungen entschieden (strategisch)
    'Bewertungsrunde 2027, 4 Bewertungen · festgelegt 20.11.2026',
  );
  const network = page.getByRole('region', { name: 'Beziehungsnetz' });
  await expect(network.getByRole('link')).toHaveCount(4);
  await expect(network.getByRole('link', { name: /Preise und Verträge/ })).toContainText(
    'Sara Ost ↔ Tom Weber · quartalsweise · Entscheidet: Kim Kaiser, nur über Tom Weber',
  );
  const history = page.getByRole('region', { name: 'Verlauf · nur euer Team' });
  // Angeheftetes oben, danach das Vergangene; der JBP am 04.12. steht nicht vorn
  await expect(history.locator('[data-slot="disclosure-row"] > button').first()).toContainText(
    'Angeheftet · Jonas Feld',
  );
  await expect(history.getByRole('link', { name: /JBP mit Rheintal Elektronik/ })).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/ak-01-privat-1440.png`,
      fullPage: true,
    });
  }
  // „Alles anzeigen“: der Rest nach Monaten, mit der eigenen Notiz „nur du“ und dem JBP im Dezember
  await history.getByRole('button', { name: /Alles anzeigen/ }).click();
  await expect(page.getByRole('button', { name: /Deine Notiz/ })).toContainText(
    '19.11. · nur du · Gespräch mit Tom Weber',
  );
  await expect(
    page
      .getByRole('region', { name: 'Dezember 2026' })
      .getByRole('link', { name: /JBP mit Rheintal Elektronik/ }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Mail von Tom Weber/ })).toBeVisible();
  // Neue Notiz „Nur ich“ steht danach im Verlauf
  await history.getByRole('button', { name: 'Neue Notiz' }).click();
  const form = history.getByRole('form', { name: 'Neue Notiz' });
  await form.getByRole('textbox', { name: 'Notiz' }).fill('Kim Kaiser vor dem JBP anrufen');
  await form.getByText('Nur ich', { exact: true }).click();
  await form.getByRole('button', { name: 'Notiz speichern' }).click();
  await expect(
    history.getByRole('button', { name: /Kim Kaiser vor dem JBP anrufen/ }),
  ).toContainText('nur du');
  // Filter Mails: nur noch Mails
  await history.getByRole('button', { name: 'Mails', exact: true }).click();
  await expect(history.getByRole('button', { name: /Angeheftet · Jonas Feld/ })).toHaveCount(0);
  await expect(history.getByRole('button', { name: /Mail von / }).first()).toBeVisible();
});

test('Von Rheintal (K2-c.4): Geteiltes von Rheintal, was Rheintal sieht und nie sieht, Rheintal in Reziproq', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openAkte(page);
  await page
    .getByRole('navigation', { name: 'Sicht auf die Beziehung' })
    .getByRole('link', { name: /Von Rheintal Elektronik/ })
    .click();
  await expect(page).toHaveURL(/\?sicht=geteilt$/);
  // Vorlage K2-Akte-Geteilt: nur was Rheintal aktiv geteilt hat (E-K0-31), Sätze aus Zahlen (G-6)
  await expect(page.getByRole('region', { name: 'Das Wichtigste' })).toContainText(
    'Rheintal Elektronik hat 2 Kennzahlwerte, 1 Thema fürs JBP, 1 Kommentar und 1 Unterschrift mit euch geteilt, zuletzt am 18.11.',
  );
  // K2-f.1: das Thema „Prognosen früher teilen“ von Kim Kaiser aus dem Feedback (Vorlage K2-Akte-Geteilt)
  const shared = page.getByRole('region', { name: /Von Rheintal Elektronik geteilt · 5/ });
  await expect(shared.locator('b')).toHaveText([
    'Kommentar zu „JBP mit Rheintal Elektronik“',
    'Thema fürs JBP: Prognosen früher teilen',
    /Oktober/,
    /Oktober/,
    'Scorecard 2026 unterschrieben',
  ]);
  await expect(shared.getByRole('link', { name: /Kommentar zu/ })).toContainText(
    'Nils Ott · 18.11. · „@Jan-Luka',
  );
  await expect(shared.getByRole('link', { name: /Liefertreue Oktober: 94/ })).toContainText(
    'Tom Weber · 04.11.',
  );
  await expect(
    page.getByRole('region', { name: 'Was Rheintal Elektronik nie sieht' }),
  ).toContainText('Beziehungsnetz');
  await expect(
    page.getByRole('region', { name: 'Was Rheintal Elektronik von euch sieht' }),
  ).toContainText('Alles unter Gemeinsam');
  // K2-c.5: Spielregeln „Strategisch“ sind mit Rheintal geteilt
  await expect(
    page.getByRole('region', { name: 'Pflichten von Rheintal Elektronik' }),
  ).toContainText('Kapazität jedes Quartal melden');
  const people = page.getByRole('region', { name: 'Rheintal Elektronik in Reziproq' });
  await expect(people).toContainText('Kim KaiserSponsor bei Rheintal Elektronikaktiv');
  // K2-f.4 (E-K2-50, Vorlage K2-Akte-Geteilt): Lea Brandt eingeladen, Entwurf für Nils Ott
  await expect(people).toContainText(
    'Lea BrandtEinladung läuft am 24.11. ab · Reziproq erinnert heuteeingeladen',
  );
  await expect(people).toContainText('nicht eingeladen · Einladung für Nils Ott als Entwurf');
  await page.waitForLoadState('networkidle');
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/ak-01-geteilt-1440.png`,
      fullPage: true,
    });
  }
});

test('Blätter (K2-c.5): Spielregeln aus Gemeinsam, Kennzahl aus der Scorecard, Profil über „···“', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openAkte(page);
  const akteUrl = /\/beziehungen\/[0-9a-f-]{36}$/;
  // Spielregeln „Strategisch“, am 15.10. mit Rheintal geteilt
  await page
    .getByRole('region', { name: 'Plan und Spielregeln' })
    .getByRole('link', { name: /Spielregeln „Strategisch“/ })
    .click();
  await expect(page).toHaveURL(/\/spielregeln$/);
  const rules = page.getByRole('dialog', { name: 'Spielregeln' });
  await expect(rules).toContainText('„Strategisch“ · Version 1 · geteilt am 15.10.2026');
  await expect(
    rules.getByRole('region', { name: 'Pflichten von Rheintal Elektronik' }),
  ).toContainText('Kapazität jedes Quartal meldenquartalsweise');
  await expect(rules.getByRole('region', { name: 'Formate' })).toContainText(
    'Preise und Verträgequartalsweise · Management',
  );
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ak-01-spielregeln-1440.png` });
  }
  await rules.getByRole('button', { name: 'Schließen' }).click();
  await expect(page).toHaveURL(akteUrl);
  // Kennzahl-Verlauf aus der Zeile der Scorecard (E-K4-4); Esc schließt
  await page
    .getByRole('region', { name: /Scorecard 2026/ })
    .getByRole('link', { name: /Liefertreue/ })
    .click();
  const kpi = page.getByRole('dialog', { name: 'Liefertreue' });
  await expect(kpi).toContainText('zuletzt 94 % im Oktober');
  await expect(kpi.getByRole('region', { name: 'Werte' })).toContainText('Oktober 2026');
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ak-01-kennzahl-1440.png` });
  }
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(akteUrl);
  // Profil über „···“: Rang nach Spend aus der Liste, Kontakte aus dem Import
  await page.getByRole('link', { name: 'Profil, Team und Mandat' }).click();
  const profile = page.getByRole('dialog', { name: 'Profil' });
  await expect(profile).toContainText('euer zweitgrößter Lieferant');
  await expect(
    profile.getByRole('region', { name: 'Kontakte bei Rheintal Elektronik · 5' }),
  ).toBeVisible();
  await expect(profile.getByRole('region', { name: 'Team in Reziproq' })).toContainText(
    'Kim KaiserSponsor bei Rheintal Elektronikaktiv',
  );
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ak-01-profil-1440.png` });
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(profile).toBeVisible();
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ak-01-profil-390.png` });
  }
});

test('Aktionen (K2-c.6): „Wert finden“ startet den Wertfinder, „Briefing JBP“ öffnet den Termin', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openAkte(page);
  const actions = page.getByRole('navigation', { name: 'Aktionen von Reziproq' });
  // Der Wertfinder läuft mit den Rechten von Jan-Luka (KN-41) und sagt, was er fand
  await actions.getByRole('button', { name: 'Wert finden' }).click();
  const status = page
    .getByRole('status')
    .filter({ hasText: 'Reziproq hat für Rheintal Elektronik' });
  await expect(status).toBeVisible();
  await expect(status.getByRole('link', { name: 'Wertpotenziale ansehen' })).toHaveAttribute(
    'href',
    /\/wirkung\/wertpotenziale$/,
  );
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ak-01-wert-finden-1440.png` });
  }
  // Das Briefing zum JBP am 04.12. öffnet die Termin-Seite
  await actions.getByRole('button', { name: 'Briefing JBP' }).click();
  // TE-01 (K3-a.2): der Termin als Objekt, in der Phase Vorbereiten
  await expect(page).toHaveURL(/\/termine\/[0-9a-f-]{36}\?phase=vorbereiten$/);
  await expect(page.getByRole('heading', { level: 1 }).first()).toContainText(
    'JBP mit Rheintal Elektronik',
  );
});

test('K2-d.6b: „Schreiben“ öffnet das Blatt mit einem Entwurf von Reziproq zu den offenen Zusagen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openAkte(page);
  await page
    .getByRole('navigation', { name: 'Aktionen von Reziproq' })
    .getByRole('link', { name: 'Schreiben' })
    .click();
  await expect(page).toHaveURL(/\/schreiben$/);
  const sheet = page.getByRole('dialog', { name: 'Mail an Rheintal Elektronik' });
  // Zusagen nachhalten: der überfällige 8D-Bericht aus dem Seed mit Person und Frist
  await expect(sheet.getByLabel('Text')).toHaveValue(
    /- 8D-Bericht Charge 4711 bis Do 05\.11\. \(Nils Ott\), überfällig/,
  );
  await expect(sheet.getByText('Entwurf von Reziproq', { exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Freigeben und senden' })).toBeEnabled();
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ak-01-schreiben-1440.png` });
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(sheet).toBeVisible();
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ak-01-schreiben-390.png` });
  }
});

test('K2-d.7b: Als Nächstes „Ruf Nils Ott an“, Blatt Gesprächspunkte, „Doch eine Mail“ an Nils Ott', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openAkte(page);
  // Vorlage L-Ueberblick: Gespräch statt Mail, mit Grund und zwei Knöpfen (E-K2-16)
  const card = page.locator('[data-slot="next-card"]');
  await expect(card).toContainText('Als Nächstes · Gespräch statt Mail');
  await expect(card.getByRole('heading')).toHaveText('Ruf Nils Ott an: 8D-Bericht Charge 4711');
  await expect(card).toContainText(
    'Seit 05.11. überfällig, 2 Erinnerungen ohne neuen Termin. Mit Nils Ott (Qualität) habt ihr noch nie direkt gesprochen. Drei Gesprächspunkte liegen bereit.',
  );
  await expect(card.getByRole('link', { name: 'Doch eine Mail' })).toBeVisible();
  await card.getByRole('link', { name: 'Gesprächspunkte' }).click();
  await expect(page).toHaveURL(/\/gespraech\/[0-9a-f-]{36}$/);
  const sheet = page.getByRole('dialog', { name: 'Ruf Nils Ott an' });
  await expect(sheet.getByRole('listitem')).toHaveCount(3);
  await expect(sheet.getByRole('listitem').first()).toHaveText(
    'Stand klären: „8D-Bericht Charge 4711“ war am 05.11. fällig. Reziproq hat am 09.11. und 16.11. erinnert, ohne neuen Termin.',
  );
  await expect(sheet.getByText('Qualität · nils-ott@rheintal.example')).toBeVisible();
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ak-01-gespraech-1440.png` });
  }
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(sheet).toBeVisible();
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ak-01-gespraech-390.png` });
  }
  // „Doch eine Mail“: Schreiben mit Nils Ott als Empfänger und dem Entwurf zu den Zusagen
  await sheet.getByRole('link', { name: 'Doch eine Mail' }).click();
  await expect(page).toHaveURL(/\/schreiben\?an=nils-ott%40rheintal\.example$/);
  const write = page.getByRole('dialog', { name: 'Mail an Rheintal Elektronik' });
  await expect(write.getByLabel('An')).toHaveValue('nils-ott@rheintal.example');
  await expect(write.getByLabel('Text')).toHaveValue(/^Guten Tag Nils Ott,/);
});

test('T2-I30: Auf dem Telefon: kurze graue Zeile, Sichten mit kurzem Namen, kein seitliches Scrollen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openAkte(page);
  await expect(page.locator('[data-slot="akte-head"] p')).toContainText(
    /Strategisch · 4,2\sMio\.\s€/,
  );
  const views = page.getByRole('navigation', { name: 'Sicht auf die Beziehung' });
  // Sichtbar ist der kurze Name; der lange steht ab 761 px
  await expect(views.getByRole('link')).toHaveText(
    ['Gemeinsam', 'Für dich', 'Rheintal Elektronik'],
    {
      useInnerText: true,
    },
  );
  // Ohne Symbole (erst ab 761 px) passt jede Sicht in eine Zeile, wie in der Vorlage A-Lieferant
  expect(await switchLines(page)).toEqual([1, 1, 1]);
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/ak-01-gemeinsam-390.png`,
      fullPage: true,
    });
  }
  await views.getByRole('link', { name: 'Für dich' }).click();
  await expect(page).toHaveURL(/\?sicht=privat$/);
  await expect(page.locator('[data-slot="private-note"]')).toBeVisible();
  expect(await switchLines(page)).toEqual([1, 1, 1]);
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/ak-01-privat-390.png`, fullPage: true });
  }
  await views.getByRole('link', { name: 'Rheintal Elektronik' }).click();
  await expect(page).toHaveURL(/\?sicht=geteilt$/);
  await expect(page.getByRole('region', { name: /Von Rheintal Elektronik geteilt/ })).toBeVisible();
  expect(await switchLines(page)).toEqual([1, 1, 1]);
  expect(await sideOverflow(page)).toEqual([]);
  if (process.env.UX_SHOTS) {
    await page.screenshot({
      path: `${process.env.UX_SHOTS}/ak-01-geteilt-390.png`,
      fullPage: true,
    });
  }
});

// AK-01 (K2-f.1, Vorlage K2-Feedback, E-K2-36): Feedback als Objekt mit dem Seed Hollmann. Aus der
// Akte und von der alten Adresse; Puls Herbst läuft (Jan-Lukas Antwort fehlt), das Jahres-Feedback
// ist aufgedeckt, daraus Zusage und Thema im JBP, Freitext nur zusammengefasst.
test('Feedback (K2-f.1): Objekt nach Vorlage K2-Feedback, aus der Akte und von der alten Adresse', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await openAkte(page);
  const id = new URL(page.url()).pathname.split('/').at(-1) as string;
  const feedbackPage = `/beziehungen/${id}/feedback`;
  // Aus der Akte: die laufende Welle öffnet das Objekt
  await page.getByRole('link', { name: /^Puls · läuft bis Sa 28\.11\./ }).click();
  await expect(page).toHaveURL(new RegExp(`${feedbackPage}$`));
  await expect(page.locator('#inhalt h1')).toHaveText('Feedback mit Rheintal Elektronik');
  await expect(
    page.getByText('Jahres-Feedback 2026 aufgedeckt · Puls Herbst 2026 läuft bis Sa 28.11.'),
  ).toBeVisible();
  const next = page.locator('[data-slot="next-card"]');
  await expect(next).toContainText('Deine Antwort fehlt noch');
  await expect(next).toContainText('Bei euch fehlt nur noch deine.');
  await expect(next.getByRole('link', { name: 'Jetzt antworten' })).toHaveAttribute(
    'href',
    /^\/feedback\/[0-9a-f-]{36}$/,
  );
  // Zusammengefasst von Reziproq: Transparenz 3,2 zu 4,1, Spiegel je Frage
  const summary = page.locator('[data-slot="so-what"]');
  await expect(summary).toContainText(
    'Rheintal Elektronik sieht die Transparenz deutlich schlechter als ihr: 3,2 zu 4,1.',
  );
  await expect(summary).toContainText('9 und 8 Antworten');
  await expect(
    page.getByRole('img', {
      name: 'Prognosen werden früh geteilt.: ihr 3,9, Rheintal Elektronik 2,6',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', {
      name: 'Änderungen werden rechtzeitig angekündigt.: ihr 4,2, Rheintal Elektronik 3,4',
    }),
  ).toBeVisible();
  // Daraus geworden: Zusage von Ida Roth und Thema von Rheintal
  const outcomes = page.getByRole('region', { name: 'Daraus geworden' });
  await expect(outcomes.getByRole('link').first()).toContainText(
    'Zusage: Prognose monatlich teilen',
  );
  await expect(outcomes).toContainText('eure Seite · Ida Roth · bis Di 15.12.');
  await expect(outcomes).toContainText('Thema im JBP: Prognosen früher teilen');
  await expect(outcomes).toContainText('von Rheintal Elektronik eingebracht');
  // Freitext nur zusammengefasst (T2-13)
  const free = page.getByRole('region', { name: 'Was Rheintal Elektronik im Freitext schreibt' });
  await expect(free.getByText('Hakt', { exact: true })).toHaveCount(2);
  await expect(free.getByText('Gut', { exact: true })).toHaveCount(2);
  await expect(page.getByText('6 von 8 Antworten mit Text')).toBeVisible();
  await expect(
    page.getByText('Die Prognosen erreichen uns meist nur vier Wochen vorher'),
  ).toHaveCount(0);
  // Rechts: Rücklauf mit Schwelle, frühere Wellen, Eingeladene privat
  await expect(
    page.getByRole('img', { name: 'Rücklauf: ihr 4 von 5, Rheintal Elektronik 1 von 5' }),
  ).toBeVisible();
  await expect(page.getByText('Schwelle: 3 Antworten je Seite.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Frühere Wellen' })).toContainText(
    'aufgedeckt · 5 und 4 Antworten',
  );
  await expect(page.locator('[data-slot="private-note"]').first()).toContainText(
    'Sara Ost, Tom Berg, Kim Kaiser, Nils Ott und 6 weitere.',
  );
  await page.waitForLoadState('networkidle');
  expect(await sideOverflow(page)).toEqual([]);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    await page.waitForTimeout(300);
    expect(await sideOverflow(page)).toEqual([]);
    const path = testInfo.outputPath(`ak-01-feedback-${width}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(`ak-01-feedback-${width}`, { path, contentType: 'image/png' });
    if (process.env.UX_SHOTS) {
      await page.screenshot({
        path: `${process.env.UX_SHOTS}/ak-01-feedback-${width}.png`,
        fullPage: true,
      });
    }
  }
  // Ein Thema öffnet seinen Spiegel; die alte Adresse der Welle leitet hierher (E-K2-38)
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page
    .getByRole('region', { name: 'Alle Themen der Welle' })
    .getByRole('link', { name: /Vertrauen/ })
    .click();
  await expect(page).toHaveURL(/thema=trust/);
  await expect(
    page.getByRole('img', { name: /^Wir können uns aufeinander verlassen\./ }),
  ).toBeVisible();
  await page.goto(`/lieferanten/${id}/beziehung/feedback`);
  await expect(page).toHaveURL(new RegExp(`${feedbackPage}$`));
  await expect(page.locator('#inhalt h1')).toHaveText('Feedback mit Rheintal Elektronik');
});

// AK-01 (K2-f.2, E-K2-39 bis E-K2-41, T2-I28): Moravia Plast hat keine Welle. „Welle vorbereiten“
// legt den Entwurf an und öffnet ihn in Kurz prüfen; Übernehmen legt ihn bereit, „Freigeben“ auf der
// Feedback-Seite (Token im Hintergrund) startet die Welle. Läuft zuletzt: es ändert Kurz prüfen.
test('Welle vorbereiten (K2-f.2): Kurz prüfen mit Mail-Vorschau, Übernehmen, Freigeben', async ({
  page,
}, testInfo) => {
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { sql } = await import('../../../packages/db/src/index.js');
  const [moravia] = (
    await testApp.adminDb.execute<{ id: string }>(sql`
      select r.id from relationship r join organization o on o.id = r.supplier_org_id
      where o.name = 'Moravia Plast'`)
  ).rows;
  if (!moravia) throw new Error('Moravia Plast fehlt im Seed');
  await page.setViewportSize({ width: 1440, height: 1100 });
  await routeToRealApi(page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto(`/beziehungen/${moravia.id}/feedback`);
  await expect(page.locator('#inhalt h1')).toHaveText('Feedback mit Moravia Plast');
  await page.getByRole('button', { name: 'Welle vorbereiten' }).click();
  await expect(page).toHaveURL(/\/kurz-pruefen\?entwurf=[0-9a-f-]{36}$/);
  await expect(
    page.getByRole('heading', { name: /^Puls Herbst 2026 vorbereitet: Frist 07\.12\./ }),
  ).toBeVisible();
  const preview = page.locator('[data-slot="wave-preview"]');
  await expect(preview).toContainText('3 Fragen');
  await expect(preview).toContainText('Jan-Luka von Blittersdorff');
  await expect(preview).toContainText('So geht die Einladung hinaus');
  await expect(preview).toContainText('Deine Einschätzung zur Zusammenarbeit');
  await expect(
    page.getByText('Die Welle liegt bereit. Die Einladungen gehen erst hinaus'),
  ).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    await page.waitForTimeout(300);
    expect(await sideOverflow(page)).toEqual([]);
    const path = testInfo.outputPath(`k2f2-kurz-pruefen-${width}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(`k2f2-kurz-pruefen-${width}`, { path, contentType: 'image/png' });
    if (process.env.UX_SHOTS) {
      await page.screenshot({
        path: `${process.env.UX_SHOTS}/k2f2-kurz-pruefen-${width}.png`,
        fullPage: true,
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.getByRole('button', { name: 'Übernehmen' }).first().click();
  await expect(page.getByRole('heading', { name: /^Puls Herbst 2026 vorbereitet/ })).toHaveCount(0);
  // Bereit: Als Nächstes „Puls Herbst 2026 freigeben“ auf der Feedback-Seite
  await page.goto(`/beziehungen/${moravia.id}/feedback`);
  const next = page.locator('[data-slot="next-card"]');
  await expect(next).toContainText('Puls Herbst 2026 freigeben');
  await expect(page.locator('[data-slot="wave-preview"]')).toContainText('Mo 07.12.');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    await page.waitForTimeout(300);
    expect(await sideOverflow(page)).toEqual([]);
    const path = testInfo.outputPath(`k2f2-freigeben-${width}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(`k2f2-freigeben-${width}`, { path, contentType: 'image/png' });
    if (process.env.UX_SHOTS) {
      await page.screenshot({
        path: `${process.env.UX_SHOTS}/k2f2-freigeben-${width}.png`,
        fullPage: true,
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1100 });
  await next.getByRole('button', { name: 'Freigeben' }).click();
  await expect(page.getByText('Freigegeben: Die Einladungen sind unterwegs.')).toBeVisible();
  await expect(page.getByText(/Puls Herbst 2026 läuft bis Mo 07\.12\./)).toBeVisible();
  const [wave] = (
    await testApp.adminDb.execute<{ prepared_by: string }>(sql`
      select prepared_by from survey_wave where relationship_id = ${moravia.id}`)
  ).rows;
  expect(wave?.prepared_by).toBe('reziproq');
});

// AK-01 (K2-f.3, E-K2-43 bis E-K2-46, T2-I27): Rheintal sieht Fassung 1. Fassung 2 mit einem neuen
// Recht ist freigegeben (wie nach Übernehmen in Kurz prüfen). Das Blatt nennt „Mit Rheintal
// Elektronik teilen“ als Nächstes und „So sieht Rheintal Elektronik es“; Teilen holt den Token.
test('Spielregeln teilen (K2-f.3): Blatt mit Als Nächstes, So sieht Rheintal es, Teilen mit Token', async ({
  page,
}, testInfo) => {
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { sql, hollmannPeople } = await import('../../../packages/db/src/index.js');
  const [rheintal] = (
    await testApp.adminDb.execute<{ id: string }>(sql`
      select r.id from relationship r join organization o on o.id = r.supplier_org_id
      where o.name = 'Rheintal Elektronik' and r.buyer_org_id = (
        select organization_id from app_user where id = ${hollmannPeople.janLuka.id})`)
  ).rows;
  if (!rheintal) throw new Error('Rheintal fehlt im Seed');
  await testApp.adminDb.execute(sql`
    with v1 as (select * from rule_set where relationship_id = ${rheintal.id} and version = 1),
    v2 as (
      insert into rule_set (relationship_id, owner_org_id, visibility, version, status,
        target_impact_level, target_quality_level, type_name, created_by, approved_by,
        approved_by_name, approved_at)
      select relationship_id, owner_org_id, 'internal', 2, 'approved', target_impact_level,
        target_quality_level, type_name, ${hollmannPeople.janLuka.id}, ${hollmannPeople.janLuka.id},
        ${hollmannPeople.janLuka.name}, app_now() from v1
      returning id, relationship_id, owner_org_id
    ), copied as (
      insert into rule_set_item (rule_set_id, relationship_id, owner_org_id, visibility, kind,
        "group", title, description, cadence, level, origin, catalog_item_id, position)
      select (select id from v2), i.relationship_id, i.owner_org_id, 'internal', i.kind, i."group",
        i.title, i.description, i.cadence, i.level, i.origin, i.catalog_item_id, i.position
      from rule_set_item i join v1 on v1.id = i.rule_set_id
    )
    insert into rule_set_item (rule_set_id, relationship_id, owner_org_id, visibility, kind,
      "group", title, description, cadence, level, origin, position)
    select id, relationship_id, owner_org_id, 'internal', 'right', 'growth',
      '{"de":"Vorrang bei neuen Baureihen","en":"Priority for new series"}'::jsonb,
      '{"de":"Rheintal wird zuerst angefragt.","en":"Rheintal is asked first."}'::jsonb,
      null, null, 'custom', 99
    from v2`);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await routeToRealApi(page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  // Die alte Übersicht leitet ins Blatt (E-K2-45)
  await page.goto(`/lieferanten/${rheintal.id}/beziehung/spielregeln`);
  await expect(page).toHaveURL(new RegExp(`/beziehungen/${rheintal.id}/spielregeln$`));
  const sheet = page.getByRole('dialog', { name: 'Spielregeln' });
  await expect(sheet.locator('[data-slot="next-card"]')).toContainText(
    'Spielregeln mit Rheintal Elektronik teilen',
  );
  const preview = sheet.getByRole('region', { name: 'So sieht Rheintal Elektronik es' });
  await expect(preview).toContainText('Recht „Vorrang bei neuen Baureihen“');
  await expect(preview).toContainText('neu');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    await page.waitForTimeout(300);
    expect(await sideOverflow(page)).toEqual([]);
    const path = testInfo.outputPath(`k2f3-spielregeln-${width}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(`k2f3-spielregeln-${width}`, { path, contentType: 'image/png' });
    if (process.env.UX_SHOTS) {
      await page.screenshot({
        path: `${process.env.UX_SHOTS}/k2f3-spielregeln-${width}.png`,
        fullPage: true,
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1100 });
  await sheet.getByRole('button', { name: 'Mit Rheintal Elektronik teilen' }).click();
  await expect(
    sheet.getByText('Geteilt: Rheintal Elektronik sieht jetzt Version 2.'),
  ).toBeVisible();
  const [shared] = (
    await testApp.adminDb.execute<{ version: number }>(sql`
      select rule_set_version as version from relationship_target
      where relationship_id = ${rheintal.id}`)
  ).rows;
  expect(shared?.version).toBe(2);
});

test('Einladung (K2-f.4): Entwurf in Kurz prüfen, Senden im Profil-Blatt, Seite L5-Einladung', async ({
  page,
}, testInfo) => {
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { sql, hollmannPeople, demoInvitationTokens, supplierPeople } = await import(
    '../../../packages/db/src/index.js'
  );
  const [rheintal] = (
    await testApp.adminDb.execute<{ id: string }>(sql`
      select r.id from relationship r join organization o on o.id = r.supplier_org_id
      where o.name = 'Rheintal Elektronik' and r.buyer_org_id = (
        select organization_id from app_user where id = ${hollmannPeople.janLuka.id})`)
  ).rows;
  if (!rheintal) throw new Error('Rheintal fehlt im Seed');
  /** Bilder auf 1440 und 390 Pixeln; im Blatt (eigener Bildlauf) der Ausschnitt ab `scrollTo` */
  const shoot = async (name: string, scrollTo?: ReturnType<Page['locator']>) => {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1100 });
      await page.waitForTimeout(300);
      expect(await sideOverflow(page)).toEqual([]);
      if (scrollTo) await scrollTo.evaluate((element) => element.scrollIntoView());
      const fullPage = !scrollTo;
      const path = testInfo.outputPath(`${name}-${width}.png`);
      await page.screenshot({ path, fullPage });
      await testInfo.attach(`${name}-${width}`, { path, contentType: 'image/png' });
      if (process.env.UX_SHOTS) {
        await page.screenshot({ path: `${process.env.UX_SHOTS}/${name}-${width}.png`, fullPage });
      }
    }
    await page.setViewportSize({ width: 1440, height: 1100 });
  };
  await page.setViewportSize({ width: 1440, height: 1100 });
  await routeToRealApi(page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  // Profil-Blatt: Team je Person nach Vorlage K2-Profil, Nils Ott als Entwurf
  await page.goto(`/beziehungen/${rheintal.id}/profil#team`);
  const profile = page.getByRole('dialog', { name: 'Profil' });
  const team = profile.getByRole('region', { name: 'Team in Reziproq' });
  await expect(team).toContainText(
    'Lea BrandtEinladung läuft am 24.11. ab · Reziproq erinnert heuteeingeladen',
  );
  const nils = team.getByRole('link', { name: /Nils Ott einladen/ });
  await expect(nils).toContainText('sieht danach Gemeinsam, nie Nur für dich');
  await expect(team.getByRole('button', { name: 'Tom Weber einladen' })).toBeVisible();
  await shoot('k2f4-profil-entwurf', profile.locator('#team'));
  // Der Entwurf in Kurz prüfen: Anlass, Rolle, Ablauf, Mail
  await nils.click();
  await expect(page).toHaveURL(/\/kurz-pruefen\?entwurf=/);
  await expect(
    page.getByRole('heading', { level: 2, name: /Nils Ott in Reziproq einladen/ }),
  ).toBeVisible();
  const details = page.locator('[data-slot="invitation-preview"]');
  await expect(details).toContainText('Mitglied · Qualität · beim Annehmen änderbar');
  await expect(details).toContainText('‹persönlicher Link›');
  await shoot('k2f4-kurz-pruefen');
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  // Heute nennt das Senden, das Profil-Blatt hat es als Nächstes
  await page.goto('/heute?ansicht=alles');
  await expect(page.getByText('Einladung an Nils Ott senden').first()).toBeVisible();
  await page.goto(`/beziehungen/${rheintal.id}/profil#team`);
  await expect(profile.locator('[data-slot="next-card"]')).toContainText(
    'Einladung an Nils Ott senden',
  );
  await shoot('k2f4-profil-senden', profile.locator('#team'));
  await profile.getByRole('button', { name: 'Senden' }).click();
  await expect(profile.getByText('Gesendet: Nils Ott ist eingeladen.')).toBeVisible();
  await expect(team).toContainText('Nils OttEinladung läuft am 30.11. abeingeladen');
  const [sent] = (
    await testApp.adminDb.execute<{ team_role_suggested: string }>(sql`
      select team_role_suggested from invitation
      where relationship_id = ${rheintal.id} and email = ${supplierPeople.nilsOtt.email}`)
  ).rows;
  expect(sent?.team_role_suggested).toBe('member');
  // Die alte Adresse „Person einladen“ führt ins Profil-Blatt (E-K2-47)
  await page.goto(`/lieferanten/${rheintal.id}/beziehung/team/einladen`);
  await expect(page).toHaveURL(new RegExp(`/beziehungen/${rheintal.id}/profil#team$`));
  // Seite L5-Einladung ohne Anmeldung, mit dem Link von Lea Brandt aus dem Seed
  await page.goto(`/einladung/${demoInvitationTokens.leaBrandt}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Eure gemeinsame Akte mit Hollmann Antriebe' }),
  ).toBeVisible();
  await expect(page.getByText('Schritt 1 von 2')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Mitglied' })).toBeChecked();
  await expect(
    page.getByText(`von ${hollmannPeople.janLuka.name} vorgeschlagen, du kannst sie ändern`),
  ).toBeVisible();
  await expect(
    page.getByText('Der Link gilt bis 24.11. · Danach öffnet sich die Akte direkt.'),
  ).toBeVisible();
  await shoot('k2f4-einladung');
  // Zurücksetzen für die folgenden Tests
  await testApp.adminDb.execute(sql`
    delete from invitation where relationship_id = ${rheintal.id}
      and email = ${supplierPeople.nilsOtt.email}`);
});

test('Mandat (K2-g.2): Heute führt zur Seite nach Vorlage K2-Mandat, Bestätigen mit Token', async ({
  page,
}, testInfo) => {
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { sql, hollmannPeople } = await import('../../../packages/db/src/index.js');
  const [rheintal] = (
    await testApp.adminDb.execute<{ id: string }>(sql`
      select r.id from relationship r join organization o on o.id = r.supplier_org_id
      where o.name = 'Rheintal Elektronik' and r.buyer_org_id = (
        select organization_id from app_user where id = ${hollmannPeople.janLuka.id})`)
  ).rows;
  if (!rheintal) throw new Error('Rheintal fehlt im Seed');
  await page.setViewportSize({ width: 1440, height: 1100 });
  await routeToRealApi(page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  // Heute, Alles: „Mandat für Rheintal Elektronik bestätigen“ (E-K2-51)
  await page.goto('/heute?ansicht=alles');
  await page
    .getByRole('link', { name: /Mandat für Rheintal Elektronik bestätigen/ })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/beziehungen/${rheintal.id}/mandat$`));
  await expect(
    page.getByRole('heading', { level: 1, name: 'Mandat für Rheintal Elektronik' }),
  ).toBeVisible();
  const limits = page.locator('[data-slot="private-note"]');
  await expect(limits).toContainText('Rheintal Elektronik sieht es nie');
  await expect(limits).toContainText('Zielkorridor −1,5 bis −3 %');
  await expect(limits).toContainText('Nie ohne Sara Ost');
  await expect(page.getByRole('region', { name: 'Woher das Mandat kommt' })).toContainText(
    'Lieferantenplan 2027 · Version 2',
  );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    await page.waitForTimeout(300);
    expect(await sideOverflow(page)).toEqual([]);
    const path = testInfo.outputPath(`k2g2-mandat-${width}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(`k2g2-mandat-${width}`, { path, contentType: 'image/png' });
    if (process.env.UX_SHOTS) {
      await page.screenshot({
        path: `${process.env.UX_SHOTS}/k2g2-mandat-${width}.png`,
        fullPage: true,
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.locator('[data-slot="next-card"]').getByRole('button', { name: 'Bestätigen' }).click();
  await expect(page.getByText('Bestätigt: Das Mandat gilt jetzt.')).toBeVisible();
  const [mandate] = (
    await testApp.adminDb.execute<{ status: string }>(sql`
      select status from mandate where relationship_id = ${rheintal.id} and version = 1`)
  ).rows;
  expect(mandate?.status).toBe('confirmed');
  // Das Profil-Blatt nennt das geltende Mandat
  await page.goto(`/beziehungen/${rheintal.id}/profil`);
  await expect(
    page
      .getByRole('dialog', { name: 'Profil' })
      .getByRole('link', { name: /Mandat für Rheintal Elektronik/ }),
  ).toContainText('gilt');
});
