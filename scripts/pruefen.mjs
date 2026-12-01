#!/usr/bin/env node
// Prüfstufen vor dem Commit (E-K0-37). Der volle Lauf bleibt `pnpm check`.
//
//   pnpm check:schnell   Stufe 1, während der Arbeit (1 bis 2 Minuten): Typen aller Pakete,
//                        Format und Lint der geänderten Dateien, Unit-Tests zu geänderten Dateien
//                        (vitest --changed).
//   pnpm check:commit    Stufe 2, vor jedem Commit (etwa 6 bis 8 Minuten): Typen, Lint,
//                        Migrationen und Rollen, alle Unit- und Datenbanktests, E2E nur für die
//                        betroffenen Bereiche und eine Rauchprobe. Ist etwas Übergreifendes
//                        geändert (Migrationen, Schema, Seed, Rahmen, Bausteine, Routen, Texte),
//                        laufen alle E2E-Tests.
//   pnpm check           Stufe 3, voll: am Ende jedes Pakets und vor dem Bericht an den Gründer.
//
// Geändert heißt: gegenüber dem letzten Commit (HEAD), mit Dateien, die Git noch nicht kennt.
// `--ohne-website` lässt die Website aus, solange dort in einem anderen Fenster gearbeitet wird.
// `--dateien <Datei>` nimmt nur die dort genannten Dateien (eine je Zeile) als geändert, wenn im
// selben Verzeichnis noch jemand anderes arbeitet.
// `--e2e <Muster>` setzt die E2E-Auswahl von Hand (Dateinamen ohne .spec.ts, mit Komma getrennt).

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { e2eSelection } from './pruefbereiche.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const stage = args[0];
const ohneWebsite = args.includes('--ohne-website');
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const manual = option('--e2e');
const listFile = option('--dateien');
const own = listFile
  ? new Set(
      readFileSync(listFile, 'utf8')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    )
  : null;

if (stage !== 'schnell' && stage !== 'commit') {
  console.error('Aufruf: node scripts/pruefen.mjs schnell|commit [--ohne-website] [--e2e a,b]');
  process.exit(2);
}

function run(label, command) {
  const started = Date.now();
  console.log(`\n▶ ${label}\n  ${command}`);
  const result = spawnSync(command, { cwd: root, stdio: 'inherit', shell: true });
  const seconds = Math.round((Date.now() - started) / 1000);
  if (result.status !== 0) {
    console.error(`\n✗ ${label} fehlgeschlagen (${seconds} s)`);
    process.exit(result.status ?? 1);
  }
  console.log(`✓ ${label} (${seconds} s)`);
}

function git(command) {
  const result = spawnSync(`git ${command}`, { cwd: root, shell: true, encoding: 'utf8' });
  return result.stdout.split('\n').filter(Boolean);
}

const website = (file) => file.startsWith('apps/website/') || file.startsWith('docs/Website/');
const changed = [
  ...new Set([...git('diff --name-only HEAD'), ...git('ls-files --others --exclude-standard')]),
].filter((file) => !(ohneWebsite && website(file)) && (!own || own.has(file)));

console.log(
  `Stufe ${stage === 'schnell' ? '1 (schnell)' : '2 (Commit)'}: ${changed.length} geänderte Dateien` +
    (ohneWebsite ? ', ohne Website' : '') +
    (own ? `, nur aus ${listFile}` : ''),
);

// Pakete ohne die Website, wenn gewünscht
const filter = ohneWebsite ? " --filter '!@reziproq/website'" : '';
const projects = ohneWebsite
  ? ['api', 'api-isolated', 'web', 'web-isolated', 'db', 'shared', 'scripts']
      .map((name) => ` --project ${name}`)
      .join('')
  : '';

run('Typen', `pnpm --recursive${filter} typecheck`);

const formattable = changed.filter(
  (file) =>
    /\.(ts|tsx|js|mjs|json|css)$/.test(file) &&
    !file.startsWith('packages/db/drizzle/') &&
    existsSync(join(root, file)),
);
if (formattable.length > 0) {
  run(
    'Format und Lint der geänderten Dateien',
    `npx biome check --no-errors-on-unmatched --files-ignore-unknown=true ${formattable
      .map((file) => `"${file}"`)
      .join(' ')}`,
  );
}

if (stage === 'schnell') {
  // Tests, die eine geänderte Datei importieren, und geänderte Tests selbst
  const sources = changed.filter(
    (file) => /\.(ts|tsx|mjs)$/.test(file) && existsSync(join(root, file)),
  );
  if (sources.length > 0) {
    run(
      'Unit-Tests zu geänderten Dateien',
      `npx vitest related --run --passWithNoTests${projects} ${sources.map((file) => `"${file}"`).join(' ')}`,
    );
  }
  console.log('\nStufe 1 grün. Vor dem Commit: pnpm check:commit');
  process.exit(0);
}

// Stufe 2
run(
  'Lint',
  ohneWebsite
    ? "git ls-files -z --cached -- . ':!apps/website' ':!docs/Website' | xargs -0 npx biome lint --files-ignore-unknown=true --no-errors-on-unmatched"
    : 'pnpm lint',
);
run('Migrationen', 'pnpm db:migrate');
run('Rollen', 'pnpm db:roles');
run('Unit- und Datenbanktests', `npx vitest run${projects}`);

const specs = readdirSync(join(root, 'apps/web/e2e'))
  .filter((file) => file.endsWith('.spec.ts'))
  .map((file) => file.replace(/\.spec\.ts$/, ''));
const selection = manual
  ? { all: false, specs: manual.split(','), reasons: ['von Hand'] }
  : e2eSelection(changed, specs);
for (const reason of selection.reasons) console.log(`  E2E: ${reason}`);
if (selection.all) {
  run('E2E Web (alle)', 'pnpm --filter @reziproq/web test:e2e');
} else if (selection.specs.length > 0) {
  run(
    `E2E Web (${selection.specs.length} Dateien)`,
    `pnpm --filter @reziproq/web test:e2e ${selection.specs.map((spec) => `e2e/${spec}.spec.ts`).join(' ')}`,
  );
} else {
  console.log('  E2E Web: nichts betroffen');
}
if (!ohneWebsite && changed.some(website)) {
  run('E2E Website', 'pnpm --filter @reziproq/website test:e2e');
}
console.log(
  '\nStufe 2 grün: Commit erlaubt. Am Ende des Pakets und bei Zweifel: pnpm check (voll).',
);
