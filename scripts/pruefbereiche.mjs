// Welche E2E-Specs eine Änderung betrifft (E-K0-37, Stufe 2 von `pnpm check:commit`).
//
// Übergreifendes (Migrationen, Schema, Seed, Rahmen, Bausteine, Texte, Gateway, Auth) betrifft alle
// Specs. Routen eines Bereichs (Kunden, Lieferanten-Akte, Termine, Wert, Warengruppen) wählen nur
// ihren Bereich; den Rundgang über alle Routen macht die Rauchprobe (E-K0-39). Sonst ordnet je Fachbereich ein Muster die geänderte Datei einer Gruppe von
// Specs zu; dazu kommen geänderte Specs selbst und eine kleine Rauchprobe. Eine Datei, die keine
// Regel kennt, gilt als übergreifend: Im Zweifel läuft alles.

/** Ändert sich das, laufen alle E2E-Tests */
const global = [
  /^packages\/db\/drizzle\//,
  /^packages\/db\/src\/schema\//,
  /^packages\/db\/src\/(hollmann|demo-setup|demo-story|seed)/,
  /^packages\/db\/src\/(layers|roles|tenant|client|clock|env)\./,
  /^packages\/shared\/src\/(permissions|areas|me|workers|index)\./,
  /^apps\/web\/src\/(components\/ui|features\/shell|features\/auth|locales|styles|testing)\//,
  /^apps\/web\/src\/(main|router)\./,
  // E-K0-39: Routen außerhalb der Bereiche unten (Wurzel, Anmeldung, Rahmen) bleiben übergreifend
  /^apps\/web\/src\/routes\/(?!_app\/(kunden|beziehungen|termine|wert|warengruppen)\/)/,
  /^apps\/web\/src\/lib\/(i18n|auth|clock|format|utils)\./,
  /^apps\/web\/(index\.html|vite\.config\.ts|playwright\.config\.ts|package\.json)$/,
  /^apps\/web\/e2e\/[^/]+\.ts$/,
  /^apps\/api\/src\/(app\.module|main|common\/|config\/)/,
  /^apps\/api\/src\/modules\/(auth|ai-gateway|spaces|audit|organizations|me)\//,
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^biome\.json$/,
];

/**
 * Sammeldateien (E-K0-38): Sie bündeln nur Aufrufe und Exporte; ob die Aufrufer noch passen, prüft die
 * Typprüfung. Sie wählen keine E2E-Specs selbst: Es laufen die Bereiche der übrigen geänderten
 * Dateien, mindestens die Rauchprobe.
 */
export const collectors = [
  /^apps\/web\/src\/lib\/api\.ts$/,
  /^packages\/db\/src\/index\.ts$/,
  // E-K0-39: Routenbaum und Weiterleitungen ändern sich mit jeder Route; ob jede Route einer Regel
  // folgt, prüft route-moves.node.test.ts, den Rundgang über alle Routen die Rauchprobe (plt-09)
  /^apps\/web\/src\/routeTree\.gen\.ts$/,
  /^packages\/shared\/src\/route-moves\.ts$/,
];
/** Ohne Einfluss auf die Oberfläche: Doku, Tests der API und der Datenbank, Skripte der Prüfung */
const ignored = [
  /^docs\//,
  /\.md$/,
  /^apps\/api\/src\/.*\.test\.ts$/,
  /^packages\/db\/src\/.*\.test\.ts$/,
  /^packages\/shared\/src\/.*\.test\.ts$/,
  /^apps\/web\/src\/.*\.test\.tsx?$/,
  /^scripts\/(pruefen|pruefbereiche|pruefstand|pruefstand-server)(\.test)?\.mjs$/,
  /^apps\/website\//,
  /^\.claude\//,
  /^\.gitignore$/,
];

/**
 * Fachbereiche: Muster auf den Pfad (Fachbereich in web, api oder shared) und die Specs dazu.
 * `name` erscheint im Bericht.
 */
