# Umsetzungsplan: Reziproq KI-nativ (Kapitel 1 bis 8)

Ersetzt die Phasen 2 bis 10 des bisherigen Plans. Phase 1 (Modul-Schalter `org_module`, Design-Tokens, `AppShell`, Bausteine) bleibt Voraussetzung. Claims, Risiko und Vertrag sind nicht Teil des Plans (G-4).

## So wird gearbeitet

- Ein Paket je Sitzung. Reihenfolge wie unten; ein Paket beginnt erst, wenn die Tests seiner Voraussetzungen grün sind.
- Je Paket: erst Datenmodell und Migration, dann Dienste mit Tests, dann Seiten. Jedes Kriterium unter „Fertig, wenn“ der betroffenen Specs bekommt einen Test.
- Bildvorlagen: Canvas „Reziproq Plattform“ und `docs/design/referenz/`. Maßgeblich sind die Specs; Texte und Aufbau aus den Vorlagen, Zahlen aus dem Seed.
- Jedes Paket endet mit grünen Tests, Screenshots bei 390 und 1440 px und einem lokalen Commit. Kein `git push`, kein `gh` (G-1).
- Abweichungen zwischen Spec und Code werden gemeldet, nicht still überbrückt.

## Pakete

| Paket | Inhalt | Specs | Tests | Voraussetzung |
|---|---|---|---|---|
| **K0** | Prüfen: Specs gegen Code, Liste der Abweichungen und offenen Fragen. Kein Code. | alle | – | – |
| **K0-b** | Klärungen aus K0 festhalten (E-K0-01 bis E-K0-32): Statusköpfe der älteren Specs, CLAUDE.md, Umsetzungsnotizen der KI-Specs, Anpassungen in Specs und Designsprache. Kein Code | alle | – | K0 |
| **K1-a** | Datenräume, Status, Herkunft; `focus_item`, `worker_setting`, Felder an `org`; Migration; Uhr je Mandant als eine Funktion für alle Dienste und Jobs, dazu ein Test gegen das Lesen der Systemuhr außerhalb dieser Funktion (vorgezogen aus K1-b) | ZA-01, HE-01 (Daten), MA-01 (Daten), DM-01 (Uhr) | ZA-01 T1-ZA* | Phase 1, K0-b |
| **K1-c** | Triage, Satzprüfung (`sentence_facts`), `next_action` als Sicht auf `focus_item` | HE-01 | HE-01 Triage | K1-a |
| **K1-d** | Rahmen: Seitenleiste, Tab-Leiste, Frag Reziproq, Startseiten; Blatt (`Sheet`) und Test gegen Pop-ups mit fester Liste erlaubter Bausteine (E-K0-01); Weiterleitungen alt → neu für alle Routen in einer Tabelle aus dem Routenbaum | NAV-10, UX-20 | NAV-10 Rahmen, TN-07 | K1-c |
| **K2-h** | CI-Leitplanken, verkleinert: Build-Prüfungen T-CI1 bis T-CI3 (Palette und selbst ausgelieferte Schriften sind fertig) | Designsprache | T-CI1 bis T-CI3 | K1-d |
| **K1-e** | Heute (Fokus und Alles), Kurz prüfen, Erledigt mit Rücknahme, Warum, Fokus-Mappe | HE-01, UX-20 §1 | HE-01 | K1-d |
| **K1-f** | Mein Agent, KI-Einstellungen, Leitplanken-Tests | MA-01, KI-04 | MA-01 | K1-e |
| **K1-b** | Gateway-Modi (`fake`, `record`, `replay`, live), Seed Demo-Mandant Hollmann als eigener Mandant (E-K0-04), Demo-Sitzung je Person (E-K0-05). Liegt seit 24.11. direkt vor K1-g: nur die Demo-Regie braucht es | DM-01, KI-01 | DM-01 | K1-f |
| **K1-g** | Demo-Regie, Drehbuch „Morgen mit Reziproq“ als E2E-Test | DM-01 | Drehbuch K1 | K1-b, K1-f |
| **K2-a** | Zusagen (Migration der Maßnahmen), Akte-Daten, Row Level Security, Weiterleitungen | ZQ-01, AK-01, ZA-01 | ZQ-01, AK-01 Sicherheit | K1-g |
| **K2-b** | Beziehungen mit Linsen, Sortierung, Mini-Spiegel; Zusagequote | BZ-01, ZQ-01 | BZ-01 | K2-a |
| **K2-c** | Akte: Kopf, drei Sichten, Blätter, Aktionen am Objekt | AK-01, NAV-10 | AK-01 | K2-b |
| **K2-d** | Postfach, „Mail rein, Zusage raus“, Schreiben, Bestätigen per Link | PO-01, BL-01, KI-03, KI-15 | PO-01, BL-01 | K2-c |
| **K2-e** | Bewertung vorausfüllen, Segment-Mappe, Segment vorschlagen | BZ-01, KI-04, UX-20 §3 | BZ-01 Segmente | K2-d |
| **K2-f** | Feedback als Objekt, Spielregeln teilen, Einladung | AK-01, UX-20 §5 | AK-01 Feedback | K2-e |
| **K2-g** | Mandat, neue Zeilen in Mein Agent, Demo Kapitel 2 | MD-01, MA-01, DM-01 | MD-01, Drehbuch K2 | K2-f |
| **K3-a** | Termin-Datenmodell, Phase, Weiterleitungen | TE-01 | TE-01 Daten | K2-g |
| **K3-b** | Termin-Seite, Phase Vorbereiten, Briefing-Worker | TE-01, KI-07 | TE-01 | K3-a |
| **K3-c** | Agenda-Freigabe, Beiträge, Beitrag per Link, Erinnern | BE-01 | BE-01 | K3-b |
| **K3-d** | Dokumenten-Dienst, Deck, Prüfung vor dem Teilen | DK-01, KI-18 | DK-01 | K3-c |
| **K3-e** | Im Termin, Protokoll-Worker, Danach, Teilen und Bestätigen | PR-01, KI-17 | PR-01 | K3-d |
| **K3-f** | Demo Kapitel 3: Zeitsprünge, Rollen, Aufzeichnungen | DM-01 | Drehbuch K3 | K3-e |
| **K4-a** | Wert-Engine, Rechenregel, Baseline, Buchung | WK-01 | WK-01 Engine | K3-f |
| **K4-b** | Wert-Seite und Wertkonto mit Sichten | WK-01, NAV-10 | WK-01 Seiten | K4-a |
| **K4-c** | Mappe „Wirkung freigeben“ und Bestätigung durch das Controlling | WK-01 | WK-01 Freigabe | K4-b |
| **K4-d** | Wertfinder und Reibung | WK-01, KI-11 | WK-01 Finder | K4-a |
| **K4-e** | Gemeinsamer Plan und Initiative | GP-01 | GP-01 | K3-e, K4-a |
| **K4-f** | Wertbericht und „Monat vorspulen“ | WB-01, DM-01 | WB-01, Drehbuch K4 | K4-c, K4-d |
| **K5-a** | Räume und Rechte für Lieferanten-Nutzer, Agent-Kontext je Beziehung | LP-01, ZA-01 | LP-01 Sicherheit | K4-f |
| **K5-b** | Lieferantenseite: Heute, Akte, Kunden, Einladung | LP-01 | LP-01 | K5-a |
| **K5-c** | Deal-Objekt, Fassungen, Kennzeichnung | DL-01, AU-01 | DL-01 Objekt | K5-a |
| **K5-d** | Mandat-Prüfung und Bewertung je Seite | DL-01, MD-01, WK-01 | DL-01 Prüfung | K5-c |
| **K5-e** | Lieferanten-Agent, Kostenspanne, Vorlagen, Hilfe | LA-01 | LA-01 | K5-b |
| **K5-f** | Verdiente Autonomie | AU-01, MA-01 | AU-01 | K5-c |
| **K5-g** | Simulator und Zwei Fenster | SI-01 | SI-01, Drehbuch K5 | K5-d, K5-e |
| **K6-a** | Strategie-Modell, Versionen, Seite mit vier Teilen | ST-01 | ST-01 Daten | K5-g |
| **K6-f** | Warengruppen-Liste und Warengruppe | ST-01, NAV-10 | ST-01 Seiten | K6-a |
| **K6-b** | Autor: Entwurf erstellen und fortschreiben, Fragen ans Team | ST-01, KI-13 | ST-01 Autor | K6-f |
| **K6-c** | Freigabe-Mappe mit Wert der Strategie | ST-01, WK-01 | ST-01 Freigabe | K6-b |
| **K6-d** | Mandat-Vorschläge und Mandatsversionen | MV-01, MD-01 | MV-01 | K6-c |
| **K6-e** | Marktsignale und Abbildung auf Beziehungen | MS-01 | MS-01, Drehbuch K6 | K6-d |
| **K7-a** | Kanal-Grundlage: `channel_link`, `channel_action`, `channel_policy` | KA-01 | KA-01 Grundlage | K6-e |
| **K7-b** | Mail-Add-in | KA-01, PO-01 | KA-01 Mail | K7-a |
| **K7-c** | Kalender: Briefing am Termin, Agenda, Protokoll | KA-01, TE-01 | KA-01 Kalender | K7-a |
| **K7-d** | Chat-App: Tageslage, Freigabe-Karten | KA-01 | KA-01 Chat | K7-a |
| **K7-e** | Sprache mobil | KA-01 | KA-01 Sprache | K7-a |
| **K7-f** | Einstellung „Kanäle“ und Drehbuch Kanäle | KA-01, DM-01 | Drehbuch K7 | K7-b bis K7-e |
| **K8-a** | Hypothesen, Annahmen, Zielwächter, Wert-Pipeline; Warengruppe nach der Freigabe | WT-01, ST-01 | WT-01 | K7-f |
| **K8-b** | Modell der Warengruppe und Soll-Kosten, Roadmap-Anfragen | WZ-01, BE-01 | WZ-01 | K8-a |
| **K8-c** | Szenarien, Anteile-Rechner, Mappe „Anteile anpassen“, Weitergabe | SZ-01, MV-01 | SZ-01 | K8-a |
| **K8-d** | Vergabe: Shortlist, Anfragen je Akte, Angebote gegen Soll, Vergabe-Mappe | VG-01 | VG-01 Vergabe | K8-b, K8-c |
| **K8-e** | Verhandlung der Agenten, Lieferantenseite Anfrage | VG-01, LA-01, LP-01, AU-01 | VG-01 Verhandlung | K8-d |
| **K8-f** | Review nach Ausnahme | RV-01 | RV-01 | K8-a |
| **K8-g** | Drehbuch „Warengruppe steuert sich“, Simulator für Saar Circuits | DM-01, SI-01 | Drehbuch K8 | K8-e, K8-f |
| **Z** | Abnahme: alle Drehbücher aus DM-01 als E2E-Tests hintereinander, Sackgassen-Test, 390-px-Test über alle Seiten, Inventar-Tests aller Kapitel (`docs/inventar.md`) | alle | alle | K8-g |

## Stand

- K0 fertig am 24.11.2026 (Commit `5859a1e`, Bericht `docs/k0-abweichungen.md`).
- K0-b fertig am 24.11.2026 (Entscheidungen E-K0-01 bis E-K0-32 in `docs/entscheidungen.md`). C-02, C-07 und C-18 nachentschieden (E-K0-33 bis E-K0-35); Push des Arbeitsbranchs wieder erlaubt (E-K0-36).
- K1-a.1 fertig am 24.11.2026: Datenräume, Herkunft, Bestätigung, Token-Schutz, `focus_item`, `worker_setting`, Felder an `org` (ZA-01 T1-ZA1 bis T1-ZA6). 
- K1-a.2 fertig am 24.11.2026: Uhr je Mandant (`currentTime`, `app_now`), Wächter gegen die Systemuhr in Diensten und Jobs. Offen für K1-b: Zeitpläne der Worker und Jobs außerhalb einer Transaktion je Mandant, Demo-Uhr in der Oberfläche.
- K1-c fertig am 24.11.2026: Triage, Punktzahl mit Segmentgewicht, Satzprüfung, `next_action` mit der Uhr je Mandant, `GET /api/heute`, „Morgen erinnern“, Lauf um 06:00 (HE-01 T1-HE2, Daten von T1-HE1, NAV-10 TN-10). „Als Nächstes“ auf Start und Mein Tag kommt aus der Triage.
- K1-d.1 fertig am 24.11.2026: Seitenleiste und Tab-Leiste nach NAV-10 2.0, neue Adressen `/heute`, `/beziehungen`, `/wert`, `/mein-agent`, Startseite nach Rolle, Tabelle alt → neu für alle Routen mit 301 (`docs/weiterleitungen.md`).
- K1-d.2 fertig am 25.11.2026: Frag Reziproq als Überlagerung mit ⌘K von jeder Seite, Blatt, feste Liste erlaubter Überlagerungen im Test gegen Pop-ups (E-K0-01). Damit ist K1-d fertig. Eine Bausteinseite statt drei (`/design` und `/styleguide` gehen in `/bausteine` auf) steht nicht im Paket. Sie kommt als eigener kleiner Schritt K1-d.3 nach Go des Gründers.
- K2-h fertig am 25.11.2026: Prüfungen beim Bauen T-CI1 bis T-CI3 (Farben, Schriften, ein helles Thema) an den Quellen und am Build von App und Website, beschrieben in der Designsprache. 13 Farben außerhalb der Palette stehen jetzt auf Werten der Designsprache; Tailwind liest Tests nicht mehr nach Klassen ab.
- K1-e.1 fertig am 25.11.2026: Heute mit den Ansichten Fokus und Alles nach den Vorlagen Main und Heute-Alles (HE-01 T1-HE1, T1-HE5; T1-HE6 für Heute), `GET /api/heute/alles`, Datum in Berlin. Die Seite Mein Tag ist entfernt. Kurz prüfen (K1-e.2), Erledigt (K1-e.3), Warum und Fokus-Mappe (K1-e.4) folgen; bis dahin führen die Zeilen an die bisherigen Orte.
- K1-e.2 fertig am 25.11.2026: Kurz prüfen nach den Vorlagen K1-Kurz-Pruefen und K1-Kurz-Pruefen-Mobil (HE-01 T1-HE3, T1-HE6), Übernehmen über die Dienste der Module mit Herkunft reziproq am Objekt, Zuordnungen als Einträge. Agenda und Anfrage an den Lieferanten sind Freigaben im Fokus.
- K1-e.3 fertig am 25.11.2026: Erledigt mit Rücknahme nach der Vorlage Erledigt (HE-01 T1-HE4). Handlungen auf Erledigen sind Läufe mit `undo_payload`; die automatische Zuordnung von Terminen ist die erste. Neu eingegangen geht in Kurz prüfen, Erledigt und Anbindungen auf.
- K1-e.4 fertig am 25.11.2026: Warum zu Hinweis, Lauf und Fokus-Thema (Vorlage K1-Warum) und Fokus-Mappe (Vorlage K1-Mappe); die Hinweisseiten gehen in Alles und Warum auf. Damit ist K1-e fertig. Offen: Aufträge in Frag Reziproq als Mappe, Entwurf oder Erinnerung (UX-20 Ablauf 1, NAV-10 TN-08).
- K1-f.1 fertig am 25.11.2026: Stufen je Person mit Obergrenze und An/Aus der Organisation (`ai_workers`), `GET/PUT /api/mein-agent`. Das Postfach hält sich an alle drei Stufen, eine ausgeschaltete Aufgabe startet keinen Lauf und ruft kein Modell auf (MA-01 T1-MA1, T1-MA3, T1-MA4). Mein Agent bietet nur Stufen an, die heute wirken. Es folgen Leitplanken mit Token (K1-f.2), die Seite Mein Agent (K1-f.3) und die KI-Einstellungen ohne die Seite Agenten (K1-f.4).
- K1-f.2 fertig am 25.11.2026: Leitplanken mit Bestätigungs-Token. Jedes bindende Werkzeug läuft durch `runTool` und nur mit dem Token der Person für genau dieses Werkzeug und Objekt (`app_use_confirm_token`, Migration 0135). Ohne Token entsteht ein Entwurf als Freigabe oder Entscheidung im Fokus, und der Lauf bricht ab (MA-01 T1-MA2, ein Test je Werkzeug).
- K1-f.3 fertig am 25.11.2026: Seite Mein Agent nach der Vorlage Mein-Agent. Je Aufgabe gibt es einen Schalter mit gesperrten Stufen, dazu die Quote, „Nie automatisch“ und „Wer sieht was“. Die Bausteine `SegmentedControl` (gesperrte Optionen) und `Row` (`control`) sind erweitert. Die alte Agenten-Liste unter `/mein-agent` ist abgelöst.
- K1-f.4 fertig am 25.11.2026: KI-Einstellungen an der Vorlage E-KI ausgerichtet, mit dem neuen Abschnitt „Aufgaben von Reziproq“ (An/Aus, beim Postfach Obergrenze) und dem Protokoll. Inventar T1-I13 ist erledigt. Als eigener Schritt K1-f.5 folgen das Entfernen der Seite Agenten und der eigenen Agenten sowie die Weiterleitungen (E-K0-13, T1-MA5).
- K1-f.5 fertig am 25.11.2026: keine Seite Agenten mehr. Der Lauf steht im Warum, alte Adressen leiten mit 301 nach Mein Agent oder ins Warum (MA-01 T1-MA5). Eigene Agenten sind aus, die Tabellen bleiben (E-K0-13). Damit ist K1-f fertig.
- K1-b.1 fertig am 25.11.2026: Gateway-Modi `fake`, `record`, `replay` und live nach `org.ai_mode`, mit Aufzeichnung `model_call_recording` (IDs als Platzhalter) nur im Demo-Mandanten. Umschalten ist nur dort möglich, auch in den KI-Einstellungen (DM-01 T1-DM1). Es folgen Demo-Sitzung (K1-b.2), Seed Hollmann (K1-b.3) und Uhr-Reste (K1-b.4).
- K1-b.2 fertig am 25.11.2026: Demo-Sitzung je Person ohne Zitadel (E-K0-05). `/demo/als/<Person>` funktioniert nur für Personen eines Demo-Mandanten, nur mit `DEMO_SESSIONS=true` und nie im Betrieb. Das Token signiert ein Schlüssel im Speicher, und jeder Tab hat seine eigene Sitzung.
- K1-b.3 fertig am 25.11.2026: Seed des Demo-Mandanten Hollmann (`pnpm demo:hollmann`, E-K0-04, G-10). Er enthält acht Personen, 16 Lieferanten mit den Zahlen der Vorlage Beziehungen (30,1 Mio. € Spend 2026), die Ansprechpartner von Rheintal und Saar, Halder Maschinenbau, Warengruppen und den JBP Rheintal am Fr 04.12. Die Uhr steht auf Mo 23.11., 07:30, der Modus auf Abspielen. Den Stand der Drehbücher legt K1-g an.
- K1-b.4 fertig am 25.11.2026: Uhr je Mandant auch in Jobs über Mandanten (`inOrgClock`) und in der Oberfläche. Die API nennt die Fachzeit im Kopf `x-reziproq-jetzt`, die Oberfläche rechnet mit `appNow`, und ein Wächter-Test verbietet die Systemuhr bis auf Technik.
- K1-b.5 fertig am 26.11.2026: Schon das erste Bild nach dem Demo-Einstieg rechnet mit der Demo-Uhr. Der Start der Sitzung nennt die Fachzeit, und die Oberfläche hält den Versatz je Tab, aber nur in einer Demo-Sitzung. Die Oberflächen von K1-b sind im Browser bei 390 und 1440 px geprüft. Zwei Web-Tests rechnen „heute“ jetzt nach Ortszeit statt nach UTC. Den gleichen Fehler in Mein Tag führt B-33 in `docs/k0-abweichungen.md`.
- K1-g: Umfang am 26.11.2026 mit dem Gründer geklärt. Die Schritte 5 bis 7 des Drehbuchs K1 brauchen Wert-Engine und Reibung (K4-a, K4-d) und stehen im Test als „folgt mit K4“. Die Mail in Erledigt mit Zurücknehmen baut K1-g mit.
- Demo-Mandant umbenannt am 26.11.2026 (Wunsch des Gründers): Hollmann Antriebe statt Nordwind, überall in Code, IDs, Adressen, Befehl (`pnpm demo:hollmann`), Doku und Bildvorlagen. Die Einträge oben nennen deshalb schon den neuen Namen.
- Nur ein `pnpm dev` zur Zeit, seit 26.11.2026: `scripts/dev-guard.mjs` bricht bei belegtem Port ab, und `pnpm dev:stop` beendet alle Dev-Prozesse des Projekts.
- K2-f: Umfang am 30.11.2026 (Go des Gründers, E-K2-35 bis E-K2-38). Schritte:
  - K2-f.1 Feedback-Seite nach Vorlage K2-Feedback mit Seed und Weiterleitungen (T2-13, T2-I29).
  - K2-f.2 Welle vorbereiten als Entwurf in Kurz prüfen (T2-I28).
  - K2-f.3 Spielregeln-Änderungen teilen als Entwurf (T2-I27).
  - K2-f.4 Einladung als Entwurf und annehmen (T2-I24, LP-01).
