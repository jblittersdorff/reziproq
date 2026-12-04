import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { quoted } from './pruefbereiche.mjs';

// Hilfen der Prüfstufen: Pfade für die Shell.

describe('quoted', () => {
  it('lässt $ in Routen stehen und schützt einfache Anführungszeichen', () => {
    const file = 'apps/web/src/routes/_app/kunden/$id/wirkung/index.tsx';
    const shell = spawnSync('sh', ['-c', `printf '%s' ${quoted(file)} ${quoted("it's.ts")}`], {
      encoding: 'utf8',
    });
    expect(shell.stdout).toBe(`${file}it's.ts`);
  });
});
