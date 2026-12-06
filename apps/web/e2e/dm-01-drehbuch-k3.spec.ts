import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';
import { cleanUpHollmann, lockHollmann } from './hollmann-lock.js';

// DM-01, Drehbuch K3 „JBP-Woche“ (K3-b.3) als E2E-Test gegen die echte API im Demo-Mandanten
// Hollmann (Mo 23.11., 07:45). Schritt 1: Jan-Luka öffnet den Termin aus Heute („Agenda an Rheintal
// senden“) und sieht Vorbereiten mit Briefing, Zielen und Agenda (Vorlage Termin-Briefing, E-K3-11,
// E-K3-15) und dem Spiegel der Beiträge (2 von 3 zu 2 von 4, K3-c.1). Schritt 2: „Agenda
// freigeben“ mit Token, Agenda geteilt, drei Anfragen raus (K3-c.2). Schritt 3: Tom Weber öffnet
// seinen Beitrag per Link mit Vorschau und sendet nicht (K3-c.3). Schritt 4: Mi 25.11. erinnert
// Reziproq Tom Weber, Lea Brandt und Jonas Feld (Erledigt, zurücknehmbar); Lea Brandt liefert über
// ihren Link (K3-c.4). Schritte 5 bis 9: Deck, Teilen, Präsentation, Danach und Protokoll teilen
// (K3-d, K3-e). Seit K3-f.1 springt die Regie über die Sprungmarken der JBP-Woche; seit K3-f.2
// öffnet sie Tom Webers Links (Schritte 3 und 10), Schritt 10 bestätigt er seine sechs Zusagen.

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
  // Eigene Kopie der Datenbank je Datei; nur das Anlegen wartet kurz auf eine Sperre (E-K0-38)
  test.setTimeout(600_000);
  process.env.NODE_ENV = 'test';
  process.env.ZITADEL_ISSUER = 'https://zitadel.test';
  process.env.ZITADEL_PROJECT_ID = 'test-project';
  const db = await import('../../../packages/db/src/index.js');
  process.env.DATABASE_URL = db.testDatabaseUrl(db.databaseUrl());
  process.env.API_DATABASE_URL = db.testDatabaseUrl(db.apiDatabaseUrl());
  await db.ensureTestDatabase(db.databaseUrl());
  // E-K0-38: eigene Kopie der Datenbank je Datei, Rolle gesetzt (hollmann-lock.ts)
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
  // E-K3-38 (K3-f.3): `pnpm demo:aufzeichnen` spielt das Drehbuch einmal im Modus Aufzeichnen mit dem
  // Modell (AI_PROVIDER=anthropic); afterAll schreibt die Antworten ins Repo
  if (recording) {
    // Nur die Antworten dieses Laufs kommen in die Datei; die bisherigen des Kapitels gehen raus
    await testApp.adminDb.execute(
      db.sql`delete from model_call_recording where feature in ${k3Features}`,
    );
    await testApp.adminDb.execute(
      db.sql`update organization set ai_mode = 'record'
        where id in (select app_demo_orgs_von(${db.hollmann.org.id}::uuid))`,
    );
  }
});

