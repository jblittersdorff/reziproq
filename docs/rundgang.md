# Rundgang: Was ist gebaut und wo sehe ich es

Stand 04.12.2026, nach K5-b.2 (Kapitel 1 bis 4 des Umbaus KI-nativ und erste Pakete von Kapitel 5, [umsetzungsplan.md](umsetzungsplan.md)).
Diese Datei wird am Ende jedes Pakets fortgeschrieben.

## Vorbereitung

| Was | Wo |
|---|---|
| **Vorschau** (letzter grüner Commit, eigene Datenbank aus Seed und Hollmann) | http://localhost:5173, starten mit `pnpm vorschau` |
| **Anmelden ohne Passwort** (Demo-Sitzung, nur lokal) | `http://localhost:5173/demo/als/<person>`, z. B. `hollmann-jan-luka` |
| **Demo-Regie** (Uhr, Signale, Rolle, Links, Zurücksetzen, Stand laden) | in jeder Demo-Sitzung **⌥D** oder `/demo` |
| **Prüfstand** (welche Tests laufen, letzte Läufe, rote Tests) | http://localhost:5190, startet mit jeder Prüfung; von Hand `pnpm pruefstand` |
| **Mails** (Einmalcodes, Links, Benachrichtigungen) | Mailpit http://localhost:8025 |
| **Echte Anmeldung** über Zitadel | Konten **OEM 1** (Käufer, Admin) und **Lieferant 1** mit `pnpm db:seed` und `pnpm demo:setup` |

KI läuft in der Demo mit aufgezeichneten Antworten („Abspielen“, keine Kosten). In der Regie unter
„Antworten der KI“ lässt sich auf Live umstellen.

### Personen der Demo (Hollmann Antriebe, Mo 23.11.2026, 07:30)

| Adresse | Wer | Wozu |
|---|---|---|
| `hollmann-jan-luka` | Jan-Luka von Blittersdorff, Einkäufer Leiterplatten, SRO Rheintal | Hauptperson der Drehbücher |
| `hollmann-sara-ost` | Sara Ost, Admin, Lead Leiterplatten | Wertbericht senden, Einstellungen |
| `hollmann-mara-weiss` | Mara Weiß, Sponsorin Rheintal und Silesia | Gemeinsamen Plan intern freigeben |
| `hollmann-nina-graf` | Nina Graf, Controlling | Wirkung bestätigen |
| `hollmann-ida-roth` | Ida Roth, Mitglied im Team | sieht, darf nicht entscheiden |
| `rheintal-kim-kaiser`, `rheintal-tom-weber`, `rheintal-lea-brandt`, `rheintal-mia-kuhn` | Rheintal Elektronik (Lieferant) | Zusagen bestätigen, Beiträge, Protokoll |

## So testest du am besten: die Drehbücher

Jeweils als Jan-Luka, vorher in der Regie **Zurücksetzen**. Alle vier laufen als E2E-Test zweimal
hintereinander gleich (`apps/web/e2e/dm-01-drehbuch-k1.spec.ts` bis `…-k4.spec.ts`).

### K1 „Morgen mit Reziproq“

| Schritt | Wo | Was du siehst |
|---|---|---|
| 1 | **Heute** (`/heute`) | Fokus-Themen nach Punktzahl, sortiert von der Triage um 06:00; „Als Nächstes“ oben |
| 2 | Heute › **Alles** | alle offenen Themen mit Grund |
| 3 | Heute › **Kurz prüfen** | Entwürfe von Reziproq zum Übernehmen, Anpassen, Verwerfen |
| 4 | Heute › **Erledigt** | was Reziproq selbst erledigt hat, mit **Zurücknehmen** |
| 5–6 | Fokus-Thema „Wertpotenzial fürs JBP“ | Mappe mit Empfehlung, Spiegel für beide Seiten, „Als Thema übernehmen“; **Warum** mit Rechenweg (4,2 Mio. € × 1,5 % = 63 T€) |
| 7 | Regie › Signal **Eilabruf Rheintal** | Reibung gebucht, „Prognose gegen Preis“ neu gerechnet (24 Eilabrufe) |
| 8 | Regie › Signal **Mail von Kim Kaiser** | Mail zugeordnet, Zusagen erkannt |