- K3-a: Umfang am 30.11.2026 (Go des Gründers, E-K3-8 bis E-K3-11). Schritte:
  - K3-a.1 Datenmodell: `meeting_goal`, private Verknüpfung Agendapunkt → Ziel, Agenda mit Uhrzeit, Minuten und wer führt, `agenda_shared_at`, `contributions_due`; Phase nach der Uhr je Mandant.
  - K3-a.2 `/termine/<id>` mit Kopf und Phasen-Umschalter, Weiterleitungen, alle Links.
- K3-b: Umfang am 30.11.2026 (Go des Gründers, E-K3-12 bis E-K3-15). Schritte:
  - K3-b.1 Übernehmen schreibt in den Termin: Ziele in `meeting_goal`, Agenda intern mit Zeiten, wer führt und Ziel; Übernehmen teilt nichts mehr; Vorlauf JBP 10 Tage (E-K3-4); Sicht Vorbereiten in der API.
  - K3-b.2 Seite Vorbereiten nach Vorlage Termin-Briefing: Als Nächstes, Das Wichtigste, Ziele, Agenda, rechte Spalte, „Neu vorbereiten“.
  - K3-b.3 Seed JBP Rheintal nach Vorlage (E-K3-11, E-K3-15), Drehbuch K3 Schritt 1 als E2E.
- K3-c: Umfang am 30.11.2026 (Go des Gründers, E-K3-16 bis E-K3-19). Schritte:
  - K3-c.1 Tabelle `contribution`, Zuordnen je Punkt (automatisch, liegt vor mit Fundstelle, Anfrage), Spiegel und Stand je Punkt in Vorbereiten, Seed.
  - K3-c.2 Dialog „Agenda freigeben“ mit Token: Agenda geteilt, Anfragen abwählbar, Links an den Lieferanten, interne Aufgabe (T3-04).
  - K3-c.3 Beitrag per Link nach Vorlage K3-Beitrag-Mobil (T3-05).
  - K3-c.4 Erinnern 2 Tage vor der Frist (T3-06), Drehbuch K3 Schritte 2 bis 4 als E2E.
- K4-a: Umfang am 01.12.2026 (Go des Gründers, E-K4-6 bis E-K4-8). Schritte:
  - K4-a.1 Buchung und Engine: `value_booking` je Initiative, Monat und Wertart in Cent mit Zustand und Fassung der Regel, `value_rule` aus Vorlage und Baseline-Version, Monatsabschluss (gebucht → in Prüfung), Konto je Beziehung und Wertart ohne Summe, gesichert nur bestätigt (T4-12 bis T4-15).
  - K4-a.2 Brücke und Sichtbarkeit: Freigaben des Controllings aus dem Bestand als bestätigte Buchungen; der Lieferant sieht keine Beträge mehr (E-K4-8, T4-17).
  - K4-a.3 Seed Hollmann: Initiativen mit Regeln, Baselines und Monatswerten für die Zahlen des Drehbuchs K4 (412 von 600 T€ EBIT gesichert, Mappe Q3 „Preis Leiterplatten“ 23.990 € gegen 12,34 €).
  - K4-a.4 Nachtrag zu K4-a.2: keine Brücke beim Lieferanten, weder auf der Seite noch in der API (E-K4-8); `pnpm check:schnell` und `check:commit` übergeben Pfade mit `$` (Routen) richtig an Biome und Vitest.
- K4-b: Umfang am 01.12.2026 (Go des Gründers, E-K4-9 bis E-K4-11). Schritte:
  - K4-b.1 Seed nach den Vorlagen Uebersicht und W-Initiative: gesichert je Beziehung (Nordwerk 96, Rheintal 74, Silesia 58, Lombardia 26, Baltic 18, Kessler 0 ohne freigegebenen Plan, weitere zusammen 140 T€), je Quartal der Bestätigung 64/98/141/109 (E-K4-9), Rheintal mit Preis Leiterplatten, Logistik bündeln und Fehlerkosten senken.
  - K4-b.2 API: Ergebnisse (`GET /api/wert?zeitraum=quartal|jahr|seit-start`) und Wertkonto je Beziehung, gesichert im Zeitraum der Bestätigung, je Wertart ohne Summe, Initiativen nach Reife, Was Reziproq gebucht hat; Potenziale aus dem Bestand.
  - K4-b.3 Seite Ergebnisse (`/wert`) nach Vorlage Uebersicht, mobil nach A-Uebersicht; Spiegel mit „noch keine Schätzung“ bis K4-d (E-K4-10); Excel-Export (PNL-11) im Kopf.
  - K4-b.4 Wertkonto (`/beziehungen/<id>/wert`) nach Vorlage W-Initiative, mit Zeile „Was <Lieferant> sieht“ (E-K0-31); Wege aus Akte und Ergebnisse.
  - K4-b.5 Weiterleitungen nach E-K4-11 (Brücke, Ergebnisse je Initiative, Portfolio), alte Übersicht (AW-01) und PNL-10-Seiten entfernt; Deck rechnet „EBIT gesichert“ nach Bestätigung (E-K4-9); E2E Ergebnisse und Wertkonto.
- K4-c: Umfang am 01.12.2026 (Go des Gründers, E-K4-12 bis E-K4-15). Schritte:
  - K4-c.1 Daten und Seed: Freigeben, Zurückstellen und Bestätigen als Funktionen der Engine; Link mit Zweck `value_confirmation`; Empfänger Controlling in den Einstellungen; Seed nach Vorlage W-Pruefung (Juli bis September 11,95/11,99/12,03 € × 21.000/23.000/25.000 Stück, Plan 7.000/7.400/7.900 €, Nachweis Rahmenvertrag von Sara Ost) und Nina Graf (Controlling).
  - K4-c.2 API der Mappe „Wirkung freigeben“ (`/api/mappe/wert/<id>`): Rechenweg je Monat, Regel, Nachweis, Achtung, Empfehlung, So geht es weiter; Freigeben mit Token, Zurückstellen mit Grund, Bestätigen mit Konto (Zusatzrolle Controlling).
  - K4-c.3 Seite Mappe (`/mappe/wert/<id>`) nach Vorlage W-Pruefung; Ergebnisse und Wertkonto führen mit „Mappe öffnen“ dorthin.
  - K4-c.4 Bestätigen per Link (`/b/<token>`, Controlling): Rechenweg und Nachweis, „Bestätigen“ mit „Initiative ist realisiert (R5)“, „Etwas stimmt nicht“ mit Grund.
  - K4-c.5 Heute: „Wirkung freigeben“ als Fokus-Thema (Drehbuch K1, Vorlage Main), „Wirkung bestätigen“ beim Controlling mit Konto, „Morgen erinnern“; Weiterleitungen `/wirkung/freigaben` (E-K4-15). Gebaut in zwei Commits: K4-c.5a (Fristen, Gründe an die verantwortliche Person, Mappe über die Anfrage, Regie mit Nina Graf; E-K4-16 bis E-K4-18) und K4-c.5b („Morgen erinnern“ in Ergebnisse und Wertkonto, alte Seiten aus PNL-06 entfernt).
  - K4-c.6 (ergänzt am 01.12.2026, E-K4-19): Einstellungen „Wert“ mit Jahresziel und Empfänger Controlling (E-K4-12 verlangt ihn in den Einstellungen; das Jahresziel hatte nur die entfernte Übersicht AW-01); Zielkarte (AW-01) im Wertkonto, die Akte führt dorthin. `/lieferanten/<id>` leitet erst mit K4-e weiter, weil die Adresse auch das Gerüst der Seiten darunter ist.
- K5-d fertig am 05.12.2026 (fünf Commits: K5-d.1, K5-d.2 und K5-d.3 zusammen, K5-d.4, K5-d.5, K5-d.6; Entscheidungen E-K5-16 bis E-K5-19):
  - Mandat-Prüfung jeder Fassung beim Käufer mit Version; außerhalb nur mit dem Lead (T5-16, T5-DL4).
  - Wert-Engine je Deal mit den Demo-Zahlen, Optionen A bis D, Mappe „Deal entscheiden“ aus Heute, Blatt „Varianten rechnen“, „Nur für euch“ am geltenden Deal (T5-17, T5-DL2).
  - Was die Antwort ändert, vor dem Bestätigen (L5-Bestaetigen-Mobil); Initiative auf R3 als Folge (T5-DL3).
  - Voller Lauf: Unit 417 Dateien grün, E2E 306 grün, 1 rot (Rundgang: Testdaten ohne das neue Feld `worth`); behoben und mit dem Commit-Tor von K5-e.1 grün.
- K5-e fertig am 05.12.2026 (sieben Commits: K5-e.1 bis K5-e.5 und zwei Nachträge; Entscheidungen E-K5-20 bis E-K5-24):
  - Kostenspanne teilen und zurückziehen, Reibung und eure Rechnung beim Lieferanten, Vorlagen ohne Werte (T5-20, T5-LA1, T5-LA2).
  - Lieferanten-Agent: Kurz prüfen, Erledigt und Mein Agent beim Lieferanten, Selbstauskunft Halder mit Fundstelle je Antwort (T5-LA4).
  - Voller Lauf: Unit 420 Dateien grün (4970 Tests), E2E 308 grün. Ein Lauf davor scheiterte, weil der Rechner während der E2E schlief; volle Läufe laufen seitdem mit `caffeinate`.
- K5-e: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K5-20 ff.). Schritte:
  - K5-e.1 Kostenspanne (KN-49): „Kostenspanne teilen“ am Deal beim Lieferanten, freiwillig und nur durch einen Menschen mit Token; der Kunde sieht nur die Spanne (am Deal und unter „Von <Lieferant>“), seine Bewertung rechnet dann mit ihr (Basis „Spanne“); Zurückziehen nimmt sie aus der Mitte, gerechnete Bewertungen heißen „Spanne zurückgezogen“, neue rechnen wieder mit Branchenwerten (T5-20, T5-LA1, E-K5-4).
  - K5-e.2 Reibung beim Lieferanten (KN-48): Eilabrufe eines Kunden je Kostenart mit Quelle als Spanne, privat (`supplier_friction`); Seed Rheintal für Hollmann (23 Eilabrufe, 38–52 + 18–26 + 14–22 T€); „Nur für dich“ in der Akte des Kunden (T5-LA3).
  - K5-e.3 Deal-Mappe des Lieferanten nach L5-Deal-Mappe: Optionen A bis C mit Wert für beide Seiten und eigener Untergrenze beim Vorschlagen; „Nur für <Lieferant>“ beim Bestätigen (L5-Bestaetigen-Mobil).
  - K5-e.4 Vorlagen (E-K5-5): speichern ohne Werte und Bezüge (Prüfung beim Speichern), einsetzen nur mit Daten der geöffneten Akte, kein Serienversand (T5-LA2).
  - K5-e.5 Hilfe (KN-50) und Mein Agent beim Lieferanten: Kurz prüfen und Erledigt für Lieferanten, Selbstauskünfte mit Fundstelle (Demo Halder, 31 von 34; T5-LA4), Stufen nach LA-01 (E-K5-24).
  - Offen nach K5-e.5: Antworten im Ton der eigenen Mails, Meldungen (Liefertreue aus Lieferscheinen) und die Zusammenfassung von Feedback beim Lieferanten (Vorlage L5-Heute). Sie brauchen Mails und Lieferscheine beim Lieferanten (Aufgabe „Mails des Kunden zuordnen“, heute nicht wirksam) und folgen mit diesem Eingang; dafür gibt es noch kein Paket (Frage an den Gründer im Bericht zu K5-e).
- K5-f: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K5-25 ff.). Schritte:
  - K5-f.1 Regel und Angebot: Fälle je Person und Aufgabe aus `ai_draft` (acht Wochen, ab dem letzten Rücksetzen), Goldset je Aufgabe als Testfälle im Code, geprüft beim Berechnen (E-K5-26), Angebot nur ab 40 Fällen, 95 % unverändert und bestandenem Goldset, nie für Aufgaben mit bindenden Werkzeugen (`autonomy_offer`, T5-21 Teil 1, T5-AU1, T5-AU3); Annehmen mit Token hebt die eigene Stufe höchstens bis zur Obergrenze der Organisation, Mandate mit eigener Stufe bleiben (T5-AU2); „Nicht jetzt“ verschiebt um 30 Tage.
  - K5-f.2 Mappe „Mehr Spielraum für …?“ (`/mappe/autonomie/<Angebot>`) nach Vorlage K5-Autonomie, dazu „Angebot von Reziproq“ in Mein Agent und das Fokus-Thema in Heute.
  - K5-f.3 Routineantworten wirksam (Empfang bestätigen, Termin bestätigen): Vorbereiten in Kurz prüfen, Erledigen über die Ausgangspost mit Kennzeichnung „Von Reziproq für <Organisation>“ und 15 Minuten Wartezeit; Zurücknehmen oder Korrigieren setzt die Stufe zurück, Heute sagt warum (T5-21 Teil 2).
  - K5-f.4 Kennzeichnung jeder Nachricht in der Mitte auf beiden Seiten (T5-18: Deal, Mails an das Gegenüber, Selbstauskunft); Demo: Seed für Jan-Luka (46 Entwürfe seit 19.10., 45 unverändert, Goldset 40 von 40), Regie „Annahmequote setzen“ und Mail einspielen, Drehbuch „Autonomie wird verdient“ als E2E.
- K5-f fertig am 05.12.2026 (fünf Commits: K5-f.1 und K5-f.2 zusammen, K5-f.3, K5-f.4 und der Umfang; Entscheidungen E-K5-25 bis E-K5-27):
  - Angebot verdienter Autonomie ab 40 Fällen, 95 % und Goldset, Mappe nach K5-Autonomie, Annehmen mit Token bis zur Obergrenze (T5-21, T5-AU1 bis T5-AU3).
  - Routineantworten auf Vorbereiten und Erledigen, Zurücknehmen setzt die Stufe zurück; Kennzeichnung jeder Nachricht in der Mitte (T5-18); Drehbuch „Autonomie wird verdient“ als E2E.
  - Voller Lauf: Unit 423 Dateien grün (4985 Tests), E2E 310 grün.
- Z fertig am 06.12.2026 (Commits eeff196a und 14d336eb):
  - `pnpm abnahme` spielt die Drehbücher K1 bis K8 nacheinander; Rundgang über alle Routen bei 390 px ohne seitlichen Bildlauf, ohne Inhalt hinter der Tab-Leiste und ohne Link ins Leere (UX-20 TU-04, TU-06, NAV-10 TN-03).
  - Inventar aller Kapitel mit Test je Zeile (`inventar.node.test.ts`); offen nur T5-02. Nachgebaut: Strategie als Entscheidung im Wertbericht (T4-10), Outlook-Add-in nach Vorlage (T7-01 bis T7-03), Weg der Termine und Mails in fünf Schritten (T7-06).
  - Heute hängt ein Fokus-Thema nur an Beziehungen, an denen die Sitzung laut Zeilenrechten Partei ist; Hollmann-Tests warten bis zu 20 Minuten auf die Sperre.
  - Voller Lauf (14d336eb): Unit 452 Dateien grün (5496 Tests), E2E 357 grün.
