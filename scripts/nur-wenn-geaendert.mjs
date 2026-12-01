#!/usr/bin/env node
// Baut nur, wenn sich die Eingaben seit dem letzten Bau geändert haben (E-K0-37).
//
//   node scripts/nur-wenn-geaendert.mjs api       API mit db und shared, dazu die Test-Werkzeuge
//   node scripts/nur-wenn-geaendert.mjs web-e2e   Web für die E2E-Tests (dist/e2e)
//
// Der Fingerabdruck ist ein SHA-256 über Pfad und Inhalt aller Eingaben (ohne Testdateien) und
// die Umgebungsvariablen, die der Bau liest. Er liegt nach einem grünen Bau im Ausgabeordner.
// Gleicher Fingerabdruck und vorhandene Ausgabe: kein Bau. `REZIPROQ_IMMER_BAUEN=1` baut immer.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const packageFiles = (dir) => [
  `${dir}/src`,
  `${dir}/package.json`,
  ...readdirSync(join(root, dir))
    .filter((file) => /^tsconfig.*\.json$/.test(file))
    .map((file) => `${dir}/${file}`),
];

/** Was gebaut wird, woraus, wohin und womit */
export const targets = {
  api: {
    inputs: [
      ...packageFiles('apps/api'),
      ...packageFiles('packages/db'),
      ...packageFiles('packages/shared'),
      'tsconfig.base.json',
      'pnpm-lock.yaml',
    ],
    env: [],
    output: 'apps/api/dist',
    proof: 'apps/api/dist/main.js',
    cwd: '.',
    command:
      'pnpm --filter "@reziproq/api..." build && pnpm --filter @reziproq/api build:test-tools',
  },
  'web-e2e': {
    inputs: [
      'apps/web/src',
      'apps/web/public',
      'apps/web/index.html',
      'apps/web/vite.config.ts',
      'apps/web/package.json',
      'apps/web/tsconfig.json',
      'apps/web/tsr.config.json',
      'apps/web/components.json',
      ...packageFiles('packages/shared'),
      'tsconfig.base.json',
      'pnpm-lock.yaml',
    ],
    // vite.config.ts liest die ZITADEL_-Werte aus der Umgebung und der .env im Projekt
    env: ['ZITADEL_'],
    envFile: '.env',
    output: 'apps/web/dist/e2e',
    proof: 'apps/web/dist/e2e/index.html',
    cwd: 'apps/web',
    command: 'pnpm exec vite build --outDir dist/e2e --emptyOutDir --logLevel warn',
  },
};

const skipped = /(^|\/)(node_modules|dist|\.tanstack)(\/|$)|\.test\.(ts|tsx|mjs)$|\.DS_Store$/;

function files(path) {
  const full = join(root, path);
  if (!existsSync(full)) return [];
  if (!statSync(full).isDirectory()) return skipped.test(path) ? [] : [path];
  return readdirSync(full, { recursive: true })
    .map((entry) => join(path, String(entry)))
    .filter((entry) => !skipped.test(entry) && statSync(join(root, entry)).isFile());
}

export function fingerprint(target) {
  const hash = createHash('sha256');
  for (const file of [...new Set(target.inputs.flatMap(files))].sort()) {
    hash.update(`${file}\0`);
    hash.update(readFileSync(join(root, file)));
    hash.update('\0');
  }
  for (const prefix of target.env) {
    const fromEnv = Object.keys(process.env)
      .filter((key) => key.startsWith(prefix))
      .sort()
      .map((key) => `${key}=${process.env[key]}`);
    const envFile = target.envFile ? join(root, target.envFile) : null;
    const fromFile =
      envFile && existsSync(envFile)
        ? readFileSync(envFile, 'utf8')
            .split('\n')
            .filter((line) => line.startsWith(prefix))
            .sort()
        : [];
    hash.update(`${[...fromEnv, ...fromFile].join('\n')}\0`);
  }
  return hash.digest('hex');
}

function main() {
  const name = process.argv[2];
  const target = targets[name];
  if (!target) {
    console.error(`Aufruf: node scripts/nur-wenn-geaendert.mjs ${Object.keys(targets).join('|')}`);
    process.exit(2);
  }
  const marker = join(root, target.output, '.eingaben');
  const current = fingerprint(target);
  const previous = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : null;
  if (
    process.env.REZIPROQ_IMMER_BAUEN !== '1' &&
    previous === current &&
    existsSync(join(root, target.proof))
  ) {
    console.log(
      `Bau ${name}: Eingaben unverändert, ${relative(root, join(root, target.output))} bleibt`,
    );
    return;
  }
  const started = Date.now();
  const result = spawnSync(target.command, {
    cwd: join(root, target.cwd),
    stdio: 'inherit',
    shell: true,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
  writeFileSync(marker, `${current}\n`);
  console.log(`Bau ${name}: ${Math.round((Date.now() - started) / 1000)} s`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
