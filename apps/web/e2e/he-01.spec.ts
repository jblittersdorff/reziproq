import { expect, type Page, test } from '@playwright/test';
import { signIn } from './route-walk.js';
import { mockDone, mockMapAndWhy, mockReview, mockToday } from './today-fixture.js';

// HE-01 (K1-e.1): Heute mit den Ansichten Fokus und Alles im Browser. T1-HE6: bei 390 px kein
// waagerechter Bildlauf; Fokus mit genau einer Karte „Als Nächstes“, Alles ohne. Mit UX_SHOTS
// entstehen Bilder bei 390 und 1440 px zum Vergleich mit den Vorlagen Main, A-MeinTag und Heute-Alles.

test.use({ locale: 'de-DE', colorScheme: 'light' });

const sideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const views = [
  { path: '/heute', name: 'Fokus', cards: 1, shot: 'heute-fokus' },
  { path: '/heute?ansicht=alles', name: 'Alles', cards: 0, shot: 'heute-alles' },
];

for (const view of views) {
  for (const width of [390, 1440]) {
    test(`T1-HE6 Heute, Ansicht ${view.name}, bei ${width} px ohne seitliches Scrollen`, async ({
      page,
    }) => {
      await signIn(page, { locale: 'de' });
      await mockToday(page);
      await page.setViewportSize({ width, height: 900 });
      await page.goto(view.path);
      await expect(page.getByRole('heading', { level: 1, name: 'Heute' })).toBeVisible();
      await expect(
        page.getByRole('navigation', { name: 'Ansicht' }).getByRole('link', { name: view.name }),
      ).toHaveAttribute('aria-current', 'page');
      await page.waitForLoadState('networkidle');
      expect(await sideScroll(page)).toBe(0);
      await expect(page.locator('[data-slot="next-card"]')).toHaveCount(view.cards);
      // Klickflächen der Seite mindestens 44 px hoch (PLT-10)
      const small = await page.locator('#inhalt a[href], #inhalt button').evaluateAll((elements) =>
        elements
          .filter((element) => (element as HTMLElement).offsetParent !== null)
          .filter((element) => element.getBoundingClientRect().height < 43.5)
          .map((element) => element.textContent?.trim()),
      );
      expect(small).toEqual([]);
      if (process.env.UX_SHOTS) {
        await page.screenshot({
          path: `${process.env.UX_SHOTS}/${view.shot}-${width}.png`,
          fullPage: true,
        });
      }
    });
  }
}

