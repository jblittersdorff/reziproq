// Prüfstand (Gründer, 03.12.2026): Jeder Lauf von scripts/pruefen.mjs (check:schnell, check:commit,
// check) hält hier fest, was gerade läuft und wie die letzten Läufe ausgingen: Stufen mit Dauer,
// Zahl der Tests und rote Tests mit der ersten Zeile des Fehlers. Die Seite dazu liefert
// scripts/pruefstand-server.mjs (http://localhost:5190). Gespeichert wird unter node_modules/.cache,
// also nie im Repo.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const defaultDir = join(root, 'node_modules/.cache/reziproq-pruefstand');
/** Wie viele abgeschlossene Läufe die Seite zeigt */
export const historyLimit = 60;

/** Steuerzeichen ESC der Farben, als Text gebaut (Lint: keine Steuerzeichen im Regex) */
const ansi = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
const firstLine = (text) =>
  String(text ?? '')
    // ANSI-Farben aus den Meldungen der Testläufer
    .replace(ansi, '')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
    ?.slice(0, 300) ?? '';

function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Schreibt erst in eine Hilfsdatei, dann umbenennen: Die Seite liest nie eine halbe Datei. */
function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(temp, file);
}

function git(args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : '';
}

/** Vitest, Reporter json: Zahlen und rote Tests (Datei und voller Name) */
export function summarizeVitest(report) {
  if (!report || typeof report !== 'object') return null;
  const failures = [];
  for (const file of report.testResults ?? []) {
    const name = String(file.name ?? '').replace(`${root}/`, '');
    const failed = (file.assertionResults ?? []).filter((test) => test.status === 'failed');
    for (const test of failed) {
      failures.push({
        file: name,
        name: test.fullName ?? test.title ?? '',
        message: firstLine(test.failureMessages?.[0]),
      });
    }
    // Eine Datei, die schon beim Laden scheitert, hat keine einzelnen Tests
    if (failed.length === 0 && file.status === 'failed') {
      failures.push({ file: name, name: '(Datei)', message: firstLine(file.message) });
    }
  }
  const slowest = (report.testResults ?? [])
    .map((file) => ({
      file: String(file.name ?? '').replace(`${root}/`, ''),
      name: '',
      seconds: Math.round(((file.endTime ?? 0) - (file.startTime ?? 0)) / 100) / 10,
    }))
    .filter((entry) => entry.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 8);
  return {
    kind: 'vitest',
    slowest,
    total: report.numTotalTests ?? 0,
    passed: report.numPassedTests ?? 0,
    failed: report.numFailedTests ?? 0,
    skipped: (report.numPendingTests ?? 0) + (report.numTodoTests ?? 0),
    files: report.numTotalTestSuites ?? (report.testResults ?? []).length,
    failures: failures.slice(0, 50),
  };
}

/** Playwright, Reporter json: Zahlen und rote Tests (Datei, Titel, erste Zeile des Fehlers) */
export function summarizePlaywright(report) {
  if (!report || typeof report !== 'object' || !report.stats) return null;
  const failures = [];
  const durations = [];
  const walk = (suite, titles) => {
    const path = suite.title && !suite.title.endsWith('.ts') ? [...titles, suite.title] : titles;
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const seconds = (test.results ?? []).reduce((sum, entry) => sum + (entry.duration ?? 0), 0);
        durations.push({
          file: spec.file ?? suite.file ?? '',
          name: [...path, spec.title].join(' › '),
          seconds: Math.round(seconds / 100) / 10,
        });
        if (test.status !== 'unexpected') continue;
        const result = [...(test.results ?? [])].reverse().find((entry) => entry.error);
        failures.push({
          file: spec.file ?? suite.file ?? '',
          name: [...path, spec.title].join(' › '),
          message: firstLine(result?.error?.message),
        });
      }
    }
    for (const child of suite.suites ?? []) walk(child, path);
  };
  for (const suite of report.suites ?? []) walk(suite, []);
  const { expected = 0, unexpected = 0, flaky = 0, skipped = 0 } = report.stats;
  return {
    kind: 'playwright',
    slowest: durations.sort((a, b) => b.seconds - a.seconds).slice(0, 8),
    total: expected + unexpected + flaky + skipped,
    passed: expected,
    failed: unexpected,
    flaky,
    skipped,
    failures: failures.slice(0, 50),
  };
}

/**
 * Ein Lauf auf dem Prüfstand. `dir` nur für Tests; sonst node_modules/.cache/reziproq-pruefstand.
 * Läuft schon ein anderer Lauf, wird er als abgebrochen in den Verlauf übernommen.
 */
export function startRun(
  { stage, changed, ownList = null, ohneWebsite = false },
  dir = defaultDir,
) {
  const current = join(dir, 'aktuell.json');
  const history = join(dir, 'verlauf.json');
  const previous = readJson(current, null);
  if (previous?.status === 'laeuft') {
    const list = readJson(history, []);
    list.unshift({ ...previous, status: 'abgebrochen', endedAt: new Date().toISOString() });
    writeJson(history, list.slice(0, historyLimit));
  }
  const run = {
    id: `${Date.now()}-${process.pid}`,
    pid: process.pid,
    stage,
    status: 'laeuft',
    startedAt: new Date().toISOString(),
    endedAt: null,
    branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
    commit: git(['rev-parse', '--short', 'HEAD']),
    subject: git(['log', '-1', '--format=%s']).slice(0, 160),
    changed: changed.length,
    changedFiles: changed.slice(0, 80),
    ownList: Boolean(ownList),
    ohneWebsite,
    steps: [],
  };
  const save = () => writeJson(current, run);
  save();
  return {
    run,
    /** Eine Stufe beginnt; `report` ist der JSON-Bericht, den sie schreibt (oder null) */
    stepStart(label, command, report = null) {
      run.steps.push({
        label,
        command,
        status: 'laeuft',
        startedAt: new Date().toISOString(),
        seconds: null,
        summary: null,
        report,
      });
      save();
    },
    stepEnd(ok, seconds) {
      const step = run.steps.at(-1);
      if (!step) return;
      step.status = ok ? 'gruen' : 'rot';
      step.seconds = seconds;
      if (step.report && existsSync(step.report.file)) {
        const data = readJson(step.report.file, null);
        step.summary =
          step.report.kind === 'vitest' ? summarizeVitest(data) : summarizePlaywright(data);
      }
      save();
    },
    /** Eine Stufe ohne Lauf, z. B. „E2E Web: nichts betroffen“ */
    note(label, text) {
      run.steps.push({ label, status: 'uebersprungen', note: text, seconds: 0, summary: null });
      save();
    },
    end(ok) {
      run.status = ok ? 'gruen' : 'rot';
      run.endedAt = new Date().toISOString();
      const list = readJson(history, []);
      list.unshift(run);
      writeJson(history, list.slice(0, historyLimit));
      save();
    },
  };
}

export function readState(dir = defaultDir) {
  return {
    current: readJson(join(dir, 'aktuell.json'), null),
    history: readJson(join(dir, 'verlauf.json'), []),
  };
}