const areas = [
  {
    name: 'Termin (Vorbereiten, Beiträge, Deck, Im Termin, Danach)',
    path: /(features|modules)\/(meetings|protocol|decks|documents|transcripts)\/|shared\/src\/(meeting|protocol|deck|documents|transcripts|contribution)|routes\/_app\/termine\//,
    specs: /^(dm-01-drehbuch-k3|pr-01-.*|dk-01-.*|ki-07|qbr-.*|in-05|in-03)$/,
  },
  {
    name: 'Beitrag und Bestätigen per Link',
    path: /(features|modules)\/confirm-links\/|shared\/src\/confirm-links/,
    specs: /^(bl-01|dm-01-drehbuch-k2|dm-01-drehbuch-k3)$/,
  },
  {
    name: 'Heute, Erledigt, Kurz prüfen, Mein Agent',
    path: /(features|modules)\/(today|focus|review|agents|my-agent|start|ai-drafts|hints)\/|shared\/src\/(my-day|done|focus|my-agent|hints|ai-drafts|start|today|why|sentence|review)/,
    specs: /^(he-01|ma-01|ki-16|dm-01-drehbuch-k1|dm-01|umb-02|ux-20-phase-1)$/,
  },
  {
    name: 'Akte, Beziehungen, Zusagen',
    path: /(features|modules)\/(akte|relationships|commitments|comments|touchpoints|suppliers|customers|actions|activities)\/|shared\/src\/(akte|commitments|comments|touchpoints|customers|actions|activities|relationships|suppliers|supplier-profile|supplier-name|call-points|spend)|routes\/_app\/(beziehungen|kunden)\//,
    specs:
      /^(ak-01|zq-01|bz-01|nav-06|nav-12|plt-03a|plt-03b|dm-01-drehbuch-k2|ux-20-phase-2|ux-20-phase-3|lp-01-.*)$/,
  },
  {
    name: 'Postfach und Anbindungen',
    path: /(features|modules)\/(postfach|mails|integrations|calendar|imports|master-data|notifications|email)\/|shared\/src\/(mails|integrations|calendar|import|import-api|import-batch|import-demo|master-data|notifications)\./,
    specs: /^(po-01|in-0[1-7]|dm-01-drehbuch-k2|ki-15|plt-05a|plt-05b|plt-07a)$/,
  },
  {
    name: 'Segmente, Bewertung, Feedback, Mandat',
    path: /(features|modules)\/(ratings|rounds|segment-model|portfolio|feedback|mandates|invitations)\/|shared\/src\/(segment|rating|feedback|mandate|invitation|round|survey|portfolio)/,
    specs: /^(seg-.*|bz-01|fs-01|aw-01|feedback-in-app|dm-01-drehbuch-k2|ma-01)$/,
  },
  {
    name: 'Lieferantenplan, Gemeinsamer Plan, Spielregeln',
    // GP-01 (K4-e.3): Seite des Gemeinsamen Plans (features/plan, gp-*)
    path: /(features|modules)\/(supplier-plan|supplier-plans|jbp|plan|playbook|impact|opportunities|insights|overview|workspace)\/|shared\/src\/(plan|jbp|initiatives|impact|levers|opportunities|scorecard|playbook|rule-sets|rules-share|supplier-plan|account-plan|cycle|next-cycle|insights|workspace)\.|routes\/_app\/kunden\//,
    specs: /^(spl-.*|plb-.*|lif-.*|aw-01|zyk-.*|pul-08|qs-05|gp-.*)$/,
  },
  {
    // WK-01 (K4-b): Wert-Engine, Ergebnisse und Wertkonto
    name: 'Ergebnisse und Wertkonto',
    path: /(features|modules)\/value\/|shared\/src\/value|routes\/_app\/wert\//,
    specs: /^wk-.*$/,
  },
  {
    name: 'Warengruppen',
    path: /(features|modules)\/material-groups\/|shared\/src\/material-group|routes\/_app\/warengruppen\//,
    specs: /^wg-.*$/,
  },
  {
    name: 'Demo und Regie',
    path: /(features|modules)\/demo\/|shared\/src\/demo/,
    specs: /^dm-01.*$/,
  },
  {
    name: 'Frag Reziproq',
    path: /(features|modules)\/(prompt|search)\/|shared\/src\/(prompt|search)\./,
    specs: /^(ki-01|nav-05)$/,
  },
  {
    name: 'Einstellungen und Profil',
    path: /(features|modules)\/(settings|profile|sso|support|data-export|print|pdf-exports|styleguide|design)\//,
    specs: /^(plt-0[1-2]|plt-0[6-8]|plt-1[0-3]|umb-05|design|t-ci)$/,
  },
];

/** Läuft immer mit: Anmeldung, Heute und der Rundgang über alle Routen auf Englisch */
const smoke = ['plt-01', 'he-01', 'plt-09'];

/**
 * @param {string[]} changed geänderte Dateien (Pfade ab dem Projekt)
 * @param {string[]} specs alle E2E-Specs (Dateiname ohne .spec.ts)
 * @param {Map<string, string[]>} [helperUsers] je Hilfsdatei unter apps/web/e2e die Specs, die sie nutzen
 * @returns {{ all: boolean, specs: string[], reasons: string[] }}
 */
/**
 * Pfad für die Shell in einfachen Anführungszeichen: Routen wie `kunden/$id/…` darf die Shell nicht
 * ersetzen, sonst prüfen Biome und Vitest die Datei still nicht.
 */
export function quoted(file) {
  return `'${file.replaceAll("'", "'\\''")}'`;
}

export function e2eSelection(changed, specs, helperUsers = new Map()) {
  const reasons = [];
  const picked = new Set();
  let collected = false;
  for (const file of changed) {
    if (ignored.some((pattern) => pattern.test(file))) continue;
    // E-K0-39: Eine Hilfsdatei der E2E-Tests wählt die Specs, die sie nutzen; unbekannt: alles
    const helper = file.match(/^apps\/web\/e2e\/([^/]+)\.ts$/);
    const users = helper && !file.endsWith('.spec.ts') ? helperUsers.get(helper[1]) : undefined;
    if (users) {
      for (const name of users) picked.add(name);
      reasons.push(`${file}: Hilfsdatei von ${users.length} Specs`);
      continue;
    }
    if (collectors.some((pattern) => pattern.test(file))) {
      collected = true;
      reasons.push(`${file}: Sammeldatei, Typprüfung prüft die Aufrufer`);
      continue;
    }
    const spec = file.match(/^apps\/web\/e2e\/(.+)\.spec\.ts$/);
    if (spec) {
      picked.add(spec[1]);
      reasons.push(`${file}: die Spec selbst`);
      continue;
    }
    if (global.some((pattern) => pattern.test(file))) {
      return { all: true, specs, reasons: [...reasons, `${file}: übergreifend, alle Specs`] };
    }
    const hits = areas.filter((area) => area.path.test(file));
    if (hits.length === 0) {
      return {
        all: true,
        specs,
        reasons: [...reasons, `${file}: keinem Bereich zugeordnet, alle Specs`],
      };
    }
    for (const area of hits) {
      const matched = specs.filter((name) => area.specs.test(name));
      for (const name of matched) picked.add(name);
      reasons.push(`${file}: ${area.name} (${matched.length} Specs)`);
    }
  }
  if (picked.size === 0 && !collected) return { all: false, specs: [], reasons };
  for (const name of smoke) if (specs.includes(name)) picked.add(name);
  return { all: false, specs: [...picked].sort(), reasons };
}