test('Heute, Ansicht Alles: Filter Frist klappt in der Seite auf und schreibt die Wahl in die Adresse', async ({
  page,
}) => {
  await signIn(page, { locale: 'de' });
  await mockToday(page);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/heute?ansicht=alles');
  await page.getByRole('button', { name: 'Frist', exact: true }).click();
  await page
    .getByRole('group', { name: 'Auswahl Frist' })
    .getByRole('button', { name: 'Überfällig' })
    .click();
  await expect(page).toHaveURL(/frist=ueberfaellig/);
  await expect(page.getByRole('region', { name: 'Für dich · 1' })).toBeVisible();
  expect(await sideScroll(page)).toBe(0);
  // keine Überlagerung: der Filter ist Teil der Seite (E-K0-01)
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`T1-HE6 Kurz prüfen bei ${width} px: mit einer Hand, Knöpfe mindestens 44 px, kein seitliches Scrollen`, async ({
    page,
  }) => {
    await signIn(page, { locale: 'de' });
    await mockToday(page);
    await mockReview(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/kurz-pruefen');
    await expect(page.getByRole('heading', { level: 1, name: 'Kurz prüfen' })).toBeVisible();
    await expect(page.getByText('Entwurf 1 von 5')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    const buttons = page.locator('#inhalt button, #inhalt a[href]');
    const small = await buttons.evaluateAll((elements) =>
      elements
        .filter((element) => (element as HTMLElement).offsetParent !== null)
        .filter((element) => element.getBoundingClientRect().height < 43.5)
        .map((element) => element.textContent?.trim()),
    );
    expect(small).toEqual([]);
    const accept = await page.getByRole('button', { name: 'Übernehmen' }).boundingBox();
    const discard = await page.getByRole('button', { name: 'Verwerfen' }).boundingBox();
    if (width === 390) {
      // Vorlage mobil: Verwerfen und Übernehmen nebeneinander, je die halbe Breite, 52 px hoch
      expect(Math.round(accept?.y ?? 0)).toBe(Math.round(discard?.y ?? 1));
      expect(accept?.height ?? 0).toBeGreaterThanOrEqual(52);
      expect((discard?.x ?? 0) < (accept?.x ?? 0)).toBe(true);
    }
    if (process.env.UX_SHOTS) {
      await page.screenshot({
        path: `${process.env.UX_SHOTS}/kurz-pruefen-${width}.png`,
        fullPage: true,
      });
    }
    // Durchklicken bis zum Ende
    for (let index = 0; index < 5; index += 1) {
      await page.getByRole('button', { name: 'Übernehmen' }).click();
    }
    await expect(page.getByText('Alles geprüft. 5 von 5 übernommen.')).toBeVisible();
    expect(await sideScroll(page)).toBe(0);
  });
}

for (const width of [390, 1440]) {
  test(`T1-HE6 Erledigt bei ${width} px: Knöpfe mindestens 44 px, kein seitliches Scrollen`, async ({
    page,
  }) => {
    await signIn(page, { locale: 'de' });
    await mockToday(page);
    await mockDone(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/erledigt');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Erledigt im Hintergrund' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Zurücknehmen' }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    const small = await page.locator('#inhalt button, #inhalt a[href]').evaluateAll((elements) =>
      elements
        .filter((element) => (element as HTMLElement).offsetParent !== null)
        .filter((element) => element.getBoundingClientRect().height < 43.5)
        .map((element) => element.textContent?.trim()),
    );
    expect(small).toEqual([]);
    if (process.env.UX_SHOTS) {
      await page.screenshot({
        path: `${process.env.UX_SHOTS}/erledigt-${width}.png`,
        fullPage: true,
      });
    }
  });
}

for (const width of [390, 1440]) {
  test(`Mappe und Warum bei ${width} px: aus Heute über „Mappe öffnen“, ohne seitliches Scrollen`, async ({
    page,
  }) => {
    await signIn(page, { locale: 'de' });
    await mockToday(page);
    await mockMapAndWhy(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/heute');
    await page
      .locator('[data-slot="next-card"]')
      .getByRole('link', { name: /Mappe öffnen/ })
      .click();
    // WK-01 (K4-c.3): ohne Mappe „Wirkung freigeben“ die allgemeine Fokus-Mappe
    await expect(page).toHaveURL(/\/mappe\/freigabe\//);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Wirkung „Preis Leiterplatten“ bestätigen' }),
    ).toBeVisible();
    await expect(page.locator('[data-slot="next-card"]')).toHaveCount(1);
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    // Die Schritte unter „So geht es weiter“ werden auf keiner Breite gekürzt
    const steps = page
      .getByRole('region', { name: 'So geht es weiter' })
      .locator('[data-slot="row"] b');
    await expect(steps).toHaveCount(3);
    const cut = await steps.evaluateAll((titles) =>
      titles
        .filter((title) => title.scrollWidth > title.clientWidth)
        .map((title) => title.textContent),
    );
    expect(cut).toEqual([]);
    if (process.env.UX_SHOTS) {
      await page.screenshot({ path: `${process.env.UX_SHOTS}/mappe-${width}.png`, fullPage: true });
    }
    await page.getByRole('region', { name: 'Belege' }).getByRole('link').click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Warum steht das hier?' }),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    if (process.env.UX_SHOTS) {
      await page.screenshot({ path: `${process.env.UX_SHOTS}/warum-${width}.png`, fullPage: true });
    }
  });
}

// K2-e.4c (BZ-01, E-K2-26 bis E-K2-28): Entwurf „Runde vorschlagen“ in Kurz prüfen, nach Regeln (keine
// eigene Vorlage); „Im Ablauf anpassen“ statt Anpassen im Text
for (const width of [390, 1440]) {
  test(`K2-e.4c Runde vorschlagen in Kurz prüfen bei ${width} px ohne seitliches Scrollen`, async ({
    page,
  }) => {
    await signIn(page, { locale: 'de' });
    await mockToday(page);
    const id = '550e8400-e29b-41d4-a716-446655440599';
    await page.route(/\/api\/kurz-pruefen(\?.*)?$/, (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id,
              source: 'ai_draft',
              sourceId: '550e8400-e29b-41d4-a716-446655440598',
              kind: 'round_proposal',
              objectType: 'organization',
              subject: null,
              counterpart: null,
              relationshipId: null,
              title: 'Bewertungsrunde Januar 2027 vorschlagen: 9 Lieferanten bis 11.01.',
              lines: [
                '7 Fokuslieferanten mit Segment älter als 12 Monate: Rheintal Elektronik, Silesia Guss, Kessler Präzision und 4 weitere',
                '1 ohne Bewertung über 300 T€: Pearl River Components',
                '1 mit Segment älter als 2 Jahre: Moldau PCB',
                '6 Bewertende aus den Teams, je Lieferant mindestens 2',
                'Nicht dabei, weil weniger als 2 Bewertende: Elbe Kabelwerk',
                'Frist 11.01.2027',
              ],
              sources: ['Segmente', 'Spend', 'Teams', 'Segmentmodell'],
              createdAt: '2026-11-30T05:00:00.000Z',
              reviewSeconds: 90,
              adjust: 'round',
              text: null,
              href: null,
              canAccept: true,
              inbound: null,
            },
          ],
          minutes: 2,
        },
      }),
    );
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/kurz-pruefen');
    await expect(
      page.getByRole('heading', { name: /Bewertungsrunde Januar 2027 vorschlagen/ }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Im Ablauf anpassen' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await sideScroll(page)).toBe(0);
    if (process.env.UX_SHOTS) {
      await page.screenshot({
        path: `${process.env.UX_SHOTS}/kurz-pruefen-runde-${width}.png`,
        fullPage: true,
      });
    }
  });
}