- K8-g fertig am 06.12.2026 (Commit 52041972, Korrektur des Regie-Knopfs bei 390 px in eeff196a):
  - Drehbuch K8 in einem Zug als E2E, Stand „nach Runde 2“ aus den Schritten und als Schnappschuss, Regie-Signal „Simulator: Saar bestätigt das Angebot“ (SI-01).
  - Voller Lauf (14d336eb, zusammen mit Z): Unit 452 Dateien grün (5496 Tests), E2E 357 grün.
- Z: Umfang am 06.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go). Schritte:
  - Z.1 Drehbücher hintereinander: `pnpm abnahme` spielt die Drehbücher K1 bis K8 (dazu „Autonomie wird verdient“) als E2E nacheinander mit einem Worker; jedes startet aus seinem Stand. Der volle Lauf spielt sie mit.
  - Z.2 Rundgang über alle Routen bei 390 px auf Käufer- und Lieferantenseite (`z-rundgang.spec.ts`): kein seitlicher Bildlauf, kein Inhalt hinter der Tab-Leiste, jeder Link führt auf eine bestehende Route (UX-20 TU-04 und TU-06, NAV-10 TN-03).
  - Z.3 Inventar aller Kapitel: jede Zeile aus `docs/inventar.md` hat einen Test mit ihrer ID im Namen (`inventar.node.test.ts`, ersetzt den Test für Kapitel 2); fehlende neue Orte nachgebaut: Punkt „Strategie freigeben“ im Wertbericht (T4-10, E-K4-33), Outlook-Add-in nach Vorlage O-Outlook (T7-01 bis T7-03), Weg der Termine und Mails in fünf Schritten (T7-06), Teile 1 bis 4 der Strategie als E2E (T6-01 bis T6-09).
  - Z.4 Bericht an den Gründer mit offenen Punkten und Abweichungen.
- K8-g: Umfang am 06.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go). Schritte:
  - K8-g.1 Stand „nach Runde 2“ (`k8_runde2`) aus den Schritten 1 bis 6 des Drehbuchs K8 über dieselben Dienste wie die Oberfläche (Mo 18.01. Erstmuster Moldau verschoben, Anteile B, Entwürfe von Jan-Luka übernommen, Mi 03.02. Angebote Mehrlagen, Rahmen Saar frei, zwei Runden, Angebot bestätigt); Regie-Signal „Simulator: Saar bestätigt das Angebot“ (SI-01: der Simulator spielt Lena Schuster und bestätigt mit Token).
  - K8-g.2 Drehbuch K8 „Warengruppe steuert sich“ in einem Zug als E2E (Schritte 1 bis 8).
- K8-f: Umfang am 06.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlung als E-K8-23). Schritte:
  - K8-f.1 Review nach Ausnahme: `review_pack` (org_private); `review.draft` im Morgenlauf 10 Arbeitstage vor dem Review der geltenden Strategie (`strategy_version.review_on`, E-K8-7) mit Kernaussage aus der Engine, Pipeline nur EBIT, zur Entscheidung nur offene Abweichungen mit Optionen, zur Kenntnis die entschiedenen, Hypothesen, Zielen mit Abweichungen und der nächsten Version als Entwurf; jede Zahl in `facts` (T8-13, T8-RV1, T8-RV2). Mappe „Review <Warengruppe> <Quartal> vorbereiten“ nach K8-Review (`/mappe/review/<id>`), Fokus-Thema beim Lead bis zum Senden; senden (`review.send`) und Beschlüsse festhalten (`review.record`) nur der Lead. Demo: Review Leiterplatten Q1 am 17.03.2027, Saar Circuits 45 ppm im Februar.
- K8-f fertig am 06.12.2026 (Commit 5e2b84d4; Entscheidung E-K8-23):
  - Review-Vorlage im Morgenlauf 10 Arbeitstage vor dem Review, nur Abweichungen und Entscheidungen, Entwurf bis zum Senden durch den Lead (T8-13), Zahlen mit Herkunft (T8-RV1), Entschiedenes nur zur Kenntnis (T8-RV2); Mappe nach K8-Review; Zielwächter lesen nur Werte über alle Lieferanten.
  - Voller Lauf (5e2b84d4): Unit 451 Dateien grün (5495 Tests), E2E 347 grün.
- K8-e: Umfang am 06.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K8-21 ff.). Schritte:
  - K8-e.1 Daten und Regeln: `negotiation_frame` (käuferprivat je Bieter), `negotiation_round` (geteilt in der Akte des Bieters), `supplier_negotiation_setting` (lieferantenprivat); Runden als reine Funktion (Zahlen aus Rahmen, Angebot und Untergrenze, höchstens 3 Runden, Ende bei Ziel, ohne Bewegung oder durch Stoppen), Prüfschritt gegen verbotene Fakten mit Testfällen (T8-10); Rahmen nur mit Token durch den Commodity Manager, Verhandlung nur mit Zulassung durch den Lieferanten (T8-08), ohne Zulassung Antwort als Entwurf für einen Menschen (T8-VG1).
  - K8-e.2 Blatt „Verhandlung der Agenten“ an der Vergabe nach K8-Verhandlung: Stand, Verlauf mit Kennzeichnung, Rahmen (privat), „Was kein Agent je sagt“, nächste Runde freigeben, stoppen.
  - K8-e.3 Lieferantenseite `/kunden/<id>/anfragen/<vid>` nach L8-Angebot: Anfrage, eigenes Angebot, Verlauf, Schalter „Verhandlung durch euren Agenten“, Untergrenze und Kalkulation (privat), „Was ihr nie erfahrt“; Angebot bestätigen nur ein Mensch mit Token (`offer.confirm`, T8-09), danach rechnet die Mappe mit dem bestätigten Angebot.
- K8-e fertig am 06.12.2026 (Commit 1827518f, Korrektur PLT-11 in 5e2b84d4; Entscheidungen E-K8-21 und E-K8-22):
  - Rahmen je Bieter nur mit Token, Agenten verhandeln unverbindlich höchstens 3 Runden mit Pause ohne Bewegung und Stoppen (T8-08), Prüfschritt gegen verbotene Fakten (T8-10), ohne Zulassung nur Entwürfe für einen Menschen (T8-VG1), Angebot bestätigen nur ein Mensch beim Lieferanten mit Token (T8-09); Blatt nach K8-Verhandlung, Anfrage beim Lieferanten nach L8-Angebot.
  - Voller Lauf (5e2b84d4, zusammen mit K8-f): Unit 451 Dateien grün (5495 Tests), E2E 347 grün.
- K8-d: Umfang am 06.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K8-18 ff.). Schritte:
  - K8-d.1 Daten und Wert-Engine: `sourcing_event` und `sourcing_award` (org_private), `sourcing_invite` und `sourcing_offer` (geteilt je Akte, als Entwurf intern); Angebote gegen heute und gegen Soll aus dem Soll-Kosten-Modell, Optionen der Vergabe mit EBIT im Jahr und anteilig ab Start, Abstand zu Soll im Los, Kapazität je Angebot, Anteil nach Regel und Konflikt mit Hypothesen als reine Funktionen (T8-11); `sourcing.prepare` bei der Freigabe der Strategie aus der Vergabe mit Hypothese (Mehrlagen, H4): Shortlist aus den Lieferanten der Warengruppe und der Supplier Map (Ausstieg nicht angefragt), Anfragen als Entwurf je Akte; `sourcing.send_invites` nur mit Token durch den Commodity Manager; der Lieferant sieht nur seine Anfrage und sein Angebot (T8-07).
  - K8-d.2 Seite Vergabe nach K8-Vergabe (`/warengruppen/<id>/vergaben/<vid>`): Ablauf, Als Nächstes, Angebote gegen heute und gegen Soll, Anfragen je Akte, Shortlist, Hypothese dahinter, „Getrennt je Bieter“ und „Nur für euch“; Abschnitt „Vergaben“ auf der Warengruppe; Regie Mi 03.02. „Angebote Mehrlagen eingegangen“ (Anfragen vom 20.01. durch Jonas Feld, vier Angebote, Kennzahl für H4 A1).
  - K8-d.3 Vergabe-Mappe nach K8-Vergabe-Mappe (`/mappe/vergabe/<id>`) für den Lead: Optionen A bis C aus der Wert-Engine, Rechenweg je Lieferant, „Was aus A folgt“; Vergeben mit Token (`sourcing.award`); danach Zuschläge und Absage als Entwürfe je Akte für den Commodity Manager, gesendet nur mit Token (T8-09), H4 bestätigt und auf R3 mit Plan und Baseline (T8-12).
- K8-d fertig am 06.12.2026 (Commit 93563b1b; Entscheidungen E-K8-18 bis E-K8-20):
  - Vergabe aus der Freigabe der Strategie mit Shortlist aus der Supplier Map, Anfragen je Akte nur mit Token (T8-07), Angebote gegen heute und gegen Soll, Optionen aus der Wert-Engine (T8-11: 110 T€, 3,3 %), vergeben nur der Lead mit Token, Zuschläge und Absage als Entwürfe mit Token je Akte (T8-09), H4 bestätigt auf R3 (T8-12); Seiten nach K8-Vergabe und K8-Vergabe-Mappe.
  - Voller Lauf (93563b1b): Unit 448 Dateien grün (5439 Tests), E2E 345 grün.
- K8-c: Umfang am 06.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K8-14 ff.). Schritte:
  - K8-c.1 Regeln und Rechner: Aussage „regel“ in Teil 4 (Versorgung mindestens 95 %, kein Lieferant über 60 %, Einzelquelle höchstens 15 %, Erstmuster mindestens 8 Wochen nach Anfrage); Szenario-Rechner als reine Funktion (Kombinationen in Schritten von 2 Prozentpunkten, Versorgung, Einzelquelle und EBIT nebeneinander, nie verrechnet; Belastungsprobe je Option; T8-04, T8-SZ1); `scenario_run` (org_private).
  - K8-c.2 Mappe „Anteile anpassen“ (`/mappe/anteile/<id>`) nach K8-Anteile mit Optionen A bis C, Empfehlung, „Was folgt“, Entscheiden mit Token nur durch Lead oder Vertretung (`share_decision`, T8-05); Blatt „Szenarien“ nach K8-Szenarien mit den Reglern; das Fokus-Thema der gefährdeten Hypothese zeigt nun auf die Mappe (WT-01 Ablauf 2).
  - K8-c.3 Weitergabe `cascade.draft`: fünf Entwürfe in Kurz prüfen bei den Zuständigen mit der Entscheidung als Herkunft (Mandat Rheintal, Lieferantenplan Moldau, JBP-Thema, Anfrage Erstmuster Weser, Strategie V4; T8-SZ2) nach K8-Weitergabe.
- K8-c fertig am 06.12.2026 (Commits e31ed6ae mit K8-c.1 und K8-c.2, cd170516 mit K8-c.3; Entscheidungen E-K8-14 bis E-K8-17):
  - Regeln für Anteile in Teil 4, Anteile-Rechner mit Versorgung, Einzelquelle und EBIT nebeneinander, nie verrechnet (T8-04, T8-SZ1); Mappe „Anteile anpassen“ nach K8-Anteile mit Blatt „Szenarien“, entscheiden nur der Lead mit Token (T8-05).
  - Weitergabe nach K8-Weitergabe: je Folge ein Entwurf in Kurz prüfen bei der zuständigen Person mit der Entscheidung als Herkunft (T8-SZ2), Übernehmen legt Mandatsvorschlag, Aufgabe oder Strategie-Version 4 an, Erinnerung nach einer Woche und Hinweis an den Lead nach 10 Tagen.
  - Voller Lauf (cd170516): Unit 446 Dateien grün (5385 Tests), E2E 344 grün.
- K8-b: Umfang am 06.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K8-12 ff.). Schritte:
  - K8-b.1 Soll-Kosten: `cost_family`, `cost_price`, `should_cost_model`, `should_cost_line` (org_private); Rechnung der Wert-Engine als reine Funktion auf den Cent mit Quelle und Sicherheit je Zahl (T8-WZ1), lizenzpflichtige Quellen ohne Lizenz zählen nicht (T8-WZ2); Lauf `cost.should_cost` und `cost.drivers` bei Preis- oder Indexänderung und täglich; ändert sich ein Abstand um mehr als 2 Prozentpunkte, prüft der Lauf die Annahmen (WT-01). Nur für den Käufer (T8-06).
  - K8-b.2 Blatt „Soll-Kosten“ nach Vorlage K8-Soll-Kosten über der Warengruppe (`?soll=<Familie>`), Abschnitt „Abstand zu den Soll-Kosten“ auf der Warengruppe (K8-Warengruppe); Kennzahl `soll_abstand` für den Zielwächter aus dem Lauf.
  - K8-b.3 Roadmap-Anfrage: Anfrage per Link (Zweck „roadmap“) an der Akte eines strategischen Lieferanten (E-K8-13), vorbereitet von Reziproq, freigegeben vom Menschen; der Lieferant sieht nur den freigegebenen Text; die Antwort als Quelle in Teil 2 und als Beleg der Annahmen mit Quelle „Lieferantenplan“ (T8-16).
- K8-b fertig am 06.12.2026 (Commits 226a632f und 16180caf, Korrekturen der Testlisten in e31ed6ae; Entscheidungen E-K8-12 und E-K8-13):
  - Soll-Kosten auf den Cent mit Quelle und Sicherheit je Zahl (T8-WZ1), lizenzpflichtige Quellen ohne Lizenz zählen nicht (T8-WZ2), Lauf bei Preis- oder Indexänderung und täglich, Abstand über 2 Prozentpunkte prüft die Annahmen; Blatt „Soll-Kosten“ nach K8-Soll-Kosten, nur für den Käufer (T8-06).
  - Roadmap-Anfrage per Link an der Akte, vorbereitet von Reziproq, freigegeben vom Menschen; die Antwort als Quelle in Teil 2 und als Beleg der Annahmen (T8-16).
  - Voller Lauf (e31ed6ae, zusammen mit K8-c.1 und K8-c.2): Unit 446 Dateien grün (5383 Tests), E2E 343 grün.
- K8-a: Umfang am 06.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K8-8 ff.). Schritte:
  - K8-a.1 Daten und Regeln: `hypothesis`, `assumption`, `assumption_check`, `certainty_change`, `goal_watch`, `kpi_reading` (org_private, nur Käufer); Stand der Annahmen, Sicherheit, Zielwächter und Pipeline als reine Funktionen (T8-WT2, T8-03); die Freigabe der Strategie legt die Hypothesen mit Annahmen an (E-K8-8, T8-01); Schnittstellen nur für den Käufer (T8-14 für Hypothesen, Annahmen und Zielwächter).
  - K8-a.2 Morgenlauf 06:00 `hypothesis.check_assumptions` und `goal.watch`: Stand je Annahme mit Beleg in Erledigt, Senken der Sicherheit, Fokus-Thema für Lead und verantwortliche Person (T8-02); Anheben nur als Vorschlag mit Bestätigung (T8-WT1). Regie: Station Mo 18.01.2027 und Signal „Erstmuster Moldau verschoben“ (Mail Moldau 15.01., Prüfung auf 31.05.).
  - K8-a.3 Seiten: Warengruppe nach der Freigabe nach Vorlage K8-Warengruppe (Wert-Pipeline, Hypothesen, Ziele mit Wächter), Hypothese nach Vorlage K8-Hypothese, Fokus in Heute (K8-Mobil); das Fokus-Thema zeigt auf die Hypothese, bis es die Mappe „Anteile anpassen“ gibt (K8-c).
- K7-f: Umfang am 06.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlung als E-K7-11). Schritte:
  - K7-f.1 Einstellung „Kanäle“ nach Vorlage K7-Kanaele (`/einstellungen/kanaele`): was wo geht und was nur in Reziproq, Leitplanke; Admins schalten Add-ins, Chat-App, Freigaben im Chat und Sprache, jede Person Tageslage und Sprache für sich (T7-08, T7-13).
  - K7-f.2 Drehbuch K7 in einem Zug als E2E (Schritte 1 bis 5).
- K7-e: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlung als E-K7-10). Schritte:
  - K7-e.1 Sprache nach Vorlage K7-Sprache-Mobil (`/sprache`): Halten zum Sprechen oder tippen; „Was steht heute an?“ aus Heute, andere Fragen wie Frag, vorgelesen; Freigaben lehnt Reziproq ab und legt die Mappe nach oben (`focus_item.raised_at`); die Abschrift wird nie gespeichert (T7-11); Sprache aus heißt nichts kommt an (T7-13). Drehbuch K7 Schritt 1.
- K7-d: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, nach E-K7-2, E-K7-6 und E-K7-7). Schritte:
  - K7-d.1 Chat nach Vorlage K7-Teams: Tageslage von 06:30 mit demselben Satz wie Heute; Karte „Wirkung freigeben“ aus derselben Mappe (T7-07), Freigeben mit Anmeldung und Token über den Kanal Chat, „Morgen“, Mappe öffnen; danach die Bestätigung im Chat und der Eintrag in Erledigt mit Kanal (T7-10); Freigaben im Chat schaltet der Admin ab (E-K7-2). Vorschau in der Regie, Drehbuch K7 Schritt 2. Freigaben „Plan intern“ folgen, sobald es die Mappe dafür gibt.
