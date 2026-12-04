import { expect, type Page, type TestInfo, test } from '@playwright/test';
import { fakeZitadel } from './fake-zitadel.js';

// Browsertests zu docs/specs/LIF-02.md: Kunden, Akte und Wechsel zu einem anderen Kunden auf der
// Lieferantenseite (seit LP-01, K5-b.2, die Akte mit drei Sichten statt der Reiter). Die API ist
// nachgebaut; Screenshots breit und schmal.

test.use({ locale: 'de-DE' });

const idA = '0190a0a0-0000-7000-8000-00000000000a';
const idB = '0190a0a0-0000-7000-8000-00000000000b';

async function mockSupplier(page: Page) {
  await fakeZitadel(page);
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        name: 'Sven Ludwig',
        firstName: 'Sven',
        email: 'sven@example.com',
        organization: { id: 'org-3', name: 'Test-Lieferant (Demo)' },
        supportView: false,
        orgRole: 'admin',
        permissions: {
          viewOrganizationSettings: true,
          viewBuyerAreas: false,
          viewSuppliers: false,
          viewCustomers: true,
          switchCustomer: false,
        },
      },
    }),
  );
  await page.route('**/api/me/permissions', (route) =>
    route.fulfill({ json: { actions: ['organisation.sehen', 'start.sehen', 'kunden.sehen'] } }),
  );
  await page.route('**/api/health', (route) => route.fulfill({ json: { status: 'ok' } }));
  await page.route('**/api/kunden', (route) =>
    route.fulfill({
      json: {
        customers: [
          { relationshipId: idA, name: 'Test-OEM (Demo)', nextMeeting: null },
          {
            relationshipId: idB,
            name: 'Zweit-OEM mit sehr langem Namen (Demo) GmbH & Co. KG',
            nextMeeting: '2026-12-03',
          },
        ],
      },
    }),
  );
  for (const [id, name] of [
    [idA, 'Test-OEM (Demo)'],
    [idB, 'Zweit-OEM mit sehr langem Namen (Demo) GmbH & Co. KG'],
  ] as const) {
    await page.route(`**/api/kunden/${id}`, (route) =>
      route.fulfill({
        json: { relationshipId: id, name, relationshipType: null, nextMeeting: null },
      }),
    );
    // LP-01 (K5-b.2): Kopf und Sicht Gemeinsam der Akte, ohne Plan und ohne Zusagen
    await page.route(`**/api/kunden/${id}/kopf`, (route) =>
      route.fulfill({
        json: {
          relationshipId: id,
          name,
          status: 'active',
          relationshipType: null,
          productLine: null,
          rating: null,
          contact: null,
          nextMeeting: null,
          lastMeeting: null,
        },
      }),
    );
    const none = { kept: 0, due: 0, percent: null };
    await page.route(`**/api/kunden/${id}/gemeinsam`, (route) =>
      route.fulfill({
        json: {
          year: 2026,
          counterpart: name,
          quota: { own: none, counterpart: none },
          commitments: [],
          kept: { count: 0, last: null },
          scorecard: null,
          weeks: [],
          plan: null,
          rules: null,
          feedback: [],
          team: { own: [], counterpart: [] },
        },
      }),
    );
    await page.route(`**/api/kunden/${id}/jbp/freigabe`, (route) =>
      route.fulfill({
        json: {
          hasPlan: false,
          ownSide: 'supplier',
          status: 'draft',
          version: 0,
          decisions: [],
          approvedAt: null,
          canSubmit: false,
          canDecide: false,
          canNewVersion: false,
        },
      }),
    );
  }
}

/** Kein Element ragt über den Rand; Screenshots hell und dunkel, 1440 und 390 Pixel breit. */
async function shoot(page: Page, testInfo: TestInfo, name: string) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    // Es gibt nur ein helles Thema (Designsprache).
    for (const colorScheme of ['light'] as const) {
      await page.emulateMedia({ colorScheme });
      // Farbübergänge der Kacheln abwarten, sonst zeigt der Screenshot Zwischenfarben.
      await page.waitForTimeout(300);
      const overflowing = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('body *')]
          .filter((element) => element.getBoundingClientRect().right > window.innerWidth + 1)
          .map((element) => `${element.tagName.toLowerCase()}.${String(element.className)}`)
          .slice(-12),
      );
      expect(overflowing).toEqual([]);
      const path = testInfo.outputPath(`${name}-${colorScheme}-${width}.png`);
      await page.screenshot({ path, fullPage: true });
      await testInfo.attach(`${name}-${colorScheme}-${width}`, { path, contentType: 'image/png' });
    }
  }
}

test('LIF-02 Kunden, Akte und Wechsel zu einem anderen Kunden', async ({ page }, testInfo) => {
  await mockSupplier(page);
  await page.goto('/kunden');
  await expect(page.locator('#inhalt h1')).toHaveText('Kunden');
  await expect(page.getByRole('region', { name: 'Deine Kunden · 2' })).toBeVisible();
  await shoot(page, testInfo, 'lif-02-kunden');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('link', { name: /^Test-OEM/ }).click();
  // LP-01 (K5-b.2, T5-06): die Akte mit drei Sichten, keine lokale Leiste mehr
  await expect(page.locator('#inhalt h1')).toHaveText('Test-OEM');
  await expect(page.getByRole('navigation', { name: 'Sicht auf die Beziehung' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Arbeitsbereich des Kunden' })).toHaveCount(0);
  await shoot(page, testInfo, 'lif-02-akte');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('link', { name: /Noch kein Gemeinsamer Plan/ }).click();
  await expect(page.locator('#inhalt h1')).toHaveText('Gemeinsamer Plan');
  await shoot(page, testInfo, 'lif-02-bereich');

  // Andere Kunden stehen in der Akte als eigene Akten
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/kunden/${idA}`);
  await page.getByRole('link', { name: /Zweit-OEM mit sehr langem Namen/ }).click();
  await expect(page).toHaveURL(new RegExp(`/kunden/${idB}$`));
});