test.afterAll(async () => {
  if (apiEnv && envBefore) Object.assign(apiEnv, envBefore);
  if (!testApp) return;
  try {
    const adminDb = testApp.adminDb;
    await cleanUpHollmann(
      await import('../../../packages/db/src/index.js'),
      adminDb,
      async (orgs) => {
        if (recording && orgs.length > 0) await writeRecordings(adminDb, orgs);
      },
    );
  } finally {
    await testApp.close();
    // Erst nach dem Schließen der API die eigene Datenbank löschen
    await unlock?.();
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
      // Die Regie führt je Tag alle Läufe der Demo aus; neben den anderen E2E-Tests dauert das
      // länger als die 30 Sekunden, die route.fetch sonst wartet
      const response = await route.fetch({
        timeout: 120_000,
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

/** T1-DM3 (K3-f.3): Das Drehbuch läuft zweimal hintereinander gleich; Bilder nur im ersten Durchlauf */
let round = 1;
/** E-K3-38: Lauf von `pnpm demo:aufzeichnen` */
const recording = process.env.REZIPROQ_AUFZEICHNEN === '1';
const shot = async (page: Page, name: string, fullPage = true) => {
  if (process.env.UX_SHOTS && round === 1) {
    await page.screenshot({ path: `${process.env.UX_SHOTS}/drehbuch-k3-${name}.png`, fullPage });
  }
};

test('Drehbuch K3 Schritte 1 bis 10: Termin aus Heute, Agenda freigeben, Beitrag per Link, Erinnern, Deck, Teilen, Präsentation, Danach, Protokoll teilen, Rheintal bestätigt', async ({
  page,
  context,
  browser,
}) => {
  // Schritt 4 und 5 führen die Regie über drei Tage; jeder Haltepunkt führt die Läufe der Demo aus
  test.setTimeout(900_000);
  await useRealApi(context, page);
  await page.goto('/demo/als/hollmann-jan-luka');
  await expect(page).not.toHaveURL(/\/demo\/als\//);

  for (round = 1; round <= 2; round += 1) {
    await test.step('Heute, Ansicht Alles: Freigabe „Agenda an Rheintal senden“', async () => {
      await page.goto('/heute?ansicht=alles');
      const row = page
        .getByRole('region', { name: /^Für dich/ })
        .getByRole('link')
        .filter({ hasText: 'Agenda an Rheintal senden' });
      await expect(row).toBeVisible();
      await row.click();
    });

    await test.step('T3-I09: Vorbereiten nach Vorlage Termin-Briefing', async () => {
      await expect(page).toHaveURL(/\/termine\/[0-9a-f-]{36}\?phase=vorbereiten$/);
      const main = page.locator('#inhalt');
      await expect(
        main.getByRole('heading', { level: 1, name: 'JBP mit Rheintal Elektronik' }),
      ).toBeVisible();
      await expect(
        main.getByText(
          'Fr 04.12.2026, 10:00 bis 12:00 · Teams · 7 Teilnehmende · Termintyp Joint Business Planning · aus Outlook über das Add-in',
        ),
      ).toBeVisible();
      await expect(
        main
          .getByRole('navigation', { name: 'Phase des Termins' })
          .getByRole('link', { name: 'Vorbereiten (jetzt)' }),
      ).toHaveAttribute('aria-current', 'step');
      // Als Nächstes: Agenda an Rheintal bis zur Frist der Beiträge
      const next = main.locator('[data-slot="next-card"]');
      await expect(next).toContainText(
        'Als Nächstes · Agenda an Rheintal Elektronik bis Fr 27.11.',
      );
      await expect(next.getByRole('heading')).toHaveText(
        'Agenda prüfen und an Rheintal Elektronik senden',
      );
      // Das Wichtigste: Briefing vom Lauf von Hand am Fr 20.11. (E-K0-30), drei Ziele, zwei mit Wert
      const important = main.getByRole('region', { name: 'Das Wichtigste' });
      await expect(important).toContainText('Briefing von Reziproq · 20.11., 14:10');
      await expect(important).toContainText('Drei Ziele, zwei davon mit Wert.');
      await expect(important).toContainText(
        'Lieferantenplan freigegeben, Jahres-Feedback aufgedeckt',
      );
      // BE-01 (K3-c.1): Spiegel der Beiträge 2 von 3 zu 2 von 4 und was fehlt (Drehbuch K3 Schritt 1)
      await expect(
        important.getByRole('img', { name: 'Beiträge: ihr 2 von 3, Rheintal Elektronik 2 von 4' }),
      ).toBeVisible();
      await expect(important).toContainText(
        'Machbarkeit 6 Wochen Lieferzeit (Tom Weber), Kupferentwicklung (Lea Brandt), Bedarf 2028 (Jonas Feld) · Reziproq fragt mit der Agenda an',
      );
      // Ziele, privat, mit Wert (E-K3-1)
      const goals = main.getByRole('region', { name: 'Ziele für das Gespräch' });
      await expect(goals).toContainText('Ziel 1 · Prognose gegen Preis und Lieferzeit');
      await expect(goals).toContainText('63 T€ EBIT');
      await expect(goals).toContainText('60 bis 90 T€ EBIT');
      await expect(goals).toContainText('kein Wert');
      // Agenda mit sieben Punkten, Jan-Luka leitet (E-K3-15)
      const agenda = main.getByRole('region', {
        name: 'Agenda · Entwurf, wird nach Freigabe geteilt',
      });
      for (const time of ['10:00', '10:10', '10:30', '10:55', '11:00', '11:25', '11:45']) {
        await expect(agenda.getByText(time, { exact: true })).toBeVisible();
      }
      await expect(agenda).toContainText('führen Ida Roth und Tom Weber');
      await expect(agenda).toContainText('offen · Tom Weber');
      await expect(agenda).toContainText(
        'Beitrag von Rheintal Elektronik: Kapazitätsmeldung Q4 von Rheintal vom 18.11.',
      );
      await expect(agenda).toContainText('Ziel 1');
      await expect(main.getByText('120 von 120 Minuten verplant.')).toBeVisible();
      // Rechts: intern klären, was Rheintal fragen wird, offen bis zum Termin, Teilnehmende
      await expect(main.getByRole('region', { name: 'Vorher intern klären' })).toContainText(
        'Welche Prognosegenauigkeit sagen wir zu?',
      );
      await expect(
        main.getByRole('region', { name: 'Was Rheintal Elektronik fragen wird' }),
      ).toContainText('Gilt die Klausel auch, wenn Kupfer steigt?');
      const open = main.getByRole('region', { name: 'Offen bis zum Termin' });
      await expect(open).toContainText('8D-Bericht Charge 4711');
      await expect(open).toContainText('überfällig');
      await expect(main.getByRole('region', { name: 'Teilnehmende' })).toContainText(
        'Rheintal Elektronik · 3',
      );
    });

    await test.step('T3-I16: Vorbereiten auf dem Telefon mit dem Stand der Beiträge', async () => {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForLoadState('networkidle');
        // Inventar T3-I16 (A-JBP): der Stand der Beiträge auch bei 390 px
        await expect(
          page
            .locator('#inhalt')
            .getByRole('img', { name: 'Beiträge: ihr 2 von 3, Rheintal Elektronik 2 von 4' }),
        ).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, `1-vorbereiten-${width}`);
      }
    });

    await test.step('T3-I07: Schritt 2: „Agenda freigeben“ mit Token, Agenda geteilt, Anfragen raus', async () => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      const main = page.locator('#inhalt');
      await main
        .locator('[data-slot="next-card"]')
        .getByRole('button', { name: 'Agenda freigeben' })
        .click();
      const dialog = page.getByRole('dialog', { name: 'Agenda freigeben' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText('Geht an Rheintal Elektronik · Beiträge bis Fr 27.11.');
      for (const request of [
        'Machbarkeit 6 Wochen Lieferzeit · an Tom Weber',
        'Kupferentwicklung · an Lea Brandt',
        'Bedarf 2028 · an Jonas Feld',
      ]) {
        await expect(dialog.getByRole('checkbox', { name: new RegExp(request) })).toBeChecked();
      }
      await shot(page, '2-freigeben-1440', false);
      await page.setViewportSize({ width: 390, height: 1000 });
      await shot(page, '2-freigeben-390', false);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await dialog.getByRole('button', { name: 'Freigeben' }).click();
      await expect(
        main.getByText('Freigegeben. Die Agenda ist geteilt, 3 Anfragen sind gesendet.'),
      ).toBeVisible();
      const agenda = main.getByRole('region', { name: 'Agenda · geteilt' });
      await expect(agenda).toContainText('angefragt · Tom Weber');
      await expect(agenda).toContainText('angefragt · Lea Brandt');
      await expect(agenda).toContainText('angefragt · Jonas Feld');
      await shot(page, '2-geteilt-1440');
    });

    // K3-f.2 (E-K3-37): Toms Fenster mit virtuellem Authenticator bleibt bis Schritt 10 offen; die Regie
    // öffnet seine Links, das Fenster übernimmt die Adresse
    const tom = await context.newPage();
    /** Regie: „Link von <Person> öffnen“ öffnet das zweite Fenster; dessen Adresse geht an `to` */
    const openViaRegie = async (name: string, to: Page) => {
      await page.goto('/demo');
      const popup = page.waitForEvent('popup');
      await page.getByRole('button', { name: `Link von ${name} öffnen` }).click();
      const second = await popup;
      await second.waitForURL(/\/b\/[A-Za-z0-9_-]{43}$/);
      const href = new URL(second.url()).pathname;
      await second.close();
      await to.goto(href);
    };

    await test.step('Schritt 3: Regie öffnet Tom Webers Beitrag per Link, mit Vorschau, er sendet nicht', async () => {
      const cdp = await context.newCDPSession(tom);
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
      await tom.setViewportSize({ width: 390, height: 900 });
      await openViaRegie('Tom Weber', tom);
      await expect(
        tom.getByRole('heading', {
          level: 1,
          name: 'Hollmann Antriebe bittet Sie um einen Beitrag',
        }),
      ).toBeVisible();
      await expect(tom.locator('[data-slot="app-shell"]')).toHaveCount(0);
      await tom.getByRole('button', { name: 'Code senden' }).click();
      await expect(tom.getByLabel('Code aus der Mail')).toBeVisible();
      await tom.getByLabel('Code aus der Mail').fill(await codeFor('tom'));
      await tom.getByRole('button', { name: 'Weiter' }).click();
      await tom.getByRole('button', { name: 'Passkey anlegen' }).click();
      await expect(
        tom.getByRole('heading', {
          level: 1,
          name: 'Ihr Beitrag zum Termin am 04.12.: Machbarkeit 6 Wochen Lieferzeit',
        }),
      ).toBeVisible();
      // Nur seine Anfrage (T3-05), nicht die von Lea Brandt
      await expect(tom.locator('[data-slot="contribution-request"]')).toHaveCount(1);
      await expect(tom.getByText('Kupferentwicklung')).toHaveCount(0);
      await tom.getByLabel('Lieferzeit mit 12-Monats-Prognose (Wochen)').fill('6');
      await tom.getByLabel('Ab wann').fill('Q2 2027');
      await expect(tom.getByText('6 Wochen, Q2 2027')).toBeVisible();
      expect(
        await tom.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await shot(tom, '3-beitrag-390');
    });

    await test.step('Schritt 4: Mi 25.11., Reziproq erinnert Tom Weber, Lea Brandt und Jonas Feld (Erledigt)', async () => {
      // K3-f.1: Sprungmarke Mi 25.11., 08:00; unterwegs läuft um 06:00 „Beiträge nachhalten“ (K3-c.4)
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto('/demo');
      await expect(page.getByRole('heading', { level: 1, name: 'Demo-Regie' })).toBeVisible();
      // Unterwegs laufen alle Läufe der Demo wirklich (Triage, Briefing, …); neben den anderen
      // E2E-Tests dauert das länger als die üblichen 5 Sekunden
      const ran = { timeout: 180_000 };
      await page
        .getByRole('button', { name: 'Mi 25.11., 08:00 · Beiträge und Erinnerungen' })
        .click();
      await expect(page.getByText(/^Uhr auf Mi 25\.11\., 08:00/)).toBeVisible(ran);

      await page.goto('/erledigt');
      const main = page.locator('#inhalt');
      for (const text of [
        'Tom Weber an den Beitrag „Machbarkeit 6 Wochen Lieferzeit“ zum JBP mit Rheintal Elektronik erinnert, als Nachricht von Reziproq',
        'Lea Brandt an den Beitrag „Kupferentwicklung“ zum JBP mit Rheintal Elektronik erinnert, als Nachricht von Reziproq',
        'Jonas Feld an den Beitrag „Bedarf 2028“ zum JBP mit Rheintal Elektronik erinnert, über die Aufgabe',
      ]) {
        await expect(main.getByText(text)).toBeVisible();
      }
      await expect(main.getByText('3 Erinnerungen an Beiträge')).toBeVisible();
      // Die Mails warten eine Stunde in der Ausgangspost: bis dahin zurücknehmbar (E-K3-20)
      // Nur die Zeilen des Tages; rechts steht „Beiträge nachhalten“ zusätzlich mit seiner Stufe
      const rows = main
        .getByRole('region', { name: 'Heute' })
        .locator('[data-slot="row"]')
        .filter({ hasText: 'Beiträge nachhalten' });
      await expect(rows).toHaveCount(3);
      await expect(rows.getByRole('button', { name: 'Zurücknehmen' })).toHaveCount(3);
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForLoadState('networkidle');
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await shot(page, `4-erledigt-${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
    });

    await test.step('Schritt 4: Lea Brandt liefert die Kupferentwicklung über ihren Link', async () => {
      const lea = await context.newPage();
      const cdp = await context.newCDPSession(lea);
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
      await lea.setViewportSize({ width: 390, height: 900 });
      await lea.goto(await mailLink('lea'));
      await lea.getByRole('button', { name: 'Code senden' }).click();
      await expect(lea.getByLabel('Code aus der Mail')).toBeVisible();
      await lea.getByLabel('Code aus der Mail').fill(await codeFor('lea'));
      await lea.getByRole('button', { name: 'Weiter' }).click();
      await lea.getByRole('button', { name: 'Passkey anlegen' }).click();
      await expect(lea.locator('[data-slot="contribution-request"]')).toHaveCount(1);
      await lea.getByLabel('Kupferanteil am Preis (%)').fill('38');
      await lea.getByLabel('Basis und Schwelle').fill('Basis 10/2026 reicht, Schwelle 5 % passt');
      await lea.getByRole('button', { name: 'Beitrag senden' }).click();
      await expect(
        lea.getByRole('heading', { level: 1, name: /^Beitrag gesendet am / }),
      ).toBeVisible();
      await lea.close();

      // Bei Jan-Luka: Rheintal 3 von 4, Lea Brandts Beitrag liegt vor
      await page.goto(`/termine/${jbp}?phase=vorbereiten`);
      const main = page.locator('#inhalt');
      await expect(
        main
          .getByRole('region', { name: 'Das Wichtigste' })
          .getByRole('img', { name: 'Beiträge: ihr 2 von 3, Rheintal Elektronik 3 von 4' }),
      ).toBeVisible();
      const agenda = main.getByRole('region', { name: 'Agenda · geteilt' });
      await expect(agenda).not.toContainText('angefragt · Lea Brandt');
      await expect(agenda).toContainText('angefragt · Tom Weber');
      await shot(page, '4-vorbereiten-1440');
    });

    await test.step('Schritt 4: Mia Kuhn lädt zusätzlich den Kapazitätsplan hoch, Reziproq ordnet zu', async () => {
      // E-K3-26 (K3-d.2): mit ihrem Konto auf der Terminseite von Rheintal; die Rolle in der Regie
      // kommt mit K3-f
      const { hollmannSuppliers } = await import('../../../packages/db/src/index.js');
      const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
      const { rheintalCapacityPlan } = (await import(
        new URL('../../api/dist/testing/sample-files.js', import.meta.url).href
      )) as { rheintalCapacityPlan: () => Uint8Array };
      const miaContext = await browser.newContext({
        locale: 'de-DE',
        viewport: { width: 390, height: 900 },
      });
      const mia = await miaContext.newPage();
      await useRealApi(miaContext, mia);
      await mia.goto('/demo/als/rheintal-mia-kuhn');
      await expect(mia).not.toHaveURL(/\/demo\/als\//);
      await mia.goto(`/kunden/${rheintal?.relationshipId}/umsetzung/termine/${jbp}`);
      const group = mia.locator('#inhalt').getByRole('region', { name: 'Unterlagen' });
      // Den Qualitätsbericht von Tom Weber sieht Rheintal schon (Seed, geteilt)
      await expect(group).toContainText('Qualitätsbericht Oktober 2026');
      await group.locator('input[type="file"]').setInputFiles({
        name: 'Rheintal_Kapazitaet_2028.pptx',
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        buffer: Buffer.from(rheintalCapacityPlan()),
      });
      await expect(group).toContainText(
        'PowerPoint · 5 von 6 Folien · Punkt 6 · zugeordnet von Reziproq · Folie 3: Schrift ersetzt, prüfen',
      );
      await expect(group.getByText('geteilt').first()).toBeVisible();
      expect(
        await mia.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await group.scrollIntoViewIfNeeded();
      await shot(mia, '4-mia-390', false);
      await miaContext.close();

      // Bei Jan-Luka: geteilt in den Unterlagen, Punkt 6 von Rheintal liegt mit der Datei vor
      await page.goto(`/termine/${jbp}?phase=vorbereiten`);
      const main = page.locator('#inhalt');
      const documents = main.getByRole('region', { name: 'Unterlagen' });
      await expect(documents).toContainText('Kapazitätsplan 2028');
      await expect(documents).toContainText('Qualitätsbericht Oktober 2026');
      await expect(main.getByRole('region', { name: 'Agenda · geteilt' })).toContainText(
        'Beitrag von Rheintal Elektronik: Kapazitätsplan 2028 von Mia Kuhn vom 25.11.',
      );
      await documents.scrollIntoViewIfNeeded();
      await shot(page, '4-unterlagen-1440', false);
    });

    await test.step('Schritt 5: Fr 27.11., 12:05, Frist erreicht: Deck mit 11 Folien, 2 Lücken', async () => {
      // K3-f.1: Sprungmarke „Frist erreicht“ (Fr 27.11., 12:05); „Deck bauen“ läuft an jedem
      // Haltepunkt der Uhr (K3-d.3), nach der Frist entsteht das Deck
      const ran = { timeout: 180_000 };
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto('/demo');
      await page.getByRole('button', { name: 'Fr 27.11., 12:05 · Frist erreicht' }).click();
      await expect(page.getByText(/^Uhr auf Fr 27\.11\., 12:05/)).toBeVisible(ran);

      await page.goto(`/termine/${jbp}/deck`);
      const main = page.locator('#inhalt');
      await expect(main.getByRole('heading', { level: 1, name: 'Deck fürs JBP' })).toBeVisible();
      await expect(
        main.getByText(
          'Deck fürs JBP · 11 Folien und 9 Seiten aus Uploads · Version 1, Entwurf · erstellt am Fr 27.11., 12:05 aus 7 Beiträgen',
        ),
      ).toBeVisible();
      // K3-d.4: Als Nächstes ist das Prüfen und Teilen; die Prüfung findet den Spend auf Folie 3
      await expect(
        main.getByRole('heading', {
          name: 'Deck prüfen und teilen: Reziproq hat nichts Privates gefunden, eine Folie solltest du ansehen',
        }),
      ).toBeVisible();
      await expect(main.getByRole('region', { name: 'Geprüft vor dem Teilen' })).toContainText(
        'Folie 6 Machbarkeit 6 Wochen Lieferzeit, Folie 10 Bedarf 2028',
      );
      const list = main.getByRole('region', { name: 'Folien' });
      await expect(list.getByRole('link')).toHaveCount(11);
      await expect(list.getByText('Lücke')).toHaveCount(2);
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForLoadState('networkidle');
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await shot(page, `5-deck-${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      // Folie 4: Liefertreue als Säulen mit Ziellinie; Folie 9: Kapazitätsplan als Textseiten
      await list.getByRole('link', { name: /Liefertreue/ }).click();
      await expect(main.getByRole('region', { name: 'Folie 4' })).toContainText(
        'Liefertreue im Oktober 94 %, Ziel 97 %.',
      );
      await shot(page, '5-folie-4-1440', false);
      await list.getByRole('link', { name: /Kapazitätsplan 2028/ }).click();
      await expect(main.getByRole('region', { name: 'Folie 9' })).toContainText(
        'Schrift ersetzt: Rheintal Sans. Bitte prüfen.',
      );
      // Erledigt: Reziproq hat das Deck für Jan-Luka gebaut, rücknehmbar
      await page.goto('/erledigt');
      await expect(
        page
          .locator('#inhalt')
          .getByText(
            'Deck zum JBP mit Rheintal Elektronik gebaut: 11 Folien, 2 Lücken, als Entwurf',
          ),
      ).toBeVisible();
    });

    await test.step('T3-I12: Schritt 6: Folie 3 anpassen und teilen; Rheintal sieht Version 1 ohne Spend', async () => {
      // K3-f.1: Sprungmarke Mo 30.11., 07:30, wie im Drehbuch
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto('/demo');
      await page.getByRole('button', { name: 'Mo 30.11., 07:30 · Deck teilen' }).click();
      await expect(page.getByText(/^Uhr auf Mo 30\.11\., 07:30/)).toBeVisible({ timeout: 180_000 });
      await page.goto(`/termine/${jbp}/deck`);
      const main = page.locator('#inhalt');
      const checked = main.getByRole('region', { name: 'Geprüft vor dem Teilen' });
      await expect(checked).toContainText('Folie 3: Spend');
      // K4-a.3: Wertzahlen im Seed, wie in der Vorlage J-Deck „74 von 100 T€ gesichert“
      await expect(checked).toContainText('Folie 3: EBIT gesichert 2026: 74 von 100 T€');
      await main.getByRole('button', { name: 'Folie 3 anpassen und teilen' }).click();
      const dialog = page.getByRole('dialog', { name: 'So teilen' });
      await expect(dialog).toContainText('Geht an Rheintal Elektronik · Version 1');
      await expect(dialog).toContainText('ohne Sprechernotizen');
      await shot(page, '6-teilen-1440', false);
      await page.setViewportSize({ width: 390, height: 1000 });
      await shot(page, '6-teilen-390', false);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await dialog.getByRole('button', { name: 'Teilen' }).click();
      await expect(
        main.getByRole('heading', { name: 'Version 1 ist mit Rheintal Elektronik geteilt' }),
      ).toBeVisible();
      await expect(main.getByText('Geteilt. Rheintal Elektronik sieht Version 1.')).toBeVisible();
      await shot(page, '6-geteilt-1440');

      // Rheintal: die geteilte Fassung auf der eigenen Terminseite, nur lesen (E-K3-25)
      const { hollmannSuppliers } = await import('../../../packages/db/src/index.js');
      const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
      const miaContext = await browser.newContext({
        locale: 'de-DE',
        viewport: { width: 390, height: 900 },
      });
      const mia = await miaContext.newPage();
      await useRealApi(miaContext, mia);
      await mia.goto('/demo/als/rheintal-mia-kuhn');
      await expect(mia).not.toHaveURL(/\/demo\/als\//);
      await mia.goto(`/kunden/${rheintal?.relationshipId}/umsetzung/termine/${jbp}`);
      const deck = mia
        .locator('#inhalt')
        .getByRole('region', { name: /^Deck · Version 1, geteilt am/ });
      await expect(deck.locator('[data-slot="row"]')).toHaveCount(11);
      await expect(deck).not.toContainText('Spend 20');
      await expect(deck).not.toContainText('T€');
      await expect(deck).toContainText('Beitrag fehlt · Tom Weber');
      expect(
        await mia.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await deck.scrollIntoViewIfNeeded();
      await shot(mia, '6-rheintal-390', false);
      await miaContext.close();
    });

    await test.step('Schritt 7: Fr 04.12., 10:30, „Präsentation starten“, Entscheidung und Zusage festhalten', async () => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      const main = page.locator('#inhalt');
      // Vor dem Termin übernimmt Jan-Luka die Ziele in Vorbereiten; so steht Ziel 1 im Termin
      await page.goto(`/termine/${jbp}?phase=vorbereiten`);
      await main
        .getByRole('region', { name: 'Ziele für das Gespräch' })
        .getByRole('button', { name: 'Ziele übernehmen' })
        .click();
      await expect(main.getByRole('button', { name: 'Ziele übernehmen' })).toHaveCount(0);
      // K3-f.1: Sprungmarke Fr 04.12., 10:30 (Im Termin)
      await page.goto('/demo');
      await page.getByRole('button', { name: 'Fr 04.12., 10:30 · Im Termin' }).click();
      await expect(page.getByText(/^Uhr auf Fr 04\.12\., 10:30/)).toBeVisible({ timeout: 300_000 });

      await page.goto(`/termine/${jbp}`);
      const phases = main.getByRole('navigation', { name: 'Phase des Termins' });
      await expect(phases.getByRole('link', { name: 'Im Termin (jetzt)' })).toHaveAttribute(
        'aria-current',
        'step',
      );
      const popup = page.waitForEvent('popup');
      await main
        .locator('[data-slot="next-card"]')
        .getByRole('button', { name: 'Präsentation starten' })
        .click();
      const slides = await popup;
      await expect(page).toHaveURL(new RegExp(`/moderation/${jbp}$`));
      await expect(slides).toHaveTitle('Reziproq · Folien');

      // Moderatoransicht: Punkt 3 ist dran, auf dem geteilten Bildschirm die Lücke zu Punkt 3
      const moderator = page.locator('#inhalt');
      await expect(
        page.getByRole('heading', { level: 1, name: 'JBP mit Rheintal Elektronik' }),
      ).toBeVisible();
      await expect(page.getByText('Transkript: an')).toBeVisible();
      const agenda = moderator.getByRole('region', { name: 'Agenda' });
      await expect(agenda.locator('[aria-current="step"]')).toContainText(
        'Prognose, Preis und Lieferzeit',
      );
      await expect(agenda.locator('[aria-current="step"]')).toContainText('25 Min. von 25 übrig');
      await expect(moderator.getByRole('region', { name: 'Folie 6' })).toContainText(
        'Beitrag fehlt · Tom Weber',
      );
      await expect(page.getByText('Folienfenster offen')).toBeVisible();
      await expect(slides.getByRole('region', { name: 'Folie 6' })).toBeVisible();
      // Nur auf dem eigenen Bildschirm: Ziel 1 mit Stand und die Fragen aus der Vorbereitung
      const own = moderator.getByRole('region', {
        name: 'Nur auf deinem Bildschirm · aus der Vorbereitung',
      });
      await expect(own).toContainText('Ziel 1');
      await expect(own).toContainText('Prognose gegen Preis und Lieferzeit');
      await expect(own).toContainText('Stand: noch nichts festgehalten');
      await expect(own).toContainText('Wie verbindlich ist eure Prognose?');
      await expect(slides.getByText('Wie verbindlich ist eure Prognose?')).toHaveCount(0);

      // Eine Entscheidung und eine Zusage festhalten (J-Moderation)
      await moderator
        .getByRole('group', { name: 'Art des Punkts' })
        .getByText('Entscheidung')
        .click();
      await moderator
        .getByLabel('Was ist entschieden')
        .fill('Hollmann teilt ab Januar eine rollierende Prognose für 12 Monate.');
      await moderator.getByLabel('Wer entschied').selectOption({ label: 'Sara Ost' });
      await moderator.getByRole('button', { name: 'Festhalten' }).click();
      await expect(moderator.getByText('Entscheidung festgehalten.')).toBeVisible();
      await moderator.getByRole('group', { name: 'Art des Punkts' }).getByText('Zusage').click();
      await moderator
        .getByLabel('Neue Zusage')
        .fill('Rheintal prüft 1,5 % Preis und 6 Wochen Lieferzeit ab Q2 2027');
      await moderator.getByLabel('Wer', { exact: true }).selectOption({ label: 'Tom Weber' });
      await moderator.getByLabel('Bis', { exact: true }).fill('2026-12-12');
      await moderator.getByRole('button', { name: 'Festhalten' }).click();
      await expect(moderator.getByText('Zusage festgehalten.')).toBeVisible();
      await expect(own).toContainText('Stand: 1 Entscheidung, 1 Zusage festgehalten');
      const recent = moderator.getByRole('region', { name: 'Zuletzt festgehalten' });
      await expect(recent).toContainText(
        'Rheintal Elektronik · Tom Weber · bis 12.12.2026 · Punkt 3',
      );
      await expect(recent).toContainText('Sara Ost · beide Seiten · Punkt 3');
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForLoadState('networkidle');
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, `7-moderation-${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
      await slides.setViewportSize({ width: 1280, height: 800 });
      await shot(slides, '7-folien-1280', false);

      // Weiter blättern: das Folienfenster folgt
      await moderator.getByRole('button', { name: 'Weiter zu Folie 7' }).click();
      await expect(slides.getByRole('region', { name: 'Folie 7' })).toBeVisible();
      // Beenden fragt auf der Seite (E-K3-32): hier nur die Präsentation, der Termin läuft weiter
      await page.getByRole('button', { name: 'Beenden' }).click();
      const ending = page.getByRole('group', { name: 'Was endet?' });
      await expect(ending.getByRole('button', { name: 'Termin beendet' })).toBeVisible();
      await ending.getByRole('button', { name: 'Nur die Präsentation' }).click();
      await expect(page).toHaveURL(new RegExp(`/termine/${jbp}$`));
      await expect(main.getByRole('region', { name: 'Festgehalten · 2' })).toBeVisible();
      // Zustimmung zum Transkript: alle sieben mit der Einladung (E-K3-31)
      await expect(main.getByRole('region', { name: 'Zustimmung zum Transkript' })).toContainText(
        'Alle 7 haben zugestimmt.',
      );
      await expect(slides.getByText('Präsentation beendet')).toBeVisible();
      await slides.close();
    });

    await test.step('T3-I14, T3-I15: Schritt 8: Regie „Termin beenden (Transkript)“: Danach mit 9 festgehaltenen und 3 ergänzten Punkten', async () => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto('/demo');
      await page.getByRole('button', { name: 'Termin beenden (Transkript)' }).click();
      await expect(
        page.getByText(
          /^JBP Rheintal um 11:51 beendet, Uhr auf Fr 04\.12\., 12:05\. Transkript übernommen/,
        ),
      ).toBeVisible({ timeout: 120_000 });

      await page.goto(`/termine/${jbp}`);
      const main = page.locator('#inhalt');
      const phases = main.getByRole('navigation', { name: 'Phase des Termins' });
      await expect(phases.getByRole('link', { name: 'Danach (jetzt)' })).toHaveAttribute(
        'aria-current',
        'step',
      );
      await expect(main.getByText(/10:02 bis 11:51/)).toBeVisible();
      // Als Nächstes (Termin-Ergebnisse): Ergänzungen prüfen, 9 Punkte festgehalten. Seit K3-f.3b
      // kommen die Ergänzungen aus der Aufzeichnung mit dem Modell (E-K3-38): drei statt der vier der
      // Vorlage; die Frage zur Freigabe der Muster sieht das Modell nicht als offen
      await expect(
        main.getByRole('heading', {
          name: '3 Ergänzungen aus dem Transkript prüfen, dann das Protokoll teilen',
        }),
      ).toBeVisible();
      await expect(
        main.getByText(
          /^9 Punkte habt ihr im Termin festgehalten\. Reziproq hat im Transkript drei weitere gefunden/,
        ),
      ).toBeVisible();
      // T3-11: 9 festgehaltene und 3 ergänzte Punkte, jede Ergänzung mit Zitat und Uhrzeit
      await expect(
        main.getByText(
          '12 Punkte: 2 Entscheidungen, 8 Zusagen, 1 offene Frage, 1 Änderung an einer Zusage. Rheintal Elektronik trägt 5 Zusagen, ihr 2, eine tragen beide Seiten gemeinsam.',
        ),
      ).toBeVisible();
      const additions = main.locator('#ergaenzungen');
      await expect(
        additions.getByText('Aus dem Transkript ergänzt · 3 · Entwurf von Reziproq'),
      ).toBeVisible();
      for (const line of [
        '„Den 8D-Bericht habt ihr seit Freitag im Portal.“ · Tom Weber, 10:14',
        '„Das Laminat kommt aus zwei Werken, das kläre ich.“ · Lea Brandt, 11:09',
        '„Das Lager probieren wir ab dem zweiten Quartal, einverstanden.“ · Mia Kuhn, 11:38',
      ]) {
        await expect(additions.getByText(line)).toBeVisible();
      }
      // T3-14: Ziel-Abgleich nur für euch
      await expect(main.getByText(/^teilweise: /).first()).toBeVisible();
      // Die Begründung formuliert das Modell (Aufzeichnung, E-K3-38)
      // Die Begründung formuliert das Modell (Aufzeichnung, E-K3-38)
      await expect(main.getByText(/^erreicht: Lea Brandt sagt ein Angebot/)).toBeVisible();
      await expect(
        main.getByText(
          'Der Abgleich mit euren Zielen ist nur für euch und geht nicht ins Protokoll.',
        ),
      ).toBeVisible();
      await expect(
        main.getByRole('region', {
          name: 'Zusagen · 7 · gehen nach Bestätigung durch Rheintal Elektronik in die Akte',
        }),
      ).toBeVisible();
      const next = main.getByRole('region', { name: 'So geht es weiter' });
      await expect(next).toContainText('Tom Weber, Lea Brandt, Mia Kuhn per Link');
      await expect(main.getByRole('region', { name: 'Bleibt bei euch' })).toContainText(
        '2 private Notizen an festgehaltenen Punkten',
      );
      await expect(main.getByRole('region', { name: 'Bleibt bei euch' })).toContainText(
        'Transkript, Rohtext privat bis 04.03.2027',
      );
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForLoadState('networkidle');
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, `8-danach-${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });

      // Rheintal sieht Danach nicht (nur Käufer)
      const { hollmannSuppliers } = await import('../../../packages/db/src/index.js');
      const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
      const miaContext = await browser.newContext({ locale: 'de-DE' });
      const mia = await miaContext.newPage();
      await useRealApi(miaContext, mia);
      await mia.goto('/demo/als/rheintal-mia-kuhn');
      await expect(mia).not.toHaveURL(/\/demo\/als\//);
      await mia.goto(`/kunden/${rheintal?.relationshipId}/umsetzung/termine/${jbp}`);
      await expect(mia.locator('#inhalt')).not.toContainText('Ziel-Abgleich');
      await expect(mia.locator('#inhalt')).not.toContainText('Aus dem Transkript ergänzt');
      await expect(mia.locator('#inhalt')).not.toContainText('Den 8D-Bericht habt ihr');
      await miaContext.close();
    });

    await test.step('Schritt 9: drei Ergänzungen übernehmen, So teilen; Links an Tom Weber, Lea Brandt, Mia Kuhn, Rheintal sieht das Protokoll', async () => {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(`/termine/${jbp}`);
      const main = page.locator('#inhalt');
      const accept = main.locator('#ergaenzungen').getByRole('button', { name: /übernehmen$/ });
      await expect(accept).toHaveCount(3);
      // K3-f.3b (E-K3-34): Lea Brandts Zusage zum Laminat nennt keine Frist; Jan-Luka trägt sie ein
      const due = main.locator('#ergaenzungen').getByLabel('Bis');
      await expect(due).toHaveCount(1);
      await due.fill('2026-12-18');
      for (const left of [2, 1, 0]) {
        await accept.first().click();
        await expect(accept).toHaveCount(left);
      }
      // E-K3-34: erst jetzt führt Als Nächstes zum Teilen
      await expect(
        main.getByRole('heading', { name: 'Protokoll mit Rheintal Elektronik teilen' }),
      ).toBeVisible();
      await expect(
        main.getByText(
          '12 Punkte gehen ins Protokoll; Tom Weber, Lea Brandt und Mia Kuhn bestätigen die Zusagen per Link.',
        ),
      ).toBeVisible();
      await main.getByRole('button', { name: 'So teilen' }).click();
      const dialog = page.getByRole('dialog', { name: 'So teilen' });
      await expect(dialog).toContainText('Geht an Rheintal Elektronik · Protokoll');
      await expect(dialog).toContainText('12 Punkte');
      await expect(dialog).toContainText('ohne interne Punkte und Notizen');
      const who = dialog.getByRole('region', { name: 'Wer bestätigt' });
      await expect(who.locator('[data-slot="row"]')).toHaveCount(3);
      await expect(who).toContainText('Tom Weber');
      await expect(who).toContainText('Lea Brandt');
      await expect(who).toContainText('Mia Kuhn');
      // E-K3-35: die Änderung am 8D-Bericht wird mit dem Teilen gebucht
      await expect(dialog.getByRole('region', { name: 'Mit dem Teilen gebucht' })).toContainText(
        '8D-Bericht Charge 4711: erledigt',
      );
      await shot(page, '9-teilen-1440', false);
      await page.setViewportSize({ width: 390, height: 1000 });
      await shot(page, '9-teilen-390', false);
      await page.setViewportSize({ width: 1440, height: 1000 });
      await dialog.getByRole('button', { name: 'Teilen' }).click();
      await expect(
        main.getByRole('heading', { name: 'Das Protokoll ist mit Rheintal Elektronik geteilt' }),
      ).toBeVisible();
      await expect(
        main.getByText('Geteilt. Tom Weber, Lea Brandt und Mia Kuhn bekommen je einen Link.'),
      ).toBeVisible();
      const links = main.getByRole('region', { name: 'Links zum Bestätigen' });
      await expect(links.locator('[data-slot="row"]')).toHaveCount(3);
      await expect(links.getByText('offen')).toHaveCount(3);
      await expect(main.getByRole('region', { name: 'So geht es weiter' })).toContainText(
        'Tom Weber offen, Lea Brandt offen, Mia Kuhn offen',
      );
      // E-K3-36: der Termin ist abgeschlossen, Notizen auswerten gibt es nicht mehr
      await expect(main.getByRole('button', { name: 'Notizen auswerten' })).toHaveCount(0);
      await expect(main.getByText('Frühere Erfassung zu diesem Termin')).toHaveCount(0);
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForLoadState('networkidle');
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, `9-geteilt-${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });

      // T3-13: je Person des Lieferanten im Termin ein Link per Mail
      if (!testApp) throw new Error('Die API für den Test läuft nicht.');
      const { hollmann, hollmannSuppliers, sql } = await import(
        '../../../packages/db/src/index.js'
      );
      const mails = (
        await testApp.adminDb.execute<{ recipient: string }>(sql`
        select distinct email_recipient as recipient from outbox_event
        where org_id = ${hollmann.org.id} and email_template = 'confirm_link'
          and email_title like ${'%aus dem JBP am 04.12.'}`)
      ).rows.map((row) => row.recipient.split('@')[0]);
      expect(mails.sort()).toEqual(['lea-brandt', 'mia-kuhn', 'tom-weber']);

      // Rheintal: das Protokoll auf der eigenen Terminseite, ohne Zitate, Notizen und Internes
      const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
      const miaContext = await browser.newContext({
        locale: 'de-DE',
        viewport: { width: 390, height: 900 },
      });
      const mia = await miaContext.newPage();
      await useRealApi(miaContext, mia);
      await mia.goto('/demo/als/rheintal-mia-kuhn');
      await expect(mia).not.toHaveURL(/\/demo\/als\//);
      await mia.goto(`/kunden/${rheintal?.relationshipId}/umsetzung/termine/${jbp}`);
      const protocol = mia
        .locator('#inhalt')
        .getByRole('region', { name: /^Protokoll · geteilt am 04\.12\./ });
      await expect(protocol.locator('[data-slot="row"]')).toHaveCount(12);
      await expect(protocol).toContainText('8D-Bericht Charge 4711: erledigt');
      await expect(protocol).not.toContainText('Den 8D-Bericht habt ihr');
      await expect(mia.locator('#inhalt')).not.toContainText('Preisgrenze');
      await expect(mia.locator('#inhalt')).toContainText(
        'Ihre Zusagen bestätigen Sie über den Link in Ihrer Mail.',
      );
      expect(
        await mia.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBe(0);
      await protocol.scrollIntoViewIfNeeded();
      await shot(mia, '9-rheintal-390', false);
      await miaContext.close();
    });

    await test.step('Schritt 10: Regie öffnet Tom Webers Link, er bestätigt seine sechs Zusagen; sie stehen in der Akte', async () => {
      // E-K3-37: über den echten Link. Ein Passkey gilt je Link (BL-01): Code aus der Mail, dann ein
      // neuer Passkey im selben Fenster
      await openViaRegie('Tom Weber', tom);
      await tom.getByRole('button', { name: 'Code senden' }).click();
      // Erst wenn das Feld da ist, liegt der neue Code in der Ausgangspost
      await expect(tom.getByLabel('Code aus der Mail')).toBeVisible();
      await tom.getByLabel('Code aus der Mail').fill(await codeFor('tom'));
      await tom.getByRole('button', { name: 'Weiter' }).click();
      await tom.getByRole('button', { name: 'Passkey anlegen' }).click();
      await expect(
        tom.getByRole('heading', {
          level: 1,
          name: 'Hollmann Antriebe hat 6 Zusagen aus dem Termin am 04.12. eingetragen',
        }),
      ).toBeVisible();
      await expect(
        tom.getByText(/^Festgehalten im Termin „JBP mit Rheintal Elektronik“ am 04\.12\./),
      ).toBeVisible();
      await shot(tom, '10-bestaetigen-390');
      await tom.getByRole('button', { name: 'Alle sechs bestätigen' }).click();
      await expect(tom.getByText(/^Bereits bestätigt am /)).toBeVisible();
      await tom.close();

      // Jan-Luka: der Link steht als bestätigt, die Zusagen in der Akte mit Herkunft „Termin 04.12.“
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(`/termine/${jbp}`);
      const main = page.locator('#inhalt');
      const links = main.getByRole('region', { name: 'Links zum Bestätigen' });
      await expect(
        links.locator('[data-slot="row"]').filter({ hasText: 'Tom Weber' }),
      ).toContainText('bestätigt');
      const { hollmannSuppliers } = await import('../../../packages/db/src/index.js');
      const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
      await page.goto(`/beziehungen/${rheintal?.relationshipId}`);
      const commitments = main.getByRole('region', { name: /^Zusagen · / });
      // Toms Zusagen sind beidseitig bestätigt („offen“), die von Lea Brandt und Mia Kuhn warten noch
      await expect(
        commitments.getByRole('link', {
          name: /^Liefertreue-Bericht monatlich bis zum 5\. Werktag/,
        }),
      ).toHaveAccessibleName(
        /Tom Weber · bis 08\.01\. · Termin 04\.12\. · von euch eingetragen offen$/,
      );
      await expect(
        commitments.getByRole('link', { name: /^Angebot Preisgleitklausel Kupfer/ }),
      ).toHaveAccessibleName(
        /Termin 04\.12\. · von euch eingetragen Rheintal Elektronik bestätigt noch$/,
      );
      // Der Spiegel hat sich mit dem Teilen bewegt (8D-Bericht erledigt: Rheintal 78 auf 80 %); die neuen
      // Zusagen zählen, sobald sie fällig sind (ZQ-01 Regel 2)
      await expect(
        main.getByRole('img', {
          name: 'Gehaltene Zusagen 2026: ihr 90 %, Rheintal Elektronik 80 %',
        }),
      ).toBeVisible();
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForLoadState('networkidle');
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, `10-akte-${width}`);
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
    });

    // T1-DM3: „Zurücksetzen“ gibt den Stand von Schritt 1 zurück; der zweite Durchlauf läuft gleich
    await test.step('Zurücksetzen: wieder der Stand vom Mo 23.11., 07:30', async () => {
      await page.goto('/demo');
      await page.getByRole('button', { name: 'Zurücksetzen' }).click();
      await page.getByRole('button', { name: 'Ja, zurücksetzen' }).click();
      await expect(page.getByText('Zurückgesetzt auf Mo 23.11., 07:30.')).toBeVisible({
        timeout: 120_000,
      });
    });
  }
});

/**
 * E-K3-38: die Aufzeichnungen des Laufs als Datei im Repo (packages/db), sortiert und formatiert; der
 * Seed lädt sie, Abspielen findet sie in Vorschau und E2E
 */
/**
 * Was Kapitel 3 das Modell fragt (E-K3-38). Hinweise und Zusammenfassungen aus den Läufen der Regie
 * gehören zu anderen Kapiteln; aufgezeichnet würden sie dort die Texte von Drehbuch K1 und K2 ändern.
 */
const k3Features = ['contribution_request', 'pre_read', 'meeting_capture'];

async function writeRecordings(adminDb: Database, orgs: string[]) {
  const { recordingsSource, sql } = await import('../../../packages/db/src/index.js');
  const rows = (
    await adminDb.execute<{
      org_id: string;
      feature: string;
      input_hash: string;
      response: unknown;
      model_id: string;
    }>(sql`select org_id, feature, input_hash, response, model_id from model_call_recording
      where org_id in ${orgs} and feature in ${k3Features}`)
  ).rows;
  const file = fileURLToPath(
    new URL('../../../packages/db/src/hollmann-aufzeichnungen-k3.ts', import.meta.url),
  );
  writeFileSync(
    file,
    recordingsSource(
      'k3Recordings',
      rows.map((row) => ({
        orgId: row.org_id,
        feature: row.feature,
        inputHash: row.input_hash,
        response: row.response,
        modelId: row.model_id,
      })),
      { chapter: 'Drehbuch K3', recordedOn: new Date().toISOString().slice(0, 10) },
    ),
  );
  execFileSync('npx', ['biome', 'format', '--write', file], { stdio: 'inherit' });
  // Bericht des Laufs: Modus der Organisationen und die Aufrufe je Funktion und Ergebnis
  const modes = (
    await adminDb.execute<{ ai_mode: string; count: number }>(
      sql`select ai_mode, count(*)::int as count from organization where id in ${orgs} group by 1`,
    )
  ).rows;
  const calls = (
    await adminDb.execute<{ feature: string; outcome: string; model_id: string; count: number }>(
      sql`select feature, outcome, model_id, count(*)::int as count from model_call
        where org_id in ${orgs} group by 1, 2, 3 order by 1, 2`,
    )
  ).rows;
  console.log(`Aufzeichnungen: ${rows.length} in ${file}`);
  console.log(`Modus: ${modes.map((row) => `${row.ai_mode} ${row.count}`).join(', ')}`);
  for (const row of calls) {
    console.log(`Aufruf: ${row.feature} · ${row.outcome} · ${row.model_id} · ${row.count}`);
  }
}

/** Link und Code stehen nur in den Mails an die Person (Ausgangspost) */
async function mailLink(person: 'tom' | 'lea') {
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { hollmann, sql } = await import('../../../packages/db/src/index.js');
  const [row] = (
    await testApp.adminDb.execute<{ link: string }>(sql`
      select email_link as link from outbox_event
      where org_id = ${hollmann.org.id} and email_template = 'contribution_link'
        and email_recipient like ${`${person}%`}
      order by id desc limit 1`)
  ).rows;
  return row?.link ?? '';
}

async function codeFor(person: 'tom' | 'lea') {
  if (!testApp) throw new Error('Die API für den Test läuft nicht.');
  const { hollmann, sql } = await import('../../../packages/db/src/index.js');
  const [row] = (
    await testApp.adminDb.execute<{ code: string }>(sql`
      select email_title as code from outbox_event
      where org_id = ${hollmann.org.id} and email_template = 'confirm_code'
        and email_recipient like ${`${person}%`}
      order by id desc limit 1`)
  ).rows;
  return row?.code ?? '';
}