- K7-c: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K7-9 ff.). Schritte:
  - K7-c.1 Abschnitt „Briefing von Reziproq“ im Termin nach Vorlage K7-Kalender über den Kanal Kalender, nur für die eigene Organisation (T7-09), Vorschau des Kalenders in der Regie, Drehbuch K7 Schritt 3. Agenda in der Einladung (TE-01, K3-c) und Transkript (PR-01, IN-05) bestehen schon.
- K7-b: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K7-8 ff.). Schritte:
  - K7-b.1 Angebot prüfen (PO-01 Ablauf 7, T7-12): Basis eines Angebots gegen offene Zusage, Protokoll und Notiz, Abweichung mit Betrag und Rechenweg aus den Marktdaten im Entwurf „Zusagen aus Mail“, Antwort mit Verweis auf die vereinbarte Basis; Regie „Mail Kupferangebot“ (E-K7-8).
  - K7-b.2 Seitenbereich des Mail-Add-ins nach Vorlage K7-Mail: Zuordnung, „Geprüft von Reziproq“, Vorbereitet (Zusage erfüllt, Antwort als Entwurf), Antwort prüfen und Akte öffnen; jeder Aufruf über den Kanal Mail mit Prüfung und Aktion (K7-a), in Erledigt mit Kanal.
  - K7-b.3 Drehbuch K7 Schritt 4 als E2E (Regie Do 17.12., „Mail Kupferangebot“, Seitenbereich in der Vorschau).
- K7-a: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K7-6 ff.). Schritte:
  - K7-a.1 Daten und Prüfung: `channel_link`, `channel_action`, `channel_policy`, `channel_user_setting` (org_private); Katalog je Kanal nach KA-01, Standard-Richtlinie (alle Kanäle an, Freigaben im Chat an), Trigger gegen Werkzeuge, die gegenüber binden (T7-KA4); Prüfung jedes Aufrufs und Aktion als Nachweis (T7-08, T7-13); Schnittstellen `/api/kanaele` für Admin und Person (E-K7-7).
- K8-a fertig am 06.12.2026 (Commits 0e3a00d7 und 226a632f mit den Listen der Aufgaben und Läufe in den Tests; Entscheidungen E-K8-8 bis E-K8-11):
  - Hypothesen aus der Freigabe der Strategie mit Annahmen (T8-01), Morgenlauf mit Beleg in Erledigt, Senken der Sicherheit und Fokus bei Lead und verantwortlicher Person (T8-02), Anheben nur mit Bestätigung (T8-WT1), Pipeline je Wertart (T8-03), Zielwächter; Seiten nach K8-Warengruppe und K8-Hypothese; Regie „Erstmuster Moldau verschoben“.
  - Voller Lauf (226a632f, zusammen mit K8-b.1 und K8-b.2): Unit 444 Dateien grün (5331 Tests), E2E 339 grün.
- K7-b bis K7-f fertig am 06.12.2026, Kapitel 7 abgeschlossen (Commits 04b0b842, 08bb3124, d408a1da, 80aa21be, 1022fa91, e79d04a5; Entscheidungen E-K7-8 bis E-K7-11):
  - K7-b: Angebot prüfen gegen Zusage, Protokoll und Notiz mit Betrag und Rechenweg (T7-12), Seitenbereich im Mailprogramm nach K7-Mail, Zusage mit der Mail als Beleg erfüllt, Drehbuch K7 Schritt 4.
  - K7-c: Briefing im Termin nach K7-Kalender, nur in der eigenen Kopie (T7-09), Drehbuch K7 Schritt 3.
  - K7-d: Chat nach K7-Teams, Tageslage und Karte „Wirkung freigeben“ mit denselben Zahlen wie die Mappe (T7-07), Freigabe mit Token in Erledigt mit Kanal (T7-10), Drehbuch K7 Schritt 2.
  - K7-e: Sprache nach K7-Sprache-Mobil, Freigaben abgelehnt und Mappe nach oben, Abschrift nirgends gespeichert (T7-11), Drehbuch K7 Schritt 1.
  - K7-f: Einstellung „Kanäle“ nach K7-Kanaele mit Schaltern für Admins und für sich (T7-08, T7-13), Drehbuch K7 in einem Zug als E2E.
  - Voller Lauf (e79d04a5): Unit 438 Dateien grün (5190 Tests); E2E 311 grün, 6 rot unter Last (Anmelden und erste Überschrift über 5 s, während in main Typprüfungen liefen), dieselben 6 Dateien danach einzeln grün (31 Tests).
- K7-a fertig am 05.12.2026 (ein Commit: K7-a.1; Entscheidungen E-K7-6 und E-K7-7):
  - Grundlage der Kanäle: Verknüpfungen, Aktionen, Richtlinien und Einstellungen je Person, nur in der eigenen Organisation; Katalog je Kanal, Standard nach KA-01, Trigger gegen Werkzeuge, die gegenüber binden (T7-KA4); Prüfung jedes Aufrufs; `/api/kanaele`.
  - Voller Lauf (zusammen mit K6-e): Unit 432 Dateien grün (5176 Tests), E2E 325 grün.
- K6-e: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K6-16 ff.). Schritte:
  - K6-e.1 Daten und Lauf: Quellen, Monatsreihen, Kostenstruktur je Warengruppe, Vertragsangaben je Beziehung und Signale (alle käuferprivat). `market.signal` prüft täglich um 06:00 je Warengruppe den letzten Monatswert gegen den Basismonat; ab der Schwelle (Standard 5 %) ein Signal je Quelle, Warengruppe und Monat. Die Wert-Engine bildet es je Beziehung ab (Wirkung, Rechenweg, Spanne, Status Klausel, Risiko, geschützt, beobachten) und leitet die Vorschläge ab. Lizenzpflichtige Quellen ohne Lizenz ruft der Lauf nicht ab (T6-MS2); nur eigene Daten (T6-MS3).
  - K6-e.2 Blatt „Marktsignal“ nach Vorlage K6-Signal über der Warengruppe; Marktsignale in der Liste der Warengruppen und an der Warengruppe. „Vorschläge übernehmen“ (Team der Warengruppe) schreibt Risiko (Teil 3) und Klausel für die Ausschreibung (Teil 4) in die Version im Entwurf und legt den Hinweis in die Akte; ohne Entwurf nur ein Hinweis an der Strategie, keine neue Version (T6-ST3). „Verwerfen“ mit Grund. Plan, Mandat und Deal bleiben unberührt (T6-MS1, T6-20).
  - K6-e.3 Regie „Kupferpreis +8 %“ über denselben Lauf, „Strategie fortschreiben“ in Mein Agent mit Lauf im Hintergrund (Entwurf 10 Arbeitstage vor dem Review), Drehbuch K6 als E2E mit Stand „nach Freigabe“.
- K6-e fertig am 05.12.2026 (vier Commits: K6-e.1, K6-e.2, K6-e.3 und ein Nachtrag an den Drehbuch-Tests; Entscheidungen E-K6-16 bis E-K6-18). Damit ist Kapitel 6 fertig:
  - Marktsignale mit Wirkung je Beziehung und Rechenweg, Lauf um 06:00, nur beim Käufer (T6-20, T6-MS1 bis T6-MS3); Blatt „Marktsignal“ nach Vorlage K6-Signal, Signale an den Warengruppen; „Vorschläge übernehmen“ schreibt Risiko und Klausel in die Version im Entwurf, der Hinweis steht in der Akte (T6-ST3).
  - „Strategie fortschreiben“ wirkt mit Lauf im Hintergrund; Drehbuch K6 als E2E mit Stand „nach Freigabe“.
  - Voller Lauf: Unit 432 Dateien grün (5176 Tests), E2E 325 grün.
- K6-d: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K6-14 ff.). Schritte:
  - K6-d.1 Daten und Ableitung: `mandate_proposal` (käuferprivat) je Beziehung aus der Supplier Map einer freigegebenen Strategie, nur nach festgehaltener Freigabe (`strategy.release`); je Punkt heute, Vorschlag, Grund und Status (geändert, neu, bleibt); zuständig die verantwortliche Person der Beziehung; die Stufen ändert ein Vorschlag nie.
  - K6-d.2 Mappe „Mandat <Lieferant> an die Strategie anpassen“ (`/mappe/mandat/<Vorschlag>`, Vorlage K6-Mandat) in Heute: Übernehmen, einzeln prüfen oder ablehnen mit Grund, bindend mit Token; daraus eine neue Mandatsversion mit Herkunft „Strategie <Warengruppe> <Jahr>, Version x“; laufende Deals bleiben beim alten Mandat.
  - K6-d.3 Unbearbeitet (E-K6-3): Erinnerung nach 5 Arbeitstagen, nach 10 Tagen Hinweis an den Lead.
- K6-d fertig am 05.12.2026 (vier Commits: K6-d.1, K6-d.2, K6-d.3 und ein Nachtrag am E2E Zwei Fenster; Entscheidungen E-K6-14 und E-K6-15):
  - Mandat-Vorschläge je Beziehung erst nach festgehaltener Freigabe, gerechnet gegen das geltende Mandat (geändert, neu, bleibt); die Stufen ändert ein Vorschlag nie.
  - Mappe „Mandat <Lieferant> an die Strategie anpassen“ nach Vorlage K6-Mandat in Heute: Übernehmen, einzeln prüfen oder ablehnen mit Grund, bindend mit Token; daraus eine neue Mandatsversion mit Herkunft Strategie. Unbearbeitet nach 10 Tagen auch beim Lead.
  - Voller Lauf: Unit 428 Dateien grün (5060 Tests), E2E 321 grün.
- K6-c: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K6-13 ff.). Schritte:
  - K6-c.1 Wert der Strategie (`strategy.value`, Wert-Engine): Rechenweg je Initiative (Volumen × Spanne, feste Spanne aus einer Quelle, Anteil an einem Wert), Summe je Wertart nur mit Sicherheit hoch und mittel, niedrige mit Hinweis, Versorgung kein EBIT (T6-18); Demo Leiterplatten 2027 ≈ 210 bis 310 T€ EBIT.
  - K6-c.2 Mappe „Strategie freigeben“ (`/mappe/strategie/<version>`, Vorlage K6-Freigabe): Beschluss festhalten (Gremium, Datum, Uhrzeit), Kernaussage, Wert mit Rechenweg, Änderungen seit der letzten Vorlage, Unterschriften, was danach passiert, Vorschau der Mandat-Vorschläge, Leitplanke. „Freigegeben festhalten“ nur mit vier bestätigten Teilen, durch Lead oder Vertretung, mit Token (T6-ST1); „Mit Auflagen“ und „Wiedervorlage“ mit Datum; die vorige Version wird abgelöst. Fokus in Heute für den Lead am Tag der Freigabe.
- K6-c fertig am 05.12.2026 (zwei Commits: K6-c.1, K6-c.2; Entscheidung E-K6-13):
  - Wert der Strategie mit Rechenweg je Initiative, Summe je Wertart nur mit Sicherheit hoch und mittel (T6-18); Demo ≈ 210 bis 310 T€ EBIT.
  - Mappe „Strategie freigeben“ nach Vorlage K6-Freigabe: Beschluss nur mit vier bestätigten Teilen, durch den Lead, mit Token (T6-ST1); die vorige Version wird abgelöst.
  - Voller Lauf: Unit 427 Dateien grün (5044 Tests), E2E 320 grün.
- K6-b: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K6-10 ff.). Schritte:
  - K6-b.1 Fragen an das Team beantworten (Antwort oder „Weiß ich nicht“, nur die angefragte Person oder der Lead; die Antwort wird Quelle für den nächsten Lauf) und „Entwurf fortschreiben“: aus der geltenden Version eine neue Version im Entwurf (E-K6-1, E-K6-12, E-K6-11).
  - K6-b.2 Blatt „Strategie entwerfen lassen“ nach Vorlage K6-Autor (welche Daten bereitliegen oder fehlen, was je Teil passiert, Regel, Dauer, wer den Entwurf bekommt; T6-22) und der Lauf des Autors (`strategy.draft`, Stufe Vorbereiten) mit Nachricht in Heute (E-K6-10).
  - K6-b.3 Weiterleitungen: Schritte und Reviews führen auf die Strategie; die Schritt-Seiten entfallen (T6-01 bis T6-12). Die Segmentierung je Warengruppe bleibt (Segmente aus der Bewertungsrunde); Schnittstellen und Tabellen der Schritte entfallen mit einem Aufräumen.
- K6-b fertig am 05.12.2026 (sechs Commits: K6-b.1, K6-b.2, K6-b.3 und drei Nachträge; Entscheidungen E-K6-10 bis E-K6-12):
  - Fragen an das Team beantworten, Entwurf fortschreiben; Blatt „Strategie entwerfen lassen“ mit Bereitschaft (T6-22) und Autor aus den Daten; alte Schritte und Reviews leiten auf die Strategie.
  - Voller Lauf: Unit 425 Dateien grün (5040 Tests), E2E 319 grün. Zwei Läufe davor waren rot: ein doppeltes Autonomie-Angebot aus gleichzeitigen Abfragen (eindeutiger Index, Migration 0206) und eine wirksame Aufgabe ohne Lauf, die „Uhr vorrücken“ anhielt (zurückgenommen).
- K6-f: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K6-9 ff.). Schritte:
  - K6-f.1 Daten und API: Ziel je Warengruppe (`material_group_target`, E-K0-18), Review-Termin an der Version, Stand der Strategie und Wert gegen Ziel je Warengruppe, Als Nächstes und Termine (`/api/warengruppen-stand`), eine Warengruppe mit Supplier Map, Zielen, Team und Terminen (`/api/warengruppen/<id>/ueberblick`); Demo: Ziele 2026, Guss gilt, Kunststoff als Entwurf von Reziproq (E-K6-9).
  - K6-f.2 Seiten nach WG-Uebersicht und WG-Start: Kopf, Als Nächstes, Wert je Warengruppe als Balken, Liste mit Chip; Warengruppe mit Kopf, Anteilen Ist und Soll, Lieferanten, Zielen, Wert, Team und Terminen; Team und Produktgruppen pflegen bleibt erreichbar. Marktsignale folgen mit K6-e.
- K6-f fertig am 05.12.2026 (fünf Commits: K6-f.1, K6-f.2 und drei Nachträge; Entscheidung E-K6-9):
  - Warengruppen mit Stand der Strategie als Chip, Wert gegen Ziel (Ziel je Warengruppe, E-K0-18), Als Nächstes und Terminen; Warengruppe mit Supplier Map, Lieferanten mit Mandat, Zielen, Wert und Team (T6-13).
  - Abweichung von der Vorlage: Kunststoff und Logistik zeigen die Werte des Wertkontos (0 und 18 T€), Frage an den Gründer im Bericht.
  - Voller Lauf: Unit 429 Dateien grün (5070 Tests), E2E 316 grün. Ein Lauf davor war rot (fünf Web-Tests erwarteten die alten Seiten), behoben im dritten Nachtrag.
- K6-a: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K6-7 ff.). Schritte:
  - K6-a.1 Daten und API (ST-01 Daten): Version, Teile, Aussagen mit Quellen (nie leer, T6-19), Unterschriften und Fragen an das Team, nur in der Organisation des Käufers (T6-ST2); Lesen je Version, Vorschläge übernehmen oder verwerfen, Teil bestätigen durch Lead oder Commodity Manager (E-K6-8). Demo: Strategie Leiterplatten 2027, Version 2 gilt, Version 3 im Entwurf mit zwei Hebeln (E-K6-7).
  - K6-a.2 Seite „Strategie <Warengruppe> <Jahr>“ nach Vorlage K6-Strategie (`/warengruppen/<id>/strategie`, `?version=`, `?teil=`): Kopf, Teile-Umschalter mit Stand, Als Nächstes, die vier Teile mit Leitfragen, rechts „Seit Version x geändert“, Fragen an das Team, Regel und Lauf; unter 760 px eine Liste der Teile.
  - Die Schritt-Seiten und Reviews leiten mit K6-b weiter, wenn Reziproq Entwürfe erstellt und das Team Aussagen bearbeitet (E-K6-7).
- K6-a fertig am 05.12.2026 (zwei Commits: Umfang mit Entscheidungen E-K6-7 und E-K6-8, K6-a.1 und K6-a.2 zusammen):
  - Strategie als Version in vier Teilen mit Quellen je Aussage (T6-19), nur beim Käufer (T6-ST2); Vorschläge übernehmen oder verwerfen, Teile in Reihenfolge bestätigen.
  - Seite nach Vorlage K6-Strategie mit Leitfragen, Änderungen seit der Vorversion, Fragen an das Team, Regel und Lauf; Demo Strategie Leiterplatten 2027.
  - Voller Lauf: Unit 428 Dateien grün (5057 Tests), E2E 314 grün.
- K5-g: Umfang am 05.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K5-28 ff.). Schritte:
  - K5-g.1 Drehbuch-Spieler „Deal Rheintal“ (E-K5-29): Schritte 1 bis 6 als Code; der Simulator handelt als Kim Kaiser über die echten Dienste mit Token ihrer Rolle (Vorschlag senden, Spanne teilen, bestätigen), Texte aus festen Bausteinen, gekennzeichnet wie bei einer echten Nutzerin. Regie-Signal „Rheintal schlägt Deal vor“ (Do 10.12., 08:40, Spanne geteilt), `demo_event` mit Drehbuch, Schritt und Handelndem, Stand „vor Schritt 5“ zum Laden (T5-SI3). Nur im Demo-Mandanten (T5-22).
  - K5-g.2 Zwei Fenster nach Vorlage K5-Zwei-Fenster (E-K5-28): `/demo/zwei-fenster` mit Regie-Leiste (Drehbuch, Schritt, Uhr, Simulator), links Käuferfenster, rechts Lieferantenfenster, je eigene Demo-Sitzung; Seiten im eingebetteten Fenster fragen jede Sekunde nach (T5-23 unter 2 s); Prüfpunkte mit Haken. Das rechte Fenster zeigt nie Mandat, Zielkorridor oder Hollmanns Schätzung, das linke nie Rheintals Herleitung oder Untergrenze (T5-SI2).
  - K5-g.3 Probeverhandlung (KN-36, E-K5-30) im Blatt „Varianten rechnen“ nach Vorlage K5-Szenarien: Simulator spielt Kim Kaiser nur mit dem, was Rheintal geteilt hat, und Branchenwerten; Übungsgespräch bis 5 Minuten, Hinweise und Gesprächsleitfaden, nichts geht in die Mitte (T5-SI1).
  - K5-g.4 Drehbuch K5 als E2E, zweimal hintereinander gleich (T5-22), mit den offenen Teilen aus K5-d (Seed des Vorschlags, Personen je Zusage) und dem Notfall „Stand vor Schritt 5 laden“ (T5-SI3); danach K5 im Plan fertig.
