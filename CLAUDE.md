# Reziproq

Kollaborationsplattform für strategische Lieferantenbeziehungen. Käufer und Lieferanten
arbeiten in derselben App; Daten sind strikt nach Organisation und Beziehung getrennt.

## Befehle

- pnpm dev: alles lokal starten; startet nicht, wenn schon ein Dev-Server läuft (`scripts/dev-guard.mjs`).
  pnpm dev:stop beendet alle Dev-Prozesse des Projekts, auch verwaiste aus geschlossenen Terminals
- pnpm vorschau [commit]: feste Vorschau unter localhost:5173 (Website 5180), Standard der letzte Commit.
  Eigener Worktree `../reziproq-vorschau/app`, eigene Datenbank `reziproq_vorschau` frisch aus Seed,
  Demo-Setup und Hollmann, gebaut statt im Watch-Modus; Demo-Sitzungen überstehen Neustarts. Der
  Gründer schaut nur dort; nach jedem grünen Commit neu starten. Sie belegt die Ports von pnpm dev.
  pnpm vorschau:stop beendet sie, pnpm vorschau:status zeigt den Stand
- Prüfen in drei Stufen (E-K0-37, `scripts/pruefen.mjs`); „geändert“ heißt gegenüber dem letzten
  Commit, mit neuen Dateien:
  - pnpm check:schnell: während der Arbeit (Sekunden bis 2 Minuten): Typen, Format und Lint der
    geänderten Dateien, Unit-Tests zu geänderten Dateien
  - pnpm check:commit: vor jedem Commit: Typen, Lint, Migration, Rollen, alle Unit-, RLS- und
    Cross-Tenant-Tests, E2E nur der betroffenen Bereiche (`scripts/pruefbereiche.mjs`) mit
    Rauchprobe; bei Übergreifendem (Migration, Schema, Seed, Rahmen, Bausteine, Texte,
    Unbekanntes) alle E2E. Routen eines Bereichs wählen nur ihren Bereich (E-K0-39). Sammeldateien
    (api.ts, Routenbaum, Weiterleitungen) wählen keine E2E selbst; Zeilenrechte und
    Migrationen von vorn laufen nur, wenn sich Schema oder Migrationen ändern (E-K0-38). Immer erst
    check:schnell, dann check:commit `--ohne-website` lässt die Website aus, `--dateien <liste>` prüft nur
    die eigenen Dateien, wenn jemand parallel arbeitet
  - pnpm check: alles, was die CI prüfte (dazu Zeitmessung LS-01 und alle E2E von Web und Website);
    am Ende jedes Pakets, vor dem Bericht an den Gründer und bei Änderungen an Prüfung oder Aufbau.
    Einzeln: pnpm typecheck, pnpm lint, pnpm test, pnpm test:e2e
  - Prüfstand: http://localhost:5190 zeigt, was gerade geprüft wird, die letzten Läufe aller drei
    Stufen mit Dauer, Testzahlen und roten Tests (`scripts/pruefstand.mjs`, Daten unter
    node_modules/.cache). Jeder Prüflauf startet die Seite mit; von Hand: pnpm pruefstand
  - API und Web für die E2E-Tests werden nur gebaut, wenn sich ihre Eingaben geändert haben
    (`scripts/nur-wenn-geaendert.mjs`; REZIPROQ_IMMER_BAUEN=1 baut immer)
- pnpm --filter @reziproq/db db:generate / db:migrate: Migrationen
- pnpm weiterleitungen: docs/weiterleitungen.md aus der Tabelle alt → neu (`packages/shared/src/route-moves.ts`) neu schreiben;
  ein Test prüft, dass jede Route der App einer Regel folgt
- pnpm db:seed: Beispieldaten der Test-Mandanten (Entwicklung und automatische Tests); richtet sie
  danach mit pnpm demo:setup auf die echten Konten ein (Käufer OEM 1 mit allen Rechten, Lieferant
  Lieferant 1), ohne erfundene Personen. Davon getrennt ist der Demo-Mandant Hollmann mit
  synthetischen Personen nach DM-01 (E-K0-04)
- pnpm demo:hollmann: legt den Demo-Mandanten Hollmann an oder bringt ihn auf den Stand des Seeds
  (feste IDs, beliebig oft). Anmelden ohne Zitadel mit DEMO_SESSIONS=true in der .env unter
  /demo/als/<Person>, z. B. hollmann-jan-luka (E-K0-05, nur lokal, nie im Betrieb)
