import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { movedTo, normalizeRoute, routeMoveFor, routeMoves, routeMovesDoc } from '@reziproq/shared';
import { describe, expect, it } from 'vitest';

// NAV-10 TN-07, UX-20 TU-07 (K1-d): Jede Adresse des Routenbaums folgt genau einer Regel der Tabelle
// alt → neu; aktive Regeln zeigen auf bestehende Seiten. docs/weiterleitungen.md entsteht daraus
// (`pnpm weiterleitungen` schreibt sie neu).

const treeFile = fileURLToPath(new URL('../routeTree.gen.ts', import.meta.url));
const docFile = fileURLToPath(new URL('../../../../docs/weiterleitungen.md', import.meta.url));

/** Alle Adressen des Routenbaums, wie TanStack Router sie erzeugt */
function treeRoutes(): string[] {
  const source = readFileSync(treeFile, 'utf8');
  const block = /export interface FileRoutesByFullPath \{([\s\S]*?)\n\}/.exec(source)?.[1] ?? '';
  return [
    ...new Set([...block.matchAll(/'([^']+)':/g)].map((match) => normalizeRoute(match[1] ?? ''))),
  ];
}

describe('Weiterleitungen alt → neu (TN-07)', () => {
  const routes = treeRoutes();

  it('jede Route des Routenbaums folgt einer Regel', () => {
    expect(routes.length).toBeGreaterThan(200);
    expect(routes.filter((route) => !routeMoveFor(route))).toEqual([]);
  });

  it('jede aktive Regel zeigt auf eine bestehende Seite, und keine Seite des Baums wird umgeleitet', () => {
    const known = new Set(routes);
    // K2-e.5b: Ein Ziel wie /mappe/segment/$id gehört zur Route /mappe/$art/$id; ein Abschnitt mit
    // Parameter im Baum nimmt jeden festen Abschnitt des Ziels auf, ein Parameter nur einen Parameter
    const parts = (path: string) => path.split('/').filter(Boolean);
    const isParam = (part: string) => part.startsWith('$');
    const servedBy = (route: string, target: string) => {
      const [own, wanted] = [parts(route), parts(target)];
      return (
        own.length === wanted.length &&
        own.every((part, index) => {
          const other = wanted[index] ?? '';
          return part === other || (isParam(part) && (isParam(other) || !other.startsWith('*')));
        })
      );
    };
    for (const move of routeMoves.filter((entry) => entry.status === 'aktiv')) {
      const target = normalizeRoute(move.to?.split(/[?#]/)[0] ?? '');
      expect(
        known.has(target) || routes.some((route) => servedBy(route, target)),
        `${move.from} → ${move.to}`,
      ).toBe(true);
      expect(known.has(normalizeRoute(move.from)), `${move.from} hat noch eine eigene Seite`).toBe(
        false,
      );
    }
    expect(routes.filter((route) => movedTo(route))).toEqual([]);
  });

  it('die Adressen aus NAV-10 leiten weiter; der Suchteil bleibt erhalten', () => {
    expect(movedTo('/mein-tag')).toBe('/heute');
    expect(movedTo('/start/')).toBe('/heute');
    expect(movedTo('/uebersicht')).toBe('/wert');
    expect(movedTo('/wirkung', 'sicht=ebit&gj=2026')).toBe('/wert?sicht=ebit&gj=2026');
    expect(movedTo('/lieferanten', 'ansicht=matrix')).toBe('/beziehungen?ansicht=matrix');
    // BZ-01 (K2-b.5): Portfolio ist die Linse Segmente; Unterseiten folgen mit K2-e
    expect(movedTo('/portfolio')).toBe('/beziehungen?linse=segmente');
    expect(movedTo('/portfolio', 'warengruppe=g1')).toBe(
      '/beziehungen?linse=segmente&warengruppe=g1',
    );
    expect(movedTo('/portfolio/matrix')).toBeNull();
    expect(movedTo('/portfolio/runden/550e8400-e29b-41d4-a716-446655440050')).toBeNull();
    expect(movedTo('/agenten')).toBe('/mein-agent');
    expect(movedTo('/einstellungen/ki/agenten')).toBe('/mein-agent');
    // AK-01, E-K2-12 (K2-c.7, T2-15): Die Aktivitäten stehen im Verlauf der Akte; der Suchteil
    // bleibt, die Sprungmarke des Ziels steht am Ende
    const rel = '550e8400-e29b-41d4-a716-446655440010';
    expect(movedTo(`/lieferanten/${rel}/aktivitaeten`)).toBe(
      `/beziehungen/${rel}?sicht=privat#verlauf`,
    );
    expect(movedTo(`/lieferanten/${rel}/aktivitaeten`, 'filter=mails')).toBe(
      `/beziehungen/${rel}?sicht=privat&filter=mails#verlauf`,
    );
    // K2-f.3 (E-K2-45): Übersicht und Teilen der Spielregeln leiten ins Blatt
    expect(movedTo(`/lieferanten/${rel}/beziehung/spielregeln`)).toBe(
      `/beziehungen/${rel}/spielregeln`,
    );
    expect(movedTo(`/lieferanten/${rel}/beziehung/spielregeln/teilen`)).toBe(
      `/beziehungen/${rel}/spielregeln#teilen`,
    );
    // K2-f.4 (E-K2-47): Einladen geht im Profil-Blatt am Ansprechpartner
    expect(movedTo(`/lieferanten/${rel}/beziehung/team/einladen`)).toBe(
      `/beziehungen/${rel}/profil#team`,
    );
    // GP-01, E-K4-30 (K4-e.6): Der Einstieg des Plans leitet auf den Gemeinsamen Plan
    expect(movedTo(`/lieferanten/${rel}/plan`)).toBe(`/beziehungen/${rel}/plan`);
    // Die übrigen bleiben bis zu ihrem Paket: Überblick (Jahreszyklus), Bearbeiten der Spielregeln
    // (Ablauf), Pflege, Bearbeiten im Plan und die Wirkung einer Initiative (E-K4-30)
    const initiative = '550e8400-e29b-41d4-a716-446655440070';
    for (const path of [
      '',
      '/beziehung/spielregeln/bearbeiten',
      '/beziehung/spielregeln/vorschlag',
      '/beziehung/team',
      '/plan/themen',
      '/plan/freigabe',
      '/plan/versionen',
      '/plan/initiativen/neu',
      `/plan/initiativen/${initiative}`,
      `/wirkung/initiativen/${initiative}`,
      `/wirkung/initiativen/${initiative}/baseline`,
    ]) {
      expect(movedTo(`/lieferanten/${rel}${path}`), path).toBeNull();
    }
    // K4-c.6: Die Zielkarte steht im Wertkonto. E-K4-30: Der Überblick bleibt mit dem Jahreszyklus
    // (Gerüst der Seiten darunter); kein Paket nennt den Umzug bisher
    expect(routeMoveFor(`/lieferanten/${rel}`)?.move.package).toBe('offen');
    expect(routeMoveFor(`/lieferanten/${rel}/plan/themen`)?.move.package).toBe('offen');
    expect(routeMoveFor(`/lieferanten/${rel}/beziehung/spielregeln`)?.move.package).toBe('K2-f.3');
    expect(routeMoveFor(`/lieferanten/${rel}/beziehung/team/einladen`)?.move.package).toBe(
      'K2-f.4',
    );
    expect(routeMoveFor(`/lieferanten/${rel}/strategie/spend`)?.move.package).toBe('offen');
    // TE-01 T3-15 (K3-a.2, E-K3-10): der Termin ist ein Objekt, Liste und Umsetzung führen zur Akte;
    // ein alter `?reiter=` geht mit, die Seite öffnet die passende Phase
    const meeting = '550e8400-e29b-41d4-a716-446655440060';
    expect(movedTo(`/lieferanten/${rel}/umsetzung/termine/${meeting}`)).toBe(`/termine/${meeting}`);
    expect(movedTo(`/lieferanten/${rel}/umsetzung/termine/${meeting}`, 'reiter=ergebnisse')).toBe(
      `/termine/${meeting}?reiter=ergebnisse`,
    );
    expect(movedTo(`/lieferanten/${rel}/umsetzung/termine`)).toBe(`/beziehungen/${rel}`);
    expect(movedTo(`/lieferanten/${rel}/umsetzung`)).toBe(`/beziehungen/${rel}`);
    for (const path of ['neu', `${meeting}/bearbeiten`]) {
      expect(movedTo(`/lieferanten/${rel}/umsetzung/termine/${path}`), path).toBeNull();
    }
    // PR-01 (K3-e.4b): Agenda, Notiz und Protokoll leiten zum Termin; der Lieferant behält sie bis K5
    for (const path of ['agenda', 'notiz', 'protokoll']) {
      expect(movedTo(`/lieferanten/${rel}/umsetzung/termine/${meeting}/${path}`), path).toBe(
        `/termine/${meeting}`,
      );
      expect(movedTo(`/kunden/${rel}/umsetzung/termine/${meeting}/${path}`), path).toBeNull();
    }
    expect(movedTo(`/kunden/${rel}/umsetzung/termine/${meeting}`)).toBeNull();
    expect(movedTo('/heute')).toBeNull();
    // MA-01 T1-MA5 (K1-f.5): keine Seite Agenten mehr; ein Lauf steht im Warum
    expect(movedTo('/einstellungen/ki/agenten/neu')).toBe('/mein-agent');
    expect(movedTo('/einstellungen/ki/agenten/eigene/550e8400-e29b-41d4-a716-446655440040')).toBe(
      '/mein-agent',
    );
    expect(movedTo('/einstellungen/ki/agenten/550e8400-e29b-41d4-a716-446655440041')).toBe(
      '/mein-agent',
    );
    expect(movedTo('/einstellungen/ki/agenten/laeufe/550e8400-e29b-41d4-a716-446655440042')).toBe(
      '/warum/550e8400-e29b-41d4-a716-446655440042',
    );
    // HE-01 (K1-e.4): die Liste der Hinweise geht in Alles auf, ein Hinweis in Warum
    expect(movedTo('/hinweise')).toBe('/heute?ansicht=alles');
    expect(movedTo('/hinweise/550e8400-e29b-41d4-a716-446655440030')).toBe(
      '/warum/550e8400-e29b-41d4-a716-446655440030',
    );
    // HE-01 (K1-e.3): Neu eingegangen geht in Heute auf
    expect(movedTo('/mein-tag/eingang')).toBe('/heute?ansicht=alles');
  });

  it('docs/weiterleitungen.md ist aktuell', () => {
    const doc = routeMovesDoc(routes);
    if (process.env.WEITERLEITUNGEN_SCHREIBEN) writeFileSync(docFile, doc);
    expect(readFileSync(docFile, 'utf8')).toBe(doc);
  });
});
