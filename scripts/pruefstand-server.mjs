#!/usr/bin/env node
// Prüfstand: lokale Seite mit dem Stand der Prüfungen (http://localhost:5190). Zeigt, was gerade
// läuft, die letzten Läufe von check:schnell, check:commit und check mit Dauer, Testzahlen und roten
// Tests, was welche Stufe prüft und die letzten Commits. Die Daten schreibt scripts/pruefen.mjs
// (scripts/pruefstand.mjs). Startet mit jedem Prüflauf mit; läuft schon einer, endet dieser sofort.
// Von Hand: pnpm pruefstand

import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readState } from './pruefstand.mjs';
import { umsetzungPage, umsetzungSnapshot } from './pruefstand-umsetzung.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const port = Number(process.env.PRUEFSTAND_PORT ?? 5190);

/** Was welche Stufe prüft (E-K0-37, scripts/pruefen.mjs) */
export const stages = [
  {
    key: 'schnell',
    title: 'Stufe 1 · schnell',
    command: 'pnpm check:schnell',
    when: 'während der Arbeit, nach jeder größeren Änderung',
    what: [
      'Typen aller Pakete',
      'Format und Lint der geänderten Dateien',
      'Unit-Tests, die eine geänderte Datei berühren',
    ],
  },
  {
    key: 'commit',
    title: 'Stufe 2 · Commit-Tor',
    command: 'pnpm check:commit',
    when: 'vor jedem Commit, etwa 1 bis 2 Minuten (Teststrategie, E-K0-41)',
    what: [
      'Typen, Format und Lint der geänderten Dateien',
      'die geänderten Testdateien; bei Schema oder Migrationen dazu die Zeilenrechte aller Tabellen',
      'die geänderten E2E-Specs und die Rauchprobe (Anmeldung, Heute)',
    ],
  },
  {
    key: 'voll',
    title: 'Stufe 3 · voll',
    command: 'pnpm check',
    when: 'einmal am Ende jedes Pakets und vor dem Bericht, im Hintergrund',
    what: [
      'Typen, Lint, Migrationen, Rollen',
      'alle Unit-, Datenbank-, RLS- und Cross-Tenant-Tests',
      'Zeitmessung LS-01, alle E2E von App und Website',
    ],
  },
];

function alive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function commits() {
  const result = spawnSync(
    'git',
    ['log', '-10', '--date=format:%d.%m. %H:%M', '--format=%h%x09%ad%x09%s'],
    { cwd: root, encoding: 'utf8' },
  );
  if (result.status !== 0) return [];
  return result.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash, date, subject] = line.split('\t');
      return { hash, date, subject: subject?.slice(0, 200) ?? '' };
    });
}

/** Typische Dauer je Stufe: Mittel der letzten grünen Läufe */
export function typicalSeconds(history) {
  const result = {};
  for (const stage of stages) {
    const green = history
      .filter((run) => run.stage === stage.key && run.status === 'gruen' && run.endedAt)
      .slice(0, 5)
      .map((run) => (Date.parse(run.endedAt) - Date.parse(run.startedAt)) / 1000);
    result[stage.key] = green.length
      ? Math.round(green.reduce((sum, value) => sum + value, 0) / green.length)
      : null;
  }
  return result;
}

export function snapshot() {
  const { current, history } = readState();
  // Ein Lauf, dessen Prozess nicht mehr lebt, ist abgebrochen (z. B. Fenster geschlossen)
  const now =
    current?.status === 'laeuft' && !alive(current.pid)
      ? { ...current, status: 'abgebrochen' }
      : current;
  return {
    now: new Date().toISOString(),
    current: now,
    history,
    stages,
    typical: typicalSeconds(history),
    commits: commits(),
  };
}