- pnpm demo:aufzeichnen: Drehbuch K3 einmal mit dem Modell im Modus Aufzeichnen; schreibt die
  Antworten nach packages/db/src/hollmann-aufzeichnungen-k3.ts, die pnpm demo:hollmann lädt
  (E-K3-38). Braucht ANTHROPIC_API_KEY in der .env; AI_PROVIDER=anthropic setzt nur dieser Lauf
- Automatische Tests schreiben nie in die Entwicklungsdatenbank, sondern in reziproq_test
- Testlauf: Web- und API-Tests teilen sich je Worker die geladenen Module (isolate: false). Ein Test,
  der Module mit vi.mock ersetzt oder eigenen Zustand in einer Ersetzung hält, gehört in
  `isolatedTests` in apps/web/vitest.config.ts bzw. apps/api/vitest.config.ts. Datenbanktests
  kopieren die Vorlage mit createTempDatabase({ from: 'migrated' | 'seeded' }) statt selbst zu
  migrieren; nur Tests der Migrationen spielen sie selbst ein

## Lokaler Betrieb

Bis der Gründer es ausdrücklich aufhebt, läuft alles lokal (GitHub-Actions-Minuten aufgebraucht).
Es gilt G-1 aus `docs/entscheidungen.md`: kein `gh`, keine GitHub Actions; GitHub dient nur als
Sicherung (E-K0-36). Die Workflows bleiben abgeschaltet.

- `git push` nur auf den aktuellen Arbeitsbranch zu `origin`, nach jedem grünen Commit, nie auf
  `main`, nie mit `--force`.
- Kein `gh`, keine Pull Requests, keine Issues, keine Releases, keine Aufrufe der GitHub-API.
- Workflows nicht wieder einschalten (keine Trigger `push` oder `pull_request` in `.github/`).
- Kein `git pull` und kein `git fetch`, außer der Gründer bittet darum.
- Remotes nicht ändern und nicht entfernen.
- Commits nur lokal, klein und mit klarer Nachricht, auf dem aktuellen Branch.
- Vor jedem Commit läuft lokal `pnpm check:commit` (Typprüfung, Lint, alle Unit-, RLS- und
  Cross-Tenant-Tests, E2E der betroffenen Bereiche); ein Commit entsteht nur, wenn alles grün ist.
  Am Ende jedes Pakets und vor dem Bericht an den Gründer läuft der volle `pnpm check` (E-K0-37).
- Wenn ein Schritt GitHub darüber hinaus bräuchte: anhalten und den Gründer fragen.

## Aufbau

- apps/web: React 19, Vite 8, TanStack Router und Query, shadcn/ui; alle Texte Deutsch und Englisch
- apps/api: NestJS 12 (ESM) mit zod, ein Modul je Fachbereich unter src/modules/, Jobs mit pg-boss
- packages/db: Drizzle-Schema, SQL-Migrationen, Row-Level-Security-Policies
- packages/shared: zod-Schemas und Typen für web und api
- docs/specs: eine Spec je Anforderung, ID im Dateinamen (z. B. SEG-02.md)

## Umbau KI-nativ (seit 24.11.2026)

- Grundlage: `docs/umsetzungsplan.md` (Pakete K0 bis Z, ein Paket je Sitzung, nur nach Go des
  Gründers), `docs/entscheidungen.md` (Entscheidungen E-… und Grundregeln G-1 bis G-10),
  `docs/inventar.md`, Glossar und Rechte (Abschnitte „Umbau KI-nativ“).
- Rangfolge bei Widersprüchen: Entscheidungen, dann Specs, dann Designsprache, dann
  Bildvorlagen. Widersprüche melden und nach der höheren Quelle weiterarbeiten.
- Bestand, Abweichungen und offene Punkte: `docs/k0-abweichungen.md`.
- Nicht bauen: Claims, Risiko, Vertrag einschließlich Vertragsleck, eigene Agenten der Kunden
  (G-4, E-K0-13).

## Regeln