- K5-g fertig am 05.12.2026 (sechs Commits: Umfang, K5-g.1 und K5-g.2 zusammen, K5-g.3, K5-g.4 und zwei Nachträge; Entscheidungen E-K5-28 bis E-K5-31):
  - Drehbuch-Spieler „Deal Rheintal“ mit dem Simulator als Kim Kaiser, Zwei Fenster mit Regie-Leiste, rechts nie Mandat oder Schätzung, links nie Herleitung oder Untergrenze (T5-22, T5-23, T5-SI2).
  - Probeverhandlung im Blatt „Varianten rechnen“ (T5-SI1); Drehbuch K5 als E2E zweimal gleich, Notfall „Stand vor Schritt 5“ in unter 10 Sekunden (T5-SI3); Personen je Zusage schlägt Reziproq mit dem Modell vor (E-K5-31), Termin beim Lieferanten mit Kopf und Phasen (Nachtrag T5-11).
  - Voller Lauf: Unit 426 Dateien grün (4994 Tests), E2E 312 grün. Zwei Läufe davor waren rot: Das Drehbuch las die Zusagen, bevor der Lauf im Hintergrund sie angelegt hatte, und „Stand laden“ scheiterte, wenn ein Lauf im Hintergrund zugleich schrieb; beides mit Nachträgen behoben.
- K5 fertig am 05.12.2026 (K5-a bis K5-g). Offen für den Gründer: Eingang von Mails und Lieferscheinen beim Lieferanten (T5-02, Antworten im eigenen Ton, Meldungen, Zusammenfassung von Feedback), die Aufzeichnung `pnpm demo:aufzeichnen` mit dem Modell für die Personen je Zusage (kostet Modellaufrufe) und „Korrigieren“ einer schon gesendeten Routineantwort.
- K5-d: Umfang am 04.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K5-16 ff.). Schritte:
  - K5-d.1 Bedingungen mit Schlüssel, Wert und Einheit; Prüfung jeder Fassung gegen das geltende Mandat beim Käufer (`mandate_check`, privat, mit Mandatsversion), sobald sie eintrifft (T5-DL4); außerhalb des Mandats sendet nur der Lead oder seine Vertretung (E-K5-2, T5-16).
  - K5-d.2 Bewertung je Seite mit der Wert-Engine (`deal_valuation`, nie geteilt): Optionen A bis D mit Wert für die eigene Seite und Spanne „≈“ für das Gegenüber, Basis Branchenwerte oder geteilte Spanne; genau die Demo-Zahlen (T5-17, T5-DL2).
  - K5-d.3 Mappe „<Lieferant> Deal entscheiden“ (`/mappe/deal/<id>`, K5-Deal-Mappe) in Heute als Fokus: Spiegel, Vorschlag, Mandat, Optionen, Empfehlung, dein Schritt, „Was <Gegenüber> sieht“ und „Nie“.
  - K5-d.4 Varianten rechnen als Blatt (K5-Szenarien) und „Nur für euch“ am geltenden Deal (Wert, Schätzung, Mandat-Stand). Der Seed des Vorschlags von Rheintal (Do 10.12., 08:40) kommt mit dem Drehbuch K5 (K5-g), weil er die Uhr der Regie braucht.
  - K5-d.5 Bestätigen nach L5-Bestaetigen-Mobil: was die Antwort gegenüber der eigenen Fassung ändert (geändert, dazu, gestrichen, sonst wie vorgeschlagen), mit Kennzeichnung, auf beiden Seiten; „Nur für <Lieferant>“ mit der eigenen Bewertung kommt mit der Kostenspanne (K5-e).
  - K5-d.6 Folgen ergänzt: Initiative auf R3 und Entwurf der Planversion (T5-DL3 ganz). Personen je Zusage wie in den Demo-Zahlen schlägt Reziproq mit dem Modell vor; das kommt mit dem Drehbuch K5 (K5-g), weil die Funktionen der Personen nur dort vorliegen.
- K5-c fertig am 05.12.2026 (zwei Commits: K5-c.1 und K5-c.2 zusammen, K5-c.3; Entscheidungen E-K5-14 und E-K5-15):
  - Deal als Objekt auf beiden Seiten mit Fassungen, Verlauf und Kennzeichnung; Vorschlagen beim Lieferanten; Freigaberegel mit zweiter Person.
  - Gilt ein Deal, legt Reziproq beim Käufer je Bedingung eine Zusage an, rücknehmbar in Erledigt.
  - Voller Lauf: Unit 414 Dateien grün, E2E 306 grün, 1 rot (Rundgang ohne Testdaten für die Deal-Seiten); behoben und mit dem Commit-Tor von K5-d.3 grün. Dabei aus dem ersten Lauf: Token-Schutz für deal und deal_offer (ZA-01), Weiterleitungen neu erzeugt.
- K5-c: Umfang am 04.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K5-14 ff.). Schritte:
  - K5-c.1 Daten und API: Deal, Fassungen (nie überschrieben), Nachrichten mit Kennzeichnung (Mensch, mit Reziproq, Reziproq; AU-01), Status; Senden und Bestätigen nur mit Token (T5-19, T5-DL1); Freigaberegel des Lieferanten, zweite Person ab einem Wert (E-K5-3, E-K5-7, T5-LP2).
  - K5-c.2 Seiten: Deal als Objekt auf beiden Seiten nach K5-Deal (Vereinbartes, Verlauf mit Kennzeichnung); Vorschlagen beim Lieferanten nach L5-Deal-Mappe, Antworten beim Käufer.
  - K5-c.3 Folgen: bei „gilt“ je Bedingung eine Zusage (ZQ-01), in Erledigt zurücknehmbar (T5-DL3, Teil Zusagen).
  - Mandat-Prüfung, Bewertung je Seite und die Demo-Zahlen folgen mit K5-d, die Kostenspanne mit K5-e.
- K5-b fertig am 04.12.2026 (sieben Commits: K5-b.1, K5-b.2, K5-b.3a, K5-b.3b, K5-b.4, K5-b.5, K5-b.6; Entscheidungen E-K5-9 bis E-K5-13; dazu die Teststrategie E-K0-39 bis E-K0-41):
  - Akte des Lieferanten `/kunden/<id>` mit Gemeinsam, Nur für dich und Von <Kunde>; Kunden und Heute des Lieferanten mit Bestätigen von Zusagen in der App.
  - Termin aus Sicht des Lieferanten mit Beiträgen; Einladung und „Person einladen“; alte Reiter leiten weiter.
  - Voller Lauf: 290 grün, 10 E2E rot wegen Zeitgrenzen unter Last; einzeln und mit zwei Prozessen wiederholt alle grün.
- K5-b: Umfang am 04.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K5-9 ff.). Schritte:
  - K5-b.1 Daten der Akte des Lieferanten: Gemeinsam, Nur für dich, Von <Kunde>; Seed Rheintal mit Kundenwert und interner Notiz (T5-08 bis T5-10).
  - K5-b.2 Seite der Akte `/kunden/<id>` nach L5-Akte und L5-Akte-Privat; die alten Reiter leiten weiter (T5-06, T5-07).
  - K5-b.3 Kunden (`/kunden`, L5-Kunden) und Heute des Lieferanten (L5-Heute) mit „Zwischen den Akten fließt nichts“ (T5-01, T5-02, T5-04, T5-05); in zwei Commits: K5-b.3a Kunden, K5-b.3b Heute mit Bestätigen von Zusagen in der App.
  - K5-b.4 Termin aus Sicht des Lieferanten (L5-Termin) und Beitrag als Blatt (L5-Beitrag, T5-11, T5-12).
  - K5-b.5 Einladung (`/einladung/<token>`, L5-Einladung) und „Person einladen“ als Blatt (T5-03, T5-13, T5-LP3).
  - K5-b.6 Weiterleitungen, Inventar Kapitel 5 und der Kurzfall „Privat bleibt privat“ als E2E.
- K5-a fertig am 04.12.2026 (drei Commits: K5-a.1 bis K5-a.3; Entscheidungen E-K5-7, E-K5-8):
  - Adressen der Käuferseite enden für Nutzer des Lieferanten mit „nicht gefunden“ (T5-LP1).
  - Getrennte Akten mit Rheintal, Hollmann und Halder nachgewiesen (T5-14, T5-15).
  - Kontext je Beziehung im Gateway: beim Lieferanten nur mit genau einer eigenen Beziehung, sonst `rejected_context`.
- K5-a: Umfang am 04.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K5-7 ff.). Schritte:
  - K5-a.1 Adressen der Käuferseite enden für Nutzer des Lieferanten mit „nicht gefunden“ (T5-LP1, E-K5-8).
  - K5-a.2 Getrennte Akten: Suche und Frag beim Lieferanten nur je Akte; Rheintal mit den Kunden Hollmann und Halder als Prüffall (T5-14, T5-15).
  - K5-a.3 Kontext je Beziehung: Jeder Aufruf des Modells aus einer Sitzung des Lieferanten hat genau eine Beziehung, geprüft im Gateway.
  - Die Freigaberegel des Lieferanten kommt mit dem Deal (K5-c, E-K5-7).
- K4-f fertig am 03.12.2026 (fünf Commits: K4-f.1 bis K4-f.5; Entscheidungen E-K4-31 bis E-K4-36); damit ist Kapitel 4 fertig:
  - Wertbericht je Monat: Entwurf am ersten Montag für den Vormonat, fortgeschrieben bis zum Senden, Kernaussage und fünf Punkte aus der Engine; Seite `/wert/bericht/<jahr-monat>` mit PDF, Senden mit Token (Admin, Lead), Frist in Heute bei den Admins (E-K4-31 bis E-K4-33).
  - Potenzial als Initiative mit eingefrorener Baseline aus dem Wertkonto; gilt der Plan, entsteht sie intern und der Plan bleibt unverändert (E-K4-34).
  - Monatsabschluss aus dem ERP (Elementart `erp_month_close`) und „Monat vorspulen“ in der Regie bis Mo 21.12.: 436 T€ (73 %), 25 Eilabrufe, Wertbericht November als Entwurf (E-K4-35).
  - „Stand laden: Mo 21.12.“ aus genau den Schritten 2 bis 4, als Schnappschuss mit der Version des Stands „start“ (E-K4-36).
  - Drehbuch K4 als E2E, zweimal hintereinander gleich (T4-20).
  - Offen: Die interne Initiative aus einem Potenzial wird noch nicht mit dem nächsten Plan geteilt (E-K4-34); Inventar Kapitel 4 (T4-01 bis T4-11) und T4-16 als Test; „Monat vorspulen“ dauert allein etwa 100 s (Triage 25 s, Briefing 25 s, Hinweise 11 s je vier Wochen), schneller wird es, wenn unabhängige Läufe am selben Zeitpunkt gleichzeitig laufen.
- Prüfstand und schnellere Prüfungen am 03.12.2026 (E-K0-38): http://localhost:5190 zeigt jeden Lauf von check:schnell, check:commit und check; Stufe 2 wählt E2E gezielter und lässt Zeilenrechte und Migrationen von vorn aus, wenn das Schema unverändert ist; jede E2E-Datei mit Hollmann läuft in ihrer eigenen Kopie der Datenbank parallel (E2E aller Dateien 6 bis 9 statt 13 bis 16 Minuten).
- K4-f: Umfang am 02.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K4-31 ff.). Schritte:
  - K4-f.1 Wertbericht: Daten, Engine und Seed. Entwurf am ersten Montag für den Vormonat, fortgeschrieben bis zum Senden, Kernaussage und fünf Punkte aus der Engine (G-6), Senden mit Token an die Person aus den Einstellungen; Hollmann: September gesendet, Oktober Entwurf (E-K4-31 bis E-K4-33).
  - K4-f.2 Seite `/wert/bericht/<jahr-monat>` nach Vorlage K4-Wertbericht mit PDF, Weg aus Ergebnisse, Empfänger in den Einstellungen „Wert“, „Wertbericht prüfen und senden“ in Heute.
  - K4-f.3 Potenzial als Initiative anlegen und die Baseline einfrieren, aus dem Wertkonto (Drehbuch K4 Schritt 3, T4-06).
  - K4-f.4 „Monat vorspulen“ in der Regie: Uhr auf Mo 21.12., ERP-Import Oktober und November, zwei Eilabrufe, Controlling bestätigt Q3, Entwurf November (T4-20).
  - K4-f.5 Drehbuch K4 als E2E, zweimal hintereinander gleich.
- K4-e fertig am 02.12.2026 (sieben Commits: K4-e.1, K4-e.2a, K4-e.2b, K4-e.3, K4-e.4, K4-e.5, K4-e.6; Entscheidungen E-K4-26 bis E-K4-30):
  - Gemeinsamer Plan mit Jahr, Änderungen mit Quelle und wer die Version entworfen hat; eingefrorene Versionen (T4-GP1). Hollmann: Version 2 (2026) gilt, freigegeben von Mara Weiß und Kim Kaiser (E-K4-28).
  - Freigabe nach GP-01: Der SRO gibt die Version zur Freigabe an den Sponsor, der Sponsor gibt intern frei (Token) oder mit Grund zurück, danach entscheidet der Lieferant (T4-19, E-K4-27); Frist „Gemeinsamen Plan freigeben“ in Heute.
  - Seiten `/beziehungen/<id>/plan` nach Vorlage P-Freigabe und `/beziehungen/<id>/initiativen/<id>` nach Vorlage P-Initiative, die Wirkung privat aus dem Wertkonto.
  - Reziproq entwirft die nächste Version aus dem geteilten Protokoll eines JBP, nach Regeln (T4-GP2, E-K4-29): Version 3 (2027) mit der Initiative „Prognose gegen Preis und Lieferzeit“.
  - `/lieferanten/<id>/plan` leitet auf den Gemeinsamen Plan. Die Seiten zum Bearbeiten und der alte Überblick mit dem Jahreszyklus bleiben, Plan und Initiative führen zu ihnen (E-K4-30).
- K4-e: Umfang am 02.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K4-26 ff.). Schritte:
  - K4-e.1 Daten und Seed: Jahr, Änderungen mit Quelle und Entwurf am Plan, eingefrorene Versionen mit Inhalt (E-K4-26, E-K4-28).
  - K4-e.2 Freigabe nach GP-01 (E-K4-27) und Daten der Seite (`GET /api/beziehungen/<id>/plan`), in zwei Commits (K4-e.2a, K4-e.2b).
  - K4-e.3 Seite Gemeinsamer Plan nach Vorlage P-Freigabe.
  - K4-e.4 Seite Initiative nach Vorlage P-Initiative.
  - K4-e.5 Version aus dem Protokoll (E-K4-29, T4-GP2).
  - K4-e.6 Wege und Weiterleitungen (E-K4-30).
- K4-d fertig am 02.12.2026 (sieben Commits: K4-d.1, K4-d.2, K4-d.3a, K4-d.3b, K4-d.4a, K4-d.4c, K4-d.5; Entscheidungen E-K4-20 bis E-K4-25):
  - Reibung mit Kostensätzen und Ereignissen; Wertfinder mit „Prognose gegen Preis“; Wert für Lieferanten im Spiegel von Ergebnisse und Wertkonto; Potenziale, Reibung und „Was der Wertfinder geprüft hat“ im Wertkonto.
  - Mappe „Wertpotenzial fürs JBP“ mit Warum; „Als Thema übernehmen“ legt ein vorgeschlagenes Thema an, auch im freigegebenen Plan (E-K4-24). In Heute steht es nach der Punktzahl an vierter Stelle (E-K4-23, Abweichung von Main).
  - Eilabruf aus dem ERP als Reibung, die Wert-Engine rechnet nach (E-K4-25); Regie-Signal „Eilabruf Rheintal“; Drehbuch K1 läuft mit den Schritten 1 bis 10.
  - Alte Seiten des Wertfinders (KI-11) leiten ins Wertkonto und auf Ergebnisse.
- K4-d: Umfang am 01.12.2026 (nach der Vorgabe des Gründers ohne eigenes Go, Empfehlungen als E-K4-20 ff.). Schritte:
  - K4-d.1 Reibung: Kostensätze je Ereignisart (Startwerte, versioniert, nur anfügen) und Ereignisse je Beziehung mit der Spanne beim Lieferanten, käuferprivat; Seed Hollmann mit 23 Eilabrufen bei Rheintal in 12 Monaten (≈ 70 bis 100 T€, E-K4-20) und der Abrufänderung vom 12.11.
  - K4-d.2 Wertfinder im Seed und Rechnung: Potenziale nach W-Initiative und Uebersicht (11, davon 4 bei Kessler), Marktsignale und Datenlücken, Lauf am 23.11. 06:10; „Prognose gegen Preis“ rechnet die Schätzung für den Lieferanten aus der Reibung (Eilabrufe × Satz − Preisnachlass).
  - K4-d.3 API und Seiten: Wertkonto mit Potenzialen (Blatt mit Rechenweg, Sicherheit, Nutzen für beide, Datenlücken), Reibung und „Was der Wertfinder geprüft hat“; Ergebnisse mit Spiegel „Wert für Lieferanten, geschätzt“ (E-K4-10), Zeile Potenzial und Reibung; Kostensätze in den Einstellungen „Wert“ (E-K4-3).
  - K4-d.4 Heute: Mappe „Wertpotenzial fürs JBP“ (K1-Mappe) mit Warum (K1-Warum), „Als Thema übernehmen“; Regie-Signal „Eilabruf Rheintal“; Drehbuch K1 Schritte 5 bis 7.
  - K4-d.5 Weiterleitungen `/lieferanten/<id>/wirkung/wertpotenziale` und `/uebersicht/wertpotenziale`; alte Seiten aus KI-11 entfernt.
