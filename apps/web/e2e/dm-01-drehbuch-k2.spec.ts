import { type BrowserContext, expect, type Page, type TestInfo, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { lockHollmann } from './hollmann-lock.js';
import { relationshipList } from './relationships.js';

// DM-01, Drehbuch K2 „Mail rein, Zusage raus“ (K2-d.7d) als E2E-Test gegen die echte API im
// Demo-Mandanten Hollmann (Mo 23.11.). Jan-Luka über die Demo-Sitzung, die Regie über ⌥D. Kim Kaiser
// bestätigt im zweiten Fenster auf dem echten Weg: Code aus der Mail, Passkey im virtuellen
// Authenticator von Chrome (E-K2-18). Schritt 8 ist optional und folgt (siehe test.fixme).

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

let testApp: BrowserTestApp | undefined;
let unlock: (() => Promise<void>) | undefined;
let apiEnv: ApiEnv | undefined;
let envBefore: ApiEnv | undefined;

test.beforeAll(async () => {
  // Vier Dateien mit Hollmann warten nacheinander auf dieselbe Sperre (hollmann-lock.ts)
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
  // Demo-Sitzungen nur mit Schalter; der Passkey gehört zur Adresse der App im Test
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

/** Jede Anfrage an die echte API, auch aus dem zweiten Fenster (deshalb am Kontext) */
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
      // Eine Anfrage, die noch unterwegs ist, wenn der Test endet (etwa die Karte der Akte)
      await route.abort().catch(() => undefined);
    }
  });
}

/**
 * Der Code steht nur in der Mail an Kim Kaiser (Ausgangspost, Titel der Vorlage confirm_code). Die
 * jüngste nach der ID, nicht nach der Demo-Uhr: Sie steht in jedem Durchlauf wieder auf 07:30.
 */
async function codeForKim(): Promise<string> {
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { hollmann, sql } = await import('../../../packages/db/src/index.js');
  const [row] = (
    await testApp.adminDb.execute<{ code: string }>(sql`
      select email_title as code from outbox_event
      where org_id = ${hollmann.org.id} and email_template = 'confirm_code'
        and email_recipient like 'kim%'
      order by id desc limit 1`)
  ).rows;
  return row?.code ?? '';
}

