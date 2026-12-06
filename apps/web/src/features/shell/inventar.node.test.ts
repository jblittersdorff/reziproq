import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Z (Abnahme), vorher K2-c.7b nur für Kapitel 2: Inventar aller Kapitel in docs/inventar.md. Jede
// Zeile hat einen Test, der ihre Information am neuen Ort prüft und die ID im Namen trägt (it, test
// oder describe), oder sie steht unten mit dem Grund, warum es ihren neuen Ort nicht gibt.

const root = fileURLToPath(new URL('../../../../../', import.meta.url));
const self = fileURLToPath(import.meta.url);

/** Zeilen ohne neuen Ort, mit Grund (Entscheidung oder Frage an den Gründer) */
const without: Record<string, string> = {
  'T5-02':
    'Liefertreue aus Lieferscheinen vorausgefüllt: Lieferscheine kommen beim Lieferanten nicht an; offen als Frage an den Gründer (Plan, nach K5-e.5)',
};

/** Zeilen je Kapitel, wie docs/inventar.md sie führt */
const chapters = { 1: 16, 2: 30, 3: 16, 4: 11, 5: 13, 6: 14, 7: 6 } as const;

const rowId = /T[1-7]-I?\d{2}/g;

function inventoryRows(): string[] {
  const doc = readFileSync(join(root, 'docs/inventar.md'), 'utf8');
  return [...doc.matchAll(/^\| (T[1-7]-I?\d{2}) \|/gm)].map((match) => match[1] ?? '');
}

function testFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name === 'dist') return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return testFiles(path);
    return /\.(test|spec)\.tsx?$/.test(name) && path !== self ? [path] : [];
  });
}

/** Inventar-IDs in Namen von Tests (it, test, describe) der App, ihrer E2E-Tests, der API und von shared */
function namedRows(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const file of [
    'apps/web/src',
    'apps/web/e2e',
    'apps/api/src',
    'packages/shared/src',
  ].flatMap((dir) => testFiles(join(root, dir)))) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\b(?:it|test|describe)(?:\.\w+)?\(\s*(['"`])(.*?)\1/g)) {
      for (const id of match[2]?.match(rowId) ?? []) {
        found.set(id, [...(found.get(id) ?? []), relative(root, file)]);
      }
    }
  }
  return found;
}

describe('Inventar aller Kapitel (Z)', () => {
  const rows = inventoryRows();
  const named = namedRows();

  it('docs/inventar.md führt die Zeilen der Kapitel 1 bis 7 vollständig und in Reihenfolge', () => {
    const counted = Object.fromEntries(
      Object.keys(chapters).map((chapter) => [
        chapter,
        rows.filter((id) => id.startsWith(`T${chapter}-`)).length,
      ]),
    );
    expect(counted).toEqual(chapters);
    for (const chapter of Object.keys(chapters)) {
      const ids = rows.filter((id) => id.startsWith(`T${chapter}-`));
      expect(ids.map((id) => Number(id.slice(-2)))).toEqual(ids.map((_, index) => index + 1));
    }
  });

  it('jede Zeile hat einen Test mit ihrer ID im Namen oder einen Grund ohne neuen Ort', () => {
    expect(rows.filter((id) => !named.has(id) && !without[id])).toEqual([]);
  });

  it('was einen Test hat, steht nicht unter den Zeilen ohne neuen Ort', () => {
    expect(Object.keys(without).filter((id) => named.has(id))).toEqual([]);
  });
});