- K3-f fertig am 01.12.2026 (vier Commits: K3-f.1, K3-f.2, K3-f.3a, K3-f.3b); damit ist Kapitel 3 fertig:
  - Sprungmarken der JBP-Woche in der Regie; Drehbuch K3 springt darüber, Schritt 6 am Mo 30.11.
  - Regie öffnet offene Links der Personen von Rheintal, Rollen Tom Weber und Mia Kuhn; Schritt 10: Tom Weber bestätigt sechs Zusagen per Link (E-K3-37).
  - Aufzeichnungen der KI im Repo, mit dem Modell aufgezeichnet (E-K3-38, E-K3-39); Drehbuch K3 läuft zweimal hintereinander gleich (T1-DM3).
  - Mit dem Modell drei statt vier Ergänzungen (DM-01, Stand K3-f.3b); Zusagen ohne Frist bekommen sie beim Übernehmen.
- K3-f: Umfang am 01.12.2026 (Go des Gründers, E-K3-37, E-K3-38). Schritte:
  - K3-f.1 Zeitsprünge: Sprungmarken der JBP-Woche in der Regie (Mi 25.11., Fr 27.11. 12:05 „Frist erreicht“, Mo 30.11., Fr 04.12. 10:30, Fr 04.12. 12:05 mit „Termin beenden“), Szenario „JBP-Woche“ bereit.
  - K3-f.2 Rollen und Links: Tom Weber und Mia Kuhn als Rollen; die Regie öffnet offene Links von Personen des Lieferanten (Beitrag in Schritt 3, Bestätigen in Schritt 10, E-K3-37); Drehbuch Schritt 10.
  - K3-f.3 Aufzeichnungen: Kapitel 3 einmal aufgezeichnet, Datei im Repo, geladen von `pnpm demo:hollmann` (E-K3-38); Drehbuch K3 zweimal hintereinander nach „Zurücksetzen“ im Modus Abspielen (T1-DM3). In zwei Teilen: K3-f.3a Mechanik und zweimal hintereinander; K3-f.3b der Lauf mit dem Modell, sobald der Schlüssel in der .env steht, und das Drehbuch auf die aufgezeichneten Texte.
- K3-e fertig am 01.12.2026 (sechs Commits: K3-e.1, K3-e.2, K3-e.3a, K3-e.3b, K3-e.4a, K3-e.4b):
  - Festhalten im Termin mit Zusage, Entscheidung, Offener Frage und Änderung, ohne Knopf „Maßnahme“ (T3-10).
  - Präsentationsmodus mit zweitem Fenster „Reziproq · Folien“ und Moderatoransicht (E-K3-28); Drehbuch Schritt 7.
  - Protokoll-Worker mit Ergänzungen aus Transkript oder Notizen, Zustimmung je Person, „Termin beenden“; Danach nach Vorlage Termin-Ergebnisse mit Ziel-Abgleich nur für euch (T3-11, T3-14, T3-PR1); Drehbuch Schritt 8.
  - Protokoll teilen mit Token: Zusagen in der Mitte, Änderungen gebucht, Links an Tom Weber, Lea Brandt, Mia Kuhn, Termin danach abgeschlossen; Ansicht beim Lieferanten, Herkunft „Termin 04.12.“ in Akte und auf der Link-Seite; Rohtext nach der Frist gelöscht (T3-12, T3-13, T3-PR2); Drehbuch Schritt 9.
  - Weiterleitungen: Agenda, Notiz und Protokoll des Käufers leiten zum Termin; Neu und Bearbeiten bleiben bis K3-b, die Seiten des Lieferanten bis K5.
- K3-e: Umfang am 01.12.2026 (Go des Gründers, E-K3-27 bis E-K3-30). Schritte:
  - K3-e.1 Festhalten: Tabelle `capture_item`, Knöpfe Zusage, Entscheidung, Offene Frage, Änderung mit Zeit, Person, Punkt, Seite und privater Notiz; Zusagen sofort als Entwurf mit Seite und Frist (T3-10).
  - K3-e.2 Präsentationsmodus nach Vorlage J-Moderation: „Präsentation starten“, Moderatoransicht, zweites Fenster „Reziproq · Folien“ (E-K3-28); Drehbuch K3 Schritt 7.
  - K3-e.3 Transkript nur mit Betriebsvereinbarung und Zustimmung aller, Protokoll-Worker (Ergänzungen mit Zitat und Uhrzeit, aus Notizen mit Fundstelle, E-K3-29), Ziel-Abgleich, Danach nach Vorlage Termin-Ergebnisse, Seed-Transkript, Regie „Termin beenden (Transkript)“; Drehbuch Schritt 8 (T3-11, T3-14, T3-PR1).
  - K3-e.4 Protokoll teilen mit Token, Ansicht beim Lieferanten, Zusagen in der Mitte und Links an Tom Weber, Lea Brandt, Mia Kuhn (E-K3-30), Herkunft „Termin 04.12.“ in der Akte, Löschfrist mit Demo-Uhr, Weiterleitungen der alten Seiten; Drehbuch Schritt 9 (T3-12, T3-13, T3-PR2).
- K3-d: Umfang am 30.11.2026 (Go des Gründers, E-K3-22 bis E-K3-25). Schritte:
  - K3-d.1 Dokumenten-Dienst schlank: Upload PDF und PPTX, Text je Seite oder Folie, Abschnitte mit Fundstelle, Volltextsuche in Frag Reziproq, Zuordnung zum Agendapunkt (Erledigen).
  - K3-d.2 Datei als Beitrag per Link und intern; Seed Qualitätsbericht Oktober (PDF, 4 Seiten) und Kapazitätsplan 2028 (PPTX, 6 Folien, Folie 3 mit ersetzter Schrift); Drehbuch K3 Schritt 4 mit dem Upload von Mia Kuhn.
  - K3-d.3 Deck bauen nach der Frist: `deck` und `slide`, 11 Folien, Lücken, Diagramme aus Standardtypen, Sprechernotizen privat; Seite Deck nach Vorlage J-Deck (T3-07, T3-08).
  - K3-d.4 Prüfung vor dem Teilen, Teilen mit Token als Fassung, Ansicht beim Lieferanten nur lesen; Drehbuch K3 Schritte 5 und 6 (T3-09).
- K3-d fertig am 01.12.2026 (vier Commits: K3-d.1 bis K3-d.4):
  - Dokumenten-Dienst schlank nach E-K3-23: Unterlagen (PDF, PPTX) mit Text je Seite oder Folie, Zuordnung zum Punkt im Code, Suche mit Fundstelle in Frag Reziproq (T3-07).
  - Dateien als Beitrag per Link mit dem Senden, beim Lieferanten mit Konto auf seiner Terminseite (E-K3-26), intern für die eigene Anfrage; Seed Qualitätsbericht.
  - Deck nach der Frist mit „Deck bauen“ auf Erledigen: 11 Folien, 2 Lücken, 9 Seiten aus Uploads, Sprechernotizen privat; Seite nach Vorlage J-Deck (T3-08).
  - Prüfung vor dem Teilen, Teilen mit Token als Fassung ohne Sprechernotizen, Ansicht beim Lieferanten (T3-09, E-K3-25).
  - Drehbuch K3 Schritte 1 bis 6 als E2E; Mia Kuhns Kapazitätsplan in Schritt 4, die Sprungmarken der Uhr kommen mit K3-f.
  - Offen: `pdfjs-dist` gehört vor dem Betrieb von devDependencies nach dependencies (Lockfile liegt bei der Website-Arbeit).
- K3-c fertig am 30.11.2026 (vier Commits: K3-c.1 bis K3-c.4):
  - Beiträge je Agendapunkt: 2 automatisch, 4 in vorhandenen Unterlagen gefunden (mit Fundstelle und Datum), 3 offen; Spiegel und Stand je Punkt in Vorbereiten (E-K3-16, E-K3-17).
  - „Agenda freigeben“ mit Token: Agenda geteilt, Anfragen abwählbar, Links an Tom Weber und Lea Brandt, Aufgabe an Jonas Feld (T3-04).
  - Beitrag per Link nach Vorlage K3-Beitrag-Mobil wie BL-01: Code und Passkey, nur die eigenen Anfragen, nach der Frist geschlossen (T3-05, E-K3-18).
  - Erinnern 2 Tage vor der Frist mit der neuen Aufgabe „Beiträge nachhalten“ auf Erledigen (C-22): beim Lieferanten eine Mail mit neuem Link, die eine Stunde in der Ausgangspost wartet und bis dahin in Erledigt zurücknehmbar ist (E-K3-20); im eigenen Haus über die Aufgabe (E-K3-21). Regie-Lauf „beitraege“ um 06:00 (T3-06).
  - Drehbuch K3 Schritte 1 bis 4 als E2E; in Schritt 4 ohne den Upload von Mia Kuhn, der mit K3-d kommt (E-K3-19).
- K3-b fertig am 30.11.2026 (drei Commits: K3-b.1, K3-b.2 mit Nachtrag, K3-b.3):
  - Übernehmen schreibt Ziele (privat, mit Wert) und die interne Agenda in den Termin; geteilt wird erst mit der Freigabe (K3-c). Vorlauf JBP 10 Tage.
  - Phase Vorbereiten nach Vorlage Termin-Briefing; ohne Spiegel und Stand der Beiträge und ohne Deck (E-K3-14).
  - Seed JBP Rheintal nach Vorlage; Drehbuch K3 Schritt 1 als E2E.
- K3-a fertig am 30.11.2026 (zwei Commits: K3-a.1, K3-a.2):
  - Agenda mit Uhrzeit, Minuten, wer führt und Thema; private Ziele und Verknüpfung Punkt → Ziel, für den Lieferanten in keiner Abfrage (T3-03).
  - `/termine/<id>` mit eigenem Kopf nach Vorlage Termin-Briefing; Phase nach der Uhr je Mandant, `?phase=` für den Blick in eine andere (T3-01); darunter je Phase der bisherige Inhalt.
  - Weiterleitungen mit 301: Termin → `/termine/<id>`, Liste und Umsetzung → Akte; Neu, Bearbeiten, Agenda, Notiz und Protokoll bleiben bis K3-b, K3-c und K3-e (T3-15 für K3-a).
  - Abweichung von der Vorlage: „Präsentation starten“ fehlt bis Deck und Moderation (K3-d, K3-e).
- K2-g fertig am 30.11.2026 (fünf Commits: K2-g.1a, K2-g.1b, K2-g.2, K2-g.3, K2-g.4); damit ist Kapitel 2 fertig:
  - Mandat je Beziehung mit Versionen; Entwurf aus Lieferantenplan und Spielregeln, Modell liest, Code prüft (E-K2-52); Bestätigen und Ändern nur mit Token (T2-MD1).
  - Seite Mandat nach Vorlage K2-Mandat, Heute „Mandat bestätigen“ für Fokuslieferanten, Zeile im Profil-Blatt (E-K2-51).
  - Stufen je Aufgabe im Mandat wirksam, nie über Mein Agent (E-K2-54, T2-14).
  - Antworten gegen das Mandat geprüft: außerhalb keine Antwort, die Mappe nennt Grenze und Abstand (E-K2-53, T2-12).
  - Mein Agent nach Vorlage mit „neu in Kapitel 2“; Demo Kapitel 2 durchgehend als E2E-Test.
  - Danach kann auch C1 (Testumgebung AWS) beginnen, sobald Zugang und Budget da sind.
- K2-g: Umfang am 30.11.2026 (Go des Gründers, E-K2-51 bis E-K2-54). Schritte:
  - K2-g.1 Mandat: Daten, Entwurf aus Lieferantenplan und Spielregeln, Bestätigen mit Token, Heute, Profil-Blatt.
  - K2-g.2 Seite Mandat nach Vorlage K2-Mandat mit wirksamen Stufen je Aufgabe.
  - K2-g.3 Antwortentwürfe gegen das Mandat prüfen (T2-12), Zusatzfall „Mandat“.
  - K2-g.4 Mein Agent nach Vorlage, Drehbuch K2 durchgehend.
- K2-f.4 fertig am 30.11.2026 (zwei Commits, K2-f.4a Backend und Seed, K2-f.4b Oberfläche); damit ist K2-f fertig:
  - Reziproq entwirft täglich eine Einladung für Ansprechpartner mit offener, schon erinnerter Zusage, beim SRO; „Einladen“ im Profil-Blatt legt den Entwurf von Hand an (E-K2-47).
  - Übernehmen in Kurz prüfen legt die Einladung bereit; gesendet wird im Profil-Blatt mit Token, bis dahin steht das Senden in Heute (E-K2-48).
  - Annehmen in einem Schritt nach Vorlage L5-Einladung, Rolle vorgeschlagen und änderbar (E-K2-49).
  - Am Tag vor dem Ablauf erinnert Reziproq mit einem zweiten Link; Seed wie die Vorlage mit Lea Brandt und dem Entwurf für Nils Ott, Kurz prüfen zeigt 6 (E-K2-50).
  - T2-I24 ist erfüllt (AK-01 Umsetzung K2-f).
- K2-f.3 fertig am 30.11.2026 (zwei Commits, K2-f.3a Backend, K2-f.3b Blatt und Weiterleitungen):
  - Speichern einer neuen Fassung der Spielregeln legt „Änderungen an den Spielregeln mit <Lieferant> teilen“ in Kurz prüfen an: neu, entfällt, geändert gegenüber der geteilten Fassung (E-K2-43).
  - Übernehmen gibt die Fassung frei. Geteilt wird im Blatt mit „Mit <Lieferant> teilen“ und Token; bis dahin steht das Teilen in Heute (E-K2-44).
  - Kommentare des Lieferanten stehen im Blatt als Vorschläge (E-K2-46).
  - Übersicht und Teilen-Seite leiten ins Blatt, Bearbeiten bleibt als Ablauf (E-K2-45).
  - T2-I27 ist erfüllt (AK-01 Umsetzung K2-f).
- K2-f.2 fertig am 30.11.2026 (zwei Commits, K2-f.2a Backend und Seed, K2-f.2b Oberfläche):
  - Reziproq bereitet vor QBR und JBP eine Feedback-Welle als Entwurf vor (E-K2-39), auf Knopfdruck auch sofort (E-K2-41).
  - Kurz prüfen zeigt sie mit Fragen, Personen beider Seiten, Frist und Mail-Vorschau. Übernehmen legt sie bereit; die Einladungen gehen erst mit „Freigeben“ auf der Feedback-Seite hinaus, mit Token im Hintergrund (E-K2-35, E-K2-40). Bis dahin steht „<Welle> freigeben“ in Heute.
  - Seed: QBR Q1 2027 mit Rheintal, „Puls Frühjahr 2027 · ab März“ (E-K2-42).
  - T2-I28 ist erfüllt; damit hat jede Zeile des Inventars Kapitel 2 ihren Test (AK-01 Umsetzung K2-f).
- K2-f.1 fertig am 30.11.2026:
  - Feedback als Objekt unter `/beziehungen/<id>/feedback` nach Vorlage K2-Feedback.
  - Die Seite zeigt Als Nächstes „Deine Antwort fehlt noch“, „Zusammengefasst von Reziproq“ mit Spiegel je Frage, „Daraus geworden“, Freitext nur zusammengefasst, alle Themen, Rücklauf mit Schwelle, frühere Wellen und die Eingeladenen (privat).
  - Im Seed: Feedback mit Rheintal nach E-K2-36, mit Zusage und Thema im Plan aus der Lücke (Migration 0160).
  - T2-13: Freitext kommt aus keiner Schnittstelle mehr wörtlich, auch nicht beim Lieferanten und im PDF.
  - Liste und Welle des Käufers leiten mit 301 auf die Seite.
  - Beim Käufer entfallen die Aussage nach AW-01, die Auswertung je Funktion und der Verlauf; beim Lieferanten bleiben sie bis K5-b (AK-01 Umsetzung K2-f).
- K2-e: Umfang am 29.11.2026 (Go des Gründers, E-K2-19 bis E-K2-21). Schritte:
  - K2-e.1 Bewertung vorausfüllen in Kurz prüfen (T2-10, T2-I17).
  - K2-e.2 Lauf „Bewertung vorausfüllen“.
  - K2-e.3 Segment-Mappe (T2-11, T2-I18).
  - K2-e.4 Linse Segmente mit Rundenkarte und „Segment vorschlagen“ (T2-I15, T2-I16), geschnitten am 29.11. (E-K2-23 bis E-K2-25): K2-e.4a Karte der Runde und Als Nächstes der Linse; K2-e.4b „Segment vorschlagen“ mit Vorschlag in der Segment-Mappe und „für die Runde vorgeschlagen“; K2-e.4c Entwurf „Runde vorschlagen“ in Kurz prüfen.
  - K2-e.5 Gewichte änderbar, Weiterleitungen der alten Seiten, T2-S04 und die Zusatzfälle des Drehbuchs; geschnitten am 30.11. (E-K2-30 bis E-K2-33): K2-e.5a Gewichte; K2-e.5b Segment-Mappe übernimmt die Segmentierung eines Lieferanten; K2-e.5c Weiterleitungen, T2-S04 und die Zusatzfälle des Drehbuchs.
