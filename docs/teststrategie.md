# Teststrategie

Stand 04.12.2026 (E-K0-41). Ziel: Fortschritt in der Software statt Warten auf Tests. Getestet wird,
was das Produkt verspricht und was ohne Test unbemerkt bricht, je einmal und auf der passenden Ebene.
Verankert in `scripts/pruefen.mjs` (Stufen) und in CLAUDE.md (Regeln).

## Was getestet wird

| Ebene | Wofür | Regel |
|---|---|---|
| **E2E** (Playwright, echte API, Demo Hollmann) | jede neue oder umgebaute Seite | **genau ein Test je Seite**: Inhalt nach dem Kriterium aus „Fertig, wenn“, eine Handlung, 390 und 1440 px ohne seitliches Scrollen |
| **API-Test** (Vitest gegen die echte API) | **Datengrenzen** und bindende Handlungen | immer: wer was nie sieht (403, keine Zeile), Token bei Bindendem, Grenze je Kunde; sonst nur, wenn eine Regel nicht über eine Seite erreichbar ist |
| **Unit-Test** | Rechnungen und Regeln ohne Oberfläche | nur für echte Logik (Wert-Engine, Fristen, Auswahlregeln), nicht für Durchreichen |
| **Drehbücher** (E2E K1 bis K4, später K5 bis K8) | der Weg des Gründers durch die Demo | laufen im vollen Lauf am Paketende |

Nicht mehr:

- keine jsdom-Tests für neue Seiten (der E2E prüft sie);
- keine zweite Prüfung derselben Sache auf einer anderen Ebene;
- alte Tests einer ersetzten Seite werden gelöscht, nicht umgeschrieben, wenn der neue E2E dasselbe
  prüft; angepasst wird nur, was sonst ungeprüft bliebe;
- keine Tests „zur Sicherheit“ für Typen, Durchreichen oder Texte.

## Wann was läuft

| Stufe | Befehl | Wann | Dauer | Was |
|---|---|---|---|---|
| während der Arbeit | einzelne Testdatei, `pnpm check:schnell` | nach Bedarf | Sekunden bis 2 Min. | die Testdatei, an der gebaut wird; Typen, Lint, Tests zu geänderten Dateien |
| **Commit-Tor** | `pnpm check:commit` | vor jedem Commit | 1 bis 2 Min. (mit Migration 3 bis 4) | Typen, Format und Lint der geänderten Dateien, die geänderten Testdateien, die geänderten E2E-Specs und die Rauchprobe (Anmeldung, Heute); bei Schema oder Migrationen dazu Migrationen, Rollen und die Zeilenrechte aller Tabellen |
| **voll** | `pnpm check` | einmal am Ende jedes Pakets und vor dem Bericht, im Hintergrund | etwa 15 Min. | alle Unit-, Datenbank-, RLS- und Cross-Tenant-Tests, alle E2E von App und Website, Zeitmessung |

- Was im vollen Lauf rot wird, behebt der nächste Commit; das Paket ist erst fertig, wenn der volle
  Lauf grün ist.
- Es läuft nie mehr als ein großer Lauf zugleich; unter Last scheitern Tests an Zeitgrenzen, nicht
  am Code. Scheitert ein Test nur unter Last und einzeln wiederholt grün, steht das in der
  Commit-Nachricht.
- Push des Arbeitsbranchs nach jedem Commit (Sicherung, E-K0-36), danach die Vorschau neu.

## Wo man es sieht

- Prüfungen: http://localhost:5190, was gerade läuft, die letzten Läufe, rote Tests.
- Umsetzung: http://localhost:5190/umsetzung, welche Pakete fertig sind, woran gebaut wird, was die
  Vorschau zeigt und was heute dazukam (aus Plan und Git, ohne Pflege von Hand).