// Mit UX_SHOTS entstehen Bilder der Stände im ersten Durchlauf
let shots = false;
const shot = async (page: Page, name: string) => {
  if (shots && process.env.UX_SHOTS) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/drehbuch-k2-${name}.png` });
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

async function openRheintal(page: Page) {
  await page.goto('/beziehungen');
  await relationshipList(page)
    .getByRole('link', { name: /Rheintal Elektronik/ })
    .click();
  await expect(page).toHaveURL(/\/beziehungen\/[0-9a-f-]{36}$/);
  await expect(page.locator('#inhalt h1')).toHaveText('Rheintal Elektronik');
}

const nextCard = (page: Page) => page.locator('[data-slot="next-card"]');
const sidebar = (page: Page) => page.locator('[data-slot="app-shell"] nav').first();

/** Schritte 1 bis 7, danach „Zurücksetzen“ auf den Stand von Schritt 1 */
async function script(page: Page, context: BrowserContext, options = { reset: true }) {
  await test.step('T1-I16: Heute, Ansicht Alles: „Ruf Nils Ott an“ mit Chip „Gespräch“', async () => {
    await page.goto('/heute?ansicht=alles');
    const row = page
      .getByRole('region', { name: /^Für dich/ })
      .getByRole('link')
      .filter({ hasText: 'Ruf Nils Ott an: 8D-Bericht Charge 4711' });
    await expect(row).toContainText('Gespräch');
  });

  await test.step('Schritt 1: Akte Rheintal, Spiegel 90 zu 78 %, Als Nächstes „Ruf Nils Ott an“', async () => {
    await openRheintal(page);
    await expect(nextCard(page)).toContainText('Als Nächstes · Gespräch statt Mail');
    await expect(nextCard(page).getByRole('heading')).toHaveText(
      'Ruf Nils Ott an: 8D-Bericht Charge 4711',
    );
    await expect(nextCard(page).getByRole('link', { name: 'Gesprächspunkte' })).toBeVisible();
    await expect(nextCard(page).getByRole('link', { name: 'Doch eine Mail' })).toBeVisible();
    const summary = page.getByRole('region', { name: 'Das Wichtigste' });
    await expect(summary).toContainText('90 %');
    await expect(summary).toContainText('78 %');
    await shot(page, '1-akte');
  });

  await test.step('Schritt 2: Signal „Mail von Kim Kaiser“, Heute +1, „Im Hintergrund“', async () => {
    const before = Number(
      (
        (await sidebar(page)
          .getByRole('link', { name: /^Heute/ })
          .textContent()) ?? ''
      ).replace(/\D/g, ''),
    );
    await regie(page);
    await page.getByRole('button', { name: 'Mail von Kim Kaiser' }).click();
    await expect(
      page.getByText('Mail von Kim Kaiser ist da: Reziproq hat sie selbst zugeordnet (Erledigt).'),
    ).toBeVisible();
    await page.goto('/heute');
    await expect(
      page.getByRole('link', { name: 'Im Hintergrund: Mail Rheintal Elektronik zugeordnet' }),
    ).toBeVisible();
    await expect(sidebar(page).getByRole('link', { name: /^Heute/ })).toContainText(
      String(before + 1),
    );
    await shot(page, '2-heute');
  });

  await test.step('Schritte 3 und 4: Fokus-Thema öffnen, „Förmlicher“, freigeben und senden', async () => {
    await expect(nextCard(page).getByRole('heading')).toHaveText(
      'Zusagen aus der Mail von Kim Kaiser',
    );
    await nextCard(page).getByRole('link', { name: 'Mappe öffnen' }).click();
    await expect(page).toHaveURL(/\/mappe\/mail\/[0-9a-f-]{36}$/);
    await expect(
      page.getByRole('heading', { level: 1, name: /Zusagen aus der Mail/ }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Förmlicher' }).click();
    await page.getByRole('button', { name: 'Freigeben und senden' }).click();
    await expect(page.getByRole('region', { name: 'Gesendet' })).toBeVisible();
    await shot(page, '4-gesendet');
  });

  const kim =
    await test.step('Schritt 5: Regie öffnet den Link von Kim Kaiser im zweiten Fenster', async () => {
      await regie(page);
      const popup = page.waitForEvent('popup');
      await page.getByRole('button', { name: 'Link von Kim Kaiser öffnen' }).click();
      const second = await popup;
      const cdp = await context.newCDPSession(second);
      await cdp.send('WebAuthn.enable');
      await cdp.send('WebAuthn.addVirtualAuthenticator', {
        options: {
          protocol: 'ctap2',
          transport: 'internal',
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
        },
      });
      await second.setViewportSize({ width: 390, height: 900 });
      await second.waitForURL(/\/b\/[A-Za-z0-9_-]{43}$/);
      await expect(
        page.getByText('Die Link-Seite von Kim Kaiser ist im zweiten Fenster offen: 2 Zusagen.'),
      ).toBeVisible();
      // Ohne Seitenleiste und ohne Konto (K2-Bestaetigen-Mobil)
      await expect(second.locator('[data-slot="app-shell"]')).toHaveCount(0);
      await second.getByRole('button', { name: 'Code senden' }).click();
      await expect(second.getByLabel('Code aus der Mail')).toBeVisible();
      await second.getByLabel('Code aus der Mail').fill(await codeForKim());
      await second.getByRole('button', { name: 'Weiter' }).click();
      await second.getByRole('button', { name: 'Passkey anlegen' }).click();
      // E-K2-13: Musterteile und die Zeichnung, um die sie gebeten hat
      await expect(second.getByRole('button', { name: 'Alle zwei bestätigen' })).toBeVisible();
      await expect(second.getByText(/Musterteile Starrflex/)).toBeVisible();
      await expect(second.getByText(/Zeichnung Rev\. C/)).toBeVisible();
      await shot(second, '5-link');
      return second;
    });

  await test.step('Schritt 6: Kim Kaiser bestätigt', async () => {
    await kim.getByRole('button', { name: 'Alle zwei bestätigen' }).click();
    await expect(kim.getByText(/^Bereits bestätigt am/)).toBeVisible();
    await shot(kim, '6-bestaetigt');
    await kim.close();
  });

  await test.step('Schritt 7: Akte aktualisiert, Anruf-Vorschlag weg und in Erledigt mit Grund', async () => {
    await page.bringToFront();
    await openRheintal(page);
    await expect(nextCard(page)).not.toContainText('Gespräch statt Mail');
    // Als Nächstes rückt nach; „Im Hintergrund“ nennt den erledigten Anruf-Vorschlag (E-K2-17)
    await expect(nextCard(page).getByRole('heading')).toHaveText('Erwähnung von Nils Ott');
    await expect(
      page.getByRole('link', { name: 'Im Hintergrund: Anruf bei Nils Ott nicht mehr nötig' }),
    ).toBeVisible();
    // Kim Kaiser hat ihre zwei bestätigt; den 8D-Bericht bestätigt Nils Ott über seinen Link
    const commitments = page.getByRole('region', { name: /^Zusagen · / });
    for (const title of [/^Musterteile Starrflex/, /^Zeichnung Rev\. C/]) {
      const row = commitments.getByRole('link', { name: title });
      await expect(row).toContainText('offen');
      await expect(row).not.toContainText('bestätigt noch');
    }
    await expect(commitments.getByRole('link', { name: /^8D-Bericht Charge 4711/ })).toContainText(
      'bis Fr 27.11.',
    );
    // E-K2-2: Der alte 8D-Bericht war überfällig, sein Ersatz zählt als verfehlt: 78 → 70 %
    await expect(page.getByRole('region', { name: 'Das Wichtigste' })).toContainText('70 %');
    await shot(page, '7-akte');
    await page.goto('/erledigt');
    await expect(
      page.getByText(
        'Anruf bei Nils Ott nicht mehr nötig: „8D-Bericht Charge 4711“ hat einen neuen Termin (27.11.)',
      ),
    ).toBeVisible();
  });

  if (!options.reset) return;
  await test.step('Zurücksetzen: wieder der Stand von Schritt 1', async () => {
    await regie(page);
    await page.getByRole('button', { name: 'Zurücksetzen' }).click();
    await page.getByRole('button', { name: 'Ja, zurücksetzen' }).click();
    // Zurücksetzen spielt den ganzen Stand der Demo neu ein; unter Last dauert das mehr als 5 s
    await expect(page.getByText('Zurückgesetzt auf Mo 23.11., 07:30.')).toBeVisible({
      timeout: 20_000,
    });
    await signInAs(page, 'hollmann-jan-luka');
    await openRheintal(page);
    await expect(nextCard(page)).toContainText('Als Nächstes · Gespräch statt Mail');
  });
}

test('Drehbuch K2 „Mail rein, Zusage raus“: Schritte 1 bis 7 mit Kim Kaiser im zweiten Fenster, zweimal hintereinander gleich', async ({
  page,
  context,
}) => {
  test.setTimeout(360_000);
  await useRealApi(context, page);
  // Das Drehbuch startet nach „Zurücksetzen“ und läuft danach zweimal gleich (T1-DM3)
  await signInAs(page, 'hollmann-jan-luka');
  await regie(page);
  await page.getByRole('button', { name: 'Zurücksetzen' }).click();
  await page.getByRole('button', { name: 'Ja, zurücksetzen' }).click();
  // Zurücksetzen spielt den ganzen Stand der Demo neu ein; unter Last dauert das mehr als 5 s
  await expect(page.getByText('Zurückgesetzt auf Mo 23.11., 07:30.')).toBeVisible({
    timeout: 20_000,
  });
  await signInAs(page, 'hollmann-jan-luka');
  for (const round of [1, 2]) {
    shots = round === 1;
    await test.step(`Durchlauf ${round}`, () => script(page, context));
  }
  await context.unrouteAll({ behavior: 'ignoreErrors' });
});

async function reset(page: Page) {
  await regie(page);
  await page.getByRole('button', { name: 'Zurücksetzen' }).click();
  await page.getByRole('button', { name: 'Ja, zurücksetzen' }).click();
  // Zurücksetzen spielt den ganzen Stand der Demo neu ein; unter Last dauert das mehr als 5 s
  await expect(page.getByText('Zurückgesetzt auf Mo 23.11., 07:30.')).toBeVisible({
    timeout: 20_000,
  });
  await signInAs(page, 'hollmann-jan-luka');
}

// DM-01, Zusatzfälle (K2-e.5c, K2-g.3): „Bewertung vorausgefüllt“, „Kessler entscheiden“ und
// „Mandat“ (E-K2-53, T2-12). Seit K2-g.4 laufen sie im durchgehenden Test nach den Schritten 1 bis 7.

/** Bewertung vorausgefüllt: aus der Karte der Runde in Kurz prüfen, übernehmen; 13 von 18 */
async function prefilledRating(page: Page) {
  await page.goto('/beziehungen?linse=segmente');
  const round = page.locator('#runde');
  await expect(round).toContainText('12 von 18 Bewertungen');
  await round.getByRole('link', { name: /Baltic Logistics/ }).click();
  await expect(page).toHaveURL(/\/kurz-pruefen\?entwurf=/);
  await expect(page.locator('[data-slot="ai-draft"] h2').first()).toContainText('Baltic Logistics');
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await page.goto('/beziehungen?linse=segmente');
  await expect(page.locator('#runde')).toContainText('13 von 18 Bewertungen');
}

/** Kessler entscheiden: Mappe öffnen, „3 festlegen“, danach ohne gelben Rand */
async function decideKessler(page: Page) {
  await nextCard(page).getByRole('link', { name: 'Mappe öffnen' }).click();
  await expect(page).toHaveURL(/\/mappe\/segment\/[0-9a-f-]{36}$/);
  const form = page.getByRole('region', { name: 'Festlegen' });
  await form.getByLabel('Begründung').fill('Wie von Reziproq empfohlen.');
  await form.getByRole('button', { name: 'Qualität 3 festlegen' }).click();
  await expect(page.getByText('Qualität 3 festgelegt: Entwickeln')).toBeVisible();
  await page.goto('/beziehungen?linse=segmente');
  const matrix = page.getByRole('list', { name: 'Matrix der Segmente' });
  await expect(matrix.getByText('Kessler Präzision')).toBeVisible();
  await expect(matrix.locator('[data-disputed="true"]')).toHaveCount(0);
}

/** Mandat: Seite Mandat Rheintal, „Bestätigen“; Mail mit Preis −4 %, Mappe mit Grenze und Abstand */
async function mandateCase(page: Page, testInfo: TestInfo) {
  await openRheintal(page);
  await page.goto(`${new URL(page.url()).pathname}/mandat`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Mandat für Rheintal Elektronik' }),
  ).toBeVisible();
  await nextCard(page).getByRole('button', { name: 'Bestätigen' }).click();
  await expect(page.getByText('Bestätigt: Das Mandat gilt jetzt.')).toBeVisible();

  await regie(page);
  await page.getByRole('button', { name: 'Mail mit Preis −4 %' }).click();
  await expect(
    page.getByText(
      'Mail mit Preis −4 % ist da: zugeordnet und gegen das Mandat geprüft (Erledigt).',
    ),
  ).toBeVisible();
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { sql } = await import('../../../packages/db/src/index.js');
  const [draft] = (
    await testApp.adminDb.execute<{ id: string }>(sql`
        select d.id from ai_draft d join filed_mail m on m.id = d.object_id
        where d.kind = 'commitment_from_mail' and m.subject = 'Preise 2027 und Prognose'
        order by d.id desc limit 1`)
  ).rows;
  if (!draft) throw new Error('Entwurf zur Mail fehlt');
  await page.goto(`/kurz-pruefen?entwurf=${draft.id}`);
  await expect(
    page.getByRole('heading', {
      level: 2,
      name: /Mail von Tom Weber: Antwort nicht vorbereitet, außerhalb des Mandats/,
    }),
  ).toBeVisible();
  await page.goto(`/mappe/mail/${draft.id}`);
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Mail von Tom Weber klären: außerhalb des Mandats',
    }),
  ).toBeVisible();
  const block = page.locator('[data-slot="private-note"]').filter({
    hasText: 'Antwort nicht vorbereitet',
  });
  await expect(block).toContainText('Preis −4 %: 1 Punkt außerhalb');
  await expect(block).toContainText('Prognose 6 Monate: +3 Monate außerhalb');
  await expect(block).toContainText('Außerhalb des Mandats nimmt nur Sara Ost an.');
  await expect(page.getByRole('button', { name: 'Freigeben und senden' })).toHaveCount(0);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    await page.waitForTimeout(300);
    const path = testInfo.outputPath(`k2g3-mappe-${width}.png`);
    await page.screenshot({ path, fullPage: true });
    await testInfo.attach(`k2g3-mappe-${width}`, { path, contentType: 'image/png' });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

// DM-01, Demo Kapitel 2 durchgehend (K2-g.4, E-K2-51): die Schritte 1 bis 7, danach ohne
// Zurücksetzen die drei Zusatzfälle; „Zurücksetzen“ gibt wieder den Start vom Mo 23.11.
test('Demo Kapitel 2 durchgehend: Drehbuch K2, dann „Bewertung vorausgefüllt“, „Kessler entscheiden“, „Mandat“; Zurücksetzen gibt den Start', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(420_000);
  await useRealApi(context, page);
  await signInAs(page, 'hollmann-jan-luka');
  await reset(page);
  shots = false;
  await test.step('Schritte 1 bis 7', () => script(page, context, { reset: false }));
  await test.step('Bewertung vorausgefüllt', () => prefilledRating(page));
  await test.step('Kessler entscheiden', () => decideKessler(page));
  await test.step('Mandat', () => mandateCase(page, testInfo));
  await test.step('Mein Agent (Vorlage Mein-Agent): neue Aufgaben aus Kapitel 2', async () => {
    await page.goto('/mein-agent');
    const tasks = page.getByRole('region', { name: 'Aufgaben von Reziproq' });
    await expect(tasks).toContainText('Mandat ableiten');
    await expect(tasks).toContainText(
      'Ziel und Grenzen aus Lieferantenplan und Spielregeln · neu in Kapitel 2',
    );
    await expect(tasks).toContainText(
      'Wellen vorbereiten, Rücklauf erinnern, Freitext zusammenfassen · neu in Kapitel 2',
    );
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1100 });
      await page.waitForTimeout(300);
      const path = testInfo.outputPath(`k2g4-mein-agent-${width}.png`);
      await page.screenshot({ path, fullPage: true });
      await testInfo.attach(`k2g4-mein-agent-${width}`, { path, contentType: 'image/png' });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  });
  await test.step('Zurücksetzen: Start vom Mo 23.11.', async () => {
    await reset(page);
    await page.goto('/heute');
    // K3-b.3 (E-K3-11): mit der Freigabe „Agenda an Rheintal senden“ sieben Fokus-Themen
    await expect(sidebar(page).getByRole('link', { name: /^Heute/ })).toContainText('7');
    await expect(page.getByText('Kurz prüfen · 6 Entwürfe', { exact: false })).toBeVisible();
    await page.goto('/beziehungen?linse=segmente');
    await expect(page.locator('#runde')).toContainText('12 von 18 Bewertungen');
    await expect(
      page.getByRole('list', { name: 'Matrix der Segmente' }).locator('[data-disputed="true"]'),
    ).toHaveCount(1);
    await openRheintal(page);
    await expect(nextCard(page)).toContainText('Als Nächstes · Gespräch statt Mail');
    await page.goto(`${new URL(page.url()).pathname}/mandat`);
    await expect(nextCard(page).getByRole('button', { name: 'Bestätigen' })).toBeVisible();
  });
  await context.unrouteAll({ behavior: 'ignoreErrors' });
});

test.fixme('Drehbuch K2, Schritt 8 (optional): „Neuer Tag“ bis Sa 28.11. ohne 8D-Bericht', () => {
  // Erwartet: Zusage „verfehlt“, Quote Rheintal sinkt, Anruf-Vorschlag kommt zurück. Nach E-K2-16
  // braucht der Vorschlag zwei Erinnerungen zur neuen Frist und mehr als 7 Tage Verzug; am 28.11.
  // gibt es beides noch nicht. Gemeldet als Widerspruch in K2-d.7d.
});
