# PNL-06 Freigabe durch Controlling

> **Status 24.11.2026 (Umbau KI-nativ): Oberfläche abgelöst, Regeln und Daten gelten weiter.** Maßgeblich: WK-01. Die Rechengrundlage (Hebel, GuV-Zeile, Wirkungsart, eingefrorene Baseline, Reifegrad, Monatswerte) gilt weiter und wird die Wert-Engine; Seiten nach WK-01 (Wert, Wertkonto, Mappe „Wirkung freigeben“). Beträge in Cent (E-K0-10), Wertart „strategisch“ ohne Euro (E-K0-11), Bestätigung durch das Controlling per Link oder mit Konto (E-K0-12). Bei Widerspruch gelten `docs/entscheidungen.md` und die genannten Specs; Begriffe nach NAV-10 (Heute, Beziehungen, Wert, Mein Agent, Verlauf, Zusage).

Release 0.3 · baut auf PNL-05, PLT-05

## Ziel

Als Controlling prüfe ich Rechenweg, Baseline und Ist-Werte einer Wirkung und gebe sie frei. Erst dann zählt sie als realisiert, und die Zahlen sind gesperrt.

## Wer darf was

| Rolle | Darf |
|---|---|
| Nutzer mit Zusatzrolle Controlling | Freigeben oder mit Begründung zurückweisen. |
| SRO | Freigabe anfordern. |
| Alle anderen | Status sehen. |

## Daten

| Tabelle | Felder | Art |
|---|---|---|
| `initiative_validation` | `initiative_id`, `period_from`, `period_to`, `status` (`requested`, `approved`, `rejected`), `requested_by`, `decided_by`, `decided_at`, `comment` | `buyer_private` |

- Eine Freigabe sperrt die Monatswerte des Zeitraums und erlaubt R5 (PNL-03).
- Die geteilte Sicht des Lieferanten zeigt nur „realisiert und bestätigt“ ohne Details der Prüfung.

## Ablauf

1. Auf der Wirkungs-Seite klickt der SRO auf **Freigabe anfordern** und wählt einen Zeitraum. Controlling bekommt eine Mail und eine Aufgabe auf Start.
2. **Wirkung › Freigaben** (`/wirkung/freigaben`): Liste offener Anfragen für Controlling.
3. **Prüfseite** (`/wirkung/freigaben/<id>`):
   - Rechenregel mit Version
   - Baseline
   - Monatswerte mit Eingaben
   - berechnete Beträge
   - Nachweise der Stufen
   - Knöpfe **Freigeben** und **Zurückweisen**, Zurückweisen mit Pflichtbegründung
4. Nach der Freigabe ist die Initiative R5, und der Zeitraum ist gesperrt.

## Umsetzung

- Neues Recht `wirkung.freigeben` mit Kennzeichen `controlling`: `can()` verlangt dafür die
  Zusatzrolle Controlling, unabhängig von der Rolle in der Organisation (siehe `docs/rechte.md`).
- Anfordern geht ab R4 und nur mit Ist-Werten im Zeitraum. Controlling bekommt die Mail
  `approval` und eine Aufgabe auf Start (Art `validation`, sieben Tage).
- Die Freigabe legt die Stufe R5 mit dem teilbaren Nachweis „Realisiert und durch Controlling
  bestätigt“ an und rechnet neu; die Monate des Zeitraums sind danach gesperrt (API 409).
- Zurückweisen schickt dem anfordernden SRO die Mail `escalation` mit dem Titel
  „Wirkung zurückgewiesen: …“; eine eigene Vorlage folgt bei Bedarf.
- **Seit K4-c (WK-01, E-K4-14, E-K4-15, E-K4-18):** Die Freigabe setzt R5 nur mit der Angabe
  „Initiative ist realisiert“. Liste und Prüfseite sind durch die Mappe „Wirkung freigeben“
  ersetzt: `/wirkung/freigaben` leitet auf Ergebnisse (`/wert`), `/wirkung/freigaben/<id>` auf
  `/mappe/wert/<id>`; die Mappe öffnet auch über die Anfrage und zeigt den vollständigen Rechenweg.
  Aufgabe, Mails „Freigabe angefragt“ und „Wirkung zurückgewiesen“ führen in die Mappe. Die API
  unter `/api/wirkung/freigaben` bleibt für Anfragen von der Seite einer Initiative (bis K4-e).

## Fertig, wenn

Je Kriterium ein Test.

- [x] Ohne Freigabe gibt es kein R5.
- [x] Nur Nutzer mit Zusatzrolle Controlling geben frei, alle anderen bekommen 403.
- [x] Die Freigabe sperrt die Monatswerte des Zeitraums.
- [x] Zurückweisen verlangt eine Begründung und benachrichtigt den SRO.
- [x] Die Prüfseite zeigt den vollständigen Rechenweg.

## Nicht Teil dieser Funktion

- Excel-Export (PNL-11)
