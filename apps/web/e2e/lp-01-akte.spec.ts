import { expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// LP-01 (K5-b.2, nach den Vorlagen L5-Akte und L5-Akte-Privat) gegen die echte API mit Hollmann am
// Mo 23.11.: Kim Kaiser (Rheintal Elektronik) öffnet die Akte ihres Kunden Hollmann Antriebe mit den
// Sichten Gemeinsam, Nur für dich (mit Reibung aus den eigenen Daten, K5-e.2) und Von Hollmann.
// Die Akte Halder hat ihre eigenen Notizen. Bei 1440 und 390 px ohne seitliches Scrollen; mit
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
/** Beziehung Hollmann – Rheintal (dieselbe ID auf beiden Seiten) und Halder – Rheintal */
const hollmann = '4e0a0000-0000-7000-8000-000000000301';
let halder = '';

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
  const [row] = (
    await testApp.adminDb.execute<{ id: string }>(db.sql`
      select h.id from relationship r
      join relationship h on h.supplier_org_id = r.supplier_org_id
        and h.buyer_org_id = ${db.hollmann.halder.id}
      where r.id = ${hollmann}`)
  ).rows;
  halder = row?.id ?? '';
});

test.afterAll(async () => {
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
    await page.screenshot({ path: `${process.env.UX_SHOTS}/lp-01-${name}.png`, fullPage: true });
  }
};

