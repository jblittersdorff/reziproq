import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { e2eSelection, quoted } from './pruefbereiche.mjs';

// E-K0-37: Stufe 2 wählt E2E-Specs nach den geänderten Dateien; Übergreifendes und Unbekanntes
// lässt alles laufen.

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const specs = readdirSync(join(root, 'apps/web/e2e'))
  .filter((file) => file.endsWith('.spec.ts'))
  .map((file) => file.replace(/\.spec\.ts$/, ''));

describe('E2E-Auswahl für pnpm check:commit', () => {
  it('ein Termin-Thema wählt die Termin-Specs und die Rauchprobe', () => {
    const result = e2eSelection(
      [
        'apps/web/src/features/meetings/after-phase.tsx',
        'apps/api/src/modules/protocol/protocol-share.service.ts',
        'packages/shared/src/protocol.ts',
      ],
      specs,
    );
    expect(result.all).toBe(false);
    expect(result.specs).toContain('dm-01-drehbuch-k3');
    expect(result.specs).toContain('pr-01-festhalten');
    expect(result.specs).toContain('plt-01');
    expect(result.specs).not.toContain('wg-01');
  });

  it('Migration, Bausteine, Texte oder Routen außerhalb der Bereiche: alles', () => {
    for (const file of [
      'packages/db/drizzle/0177_k3e_protokoll_teilen.sql',
      'apps/web/src/components/ui/row-group.tsx',
      'apps/web/src/routes/__root.tsx',
      'apps/web/src/routes/_app/heute.tsx',
      'apps/web/src/locales/de.ts',
    ]) {
      expect(e2eSelection([file], specs).all, file).toBe(true);
    }
  });

  // E-K0-39: Routen eines Bereichs wählen ihren Bereich; Routenbaum und Weiterleitungen nichts selbst
  it('Routen unter /kunden: Akte des Lieferanten, Plan und Rauchprobe, nicht alles', () => {
    const result = e2eSelection(
      [
        'apps/web/src/routes/_app/kunden/$id/index.tsx',
        'apps/web/src/routeTree.gen.ts',
        'packages/shared/src/route-moves.ts',
      ],
      specs,
    );
    expect(result.all).toBe(false);
    expect(result.specs).toEqual(expect.arrayContaining(['lp-01-akte', 'lif-02', 'plt-09']));
    expect(result.specs).not.toContain('wg-01');
    expect(
      e2eSelection(['apps/web/src/routes/_app/termine/$meetingId.tsx'], specs).specs,
    ).toContain('dm-01-drehbuch-k3');
  });

  it('unbekannte Dateien lassen alles laufen; Doku und Tests der API nichts', () => {
    expect(e2eSelection(['apps/web/src/features/neu/seite.tsx'], specs).all).toBe(true);
    expect(
      e2eSelection(['docs/specs/PR-01.md', 'apps/api/src/modules/protocol/x.test.ts'], specs),
    ).toEqual({ all: false, specs: [], reasons: [] });
    // Prüfstand: Skripte der Prüfung ändern die Oberfläche nicht
    expect(
      e2eSelection(['scripts/pruefstand.mjs', 'scripts/pruefstand-server.mjs'], specs),
    ).toEqual({ all: false, specs: [], reasons: [] });
  });

  // E-K0-38: Sammeldateien wählen keine Specs selbst; Shared-Schemas gehören zu ihrem Fachbereich
  it('api.ts allein: nur die Rauchprobe; mit einer Wert-Seite: Wert und Rauchprobe', () => {
    expect(e2eSelection(['apps/web/src/lib/api.ts'], specs)).toMatchObject({
      all: false,
      specs: ['he-01', 'plt-01', 'plt-09'],
    });
    const value = e2eSelection(
      [
        'apps/web/src/lib/api.ts',
        'apps/web/src/features/value/report-page.tsx',
        'packages/shared/src/value-report.ts',
        'packages/shared/src/opportunities.ts',
      ],
      specs,
    );
    expect(value.all).toBe(false);
    expect(value.specs).toContain('wk-01-seiten');
    expect(value.specs).toContain('gp-01-plan');
    expect(value.specs).not.toContain('wg-04');
  });

  // E-K0-39: Hilfsdateien wählen nur ihre Nutzer; ohne Wissen über die Nutzer läuft alles
  it('eine Hilfsdatei der E2E-Tests wählt die Specs, die sie nutzen', () => {
    const users = new Map([['route-walk', ['plt-09', 'qs-05']]]);
    const result = e2eSelection(['apps/web/e2e/route-walk.ts'], specs, users);
    expect(result.all).toBe(false);
    expect(result.specs).toEqual(expect.arrayContaining(['plt-09', 'qs-05', 'plt-01']));
    expect(e2eSelection(['apps/web/e2e/route-walk.ts'], specs).all).toBe(true);
  });

  it('eine geänderte Spec läuft selbst mit', () => {
    const result = e2eSelection(['apps/web/e2e/wg-04.spec.ts'], specs);
    expect(result.specs).toContain('wg-04');
  });

  it('jede Spec ist mindestens einem Bereich oder der Rauchprobe zugeordnet', () => {
    const reachable = new Set();
    for (const area of [
      'apps/web/src/features/meetings/x.tsx',
      'apps/web/src/features/confirm-links/x.tsx',
      'apps/web/src/features/today/x.tsx',
      'apps/web/src/features/akte/x.tsx',
      'apps/web/src/features/postfach/x.tsx',
      'apps/web/src/features/ratings/x.tsx',
      'apps/web/src/features/supplier-plan/x.tsx',
      'apps/web/src/features/value/x.tsx',
      'apps/web/src/features/material-groups/x.tsx',
      'apps/web/src/features/demo/x.tsx',
      'apps/web/src/features/prompt/x.tsx',
      'apps/web/src/features/settings/x.tsx',
    ]) {
      for (const name of e2eSelection([area], specs).specs) reachable.add(name);
    }
    // Was kein Bereich trifft, läuft nur in den vollen Läufen (übergreifend oder pnpm check)
    const unreached = specs.filter((name) => !reachable.has(name));
    expect(unreached).toEqual([]);
  });
});

describe('quoted', () => {
  it('lässt $ in Routen stehen und schützt einfache Anführungszeichen', () => {
    const file = 'apps/web/src/routes/_app/kunden/$id/wirkung/index.tsx';
    const shell = spawnSync('sh', ['-c', `printf '%s' ${quoted(file)} ${quoted("it's.ts")}`], {
      encoding: 'utf8',
    });
    expect(shell.stdout).toBe(`${file}it's.ts`);
  });
});