- Jede Beziehung hat drei Ebenen: käuferprivat, geteilt, lieferantenprivat
- Datenzugriff nur über die Mandanten-Session; Row-Level Security nie umgehen
- Keine Fremdschlüssel von geteilten auf private Tabellen
- Rechte immer über can() im Backend prüfen, nie nur im Frontend
- Keine Bewertung einzelner Personen, nur Organisationen, Funktionen und Beziehungen
- Keine Zugangsdaten im Code, nur über Umgebungsvariablen
- Neue Abhängigkeiten nur mit MIT-, Apache-, BSD- oder ISC-Lizenz, Version fest gepinnt
- Jede Änderung mit Test; vor dem Bauen die Spec in docs/specs/ lesen. Ein Test je Kriterium auf
  genau einer Ebene (Unit, API oder ein E2E je Seite), nichts doppelt (E-K0-39)
- Für jede Arbeit an der Oberfläche gilt der Skill ui-design
- Alles in AWS entsteht über infra/ mit OpenTofu, nie per Hand in der Konsole
- Ein Ordner je Fachbereich: apps/api/src/modules/<bereich>, apps/web/src/features/<bereich>
- Add-ons werden je Kunde über eine Freischalt-Tabelle aktiviert
- Die Werkstoff- bzw. Warengruppe je Lieferant gehört zum Kern-Datenmodell
- Sobald für eine gemeinsame Initiative Wirkung eingerichtet ist, trägt sie ihre GuV-Wirkung:
  Hebel, GuV-Zeile, Wirkungsart, eingefrorene Baseline, Reifegrad R1-R5; realisiert erst nach
  Freigabe durch Controlling
- EBIT-Wirkung nie mit Kostenvermeidung, Cash oder strategischem Wert addieren
- Geldbeträge als Ganzzahl in Cent mit Währung, nie als Gleitkommazahl
- Warengruppen kommen nach dem Lieferantenmanagement (G-9): Pakete K6 bis K8 erst nach K5-g;
  auch nichts dafür vorbauen. Ausnahme nur auf ausdrückliche Anweisung des Gründers

## Oberfläche: Designsprache „Zwei Kreise“

`docs/design/designsprache.md` ist die verbindliche Vorgabe für jede Oberfläche
von Reziproq: Käuferseite, Lieferantenseite, Seiten ohne Anmeldung, Mails,
Fehlerseiten, leere Zustände. Die Dateien in `docs/design/referenz/` sind
Vorlagen für Aufbau und exakte Werte, kein Code zum Übernehmen.

Gilt für jede Änderung an der Oberfläche:

1. Farben, Schriften, Radien und Schatten nur über die Tokens. Keine Hex-Werte,
   keine Schriftnamen, keine Einzelwerte in Komponenten.
2. Erst einen Baustein aus dem UI-Paket nehmen. Gibt es keinen passenden, den
   Baustein im UI-Paket anlegen, nicht in der Seite.
3. Gibt es für eine Seite eine Vorlage in `docs/design/referenz/`, folgt die
   Seite ihr. Gibt es keine, gelten Regeln und Bausteine der Designsprache und
   die ähnlichste Vorlage.
4. Die fünfzehn Regeln der Designsprache gelten auf jeder Seite, besonders: Titel
   nennt die Aufgabe. Höchstens eine Hauptaktion in der Tinte-Karte. Parteien,
   Termine und Schritte sind Kreise. Klickbares ist eine Pille. Privat grau
   gestrichelt mit Schloss, geteilt Mint mit Doppelring, KI-Entwurf mit dünnem
   Mint-Rand, Zeile „Entwurf von Reziproq“ und Quellen. Status immer als Text.
   Jede Nachricht in die Mitte trägt ihre Kennzeichnung.
5. Jede Seite funktioniert auf Telefonbreite und mit Tastatur. Text hat
   mindestens 4,5:1 Kontrast. Die Seite scrollt nie seitwärts.
6. Überlagerungen gibt es nur als Blatt, als „Frag Reziproq“ mit ⌘K und als die
   Dialoge „So teilen“ und „Agenda freigeben“ (E-K0-01); sonst keine Pop-ups.
7. Eine Spec beschreibt Inhalt und Verhalten, die Designsprache das Aussehen.
   Widersprechen sich beide im Aussehen, gilt die Designsprache. Melde mir den
   Widerspruch.
8. Weicht eine Seite bewusst ab, steht der Grund als Kommentar im Code und
   in deiner Abschlussmeldung.

Bevor eine Aufgabe mit Oberfläche als fertig gilt: Fundstellen von Hex-Werten
und alter Schrift in den geänderten Dateien prüfen, Seite auf Telefonbreite
ansehen, in der Abschlussmeldung sagen, ob die Seite „nach Vorlage“ oder
„nach Regeln“ gebaut ist.
