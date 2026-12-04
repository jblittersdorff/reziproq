// Stand der Umsetzung für den Prüfstand (http://localhost:5190/umsetzung, E-K0-41): welche Pakete des
// Umsetzungsplans fertig sind, woran gerade gebaut wird, was die Vorschau zeigt und was heute dazukam.
// Alles wird beim Aufruf aus docs/umsetzungsplan.md und Git gelesen, nichts wird von Hand gepflegt.
// Gebaut wird in der Reihenfolge der Tabelle im Plan: Das Paket des jüngsten Commits mit Kennung
// (z. B. „K5-b.4 …“) läuft, alle Pakete davor sind fertig, die danach offen.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const git = (cwd, args) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : '';
};

/** Pakete der Tabelle (Reihenfolge = Bauweise), Schritte je Paket aus „- K5-b: Umfang am …“ */
export function parsePlan(text) {
  const packages = [];
  for (const line of text.split('\n')) {
    const match = line.match(/^\| \*\*(K\d(?:-[a-z])?|Z)\*\* \| ([^|]+) \|/);
    if (match?.[1] && match[2]) packages.push({ key: match[1], title: match[2].trim() });
  }
  const finished = new Set(
    [...text.matchAll(/^- (K\d-[a-z]|Z) fertig am/gm)].map((match) => match[1]),
  );
  const steps = {};
  let current = null;
  for (const line of text.split('\n')) {
    const head = line.match(/^- (K\d-[a-z]): Umfang am/);
    if (head?.[1]) {
      current = head[1];
      steps[current] = [];
      continue;
    }
    const step = line.match(/^ {2}- (K\d-[a-z]\.\d+[a-z]?) (.+)$/);
    if (current && step?.[1]?.startsWith(`${current}.`)) {
      steps[current].push({ key: step[1], text: step[2] });
    } else if (!line.startsWith('  ')) {
      current = null;
    }
  }
  return { packages, finished, steps };
}

/** Kennung des Pakets und des Schritts eines Commits, z. B. „K5-b.3b …“ → K5-b, K5-b.3b */
export function keyOf(subject) {
  const match = subject.match(/^(K\d-[a-z])(\.\d+[a-z]?)?[\s:]/);
  return match?.[1] ? { pkg: match[1], step: match[1] + (match[2] ?? '') } : null;
}

/** Stand aus Plan und Commits (neueste zuerst) */
export function progress(plan, subjects) {
  const keys = subjects.map(keyOf).filter(Boolean);
  const order = plan.packages.map((entry) => entry.key);
  let currentIndex = keys[0] ? order.indexOf(keys[0].pkg) : -1;
  if (currentIndex >= 0 && plan.finished.has(order[currentIndex])) currentIndex += 1;
  const state = (index) =>
    currentIndex < 0
      ? 'offen'
      : index < currentIndex
        ? 'fertig'
        : index === currentIndex
          ? 'läuft'
          : 'offen';
  const packages = plan.packages.map((entry, index) => ({ ...entry, state: state(index) }));
  const current = packages[currentIndex] ?? null;
  const committed = new Set(keys.filter((key) => key.pkg === current?.key).map((key) => key.step));
  const stepState = (step) =>
    [...committed].some((key) => key === step.key || key.startsWith(step.key)) ? 'fertig' : 'offen';
  const steps = current
    ? (plan.steps[current.key] ?? []).map((step) => ({ ...step, state: stepState(step) }))
    : [];
  const firstOpen = steps.find((step) => step.state === 'offen');
  if (firstOpen) firstOpen.state = 'in Arbeit';
  const chapters = [];
  for (const entry of packages) {
    const chapter = entry.key === 'Z' ? 'Z' : entry.key.slice(0, 2);
    let group = chapters.find((item) => item.chapter === chapter);
    if (!group) {
      group = { chapter, done: 0, total: 0 };
      chapters.push(group);
    }
    group.total += 1;
    if (entry.state === 'fertig') group.done += 1;
  }
  return {
    done: packages.filter((entry) => entry.state === 'fertig').length,
    total: packages.length,
    current,
    steps,
    next: packages.filter((entry) => entry.state === 'offen').slice(0, 4),
    chapters,
  };
}