/** Demo-Sitzung als Kim Kaiser, Sponsor bei Rheintal Elektronik */
async function signIn(page: Page) {
  await routeToRealApi(page);
  await page.goto('/demo/als/rheintal-kim-kaiser');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

for (const width of [1440, 390]) {
  test(`Akte Hollmann (${width}): Gemeinsam gespiegelt, Nur für dich, Von Hollmann, ohne seitliches Scrollen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 900 : 1100 });
    await signIn(page);
    await page.goto(`/kunden/${hollmann}`);
    const main = page.locator('#inhalt');
    await expect(main.getByRole('heading', { level: 1, name: 'Hollmann Antriebe' })).toBeVisible();
    if (width === 1440) {
      await expect(main.locator('header')).toContainText(
        'euer Kunde · Typ Strategisch, geteilt am 15.10. · Leiterplatten · Ansprechpartner Jan-Luka von Blittersdorff · JBP am 04.12.',
      );
    }
    // T5-07: Als Nächstes je nach Zeitpunkt, am 23.11. das JBP am 04.12.
    await expect(main.getByRole('link', { name: 'Termin öffnen' })).toBeVisible();
    await expect(main).toContainText(/JBP mit Rheintal Elektronik am .*04\.12\. vorbereiten/);
    // T5-10: Spiegel links ihr (78 %), rechts Hollmann (90 %), Hollmann sieht dieselben Zahlen
    await expect(main.getByRole('region', { name: 'Das Wichtigste' })).toContainText(
      /Hollmann Antriebe hält 9 von 10 Zusagen, ihr 7 von 9\./,
    );
    await expect(main).toContainText(
      'links ihr, rechts Hollmann Antriebe · Hollmann Antriebe sieht dieselben Zahlen',
    );
    await expect(main.getByRole('region', { name: /^Zusagen · \d+ offen$/ })).toBeVisible();
    // T5-08: Spielregeln, Plan und Scorecard mit Hollmann geteilt
    await expect(main.getByRole('region', { name: 'Termine, Plan und Regeln' })).toContainText(
      /Gemeinsamer Plan 2026[\s\S]*Spielregeln „Strategisch“/,
    );
    const team = main.getByRole('region', { name: 'Team in dieser Akte' });
    await expect(team).toContainText('Kim Kaiser (Sponsor)');
    await expect(team).toContainText('Jan-Luka von Blittersdorff (SRO), Mara Weiß (Sponsor)');
    await expect(main.getByRole('region', { name: 'Andere Kunden' })).toContainText(
      'Halder Maschinenbau',
    );
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `gemeinsam-${width}`);

    // T5-09: Nur für dich mit Kundenwert und interner Notiz
    await main.getByRole('link', { name: /für dich/i }).click();
    await expect(page).toHaveURL(new RegExp(`/kunden/${hollmann}\\?sicht=privat`));
    await expect(main).toContainText('Nur für Rheintal Elektronik');
    await expect(main).toContainText(
      /A-Kunde · 4,2\sMio\.\s€ Umsatz 2026 · 38 % eures Umsatzes in Leiterplatten/,
    );
    const notes = main.getByRole('region', { name: 'Notizen · 3' });
    await expect(notes).toContainText('Mehr als 1,5 % nur mit Mengenzusage 2028');
    // K5-e.2 (LA-01 KN-48): Reibung aus den eigenen Daten mit Quellen und Untergrenze
    const friction = main.getByRole('region', { name: /Reibung mit Hollmann Antriebe/ });
    await expect(friction).toContainText('23 Eilabrufe · ≈ 70 bis 100 T€ im Jahr');
    await expect(friction).toContainText('Quelle: Rechnungen Spedition');
    await expect(friction).toContainText('Eure Untergrenze: 1,5 % gegen 3 Monate');
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `privat-${width}`);

    // Von Hollmann: was Hollmann geteilt hat, eure Pflichten aus den Spielregeln
    await main.getByRole('link', { name: /^(Von )?Hollmann Antriebe$/ }).click();
    await expect(page).toHaveURL(new RegExp(`/kunden/${hollmann}\\?sicht=geteilt`));
    await expect(
      main.getByRole('region', { name: /^Von Hollmann Antriebe geteilt · \d+$/ }),
    ).toBeVisible();
    await expect(
      main.getByRole('region', { name: 'Eure Pflichten aus den Spielregeln' }),
    ).toContainText('Spielregeln „Strategisch“');
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `geteilt-${width}`);
  });
}

// K5-b.3a (nach Vorlage L5-Kunden): Kunden mit eigener Einordnung, Frag je Akte, Getrennte Akten
for (const width of [1440, 390]) {
  test(`T5-05: Kunden (${width}): Hollmann und Halder je mit Einordnung; Frag findet nichts Privates`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 900 : 1100 });
    await signIn(page);
    await page.goto('/kunden');
    const main = page.locator('#inhalt');
    await expect(main.getByRole('heading', { level: 1, name: 'Kunden' })).toBeVisible();
    await expect(main).toContainText(
      'Rheintal Elektronik · 2 Kunden in Reziproq · je Kunde eine eigene Akte',
    );
    const list = main.getByRole('region', { name: 'Deine Kunden · 2' });
    await expect(list.getByRole('link', { name: /Hollmann Antriebe/ })).toContainText(
      /Strategisch · 4,2\sMio\.\s€ Umsatz 2026[\s\S]*A-Kunde/,
    );
    await expect(list.getByRole('link', { name: /Halder Maschinenbau/ })).toContainText(/B-Kunde/);
    await expect(main.getByRole('region', { name: 'Getrennte Akten' })).toBeVisible();
    // Kurzfall „Privat bleibt privat“: Hollmanns Zielpreis findet Reziproq nicht
    const ask = main.getByRole('searchbox', { name: 'Frag in deinen Akten' });
    await ask.fill('Zielpreis Hollmann');
    await main.getByRole('button', { name: 'Fragen' }).click();
    await expect(main).toContainText(
      'Zu „Zielpreis Hollmann“ findet Reziproq in euren Akten nichts.',
    );
    await ask.fill('Leiterplatten');
    await main.getByRole('button', { name: 'Fragen' }).click();
    await expect(main.getByRole('link', { name: /Preis Leiterplatten/ }).first()).toContainText(
      'Hollmann Antriebe',
    );
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `kunden-${width}`);
  });
}

// T5-15 in der Oberfläche: Die Akte Halder hat ihre eigene Seite, nichts aus der Akte Hollmann
test('T5-04: Akte Halder: eigene Notizen und eigener Kundenwert, nichts aus der Akte Hollmann', async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`/kunden/${halder}?sicht=privat`);
  const main = page.locator('#inhalt');
  await expect(main.getByRole('heading', { level: 1, name: 'Halder Maschinenbau' })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Notizen · 1' })).toContainText(
    'Rahmenvertrag Halder läuft bis 30.06.2027',
  );
  await expect(main).toContainText(/B-Kunde/);
  await expect(main).not.toContainText('Mengenzusage');
  // K5-e.2: Die Reibung mit Hollmann erscheint in der Akte Halder nie
  await expect(main).not.toContainText('Eilabrufe');
});

// K5-b.5 (Vorlage L5-Akte, T5-03): Kim Kaiser lädt eine Kollegin in die Akte Hollmann ein
test('T5-03: Person einladen (1440): Blatt in der Akte, danach steht die Einladung im Team', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await signIn(page);
  await page.goto(`/kunden/${hollmann}`);
  const team = page.locator('#inhalt').getByRole('region', { name: 'Team in dieser Akte' });
  await team.getByRole('button', { name: 'Einladen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Person einladen' });
  await sheet.getByLabel('Vorname (optional)').fill('Nora');
  await sheet.getByLabel('E-Mail').fill('nora.neu@rheintal.example');
  await sheet.getByLabel('Rolle in dieser Akte').selectOption('member');
  await shot(page, 'einladen-1440');
  await sheet.getByRole('button', { name: 'Einladung senden' }).click();
  await expect(page.locator('#inhalt').getByRole('status')).toContainText(
    'Einladung an nora.neu@rheintal.example gesendet.',
  );
  await expect(team).toContainText(/nora\.neu@rheintal\.example[\s\S]*eingeladen/);
});

// K5-b.4 (nach Vorlage L5-Beitrag, T5-12): Tom Weber schreibt den angefragten Beitrag im Blatt über
// dem Termin. Die Anfrage entsteht im Drehbuch mit der Freigabe der Agenda; hier legt der Test sie an.
test('T5-11, T5-12: Beitrag im Termin (1440): Als Nächstes, Blatt, senden; danach liegt er vor', async ({
  page,
}) => {
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const db = await import('../../../packages/db/src/index.js');
  const jbp = '4e0a0000-0000-7000-8000-000000000501';
  const [item] = (
    await testApp.adminDb.execute<{ id: string }>(db.sql`
      insert into meeting_agenda_item (meeting_id, relationship_id, owner_org_id, visibility,
        title, position)
      values (${jbp}, ${hollmann}, ${db.hollmann.org.id}, 'shared', 'Prognose, Preis und Lieferzeit', 90)
      returning id`)
  ).rows;
  await testApp.adminDb.execute(db.sql`
    insert into contribution (meeting_id, agenda_item_id, relationship_id, owner_org_id, visibility,
      side, kind, status, title, question, form_schema, person_name, due_at)
    values (${jbp}, ${item?.id}, ${hollmann}, ${db.hollmann.org.id}, 'shared', 'supplier', 'form',
      'angefragt', 'Machbarkeit 6 Wochen Lieferzeit', 'Sind 6 statt 8 Wochen machbar?',
      ${JSON.stringify([{ key: 'lieferzeit', label: 'Lieferzeit', unit: 'Wochen', hint: null }])}::jsonb,
      'Tom Weber', '2026-11-27T11:00:00Z')`);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await routeToRealApi(page);
  await page.goto('/demo/als/rheintal-tom-weber');
  await expect(page).not.toHaveURL(/\/demo\/als\//);
  await page.goto(`/kunden/${hollmann}/umsetzung/termine/${jbp}`);
  const main = page.locator('#inhalt');
  // Nachtrag K5 zu T5-11 (Vorlage L5-Termin): Kopf mit Datumskreis und den drei Phasen
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(/^JBP/);
  const phases = main.getByRole('navigation', { name: 'Phase des Termins' });
  await expect(phases).toContainText('Vorbereiten');
  await expect(phases).toContainText('Im Termin');
  await expect(phases).toContainText('Danach');
  await expect(main.getByRole('button', { name: 'Frag zum Termin' })).toBeVisible();
  await expect(main).toContainText('Beitrag „Machbarkeit 6 Wochen Lieferzeit“ senden');
  await main.getByRole('button', { name: 'Beitrag schreiben' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Machbarkeit 6 Wochen Lieferzeit' });
  await sheet.getByLabel('Lieferzeit (Wochen)').fill('6 ab Q2 2027');
  await shot(page, 'beitrag-1440');
  await sheet.getByRole('button', { name: 'Beitrag senden' }).click();
  await expect(main.getByRole('status')).toContainText('Beitrag gesendet');
  await expect(main.getByRole('region', { name: 'Eure Beiträge · 1' })).toContainText('liegt vor');
  await page.waitForLoadState('networkidle');
  expect(await sideScroll(page)).toBe(0);
});

// K5-b.3b (nach Vorlage L5-Heute, T5-01): Heute beim Lieferanten; Zusagen von Hollmann bestätigt
// Kim Kaiser in der Karte selbst. Steht am Ende, weil das Bestätigen den Stand ändert.
for (const width of [390, 1440]) {
  test(`T5-05: Heute (${width}): Als Nächstes Zusagen bestätigen, Diese Woche, Deine Kunden`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 900 : 1100 });
    await signIn(page);
    await page.goto('/heute');
    const main = page.locator('#inhalt');
    await expect(main.getByRole('heading', { level: 1, name: 'Heute' })).toBeVisible();
    await expect(main).toContainText(/Als Nächstes[\s\S]*Hollmann Antriebe/);
    await expect(main.getByRole('button', { name: 'Bestätigen' })).toBeVisible();
    await expect(main.getByRole('region', { name: 'Deine Kunden · 2' })).toBeVisible();
    await expect(main).toContainText('Zwischen den Akten fließt nichts');
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    await shot(page, `heute-${width}`);
    if (width === 1440) {
      await main.getByRole('button', { name: 'Bestätigen' }).click();
      await expect(main.getByRole('status')).toContainText(/bestätigt/);
      await expect(main.getByRole('button', { name: 'Bestätigen' })).toHaveCount(0);
    }
  });
}

// K5-b.2 (T5-06): Die bisherigen Bereiche leiten in die Akte
test('alte Adressen /beziehung und /eigene-sicht führen in die Akte', async ({ page }) => {
  await signIn(page);
  await page.goto(`/kunden/${hollmann}/beziehung`);
  await expect(page).toHaveURL(new RegExp(`/kunden/${hollmann}$`));
  await page.goto(`/kunden/${hollmann}/eigene-sicht`);
  await expect(page).toHaveURL(new RegExp(`/kunden/${hollmann}\\?sicht=privat#eigene-sicht$`));
  await expect(page.locator('#inhalt')).toContainText('Eure Sicht und Ziele');
});