- K2-e.5c fertig am 30.11.2026, damit K2-e fertig:
  - Die Liste der Runden und „Offene Entscheidungen“ leiten in die Linse Segmente (E-K2-31, E-K2-33, E-K2-34). Die Seite einer Runde bleibt zum Ändern; für Admins führen „Runde ändern“, „Entwurf fortsetzen“ und „Neue Bewertungsrunde anlegen“ aus der Linse dorthin.
  - Eine Bewertung mit vorausgefülltem Entwurf führt in Kurz prüfen.
  - T2-S04 ist geprüft: kein Export und keine Adresse für den Lieferanten.
  - Die Zusatzfälle des Drehbuchs K2 laufen als E2E-Test.
  - Offen: „Gesamtentscheidung älter“ je Warengruppe (K6) und der Weg zu geschlossenen Runden (BZ-01).
- K2-e.5b fertig am 30.11.2026: Die Segment-Mappe übernimmt die Segmentierung eines Lieferanten (E-K2-32). Die alte Seite mit Konsolidieren und Kriterien leitet in die Mappe. Neu dort: „Segment festlegen“ auch ohne Streit, alle Bewertungen je Kriterium mit Begründung und der Verlauf der Entscheidungen (BZ-01, SEG-05, SEG-06, SEG-11).
- K2-e.5a fertig am 30.11.2026: Das Gewicht je Segmenttyp in Heute ändert ein Admin in Einstellungen › Segmentmodell (E-K2-30, 0,1 bis 10, gilt mit der Aktivierung des Entwurfs). „Kriterien und Gewicht“ in der Linse Segmente nennt die Gewichte der Kriterien je Achse (BZ-01, SEG-01).
- K2-e.4c fertig am 30.11.2026: Entwurf „Runde vorschlagen“ nach E-K2-26 bis E-K2-29. Ist keine Runde offen und sind mindestens 3 aktive Lieferanten fällig, legt die Aufgabe „Bewertung vorausfüllen“ den Entwurf in Kurz prüfen der Admins an: Fokus mit Segment älter als 12 Monate, ohne Bewertung ab 300 T€, Segment älter als 2 Jahre, Bewertende wie bisher, mindestens 2. Übernehmen startet die Runde mit Einladungen, „Im Ablauf anpassen“ legt sie als Entwurf an. Getestet an einem eigenen Test-Mandanten; in Hollmann läuft die Runde 2027 (BZ-01, MA-01).
- K2-e.4b fertig am 29.11.2026: „Segment vorschlagen“ nach E-K2-23 und E-K2-24, vierteljährlich, nur auf Stufe Vorschlagen. Alpen Kunststofftechnik hält 11 von 12 Zusagen und soll „Strategisch“ werden. Den Vorschlag zeigen Linse, Liste und „Vorschläge von Reziproq“; festgelegt wird er in der Segment-Mappe nur mit Token. „3 davon sind für die Runde vorgeschlagen“ nach E-K2-25 (BZ-01, MA-01).
- K2-e.4a fertig am 29.11.2026: Karte der Bewertungsrunde in der Linse Segmente und in der Liste (Vorlagen K2-Segmente und Lieferanten): 12 von 18 Bewertungen, Stand je Lieferant nach den Rechten der Runde, „Wie die Runde entstand“ (von Reziproq vorgeschlagen, bestätigt von Sara Ost; Migration 0158). Als Nächstes der Linse ist „Kessler Präzision: Qualität festlegen“ mit „Mappe öffnen“, danach die eigene vorausgefüllte Bewertung (BZ-01).
- K2-e.3b fertig am 29.11.2026: Seite der Segment-Mappe `/mappe/segment/<Beziehung>` nach Vorlage K2-Segment-Mappe. „Klären“ in der Linse und der Hinweis führen hin. Kessler: „3 festlegen“ mit Begründung, danach entschieden und in der Matrix ohne gelben Rand. Damit sind T2-11 und T2-I18 erfüllt (BZ-01).
- K2-e.3a fertig am 29.11.2026: Streitregel als Spanne in Stufen (E-K2-22, Migration 0157) und Segment-Mappe im Backend: Ansicht mit Mitteln, Spanne, Begründungen, Empfehlung (abgerundeter Mittelwert) und vom Code gerechneter Folge je Option, Entscheiden nur mit Token und Begründung (T2-11 im API-Test). Die Seite folgt mit K2-e.3b (BZ-01, SEG-07).
- K2-e.2 fertig am 29.11.2026: Lauf „Bewertung vorausfüllen“ täglich um 06:00, im Demo-Mandanten bei „Neuer Tag“. Für offene Aufträge ohne Entwurf rechnet der Code die Werte aus der eigenen früheren Bewertung oder dem Mittel der anderen dieser Runde und legt auf Stufe Vorbereiten einen Entwurf in Kurz prüfen an. Mein Agent zeigt die Aufgabe (BZ-01, MA-01).
- K2-e.1 fertig am 29.11.2026: Jan-Lukas Bewertung von Baltic Logistics liegt vorausgefüllt in Kurz prüfen (Vorlage K2-Bewertung): vier Werte 1 bis 5 mit Grund und Quellen, rechts „Warum nicht leer?“ und die eigenen Bewertungen der Runde. Übernehmen speichert mit Herkunft Reziproq und gibt ab, Anpassen braucht einen Grund (Migration 0156). Der Seed hat die Runde 2027 mit 12 von 18 Bewertungen; Kurz prüfen zählt am Mo 23.11. fünf Entwürfe, Drehbuch K1 ist angepasst (BZ-01, DM-01).
- K2-d.7d fertig am 29.11.2026, damit ist K2-d abgeschlossen: Drehbuch K2 läuft als E2E-Test (`apps/web/e2e/dm-01-drehbuch-k2.spec.ts`), Schritte 1 bis 7 zweimal hintereinander. Kim Kaiser bestätigt im zweiten Fenster mit Code und Passkey. Schritt 8 (optional) steht als `test.fixme`. Widersprüche des Drehbuchs zu E-K2-2, E-K2-13 und E-K2-16 stehen in C-20 (`docs/k0-abweichungen.md`).
- K2-d.7c fertig am 29.11.2026:
  - „Im Hintergrund“ nennt nach E-K2-17 auch das zuletzt Erledigte, noch 10 Minuten lang, etwa „Mail Rheintal Elektronik zugeordnet“ (NAV-10).
  - In der Regie öffnet „Link von Kim Kaiser öffnen“ ihre Link-Seite im zweiten Fenster, mit neuem Token und dem echten Weg über Code und Passkey (E-K2-18). Der Link aus der Mail gilt danach nicht mehr.
  - Schritt 5 im Drehbuch K2 nennt jetzt zwei Zusagen (E-K2-13), DM-01.
- K2-d.7b fertig am 29.11.2026: In der Akte steht als Nächstes „Ruf Nils Ott an“ mit Grund, „Gesprächspunkte“ und „Doch eine Mail“ (Vorlage L-Ueberblick). Das Blatt Gesprächspunkte nennt den Grund, drei Punkte als Entwurf von Reziproq mit Quellen und die Person. „Doch eine Mail“ öffnet Schreiben mit ihr als Empfänger. Nach dem Ersatz der Zusage ist die Karte weg; T2-09 ist damit ganz erfüllt (AK-01, ZQ-01).
- K2-d.7a fertig am 29.11.2026: „Ruf <Person> an“ nach E-K2-16. Eine Zusage des Lieferanten ist mehr als 7 Tage überfällig, und zwei Erinnerungen von Reziproq blieben ohne neuen Termin. Dann schlägt Heute der Person, in deren Namen erinnert wurde, ein Gespräch vor. Wartet eine Mail, die die Zusage ersetzt, steht das Gespräch hinter ihr. Nach dem Ersatz steht der Vorschlag in Erledigt mit dem neuen Termin (T2-09 für Heute und Erledigt). Im Seed sind die zwei Erinnerungen an Nils Ott, deshalb zeigt Heute am Mo 23.11. vier Fokus-Themen statt drei (HE-01, DM-01).
- K2-d.6b fertig am 29.11.2026: „Schreiben“ im Kopf der Akte öffnet das Blatt mit einem Entwurf von Reziproq (Zusagen nachhalten oder eigene Nachricht) an einen Ansprechpartner. Freigeben und senden geht im Namen der Person, danach springt die Seite in den Verlauf zur gesendeten Mail (AK-01, Umsetzung).
- K2-d.6a fertig am 29.11.2026: „Schreiben“ aus der Akte, im Backend: Reziproq entwirft eine Mail an einen Ansprechpartner des Lieferanten (Zusagen nachhalten oder eigene Nachricht). Senden geht mit Token im Namen der Person; die Mail steht danach im Verlauf der Akte, ebenso die Antwort aus der Freigabe (Migration 0155; AK-01, Umsetzung). Das Blatt folgt mit K2-d.6b.
- K2-d.5c fertig am 29.11.2026: „Etwas stimmt nicht“ über den Bestätigungslink ist ein Fokus-Thema bei der Person, die freigegeben hat (BL-01 Regel 6). Die Seite der Zusagen aus der Mail zeigt den Stand jedes Links mit Grund; „Geklärt“ beendet das Thema (Migration 0154; BL-01, Umsetzung).
- K2-d.5b fertig am 28.11.2026: Die Seite `/b/<Token>` nach Vorlage K2-Bestaetigen-Mobil, ohne Seitenleiste und ohne Konto. Erst Code, dann Passkey, dann die Zusagen mit „Alle drei bestätigen“ oder „Etwas stimmt nicht“; danach „bereits bestätigt“ mit Datum. Abgedeckt sind T2-08 und T2-BL2, mit Knöpfen von 52 px Höhe (BL-01, Umsetzung). Damit laufen die Schritte 5 und 6 des Drehbuchs K2 mit echtem Link; die Rolle „Kim Kaiser“ in der Regie folgt mit K2-d.7.
- K2-d.5a fertig am 28.11.2026: Bestätigen per Link ohne Konto, im Backend: Einmalcode an die Adresse der Person, dann ein Passkey, den Reziproq selbst prüft (SimpleWebAuthn 14.1.0, MIT, fest gepinnt, E-K2-14). Erst mit dem Passkey zeigt der Link seine Zusagen und nimmt „Alle bestätigen“ oder „Etwas stimmt nicht“ an. Abgedeckt sind T2-BL1 und T2-S02 (Migrationen 0152 und 0153; BL-01, Umsetzung). Die Seite `/b/<Token>` folgt mit K2-d.5b.
- K2-d.4b fertig am 28.11.2026: „Freigeben und senden“ auf der Seite „Zusagen aus Mail“ ist aktiv. Nach der Freigabe zeigt die Seite, was gesendet wurde: die Antwort und je Person des Lieferanten den Link. Rechts rückt der Schritt „bestätigt“ nach (PO-01, Umsetzung). Damit läuft Schritt 4 des Drehbuchs K2.
- K2-d.4a fertig am 28.11.2026: Freigeben und senden für die Zusagen aus einer Mail, im Backend. Mit den Tokens eines Menschen (T2-07) entstehen die Zusagen in der Mitte, ersetzte werden abgelöst (E-K2-2), die Antwort geht im Namen der Person über die Ausgangspost (E-K2-15), und Kim Kaiser und Nils Ott bekommen je ihren Link (E-K2-13). Dazu kommen die Mailvorlagen `mail_reply` und `confirm_link` (Migration 0151; PO-01 und BL-01, Umsetzung). Die Oberfläche folgt mit K2-d.4b.
- K2-d.3c fertig am 28.11.2026: Nach der Prüfung mit dem Regie-Signal stehen die Zusagen aus der Mail in Heute als Nächstes statt auf Platz 4 in Alles. Der Entwurf trägt die früheste Frist, die er berührt, auch die der ersetzten überfälligen Zusage (Variante a, die Empfehlung; umgesetzt auf „bitte weitermachen“ des Gründers, leicht umzustellen). Die Zusammenfassung ohne Modell zeigt nicht mehr den Kopf der Weiterleitung, und eine Zusammenfassung mit Datum gilt nicht mehr als drei Sätze (PO-01, Umsetzung; HE-01, Punktzahl).
- K2-d.3b fertig am 27.11.2026: Seite „Zusagen aus Mail“ nach Vorlage K2-Mail-Zusage unter `/mappe/mail/<Entwurf>`, direkt aus dem Fokus-Thema in Heute. Sie zeigt die Mail nur für dich, die Zusagen für die Mitte und die Antwort im Ton der Organisation; Kürzer, Förmlicher, Auf Englisch, Anpassen und Verwerfen mit Grund gehen schon. Freigeben und senden folgt mit K2-d.4 (PO-01, Umsetzung).
- K2-d.3a fertig am 27.11.2026: Erkennen der Zusagen aus einer abgelegten Mail des Teams mit Person, Frist, Textstelle und Ersatz offener Zusagen, dazu ein Antwortentwurf. Der Entwurf „Zusagen aus Mail“ wird mit einer Zusage der eigenen Seite ein Fokus-Thema, sonst steht er in Kurz prüfen (T2-06; Migration 0150; PO-01, Umsetzung). Die Seite zum Entwurf baut K2-d.3b.
- K2-d.2 fertig am 27.11.2026: Zuordnen nach Konfidenz. Reziproq legt eine Mail ab Konfidenz 0,9 selbst ab (bekannte Ansprechpartnerin 0,98, nur ihre Domain 0,92), darunter entsteht ein Zuordnungs-Entwurf (T2-PO1). Eine Mail zu mehreren Lieferanten ergibt je Lieferant einen Entwurf (T2-PO2). An der Mail stehen, wer zugeordnet hat, und die Konfidenz (Migration 0149; PO-01, Umsetzung).
- K2-d.1 fertig am 27.11.2026: Daten für Postfach und Bestätigen per Link (Migration 0148). Abgelegte Mails kennen, wer zugeordnet hat, die Konfidenz, Erkanntes und den Antwortentwurf. Neu sind die Tabellen `confirm_link` (nur Hashes von Token und Einmalcode) und `confirm_credential` (Passkey je Link), beide nur für die Käuferseite. Seed Hollmann: Reziproq hat die zwölf Mails selbst zugeordnet (PO-01, BL-01, Umsetzung).
- K2-d: Umfang am 27.11.2026 (Go des Gründers): Postfach „Mail rein, Zusage raus“ und Bestätigen per Link in sieben Schritten: Daten und Seed, Zuordnen, Erkennen mit Entwurf „Zusagen aus Mail“, Freigabe mit Token, Bestätigen per Link mit Einmalcode und Passkey, „Schreiben“ in der Akte, Abschluss mit Heute, Inventar und E2E (E-K2-13 bis E-K2-15).
- K2-c.7b fertig am 27.11.2026: Inventar Kapitel 2. Jede Zeile T2-I01 bis T2-I30 hat einen Test mit ihrer ID oder folgt mit ihrem Paket; ein Prüftest hält das fest. Neu sind die Tests für den Schritt im Jahreszyklus (T2-I04) und dafür, dass Claims und Risiken nicht erscheinen (T2-I08). Sechs Zeilen folgen mit K2-e und K2-f. Die Akte bleibt nach einer Weiterleitung am Verlauf, auch wenn darüber noch Abschnitte laden. Damit ist K2-c fertig; offen bleiben die Punkte aus C-19 (AK-01, Umsetzung).
- K2-c.7a fertig am 27.11.2026: Weiterleitungen nach E-K2-12. Die Seite Aktivitäten leitet mit 301 in den Verlauf der Akte (`?sicht=privat#verlauf`), Mail-Links springen auf die Mail. Überblick (Zielkarte bis K4-c) und Spielregeln (Freigabe bis K2-f) bleiben, weil der Akte dafür noch Funktionen fehlen (C-19); die Akte führt zu ihnen und zur Liste der Zusagen. Jede alte Seite unter `/lieferanten/<id>` hat jetzt eine Regel mit Paket (AK-01, Umsetzung).
- K2-c.6a fertig am 27.11.2026: „Briefing JBP“ startet nur noch, wenn sich am Briefing wirklich etwas geändert hat. Die Prüfsumme des Briefings (KI-07) zählt Wertpotenziale und Datenlücken mit ihrem Inhalt statt ihrer ID und Marktsignale gar nicht; ein „Wert finden“ ohne neuen Inhalt lässt das Briefing aktuell. Seed Hollmann: Das Briefing zum JBP Rheintal trägt die Prüfsumme zum Stand des Seeds (KI-07, AK-01).
- K2-c.6 fertig am 27.11.2026: Aktionen am Objekt (KN-41) im Kopf der Akte: „Wert finden“ startet den Wertfinder mit den Rechten der Person und sagt danach, was er fand; „Briefing JBP“ startet das Termin-Briefing, wenn es fehlt oder veraltet ist, und öffnet den Termin. „Schreiben“ kommt mit K2-d (AK-01, Umsetzung).
- K2-c.5 fertig am 27.11.2026: Blätter über der Akte mit eigener Adresse, die Sicht dahinter bleibt: Profil nach Vorlage K2-Profil (Das Wichtigste mit Wachstum und Rang nach Spend, Stammdaten, Spend je Jahr, Kontakte, Team beider Seiten), Spielregeln (Rechte, Pflichten, Formate, geteilt am) und Kennzahl-Verlauf aus der Scorecard (E-K4-4). Seed Rheintal: Spielregeln „Strategisch“ geteilt (AK-01, Umsetzung).
- K2-c.4 fertig am 27.11.2026: Sicht Von <Gegenüber> nach Vorlage K2-Akte-Geteilt mit `GET /api/beziehungen/<id>/geteilt`: was das Gegenüber aktiv geteilt hat (Kennzahlwerte, Themen fürs JBP, Kommentare, Unterschriften, Lageberichte), Das Wichtigste aus Zahlen, rechts was es sieht und nie sieht, seine Pflichten aus den geteilten Spielregeln und wer von ihm in Reziproq ist (AK-01, Umsetzung).
- K2-c.3 fertig am 27.11.2026: Sicht Nur für dich nach Vorlage K2-Akte-Privat aus den bestehenden Endpunkten: Das Wichtigste als private Fläche (Abstand zur Grenze, Kontakte ohne Gesprächspaar), offene Aufgaben, Verlauf mit Frag-Zeile, Filter, Neue Notiz, Angeheftetem und „Alles anzeigen“ nach Monaten, Beziehungsnetz aus den Kontaktpunkten; rechts Segment und Bewertung, Lieferantenplan, Warengruppen, Wert. Seed Rheintal: vier Gesprächspaare, zwei Notizen (AK-01, Umsetzung).
- K2-c.2 fertig am 27.11.2026: Akte unter `/beziehungen/<id>`, Kopf mit Aktionen und Sichten-Umschalter (T2-04) und die Sicht Gemeinsam nach Vorlage L-Ueberblick: Als Nächstes, Das Wichtigste mit Spiegel, Zusagen und Scorecard als geteilte Gruppen, Nächste Wochen, Plan und Spielregeln, Feedback, Team beider Seiten. Die Zeilen der Lieferantenliste öffnen die Akte; Nur für dich und Von <Gegenüber> führen bis K2-c.3/K2-c.4 zu den bisherigen Seiten (AK-01, Umsetzung).
- K2-c.1 fertig am 27.11.2026: API der Akte, Sicht Gemeinsam (`GET /api/beziehungen/<id>/gemeinsam`) mit Zusagequoten, offenen Zusagen, Scorecard, Nächsten Wochen, Plan, Spielregeln, Feedback und Team beider Seiten; Seed Rheintal mit Scorecard am Plan 2026 (AK-01, Umsetzung). Die Seite baut K2-c.2.
- K2-c: Umfang am 27.11.2026 (Go des Gründers): Akte mit Kopf, drei Sichten, Blättern und Aktionen am Objekt in sieben Schritten. Alte Seiten leiten schrittweise weiter (E-K2-12).
- K2-b.6 fertig am 27.11.2026, damit ist K2-b fertig: Die Aufgabe „Zusagen nachhalten“ läuft. Sie erinnert Lieferanten an fällige Zusagen, als Nachricht von Reziproq im Auftrag des Kunden, und der Lauf steht in Erledigt der verantwortlichen Person (ZQ-01 T2-ZQ3, Migration 0147). Sie läuft täglich um 06:00 ohne Demo-Mandanten; in der Demo startet sie die Regie bei „Neuer Tag“. Dazu startet eine abgelaufene Demo-Sitzung als dieselbe Person neu (DM-01, Wunsch des Gründers).
  - Erledigt: BZ-01 T2-01 bis T2-03, ZQ-01 T2-ZQ3.
  - Offen mit späteren Paketen: BZ-01 T2-10, T2-11 und T2-S04 (K2-e), Vorbereiten, Vorschlagen und „als gehalten buchen“ in „Zusagen nachhalten“.
