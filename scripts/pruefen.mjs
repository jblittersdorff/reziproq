#!/usr/bin/env node
// Prüfstufen nach der Teststrategie (docs/teststrategie.md, E-K0-41).
//
//   pnpm check:schnell   während der Arbeit, nach Bedarf (1 bis 2 Minuten): Typen aller Pakete,
//                        Format und Lint der geänderten Dateien, Unit-Tests zu geänderten Dateien.
//   pnpm check:commit    das Tor vor jedem Commit (etwa 1 bis 2 Minuten): Typen, Format und Lint
//                        der geänderten Dateien, die geänderten Testdateien selbst, die geänderten
//                        E2E-Specs (und die Specs, die eine geänderte Hilfsdatei nutzen) und eine
//                        Rauchprobe. Bei Schema oder Migrationen dazu Migrationen, Rollen und die
//                        Zeilenrechte aller Tabellen (layers, migrations), denn Datengrenzen sind
//                        das Versprechen des Produkts.
//   pnpm check           voll, einmal am Ende jedes Pakets und vor dem Bericht, im Hintergrund:
//                        Typen, Lint, Migrationen, Rollen, alle Unit- und Datenbanktests,
//                        Zeitmessung (LS-01), alle E2E von Web und Website. Was hier rot wird,
//                        behebt der nächste Commit.
//
// Jeder Lauf steht auf dem Prüfstand (scripts/pruefstand.mjs): http://localhost:5190 zeigt, was
// gerade läuft, die letzten Läufe mit Dauer, Testzahlen und roten Tests, und unter /umsetzung den
// Stand der Umsetzung. Der Lauf startet die Seite mit, falls sie noch nicht läuft.
//
// Geändert heißt: gegenüber dem letzten Commit (HEAD), mit Dateien, die Git noch nicht kennt.
// `--ohne-website` lässt die Website aus, solange dort in einem anderen Fenster gearbeitet wird.
// `--dateien <Datei>` nimmt nur die dort genannten Dateien (eine je Zeile) als geändert, wenn im
// selben Verzeichnis noch jemand anderes arbeitet.
// `--e2e <Muster>` setzt die E2E-Auswahl von Hand (Dateinamen ohne .spec.ts, mit Komma getrennt).

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectors, quoted } from './pruefbereiche.mjs';
import { defaultDir, startRun } from './pruefstand.mjs';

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

if (stage !== 'schnell' && stage !== 'commit' && stage !== 'voll') {
  console.error(
    'Aufruf: node scripts/pruefen.mjs schnell|commit|voll [--ohne-website] [--e2e a,b]',
  );
  process.exit(2);
}

/** Wird während des Laufs gesetzt; jede Stufe steht damit auf dem Prüfstand */
let stand = null;

/** Eine Stufe; `report` (vitest oder playwright) liefert Testzahlen und rote Tests für die Seite */
function run(label, command, report = null) {
  const started = Date.now();
  console.log(`\n▶ ${label}\n  ${command}`);
  stand?.stepStart(label, command, report);
  const result = spawnSync(command, { cwd: root, stdio: 'inherit', shell: true });
  const seconds = Math.round((Date.now() - started) / 1000);
  stand?.stepEnd(result.status === 0, seconds);
  if (result.status !== 0) {
    console.error(`\n✗ ${label} fehlgeschlagen (${seconds} s)`);
    stand?.end(false);
    process.exit(result.status ?? 1);
  }
  console.log(`✓ ${label} (${seconds} s)`);
}

const vitestReport = () => {
  const file = join(defaultDir, `vitest-${process.pid}.json`);
  return {
    report: { kind: 'vitest', file },
    flags: ` --reporter=default --reporter=json --outputFile.json=${quoted(file)}`,
  };
};
const playwrightReport = (name) => {
  const file = join(defaultDir, `${name}-${process.pid}.json`);
  return {
    report: { kind: 'playwright', file },
    env: `PLAYWRIGHT_JSON_OUTPUT_FILE=${quoted(file)} `,
    flags: ' --reporter=list,json',
  };
};

function git(command) {
  const result = spawnSync(`git ${command}`, { cwd: root, shell: true, encoding: 'utf8' });
  return result.stdout.split('\n').filter(Boolean);
}

const website = (file) => file.startsWith('apps/website/') || file.startsWith('docs/Website/');
const changed = [
  ...new Set([...git('diff --name-only HEAD'), ...git('ls-files --others --exclude-standard')]),
].filter((file) => !(ohneWebsite && website(file)) && (!own || own.has(file)));

