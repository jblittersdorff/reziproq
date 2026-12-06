import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { routeChunks, signIn } from './route-walk.js';

// Z (Abnahme; UX-20 TU-04 und TU-06, NAV-10 TN-03): Rundgang über alle Routen der App bei 390 px,
// auf Käufer- und Lieferantenseite (die Anmeldung des Rundgangs hat beide Sichten). Keine Seite
// scrollt seitwärts, kein Inhalt verschwindet hinter der Tab-Leiste, und jeder Link jeder Seite
// führt auf eine bestehende Route (Sackgassen-Test). Die Seiten zeigen hier ihre Lade-, Fehler- und
// Leerzustände; Seiten mit echten Daten prüfen ihre eigenen E2E-Tests bei 390 px.

/** Teile des Rundgangs; jeder Teil läuft in einem eigenen Worker */
const walkParts = 8;

/** Alle Routenmuster der App als regulärer Ausdruck (Parameter ein Pfadteil, Stern am Ende alles) */
function routePatterns(): RegExp[] {
  const tree = readFileSync(new URL('../src/routeTree.gen.ts', import.meta.url), 'utf8');
  const start = tree.indexOf('export interface FileRoutesByFullPath');
  const block = tree.slice(start, tree.indexOf('}', start));
  return [...block.matchAll(/^\s+'([^']+)':/gm)].map(([, path]) => {
    const pattern = (path as string)
      .replace(/\/$/, '')
      .split('/')
      .map((part) =>
        part === '$'
          ? '.*'
          : part.startsWith('$')
            ? '[^/]+'
            : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      )
      .join('/');
    return new RegExp(`^${pattern || ''}/?$`);
  });
}

const patterns = routePatterns();
const known = (href: string) => {
  const path = href.split(/[?#]/)[0] ?? '';
  return path === '' || patterns.some((pattern) => pattern.test(path));
};

/**
 * Wie weit der Inhalt ganz unten hinter der Tab-Leiste liegt (0, wenn nichts verdeckt ist).
 * Feste Elemente und was in ihnen liegt zählen nicht; sie liegen über dem Inhalt.
 */
function coveredByTabBar(): number {
  const bar = document.querySelector('[data-slot="tab-bar"]');
  if (!bar || getComputedStyle(bar).display === 'none') return 0;
  window.scrollTo(0, document.documentElement.scrollHeight);
  const elements = [...document.querySelectorAll('[data-slot="shell-main"] *')];
  const fixed = elements.filter((element) => getComputedStyle(element).position === 'fixed');
  let bottom = 0;
  for (const element of elements) {
    if (fixed.some((parent) => parent.contains(element))) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    bottom = Math.max(bottom, rect.bottom);
  }
  return Math.max(0, Math.round(bottom - bar.getBoundingClientRect().top));
}

test.use({ locale: 'de-DE' });

for (const [index, paths] of routeChunks(walkParts).entries()) {
  test(`Rundgang bei 390 px (Teil ${index + 1} von ${walkParts}): kein seitlicher Bildlauf, jeder Link führt auf eine bestehende Route`, async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, { locale: 'de' });
    const findings: string[] = [];
    for (const path of paths) {
      await page.goto(path);
      await expect
        .soft(page.locator('#inhalt h1, main h1, h1').first(), path)
        .toBeVisible({ timeout: 15_000 });
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (overflow > 0) findings.push(`${path}: ${overflow} px seitlicher Bildlauf`);
      const covered = await page.evaluate(coveredByTabBar);
      if (covered > 0) findings.push(`${path}: ${covered} px Inhalt hinter der Tab-Leiste`);
      const hrefs = await page.$$eval('a[href]', (links) =>
        links.map((link) => link.getAttribute('href') ?? ''),
      );
      for (const href of new Set(hrefs)) {
        if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/api/')) continue;
        if (!known(href)) findings.push(`${path}: Link ${href} führt auf keine Route`);
      }
    }
    expect(findings).toEqual([]);
  });
}
