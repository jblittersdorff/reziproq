import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readState, startRun, summarizePlaywright, summarizeVitest } from './pruefstand.mjs';
import { handler, stages, typicalSeconds } from './pruefstand-server.mjs';

// Prüfstand (Gründer, 03.12.2026): Jeder Prüflauf hält Stufen, Dauer, Testzahlen und rote Tests
// fest; die Seite unter http://localhost:5190 zeigt sie.

const dirs = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'pruefstand-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('Prüfstand', () => {
  it('fasst den JSON-Bericht von Vitest zusammen, mit roten Tests und erster Zeile des Fehlers', () => {
    const summary = summarizeVitest({
      numTotalTests: 5,
      numPassedTests: 3,
      numFailedTests: 1,
      numPendingTests: 1,
      numTodoTests: 0,
      numTotalTestSuites: 2,
      testResults: [
        {
          name: '/x/apps/api/src/a.test.ts',
          status: 'failed',
          assertionResults: [
            { fullName: 'A › rechnet', status: 'passed', failureMessages: [] },
            {
              fullName: 'A › bucht',
              status: 'failed',
              failureMessages: ['\u001b[31mAssertionError: expected 1 to be 2\u001b[39m\n    at x'],
            },
          ],
        },
        {
          name: '/x/b.test.ts',
          status: 'failed',
          message: 'Cannot find module',
          assertionResults: [],
        },
      ],
    });
    expect(summary).toMatchObject({ kind: 'vitest', total: 5, passed: 3, failed: 1, skipped: 1 });
    expect(summary.failures).toEqual([
      {
        file: '/x/apps/api/src/a.test.ts',
        name: 'A › bucht',
        message: 'AssertionError: expected 1 to be 2',
      },
      { file: '/x/b.test.ts', name: '(Datei)', message: 'Cannot find module' },
    ]);
  });

  it('fasst den JSON-Bericht von Playwright zusammen, wackelige Tests extra', () => {
    const summary = summarizePlaywright({
      stats: { expected: 10, unexpected: 1, flaky: 2, skipped: 1 },
      suites: [
        {
          title: 'wk-01-seiten.spec.ts',
          file: 'wk-01-seiten.spec.ts',
          specs: [
            {
              title: 'Wertkonto (1440)',
              file: 'wk-01-seiten.spec.ts',
              tests: [
                {
                  status: 'unexpected',
                  results: [{ error: { message: 'Error: expect(locator).toBeVisible()\nmore' } }],
                },
              ],
            },
          ],
          suites: [],
        },
      ],
    });
    expect(summary).toMatchObject({ total: 14, passed: 10, failed: 1, flaky: 2, skipped: 1 });
    expect(summary.failures).toEqual([
      {
        file: 'wk-01-seiten.spec.ts',
        name: 'Wertkonto (1440)',
        message: 'Error: expect(locator).toBeVisible()',
      },
    ]);
  });

  it('merkt sich die langsamsten Testdateien und E2E-Tests', () => {
    const unit = summarizeVitest({
      numTotalTests: 2,
      numPassedTests: 2,
      testResults: [
        { name: '/x/schnell.test.ts', startTime: 1_000, endTime: 1_400, assertionResults: [] },
        { name: '/x/langsam.test.ts', startTime: 1_000, endTime: 86_000, assertionResults: [] },
      ],
    });
    expect(unit.slowest.map((entry) => [entry.file, entry.seconds])).toEqual([
      ['/x/langsam.test.ts', 85],
      ['/x/schnell.test.ts', 0.4],
    ]);
    const e2e = summarizePlaywright({
      stats: { expected: 2, unexpected: 0, flaky: 0, skipped: 0 },
      suites: [
        {
          title: 'a.spec.ts',
          specs: [
            {
              title: 'kurz',
              file: 'a.spec.ts',
              tests: [{ status: 'expected', results: [{ duration: 1_200 }] }],
            },
            {
              title: 'Drehbuch',
              file: 'a.spec.ts',
              tests: [{ status: 'expected', results: [{ duration: 312_000 }] }],
            },
          ],
        },
      ],
    });
    expect(e2e.slowest.map((entry) => [entry.name, entry.seconds])).toEqual([
      ['Drehbuch', 312],
      ['kurz', 1.2],
    ]);
  });

  it('hält einen Lauf fest: Stufen mit Dauer und Zahlen, danach im Verlauf', () => {
    const dir = tempDir();
    const report = join(dir, 'vitest.json');
    const stand = startRun({ stage: 'commit', changed: ['a.ts', 'b.ts'] }, dir);
    expect(readState(dir).current).toMatchObject({ stage: 'commit', status: 'laeuft', changed: 2 });
    stand.stepStart('Typen', 'pnpm typecheck');
    stand.stepEnd(true, 6);
    stand.stepStart('Unit- und Datenbanktests', 'npx vitest run', { kind: 'vitest', file: report });
    writeFileSync(
      report,
      JSON.stringify({ numTotalTests: 2, numPassedTests: 2, numFailedTests: 0, testResults: [] }),
    );
    stand.stepEnd(true, 120);
    stand.note('E2E Web', 'nichts betroffen');
    stand.end(true);
    const { current, history } = readState(dir);
    expect(current.status).toBe('gruen');
    expect(current.steps.map((step) => [step.label, step.status, step.seconds])).toEqual([
      ['Typen', 'gruen', 6],
      ['Unit- und Datenbanktests', 'gruen', 120],
      ['E2E Web', 'uebersprungen', 0],
    ]);
    expect(current.steps[1].summary).toMatchObject({ passed: 2, failed: 0 });
    expect(history).toHaveLength(1);
    expect(history[0].id).toBe(current.id);
  });

  it('ein neuer Lauf übernimmt einen hängengebliebenen als abgebrochen', () => {
    const dir = tempDir();
    startRun({ stage: 'schnell', changed: [] }, dir);
    const second = startRun({ stage: 'commit', changed: [] }, dir);
    const { current, history } = readState(dir);
    expect(current.id).toBe(second.run.id);
    expect(history.map((run) => [run.stage, run.status])).toEqual([['schnell', 'abgebrochen']]);
  });

  it('typische Dauer je Stufe aus den letzten grünen Läufen', () => {
    const run = (stage, status, seconds) => ({
      stage,
      status,
      startedAt: '2026-12-03T20:00:00.000Z',
      endedAt: new Date(Date.parse('2026-12-03T20:00:00.000Z') + seconds * 1000).toISOString(),
    });
    expect(
      typicalSeconds([
        run('commit', 'gruen', 600),
        run('commit', 'rot', 60),
        run('commit', 'gruen', 400),
      ]),
    ).toEqual({ schnell: null, commit: 500, voll: null });
  });

  it('liefert die Seite und den Stand als JSON', async () => {
    const server = createServer(handler);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
      const page = await fetch(`http://127.0.0.1:${port}/`);
      expect(page.headers.get('content-type')).toContain('text/html');
      expect(await page.text()).toContain('<title>Prüfstand · Reziproq</title>');
      const data = await (await fetch(`http://127.0.0.1:${port}/stand.json`)).json();
      expect(data.stages.map((stage) => stage.command)).toEqual(
        stages.map((stage) => stage.command),
      );
      expect(Array.isArray(data.history)).toBe(true);
      expect((await fetch(`http://127.0.0.1:${port}/anderes`)).status).toBe(404);
    } finally {
      server.close();
    }
  });
});