- K2-b.5 fertig am 27.11.2026: Seite Lieferanten, Linse Segmente nach Vorlage K2-Segmente. Kopf mit Portfolio, Bewerteten und Runde, Als Nächstes, Das Wichtigste mit Klären und Fehlt, Matrix über das ganze Portfolio (neuer Baustein Segment-Matrix), Ohne Bewertung, Spend nach Segment; rechts Bewertungsrunden, „Nur für euch“ und die bisherigen Seiten des Portfolios. `/portfolio` leitet auf `/beziehungen?linse=segmente` (T2-03; BZ-01, Umsetzung und Abweichungen). Die Unterseiten unter `/portfolio/…` ersetzt K2-e.
- K2-b.4 fertig am 27.11.2026: Seite Lieferanten, Linse Liste nach Vorlage Lieferanten. Kopf, Als Nächstes, Das Wichtigste, Filter-Chips mit „Mehr Filter“, Sortierung, Zeilen mit Mini-Spiegel; die alte Liste mit Detailleiste ist ersetzt (BZ-01, Umsetzung und Abweichungen). Die Linse Segmente baut K2-b.5.
- E-K2-11 umgesetzt am 27.11.2026: Die Läufe Hinweise, Triage, Briefings und Wertfinder gehen nach Zeitplan nur über echte Kunden (Migration 0146). Für Demo-Mandanten startet sie nur die Regie (B-39).
- K2-b.3 fertig am 27.11.2026: API der Seite Lieferanten. `GET /api/beziehungen` liefert die Liste nach Aufmerksamkeit mit Chips, Mini-Spiegel und Das Wichtigste, `GET /api/beziehungen/segmente` die Matrix über das Portfolio; dazu „Als Nächstes“ mit `bereich=beziehungen` (BZ-01 T2-01 bis T2-03 im API-Test). Der Seed von Hollmann ist regelfest: Ein Lauf der Regeln legt keinen offenen Hinweis an (B-39). Die Seite selbst baut K2-b.4.
- K2-b.2 fertig am 27.11.2026: Portfolio im Demo-Mandanten Hollmann. Es umfasst 46 Lieferanten, davon 16 aktive Beziehungen (E-K2-10). Das Modell ist 2 × 2, und die Segmente stehen bei 8, 9, 9 und 12. Kessler ist strittig; Fokus und Zusagequoten folgen der Vorlage (BZ-01, Umsetzung).
- K2-b.1 fertig am 27.11.2026: Segmentmodell 2 × 2 oder 3 × 3 je Kunde (E-K0-33). Die Achsen tragen eigene Namen. Bei 2 × 2 gibt es eine Grenze und vier Typen; das Raster ist in den Einstellungen änderbar (SEG-01, Umsetzung).
- K2-b: Umfang am 27.11.2026 (Go des Gründers): Lieferanten mit den Linsen Liste und Segmente, Sortierung nach Aufmerksamkeit, Mini-Spiegel der Zusagequoten (BZ-01 T2-01 bis T2-03). Vorher kommt das Segmentmodell 2 × 2, das die Linse Segmente für Hollmann braucht (E-K0-33). Die Karten der Bewertungsrunde bringt K2-e.
- K2-a.6 fertig am 27.11.2026: Wörter und Weiterleitungen. „Maßnahme“ kommt in der Oberfläche nicht mehr vor (B-36). Die Weiterleitung der alten Maßnahmen-Seiten in die Akte schaltet K2-c ein; bis dahin bleiben sie unter ihren Adressen (`docs/weiterleitungen.md`). Damit ist K2-a fertig.
  - Erledigt: ZQ-01 T2-ZQ1, T2-ZQ2, T2-05; AK-01 T2-S01, T2-S03.
  - Offen mit späteren Paketen: T2-09 (Akte K2-c, Ersatz aus der Mail K2-d) und T2-ZQ3 (Aufgabe „Zusagen nachhalten“, K2-b).
  - Offene Befunde: B-35 („Brauchen dich“ nennt die Art als Wort) und der Rest von B-33.
- K2-a.5 fertig am 27.11.2026: Zusagen 2026 im Demo-Mandanten Hollmann. Hollmann hält 9 von 10 (90 %), Rheintal 7 von 9 (78 %), dazu sechs offene wie in L-Ueberblick. T2-05 ist mit den Zahlen von Rheintal belegt (78 → 70 %).
- K2-a.4 fertig am 26.11.2026: Sicherheit der Akte. T2-S01: Keine Abfrage der Käuferseite liefert eine Zeile im Raum `supplier_private`; geprüft über den abgeleiteten Raum, denn eine Spalte `space` hat nur `task`. T2-S03: Notizen „Nur ich“ sieht nur die Autorin, auch nicht über Frag Reziproq. Ohne Tabelle `shared_item` (E-K2-9).
- Feste Vorschau seit 26.11.2026 (Go des Gründers): `pnpm vorschau` zeigt unter localhost:5173 den letzten grünen Commit. Sie läuft aus einem eigenen Worktree neben dem Repo mit eigener Datenbank `reziproq_vorschau`, frisch aus dem Seed, und nicht im Watch-Modus. Demo-Sitzungen überstehen einen Neustart (`DEMO_SESSION_SECRET`). Grund: Der Gründer sah die Testdaten nicht immer, weil seine App aus der Arbeitskopie lief und bei jeder Änderung neu startete.
- Namen geändert am 26.11.2026 auf Wunsch des Gründers (E-K2-8): Die Hauptpunkte heißen Lieferanten statt Beziehungen und Ergebnisse statt Wert, ebenso Seitentitel, Zurück-Links und „Meine Lieferanten“. Die Adressen `/beziehungen` und `/wert` bleiben. Die Tab-Leiste gibt jedem Ziel nun mindestens 44 px statt 60 px Breite, damit die längeren Namen bei 390 px nicht aneinanderstoßen.
- K2-a.3 fertig am 26.11.2026: Maßnahmen umgezogen (Migrationen `0143`, `0144`, T2-ZQ1).
  - Geteilte Maßnahmen sind Zusagen, interne sind Aufgaben, mit denselben IDs. Die Tabelle `action` entfällt.
  - Die alten Seiten heißen „Zusagen und Aufgaben“: Status je Art, „Gehalten“ mit Beleg, im Formular die Art statt der Sichtbarkeit.
  - Offen: weitere Texte mit „Maßnahme“ (B-36) und der Grund „fällig“ in der Lieferantenliste (B-35).
- K2-a.2 fertig am 26.11.2026: Regeln der Zusagen.
  - „Gehalten“ nur mit Beleg (T2-ZQ2), in der Datenbank und in der API. Der Gemeinsame Plan fragt in der Zeile nach dem Beleg, und die Termin-Ergebnisse buchen den Termin als Beleg.
  - Ersatz nach E-K2-2 und die Quote je Seite.
  - Der Knopf „Erledigt“ an der Teams-Karte entfällt (C-18).
- K2-a.1 fertig am 26.11.2026: Datenmodell der Zusagen und Aufgaben (Migration `0141`). Zusagen hängen an der Beziehung, und beide Seiten ändern ihren Status. Aufgaben sieht nur die eigene Organisation. Noch ohne Migration der Maßnahmen.
- K2-a: Umfang am 26.11.2026 mit dem Gründer geklärt. K2-a stellt ganz um: Die Tabelle der Maßnahmen entfällt, und die alten Maßnahmen-Seiten zeigen bis K2-c Zusagen und Aufgaben. Die Status speichert die Datenbank englisch.
- K1-g.5 fertig am 26.11.2026: Drehbuch K1 als E2E-Test gegen die echte API. Die Schritte 1 bis 4 und 8 bis 10 laufen zweimal hintereinander gleich; 5 bis 7 folgen mit K4. Damit ist K1-g fertig. Dabei behoben: Der Briefing-Entwurf im Seed ließ sich nicht übernehmen, und die Begründung auf Stufe Vorbereiten war falsch (B-34).
- K1-g.4 fertig am 26.11.2026: Demo-Regie unter `/demo`, in einer Demo-Sitzung mit ⌥D. Sie enthält Szenario, Signal „Mail von Kim Kaiser“, Zeit, Rolle, Gegenüber, Antworten der KI und Zurücksetzen. Was erst spätere Pakete bauen, steht als „folgt mit …“ da, nicht als Knopf.
- K1-g.3 fertig am 26.11.2026: Stand für Drehbuch K1 im Seed von Hollmann. Jan-Luka hat um Mo 23.11., 07:30 drei Fokus-Themen, vier Entwürfe in Kurz prüfen und 14 Vorgänge in Erledigt (Abweichungen von den Vorlagen in DM-01). Dabei behoben: Ergebnis-Entwürfe hießen in Kurz prüfen „action“ oder „decision“ statt ihres Titels.
- K1-g.2 fertig am 26.11.2026: Mail in Erledigt mit Zurücknehmen (HE-01 Dienst 3), die offene Lücke aus K1-f. Auf Stufe Erledigen legt das Postfach die Mail über den Eingang ab; Zurücknehmen legt sie wieder unter „Zuordnen“.
- K1-g.1 fertig am 26.11.2026: Regie-API (`/api/demo/regie`) mit Zeit und fälligen Läufen (T1-DM5), Zurücksetzen auf den Stand „start“ aus dem Seed, Protokoll `demo_event`, 404 außerhalb des Demo-Mandanten.
- K1-b.6 fertig am 26.11.2026: Frag Reziproq folgt dem Demo-Modus. Aufzeichnen und Abspielen gelten auch für gestreamte Antworten, abgespielt ohne Tokens und Kosten. Damit ist K1-b fertig. Offen für K1-g: „Neuer Tag“ und „Auf Datum springen“ stoßen die Jobs für den Demo-Mandanten an.
- Reihenfolge am 24.11. auf Wunsch des Gründers geändert: K1-b (Demo-Technik) kommt nach K1-f, direkt vor K1-g; zuerst die sichtbaren Pakete K1-c bis K1-f.
- Aufgeräumt am 24.11.: `pnpm check` von rund 9 auf gut 4 Minuten (`docs/altlasten-tests.md`).
- Geändert nach K0 (Abschnitt f des Berichts): K0-b neu; Uhr je Mandant von K1-b nach K1-a; K2-h verkleinert und nach K1-d gezogen; Weiterleitungen gesammelt in K1-d.

## Parallel: Pilotpfad (E-K0-14)

Läuft neben den Paketen, sobald Zugänge oder Budget des Gründers da sind:

| Schritt | Inhalt | Voraussetzung |
|---|---|---|
| D | Durchstich: echte Schnittstellen von Zitadel und Microsoft 365 ohne AWS | Testmandant Microsoft 365 und Zitadel-Zugang des Gründers |
| C1 | Testumgebung AWS EU über OpenTofu (`infra/`) | K2-g |
| C2 | Zitadel produktiv mit Firmenanmeldung | C1, D |
| C3, C5 | Bedrock EU, Maildienst EU | C1 |
| C4 | Microsoft Graph und Kalender echt | C1, D |
| C6 | Pilot mit echten Konten | C1 bis C5 |

Der frühere Plan ruht (E-K0-15): Die Schritte 32 und 33 gehen in ST-01 auf, 35 (KI-19) entfällt, 36 und 37 gehen in DL-01 und SZ-01 auf, 38 in WB-01, 39 in LA-01, 34 (KI-18) wird Teil von K3-d; 31b wird nicht gebaut. Seine Fassung steht in Git (Commit `77cc620`).

## Prompt je Paket

> Lies `CLAUDE.md`, `docs/umsetzungsplan.md`, `docs/entscheidungen.md`, `docs/glossar.md`, `docs/rechte.md`, `docs/design/designsprache.md` und die Specs des Pakets aus der Tabelle. Setze Paket <Paket> um: erst Datenmodell und Migration, dann Dienste mit Tests, dann Seiten nach den Bildvorlagen in `docs/design/referenz/`. Prüfe den vorhandenen Code, bevor du änderst, und nenne Abweichungen, statt sie still zu überbrücken. Regeln G-1 bis G-10 aus `docs/entscheidungen.md` gelten immer. Jedes Kriterium unter „Fertig, wenn“ der Specs bekommt einen Test. Arbeite lokal: kein `git push`, kein `gh`, keine Zugangsdaten im Repo. Am Ende ein lokaler Commit, Screenshots bei 390 und 1440 px und eine Liste offener Fragen.

## Tabellen und wo sie definiert sind

| Tabelle oder Sicht | Spec |
|---|---|
| Spalten `space`, `confirm_state`, `origin` an allen geteilten Objekten; `confirm_link` | ZA-01, BL-01 |
| `focus_item` (mit `sentence_facts`), `ai_draft` (Felder `review_seconds`, `review_order`), `agent_run` (`undo_payload`, `undone_at`, `undone_by`) | HE-01, KI-03, KI-04 |
| `worker_setting`, Registry `agent` (`allowed_levels`, `default_level`, `review_seconds`, Werkzeuge mit `binding`) | MA-01, KI-04 |
| `org.is_demo`, `org.ai_mode`, `org.demo_now`, `model_call_recording`, `demo_event` | DM-01, KI-01 |
| `user_setting.start_page`, Sichten `next_action`, `timeline_item` | NAV-10 |
| `commitment` (erweitert), `task`, Sicht `commitment_rate`, `rating`, `feedback_wave`, `shared_item` (erweitert) | ZQ-01, AK-01, BZ-01 |
| `mandate`, `mandate_version` (neu in Kapitel 6) | MD-01, MV-01 |
| `mail_message` | PO-01 |
| `meeting` (Felder), `meeting_goal`, `agenda_item`, `contribution`, `deck`, `slide`, `capture_item`, `transcript` | TE-01, BE-01, DK-01, PR-01 |
| `initiative`, `value_rule`, `value_booking`, Sicht `value_account`, `value_potential`, `friction_event`, `friction_rate`, `relationship_yield`, `value_report` | WK-01, WB-01 |
| `plan_version` | GP-01 |
| `deal`, `deal_offer`, `deal_message`, `mandate_check`, `deal_valuation` | DL-01 |
| `cost_range`, `supplier_friction` | LA-01 |
| `relationship_member`, `supplier_approval_rule`, `invitation`, `customer_rating` | LP-01 |
| `supplier_template` | LA-01 |
| `autonomy_offer`; Feld `ai_draft.author_kind` | AU-01 |
| `sim_run`; Felder `demo_event.script`, `step`, `actor` | SI-01 |
| `strategy_version`, `strategy_part`, `strategy_item`, `strategy_signoff`, `team_question` | ST-01 |
| `mandate_proposal` | MV-01 |
| `market_source`, `market_signal` | MS-01 |
| `channel_link`, `channel_action`, `channel_policy`, `channel_user_setting`; Registry-Feld `binding_scope` | KA-01 |
| `hypothesis`, `assumption`, `assumption_check`, `certainty_change`, `goal_watch`, Sicht `strategy_pipeline` | WT-01 |
| `should_cost_model`, `should_cost_line`, Sicht `should_cost_gap` | WZ-01 |
| `scenario_run`, `share_decision`; Feld `mandate_proposal.from_share_decision` | SZ-01, MV-01 |
| `sourcing_event`, `sourcing_invite`, `sourcing_offer`, `sourcing_evaluation`, `negotiation_frame`, `negotiation_round`, `supplier_negotiation_setting`, `sourcing_award` | VG-01 |
| `review_pack` | RV-01 |