/** Alles für die Seite: Fortschritt, Commits von heute, Stand der Vorschau */
export function umsetzungSnapshot(root) {
  const planFile = join(root, 'docs/umsetzungsplan.md');
  const plan = parsePlan(existsSync(planFile) ? readFileSync(planFile, 'utf8') : '');
  const subjects = git(root, ['log', '-300', '--format=%s']).split('\n').filter(Boolean);
  const today = git(root, ['log', '--since=midnight', '--format=%h|%cI|%s'])
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash, date, ...rest] = line.split('|');
      return { hash, date, subject: rest.join('|') };
    });
  const previewDir = join(root, '..', 'reziproq-vorschau', 'app');
  const [previewHash, previewDate, ...previewRest] = existsSync(previewDir)
    ? git(previewDir, ['log', '-1', '--format=%h|%cI|%s']).split('|')
    : [];
  return {
    now: new Date().toISOString(),
    branch: git(root, ['branch', '--show-current']),
    ...progress(plan, subjects),
    today,
    preview: previewHash
      ? { hash: previewHash, date: previewDate, subject: previewRest.join('|') }
      : null,
  };
}

export const umsetzungPage = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Umsetzung · Reziproq</title>
<style>
  :root { --ink:#0f1b22; --text:#14181b; --petrol:#0b7a6a; --petrol-dark:#0a5c50; --mint:#4fd1b4;
    --mint-soft:#e1f3ed; --paper:#f4f5f2; --line-soft:#eceeea; --muted:#5a636b;
    --success:#2f5f1d; --success-soft:#e8f1df; --warning:#74500a; --warning-soft:#f8eed6; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--paper); color:var(--text);
    font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 1120px; margin: 0 auto; padding: 32px 20px 64px; display:flex; flex-direction:column; gap:22px; }
  nav a { color: var(--petrol-dark); margin-right: 16px; font-weight: 600; text-decoration: none; }
  nav a.on { color: var(--text); }
  h1 { font-size: 34px; line-height:1.08; margin:0; }
  .where { color: var(--muted); margin-top: 6px; }
  .label { font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin: 0 0 8px 4px; }
  .group { background:#fff; border-radius:16px; overflow:hidden; }
  .row { padding: 12px 16px; border-top: 1px solid var(--line-soft); display:flex; gap:12px; align-items:flex-start; }
  .row:first-child { border-top: 0; }
  .grow { flex:1; min-width:0; }
  .detail { color: var(--muted); font-size: 13px; }
  .chip { display:inline-block; border-radius:999px; padding:2px 10px; font-size:12px; font-weight:600; white-space:nowrap; }
  .fertig { background:var(--success-soft); color:var(--success); }
  .inarbeit, .laeuft { background:var(--warning-soft); color:var(--warning); }
  .offen { background:var(--line-soft); color:var(--muted); }
  .next { background: var(--ink); color: #fff; border-radius: 20px; padding: 22px 24px; }
  .next .k { color: var(--mint); font-size: 13px; font-weight: 600; margin: 0 0 6px; }
  .next h2 { margin: 0 0 6px; font-size: 22px; }
  .bar { height: 8px; background: var(--line-soft); border-radius: 999px; overflow: hidden; }
  .bar > span { display:block; height:100%; background: var(--petrol); }
  .cols { display:grid; gap:22px; grid-template-columns: minmax(0,1fr); }
  @media (min-width: 900px) { .cols { grid-template-columns: minmax(0,1fr) 340px; } }
  code { font-size: 13px; }
  a { color: var(--petrol-dark); }
</style>
</head>
<body>
<main>
  <nav><a href="/">Prüfungen</a><a class="on" href="/umsetzung">Umsetzung</a></nav>
  <header><h1>Umsetzung</h1><div class="where" id="where">wird geladen</div></header>
  <section class="next" id="jetzt"></section>
  <div class="cols">
    <div style="display:flex;flex-direction:column;gap:22px">
      <section><p class="label">Schritte des laufenden Pakets</p><div class="group" id="schritte"></div></section>
      <section><p class="label">Heute fertig</p><div class="group" id="heute"></div></section>
    </div>
    <div style="display:flex;flex-direction:column;gap:22px">
      <section><p class="label">In der Vorschau</p><div class="group" id="vorschau"></div></section>
      <section><p class="label">Kapitel</p><div class="group" id="kapitel"></div></section>
      <section><p class="label">Als Nächstes</p><div class="group" id="naechstes"></div></section>
    </div>
  </div>
</main>
<script>
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const time = (iso) => new Intl.DateTimeFormat('de-DE', { hour:'2-digit', minute:'2-digit' }).format(new Date(iso));
const chip = (state) => '<span class="chip ' + state.replace(' ', '').replace('ä', 'ae') + '">' + esc(state) + '</span>';
const names = { K0: 'Kapitel 0 · Grundlagen', K1: 'Kapitel 1 · Heute, Frag, Agent', K2: 'Kapitel 2 · Lieferanten und Akte', K3: 'Kapitel 3 · Termin und JBP', K4: 'Kapitel 4 · Wert', K5: 'Kapitel 5 · Lieferantenseite und Deal', K6: 'Kapitel 6 · Warengruppen', K7: 'Kapitel 7 · Kanäle', K8: 'Kapitel 8 · Vergabe', Z: 'Z · Pilot' };
async function refresh() {
  const data = await (await fetch('umsetzung.json', { cache: 'no-store' })).json();
  document.getElementById('where').textContent = data.done + ' von ' + data.total + ' Paketen fertig · ' + (data.branch || '') + ' · aktualisiert ' + time(data.now);
  const open = data.steps.find((s) => s.state === 'in Arbeit');
  document.getElementById('jetzt').innerHTML = data.current
    ? '<p class="k">Jetzt in Arbeit · ' + esc(data.current.key) + '</p><h2>' + esc(data.current.title) + '</h2><div>' + (open ? 'Schritt ' + esc(open.key) + ': ' + esc(open.text) : 'Alle Schritte gebaut; volle Prüfung und Bericht stehen an.') + '</div>'
    : '<h2>Noch kein Paket begonnen</h2>';
  document.getElementById('schritte').innerHTML = data.steps.length ? data.steps.map((s) => '<div class="row"><div class="grow"><b>' + esc(s.key) + '</b><div class="detail">' + esc(s.text) + '</div></div>' + chip(s.state) + '</div>').join('') : '<div class="row detail">Keine Schritte im Plan.</div>';
  document.getElementById('heute').innerHTML = data.today.length ? data.today.map((c) => '<div class="row"><div class="grow"><div><code>' + esc(c.hash) + '</code> <span class="detail">' + time(c.date) + '</span></div><div class="detail">' + esc(c.subject) + '</div></div></div>').join('') : '<div class="row detail">Heute noch kein Commit.</div>';
  document.getElementById('vorschau').innerHTML = data.preview ? '<div class="row"><div class="grow"><div><code>' + esc(data.preview.hash) + '</code> <span class="detail">' + time(data.preview.date) + '</span></div><div class="detail">' + esc(data.preview.subject) + '</div><div><a href="http://localhost:5173">localhost:5173</a> · <a href="http://localhost:5173/demo/als/hollmann-jan-luka">als Jan-Luka</a> · <a href="http://localhost:5173/demo/als/rheintal-kim-kaiser">als Kim Kaiser</a></div></div></div>' : '<div class="row detail">Die Vorschau läuft nicht (pnpm vorschau).</div>';
  document.getElementById('kapitel').innerHTML = data.chapters.map((c) => '<div class="row"><div class="grow"><div>' + esc(names[c.chapter] || c.chapter) + ' <span class="detail">' + c.done + ' von ' + c.total + '</span></div><div class="bar"><span style="width:' + Math.round(100 * c.done / c.total) + '%"></span></div></div></div>').join('');
  document.getElementById('naechstes').innerHTML = data.next.length ? data.next.map((p) => '<div class="row"><div class="grow"><b>' + esc(p.key) + '</b><div class="detail">' + esc(p.title) + '</div></div></div>').join('') : '<div class="row detail">Nichts offen.</div>';
}
refresh();
setInterval(refresh, 10000);
</script>
</body>
</html>
`;