const stageName = { schnell: '1 (schnell)', commit: '2 (Commit-Tor)', voll: '3 (voll)' }[stage];
console.log(
  `Stufe ${stageName}: ${changed.length} geänderte Dateien` +
    (ohneWebsite ? ', ohne Website' : '') +
    (own ? `, nur aus ${listFile}` : ''),
);
stand = startRun({ stage, changed, ownList: listFile, ohneWebsite });
// Die Seite des Prüfstands mitstarten; läuft sie schon, beendet sich der zweite Server sofort
spawn(process.execPath, [join(root, 'scripts/pruefstand-server.mjs')], {
  cwd: root,
  detached: true,
  stdio: 'ignore',
}).unref();
console.log('Prüfstand: http://localhost:5190');

// Pakete ohne die Website, wenn gewünscht
const filter = ohneWebsite ? " --filter '!@reziproq/website'" : '';
const projects = ohneWebsite
  ? ['api', 'api-isolated', 'web', 'web-isolated', 'db', 'shared', 'scripts']
      .map((name) => ` --project ${name}`)
      .join('')
  : '';

run('Typen', `pnpm --recursive${filter} typecheck`);

const lint = () =>
  run(
    'Lint',
    ohneWebsite
      ? "git ls-files -z --cached -- . ':!apps/website' ':!docs/Website' | xargs -0 npx biome lint --files-ignore-unknown=true --no-errors-on-unmatched"
      : 'pnpm lint',
  );
// E-K0-38: Zeilenrechte aller Tabellen und alle Migrationen von vorn (zusammen über zwei Minuten)
// prüfen nur Migrationen, Schema, Rollen und Ebenen. Ändert sich dort nichts, lässt Stufe 2 sie aus;
// Stufe 3 prüft sie immer.
const schemaChanged = changed.some((file) =>
  /^packages\/db\/(drizzle\/|src\/(schema\/|layers|roles|migrate|tenant))/.test(file),
);
const unit = () => {
  const vitest = vitestReport();
  const skipSchema = stage === 'commit' && !schemaChanged;
  if (skipSchema) {
    console.log(
      '  Ausgelassen: layers.test.ts, migrations.test.ts (Schema und Migrationen unverändert)',
    );
    stand.note('Zeilenrechte und Migrationen', 'ausgelassen, Schema und Migrationen unverändert');
  }
  const exclude = skipSchema
    ? " --exclude '**/packages/db/src/layers.test.ts' --exclude '**/packages/db/src/migrations.test.ts'"
    : '';
  run(
    'Unit- und Datenbanktests',
    `npx vitest run${projects}${exclude}${vitest.flags}`,
    vitest.report,
  );
};
const e2eWeb = (label, files = '') => {
  const playwright = playwrightReport('e2e-web');
  run(
    label,
    `${playwright.env}pnpm --filter @reziproq/web test:e2e${playwright.flags}${files}`,
    playwright.report,
  );
};
const e2eWebsite = () => {
  const playwright = playwrightReport('e2e-website');
  run(
    'E2E Website',
    `${playwright.env}pnpm --filter @reziproq/website test:e2e${playwright.flags}`,
    playwright.report,
  );
};