const page = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prüfstand · Reziproq</title>
<style>
  :root { --ink:#0f1b22; --text:#14181b; --petrol:#0b7a6a; --petrol-dark:#0a5c50; --mint:#4fd1b4;
    --mint-soft:#e1f3ed; --paper:#f4f5f2; --line:#dfe2dd; --line-soft:#eceeea; --muted:#5a636b;
    --risk:#94201a; --risk-soft:#f6e3e1; --success:#2f5f1d; --success-soft:#e8f1df;
    --warning:#74500a; --warning-soft:#f8eed6; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--paper); color:var(--text);
    font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 1120px; margin: 0 auto; padding: 32px 20px 64px; display:flex; flex-direction:column; gap:22px; }
  h1 { font-size: 34px; line-height:1.08; margin:0; letter-spacing:-0.01em; }
  .where { color: var(--muted); margin-top: 6px; }
  .label { font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin: 0 0 8px 4px; }
  .group { background:#fff; border-radius:16px; overflow:hidden; }
  .row { padding: 12px 16px; border-top: 1px solid var(--line-soft); display:flex; gap:12px; align-items:flex-start; }
  .row:first-child { border-top: 0; }
  .grow { flex:1; min-width:0; }
  .detail { color: var(--muted); font-size: 13px; }
  .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .chip { display:inline-block; border-radius:999px; padding:2px 10px; font-size:12px; font-weight:600; white-space:nowrap; min-width:92px; text-align:center; }
  .gruen { background:var(--success-soft); color:var(--success); }
  .rot { background:var(--risk-soft); color:var(--risk); }
  .laeuft { background:var(--mint-soft); color:var(--petrol-dark); }
  .abgebrochen, .uebersprungen { background:var(--line-soft); color:var(--muted); }
  .next { background: var(--ink); color:#fff; border-radius:18px; padding:22px; display:flex; flex-direction:column; gap:12px; }
  .next .kicker { color: var(--mint); font-size: 13px; font-weight: 600; }
  .next h2 { margin:0; font-size: 22px; line-height:1.2; }
  .next .detail { color:#c9d1d3; }
  .steps { display:flex; flex-direction:column; gap:8px; margin-top: 4px; }
  .step { display:flex; gap:10px; align-items:center; }
  .dot { width:22px; height:22px; border-radius:50%; flex:none; display:grid; place-items:center; font-size:12px; font-weight:700; }
  .dot.gruen { background: var(--petrol); color:#fff; }
  .dot.rot { background: var(--risk); color:#fff; }
  .dot.laeuft { background: var(--mint); color: var(--ink); }
  .dot.offen, .dot.uebersprungen, .dot.abgebrochen { border: 2px solid #b9bfba; background: transparent; color: transparent; }
  .bar { height:6px; border-radius:3px; background:#2a3a42; overflow:hidden; }
  .bar > span { display:block; height:100%; background: var(--mint); }
  details summary { cursor:pointer; list-style:none; }
  details summary::-webkit-details-marker { display:none; }
  .fail { padding: 8px 16px 12px 50px; border-top: 1px solid var(--line-soft); font-size: 13px; }
  .fail b { font-weight: 600; }
  .fail code { display:block; color: var(--risk); white-space: pre-wrap; word-break: break-word; margin-top: 2px; }
  .cols { display:grid; gap:22px; grid-template-columns: 1fr; }
  @media (min-width: 900px) { .cols { grid-template-columns: minmax(0,1fr) 380px; } }
  ul { margin: 6px 0 0 18px; padding:0; }
  .stage { padding: 14px 16px; border-top: 1px solid var(--line-soft); }
  .stage:first-child { border-top:0; }
  .stage code, .row code { background: var(--line-soft); padding: 1px 6px; border-radius: 6px; font-size: 12px; }
  .empty { padding: 16px; color: var(--muted); }
  .private { border: 1.5px dashed #b9bfba; background: var(--line-soft); border-radius: 16px; padding: 14px 16px; color: var(--muted); font-size: 13px; }
</style>
</head>
<body>
<main>
  <nav style="font-weight:600"><a href="/" style="color:var(--text);text-decoration:none;margin-right:16px">Prüfungen</a><a href="/umsetzung" style="color:var(--petrol-dark);text-decoration:none">Umsetzung</a></nav>
  <header>
    <h1>Prüfstand</h1>
    <div class="where" id="where">Reziproq · lokal · wird geladen …</div>
  </header>
  <section id="jetzt" aria-label="Jetzt"></section>
  <div class="cols">
    <section aria-labelledby="l-laeufe">
      <p class="label" id="l-laeufe">Letzte Läufe</p>
      <div class="group" id="laeufe"></div>
    </section>
    <aside style="display:flex;flex-direction:column;gap:22px">
      <section aria-labelledby="l-stufen">
        <p class="label" id="l-stufen">Was wann läuft</p>
        <div class="group" id="stufen"></div>
      </section>
      <section aria-labelledby="l-langsam">
        <p class="label" id="l-langsam">Langsamste Tests · letzter Lauf</p>
        <div class="group" id="langsam"></div>
      </section>
      <section aria-labelledby="l-commits">
        <p class="label" id="l-commits">Letzte Commits</p>
        <div class="group" id="commits"></div>
      </section>
      <div class="private">Nur lokal auf diesem Rechner. Jeder Lauf von <code>pnpm check:schnell</code>, <code>check:commit</code> und <code>check</code> erscheint hier, egal wer ihn startet. Die Seite lädt alle 3 Sekunden neu.</div>
    </aside>
  </div>
</main>
<script>
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stageName = { schnell: 'Stufe 1 · schnell', commit: 'Stufe 2 · Commit', voll: 'Stufe 3 · voll' };
const statusText = { gruen: 'grün', rot: 'rot', laeuft: 'läuft', abgebrochen: 'abgebrochen', uebersprungen: 'übersprungen' };
const nf = new Intl.NumberFormat('de-DE');
const dur = (s) => s == null ? '–' : s < 60 ? s + ' s' : Math.floor(s / 60) + ' Min. ' + String(s % 60).padStart(2, '0') + ' s';
const when = (iso) => iso ? new Intl.DateTimeFormat('de-DE', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }).format(new Date(iso)) : '–';
const secondsOf = (run, now) => Math.round(((run.endedAt ? Date.parse(run.endedAt) : now) - Date.parse(run.startedAt)) / 1000);
const tests = (summary) => {
  if (!summary || summary.passed == null) return '';
  const parts = [nf.format(summary.passed) + ' grün'];
  if (summary.failed) parts.push(nf.format(summary.failed) + ' rot');
  if (summary.flaky) parts.push(nf.format(summary.flaky) + ' wackelig');
  if (summary.skipped) parts.push(nf.format(summary.skipped) + ' übersprungen');
  return parts.join(' · ');
};
const failuresOf = (run) => run.steps.flatMap((step) => (step.summary?.failures ?? []).map((f) => ({ ...f, step: step.label })));
const stepSummary = (run, kind) => run.steps.filter((s) => s.summary?.kind === kind).map((s) => s.summary)[0] ?? null;
const open = new Set();

function renderNow(data) {
  const run = data.current;
  const now = Date.parse(data.now);
  const el = document.getElementById('jetzt');
  if (!run) { el.innerHTML = '<div class="next"><div class="kicker">Jetzt</div><h2>Noch keine Prüfung erfasst</h2><div class="detail">Der nächste Lauf von pnpm check:schnell, check:commit oder check erscheint hier.</div></div>'; return; }
  const running = run.status === 'laeuft';
  const typical = data.typical[run.stage];
  const elapsed = secondsOf(run, now);
  const percent = running && typical ? Math.min(95, Math.round(elapsed / typical * 100)) : null;
  const steps = run.steps.map((s) => '<div class="step"><span class="dot ' + s.status + '">' + (s.status === 'gruen' ? '✓' : s.status === 'rot' ? '✗' : s.status === 'laeuft' ? '●' : '') + '</span><div class="grow">' + esc(s.label) + (s.note ? ' · ' + esc(s.note) : '') + (s.summary ? ' <span class="detail">· ' + esc(tests(s.summary)) + '</span>' : '') + '</div><span class="num detail">' + (s.status === 'laeuft' ? dur(Math.round((now - Date.parse(s.startedAt)) / 1000)) : s.seconds ? dur(s.seconds) : '') + '</span></div>').join('');
  const title = running
    ? esc(stageName[run.stage]) + ' läuft seit ' + dur(elapsed)
    : esc(stageName[run.stage]) + ' ' + esc(statusText[run.status]) + ' nach ' + dur(elapsed);
  const kicker = running ? 'Jetzt' : 'Zuletzt · ' + when(run.endedAt ?? run.startedAt);
  const fails = failuresOf(run);
  el.innerHTML = '<div class="next"><div class="kicker">' + kicker + '</div><h2>' + title + '</h2>'
    + '<div class="detail">' + esc(run.branch) + ' · auf ' + esc(run.commit) + ' „' + esc(run.subject.slice(0, 90)) + (run.subject.length > 90 ? '…' : '') + '“ · ' + run.changed + ' geänderte Dateien' + (run.ohneWebsite ? ' · ohne Website' : '') + '</div>'
    + (percent != null ? '<div class="bar" aria-label="ungefähr ' + percent + ' Prozent"><span style="width:' + percent + '%"></span></div><div class="detail">Typisch ' + dur(typical) + ' für diese Stufe</div>' : '')
    + '<div class="steps">' + steps + '</div>'
    + (fails.length ? '<div class="detail" style="color:#ffb4ab">' + fails.length + ' rote Tests, Einzelheiten unten in „Letzte Läufe“</div>' : '')
    + '</div>';
}

function renderRuns(data) {
  const now = Date.parse(data.now);
  const runs = [data.current, ...data.history].filter(Boolean).filter((r, i, all) => all.findIndex((x) => x.id === r.id) === i);
  const el = document.getElementById('laeufe');
  if (!runs.length) { el.innerHTML = '<div class="empty">Noch keine Läufe.</div>'; return; }
  el.innerHTML = runs.slice(0, 40).map((run) => {
    const unit = stepSummary(run, 'vitest');
    const e2e = run.steps.filter((s) => s.summary?.kind === 'playwright').map((s) => s.summary);
    const fails = failuresOf(run);
    const red = run.steps.find((s) => s.status === 'rot');
    const line = [
      unit ? 'Unit ' + tests(unit) : null,
      ...e2e.map((s) => 'E2E ' + tests(s)),
      red ? 'rot in: ' + red.label : null,
    ].filter(Boolean).join(' · ');
    const head = '<div class="row"><span class="chip ' + run.status + '">' + statusText[run.status] + '</span><div class="grow"><div>' + esc(stageName[run.stage]) + ' · ' + when(run.startedAt) + ' · <span class="num">' + dur(secondsOf(run, now)) + '</span></div><div class="detail">' + esc(run.commit) + ' „' + esc(run.subject.slice(0, 80)) + (run.subject.length > 80 ? '…' : '') + '“ · ' + run.changed + ' Dateien' + (run.backfilled ? ' · nachgetragen aus dem Protokoll' : '') + '</div>' + (line ? '<div class="detail">' + esc(line) + '</div>' : '') + '</div></div>';
    if (!fails.length) return head;
    const isOpen = open.has(run.id) ? ' open' : '';
    return '<details data-id="' + esc(run.id) + '"' + isOpen + '><summary>' + head + '</summary>' + fails.map((f) => '<div class="fail"><b>' + esc(f.name) + '</b><div class="detail">' + esc(f.file) + ' · ' + esc(f.step) + '</div>' + (f.message ? '<code>' + esc(f.message) + '</code>' : '') + '</div>').join('') + '</details>';
  }).join('');
  el.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => { d.open ? open.add(d.dataset.id) : open.delete(d.dataset.id); }));
}

function renderSlowest(data) {
  const runs = [data.current, ...data.history].filter(Boolean);
  const latest = (kind) => runs.map((run) => run.steps.find((s) => s.summary?.kind === kind && s.summary.slowest?.length)).find(Boolean)?.summary.slowest ?? [];
  const block = (title, rows, withName) => rows.length ? '<div class="stage"><b>' + title + '</b>' + rows.slice(0, 5).map((r) => '<div class="step" style="margin-top:6px"><span class="grow detail">' + esc(withName ? r.name : r.file.split('/').slice(-2).join('/')) + '</span><span class="num detail">' + r.seconds.toLocaleString('de-DE') + ' s</span></div>').join('') + '</div>' : '';
  const html = block('Unit, je Datei', latest('vitest'), false) + block('E2E, je Test', latest('playwright'), true);
  document.getElementById('langsam').innerHTML = html || '<div class="empty">Kommt mit dem nächsten Lauf.</div>';
}

function renderStages(data) {
  document.getElementById('stufen').innerHTML = data.stages.map((s) => '<div class="stage"><div><b>' + esc(s.title) + '</b> · <code>' + esc(s.command) + '</code></div><div class="detail">' + esc(s.when) + (data.typical[s.key] ? ' · typisch ' + dur(data.typical[s.key]) : '') + '</div><ul class="detail">' + s.what.map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul></div>').join('');
  document.getElementById('commits').innerHTML = data.commits.length ? data.commits.map((c) => '<div class="row"><div class="grow"><div><code>' + esc(c.hash) + '</code> <span class="num detail">' + esc(c.date) + '</span></div><div class="detail">' + esc(c.subject.slice(0, 120)) + (c.subject.length > 120 ? '…' : '') + '</div></div></div>').join('') : '<div class="empty">Keine Commits gefunden.</div>';
}

async function refresh() {
  try {
    const data = await (await fetch('stand.json', { cache: 'no-store' })).json();
    const run = data.current;
    document.getElementById('where').textContent = 'Reziproq · lokal' + (run ? ' · ' + run.branch : '') + ' · aktualisiert ' + new Intl.DateTimeFormat('de-DE', { hour:'2-digit', minute:'2-digit', second:'2-digit' }).format(new Date(data.now));
    renderNow(data); renderRuns(data); renderSlowest(data); renderStages(data);
  } catch {
    document.getElementById('where').textContent = 'Reziproq · lokal · der Prüfstand antwortet gerade nicht';
  }
}
refresh();
setInterval(refresh, 3000);
</script>
</body>
</html>
`;

export function handler(request, response) {
  const url = new URL(request.url ?? '/', 'http://localhost');
  if (url.pathname === '/stand.json') {
    response.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(JSON.stringify(snapshot()));
    return;
  }
  // E-K0-41: Stand der Umsetzung aus Plan und Git
  if (url.pathname === '/umsetzung.json') {
    response.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(JSON.stringify(umsetzungSnapshot(root)));
    return;
  }
  if (url.pathname === '/umsetzung') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(umsetzungPage);
    return;
  }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(page);
    return;
  }
  response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
  response.end('Nicht gefunden');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = createServer(handler);
  server.on('error', (error) => {
    // Läuft schon ein Prüfstand, ist nichts zu tun
    if (error.code === 'EADDRINUSE') process.exit(0);
    console.error(error);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Prüfstand: http://localhost:${port}`);
  });
}