### K2 „Mail rein, Zusage raus“

| Schritt | Wo | Was du siehst |
|---|---|---|
| 1–3 | Heute › Zusagen aus Mail (`/mappe/mail/…`) | Mail nur für dich, Zusagen für die Mitte, Antwort im Ton der Organisation; **Freigeben und senden** |
| 4–5 | Regie › Gegenüber › **Link von Kim Kaiser öffnen** | zweites Fenster ohne Konto: Code (Mailpit), Passkey, Zusagen bestätigen oder „Etwas stimmt nicht“ |
| 6–7 | Lieferanten › **Rheintal** (Akte) | „Ruf Nils Ott an“ mit Gesprächspunkten; Zusagequote im Spiegel |
| Zusatz | Lieferanten › Linse Segmente, Kurz prüfen | Bewertung vorausgefüllt, Segment-Mappe „Kessler entscheiden“, Mandat Rheintal |

### K3 „JBP-Woche“ (Termin mit Rheintal am Fr 04.12.)

| Schritt | Wo | Was du siehst |
|---|---|---|
| 1–2 | Heute › „Agenda an Rheintal senden“ › Termin | Briefing, Ziele, Agenda; **Agenda freigeben** mit Token |
| 3–4 | Regie › Link von Tom Weber; Sprungmarke „Beiträge“ | Beitrag per Link, Erinnerungen in Erledigt, Spiegel der Beiträge |
| 5–7 | Sprungmarken „Frist erreicht“, „Deck teilen“ | Deck aus den Beiträgen, Prüfung vor dem Teilen, Präsentation |
| 8–9 | Regie › **Termin beenden (Transkript)** | Protokoll mit Entscheidungen und Zusagen, teilen |
| 10 | Regie › Link von Tom Weber | Rheintal bestätigt das Protokoll; Reziproq entwirft die nächste Version des Gemeinsamen Plans |

### K4 „Monat vorspulen“

| Schritt | Wo | Was du siehst |
|---|---|---|
| 1 | **Ergebnisse** (`/wert`) | 412 T€ EBIT gesichert, 69 % von 600; Wertarten nie addiert; Wertkonto je Lieferant |
| 2 | Ergebnisse › **Mappe öffnen** | „Wirkung „Preis Leiterplatten“ Juli bis September freigeben“: Rechenweg der Engine (23.990 €), **An das Controlling geben** |
| 3 | Ergebnisse › Wertkonto **Rheintal** › Potenzial „Prognose gegen Preis und Lieferzeit“ | **Als Initiative anlegen**: Rechenregel Preis, Baseline 12,34 € je Stück eingefroren; Rheintal sieht nur das Thema |
| 4 | Regie › **Monat vorspulen (bis Mo 21.12.)** | etwa eine Minute: Monatsabschluss Oktober und November aus dem ERP, Controlling bestätigt Q3, zwei Eilabrufe |
| 5 | Ergebnisse | 436 T€ gesichert (73 %); die Mappe Oktober bis November wartet |
| 6 | `/wert/bericht/2026-11` | Wertbericht November als Entwurf; senden darf Sara Ost |
| Notfall | Regie › Zurücksetzen › **Stand laden: Mo 21.12.** | Stand nach Schritt 4, beim ersten Mal in etwa einer Minute erzeugt, danach in Sekunden |

## Was es sonst gibt (Käuferseite)