// Stufe 3: dieselben Befehle wie bisher `pnpm check`, Zeitmessung LS-01 eingeschlossen
if (stage === 'voll') {
  lint();
  run('Migrationen', 'pnpm db:migrate');
  run('Rollen', 'pnpm db:roles');
  unit();
  run('Zeitmessung (LS-01)', 'pnpm test:perf');
  e2eWeb('E2E Web (alle)');
  if (!ohneWebsite) e2eWebsite();
  stand.end(true);
  console.log('\nStufe 3 grün: alles geprüft.');
  process.exit(0);
}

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
      .map(quoted)
      .join(' ')}`,
  );
}

if (stage === 'schnell') {
  // Tests, die eine geänderte Datei importieren, und geänderte Tests selbst
  // E-K0-38: Sammeldateien und Shared-Schemas importieren fast alle Tests; als Ausgangspunkt machten
  // sie aus Stufe 1 einen vollen Lauf. Ihre Aufrufer prüft die Typprüfung, alles Weitere Stufe 2.
  const sources = changed.filter(
    (file) =>
      /\.(ts|tsx|mjs)$/.test(file) &&
      existsSync(join(root, file)) &&
      !collectors.some((pattern) => pattern.test(file)) &&
      !/^packages\/shared\/src\/(?!.*\.test\.ts$)/.test(file),
  );
  if (sources.length > 0) {
    run(
      'Unit-Tests zu geänderten Dateien',
      `npx vitest related --run --passWithNoTests${projects} ${sources.map(quoted).join(' ')}`,
    );
  }
  stand.end(true);
  console.log('\nStufe 1 grün. Vor dem Commit: pnpm check:commit');
  process.exit(0);
}

/**
 * E-K0-39: Welche Specs eine Hilfsdatei unter apps/web/e2e nutzen, auch über andere Hilfsdateien
 * (route-walk.ts nutzt fake-zitadel.ts). Name der Hilfsdatei ohne .ts → Namen der Specs.
 */
function helperUsers(specs) {
  const dir = join(root, 'apps/web/e2e');
  const helpers = readdirSync(dir)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
    .map((file) => file.replace(/\.ts$/, ''));
  const imports = (file) => {
    const text = readFileSync(join(dir, file), 'utf8');
    return helpers.filter((helper) => text.includes(`'./${helper}.js'`));
  };
  const usedBy = new Map(helpers.map((helper) => [helper, new Set()]));
  for (const spec of specs) {
    const seen = new Set();
    const queue = imports(`${spec}.spec.ts`);
    while (queue.length > 0) {
      const helper = queue.shift();
      if (seen.has(helper)) continue;
      seen.add(helper);
      usedBy.get(helper)?.add(spec);
      queue.push(...imports(`${helper}.ts`));
    }
  }
  return new Map([...usedBy].map(([helper, users]) => [helper, [...users].sort()]));
}

// Stufe 2 (E-K0-41): das schlanke Tor vor jedem Commit
const specs = readdirSync(join(root, 'apps/web/e2e'))
  .filter((file) => file.endsWith('.spec.ts'))
  .map((file) => file.replace(/\.spec\.ts$/, ''));
if (schemaChanged) {
  run('Migrationen', 'pnpm db:migrate');
  run('Rollen', 'pnpm db:roles');
}
// Die geänderten Testdateien selbst; bei Schema oder Migrationen die Zeilenrechte aller Tabellen
const changedTests = changed.filter(
  (file) => /\.test\.(ts|tsx|mjs)$/.test(file) && existsSync(join(root, file)),
);
const schemaTests = schemaChanged
  ? ['packages/db/src/layers.test.ts', 'packages/db/src/migrations.test.ts']
  : [];
const tests = [...new Set([...changedTests, ...schemaTests])];
if (tests.length > 0) {
  const vitest = vitestReport();
  run(
    'Geänderte Tests',
    `npx vitest run${projects}${vitest.flags} ${tests.map(quoted).join(' ')}`,
    vitest.report,
  );
} else {
  stand.note('Geänderte Tests', 'keine Testdatei geändert');
}
// E2E: geänderte Specs, Specs geänderter Hilfsdateien, dazu die Rauchprobe (Anmeldung, Heute).
// Alle Specs und alle Unit-Tests laufen erst im vollen Lauf am Paketende.
const users = helperUsers(specs);
const picked = new Set(manual ? manual.split(',') : []);
if (!manual) {
  for (const file of changed) {
    if (!existsSync(join(root, file))) continue;
    const spec = file.match(/^apps\/web\/e2e\/(.+)\.spec\.ts$/);
    if (spec?.[1]) picked.add(spec[1]);
    const helper = file.match(/^apps\/web\/e2e\/([^/]+)\.ts$/);
    if (helper?.[1] && !file.endsWith('.spec.ts')) {
      for (const name of users.get(helper[1]) ?? []) picked.add(name);
    }
  }
}
const ui = changed.some((file) =>
  /^(apps\/(web|api)\/src|packages\/(shared|db)\/src)\//.test(file),
);
if (picked.size > 0 || ui) for (const name of ['plt-01', 'he-01']) picked.add(name);
const chosen = [...picked].filter((name) => specs.includes(name)).sort();
if (chosen.length > 0) {
  e2eWeb(
    `E2E Web (${chosen.length} Dateien)`,
    ` ${chosen.map((spec) => `e2e/${spec}.spec.ts`).join(' ')}`,
  );
} else {
  console.log('  E2E Web: nichts betroffen');
  stand.note('E2E Web', 'nichts betroffen');
}
stand.end(true);
console.log(
  '\nCommit-Tor grün: Commit erlaubt. Am Ende des Pakets: pnpm check (voll, im Hintergrund).',
);