| Bereich | Wo | Was |
|---|---|---|
| Rahmen | überall | Seitenleiste (mobil Tab-Leiste), **Frag Reziproq** mit ⌘K, Startseite je Rolle, alte Adressen leiten weiter |
| Mein Agent | `/mein-agent` | Stufen je Aufgabe (Vorschlagen, Vorbereiten, Erledigen), Bindendes nur mit Token eines Menschen |
| Lieferanten | `/beziehungen` | Liste nach Aufmerksamkeit mit Mini-Spiegel, Linse Segmente mit Matrix und Bewertungsrunde |
| Akte | `/beziehungen/<id>` | drei Sichten (Gemeinsam, Nur für dich, Von Rheintal), Blätter Profil und Spielregeln, Aktionen „Wert finden“, „Briefing JBP“, „Schreiben“ |
| Gemeinsamer Plan | Akte › Plan (`/beziehungen/<id>/plan`) | Versionen, Freigabe über Sponsorin und Lieferant, Initiativen mit Meilensteinen |
| Wert | `/wert`, Wertkonto, Mappen, `/wert/bericht/<monat>` | Wert-Engine mit eingefrorenen Baselines, Freigabe und Controlling, Wertfinder, Reibung, Wert für Lieferanten (geschätzt), Wertbericht mit PDF |
| Einstellungen | Profil › Einstellungen | Organisation und Rollen, Segmentmodell, **Wert** (Jahresziel, Controlling, Empfängerin, Kostensätze), KI, Anbindungen (Testanbieter), Datenimport |

## Lieferantenseite

Wird mit K5 neu gebaut. Anmelden als `rheintal-kim-kaiser` (Kim Kaiser, Rheintal Elektronik).

| Was | Wo |
|---|---|
| **Beitrag** (seit K5-b.4) | als `rheintal-tom-weber` im Termin JBP (`/kunden/<id>/umsetzung/termine/<id>`): „Beitrag … senden“, im Blatt schreiben und senden; die Anfrage entsteht, wenn Hollmann die Agenda freigibt (Drehbuch K3, Schritt 1–2) |
| **Heute** (seit K5-b.3b) | `/heute`: Als Nächstes „Zusage „Musterteile Starrflex liefern“ bestätigen“, **Bestätigen** direkt in der Karte (bindend); danach steht sie in der Akte von Hollmann als bestätigt |
| **Kunden** (seit K5-b.3a) | `/kunden`: je Kunde Typ, Umsatz und eure Einordnung (A-, B-Kunde, nur für euch); **Frag in deinen Akten** „Zielpreis Hollmann“ findet nichts, „Leiterplatten“ findet das Geteilte von Hollmann |
| **Akte je Kunde** (seit K5-b.2) | Kunden › **Hollmann Antriebe** (`/kunden/<id>`): Gemeinsam (dieselben Zahlen wie bei Hollmann, Spiegel links ihr 78 %, rechts Hollmann 90 %), **Nur für dich** (Kundenwert A-Kunde, Notizen wie „Mehr als 1,5 % nur mit Mengenzusage 2028“), **Von Hollmann** (was Hollmann geteilt hat, eure Pflichten) |
| Getrennte Akten | Kunden › **Halder Maschinenbau**: eigene Notizen und eigener Kundenwert, nichts aus der Akte Hollmann |
| Seiten unter der Akte | Termine, Gemeinsamer Plan mit Freigabe, Scorecard, Spielregeln, Feedback, Team: aus der Akte erreichbar, bis ihre Pakete sie ersetzen |

Lieferanten sehen nie Werte, Rechenwege, Spannen, Schätzungen, interne Vorbereitung oder Hinweise des
Käufers, und der Käufer sieht nie die Seite Nur für dich des Lieferanten.

## Was noch nicht gebaut ist

- K5: Heute und Kunden beim Lieferanten, Einladung, Deal, Lieferanten-Agent, Verdiente Autonomie, Simulator „Zwei Fenster“
- K6: Warengruppen-Strategie neu (die ältere Strategie in zehn Schritten ist noch da)
- K7: Kanäle (Outlook-Add-in echt, Teams, Sprache mobil)
- K8: Vergabe und Verhandlung
- Pilot mit echten Konten (Microsoft 365, Zitadel produktiv, AWS EU)

## Website

Die öffentliche Seite wird gerade auf Astro umgebaut (eigene Arbeit, nicht Teil dieses Rundgangs).
Die Vorschau zeigt sie unter http://localhost:5180.
