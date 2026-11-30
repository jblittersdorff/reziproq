# Entscheidungen zum Umbau (Kapitel 1 bis 8)

Stand 24.11.2026. Jede offene Frage aus der Konzeptarbeit zu Kapitel 1 bis 8 ist hier entschieden; für die Umsetzung gilt diese Datei, nicht die Konzeptunterlagen. Grundlage ist die jeweilige Empfehlung (bestätigt von Jan-Luka am 24.11.). Vier Punkte zu Recht, Kartellrecht und Lizenzen sowie in Kapitel 8 die Reichweite der Vergabe und den Begriff „Hypothese“ hat Jan-Luka einzeln entschieden; sie sind mit **(einzeln entschieden)** markiert. E-K8-3 bis E-K8-7 sind Empfehlungen, die ohne gesonderte Bestätigung übernommen wurden; sie lassen sich wie alle anderen einzeln kippen.

Jede Spec verweist mit der Kennung (z. B. E-K2-4) auf diese Liste. Wer eine Entscheidung kippt, ändert sie hier und in den genannten Specs; die Spalte „Folge, wenn anders“ nennt, was dann nachzuziehen ist.

## Kapitel 1: Rahmen und Heute

| Kennung | Frage | Entscheidung | Folge, wenn anders | Specs |
|---|---|---|---|---|
| E-K1-1 | Startseite für Lead und Admin | Wert; alle anderen Käufer starten in Heute | Heute für alle: einfacher, Leads sehen zuerst Arbeit statt Stand | NAV-10 |
| E-K1-2 | Name „Mein Agent“ | bleibt | Alternative „Wie Reziproq für mich arbeitet“ ist zu lang für die Seitenleiste | NAV-10, MA-01 |
| E-K1-3 | Wie viele Fokus-Themen sind sichtbar? | höchstens drei | fünf: mehr Abdeckung, Heute wird wieder eine Liste | HE-01 |
| E-K1-4 | Terminschiene auf Heute | entfällt; rechts „Diese Woche“ mit höchstens drei Einträgen | Schiene bleibt: Heute wird länger | HE-01, NAV-10 |
| E-K1-5 | Darf Reziproq Lieferanten auf Stufe Erledigen an deren bestehende Zusagen erinnern? | ja, nur an Zusagen des Lieferanten, gekennzeichnet als Nachricht von Reziproq | nein: jede Erinnerung geht durch Kurz prüfen | MA-01, AU-01, ZQ-01 |
| E-K1-6 | Was ist im Code schon gebaut? | Claude Code prüft vor K1-a den Stand gegen die Specs und listet Abweichungen, ohne Code zu schreiben (Paket K0) | ohne Prüfung droht doppelte Arbeit | Umsetzungsplan |

## Kapitel 2: Beziehungen und Akte

| Kennung | Frage | Entscheidung | Folge, wenn anders | Specs |
|---|---|---|---|---|
| E-K2-1 | Werden geteilte Maßnahmen zu Zusagen? | ja; interne Maßnahmen werden Aufgaben | zwei Objekte, zwei Quoten, Doppelungen | ZQ-01 |
| E-K2-2 | Wie zählt eine ersetzte Zusage? | als verfehlt nur, wenn die alte Frist vor dem Ersatz verstrichen war | spätes Nachverhandeln lohnt sich | ZQ-01 |
| E-K2-3 | Sieht der Lieferant beide Quoten im Spiegel? | ja, beide Quoten seiner Beziehung, kein Vergleich mit anderen Lieferanten; Beleg je Buchung | Gegenseitigkeit fehlt | ZQ-01, AK-01, LP-01 |
| E-K2-4 | Ist ein Mandat Pflicht? | Pflicht für strategische Beziehungen, sonst freiwillig | ohne Mandat keine Prüfung von Deals gegen Grenzen | MD-01 |
| E-K2-5 | Ordnet Reziproq Mails selbst zu? | ja ab Konfidenz 0,9, darunter als Entwurf; Schwelle nach zwei Wochen Betrieb prüfen | alles durch Kurz prüfen | PO-01 |
| E-K2-6 | Bestätigt der Lieferant mit oder ohne Konto? | ohne Konto: Link mit Passkey, an die Person gebunden, 14 Tage gültig | höhere Hürde vor Kapitel 5 | BL-01 |
| E-K2-7 | Bleibt die SupplierBar auf Termin- und Plan-Seiten? | nein; sie ist der Kopf der Akte | – | AK-01 |
| E-K2-11 | Laufen die Jobs nach Zeitplan auch für Demo-Mandanten? | Gründer am 27.11.2026: nein. Die Läufe Hinweise, Triage, Briefings und Wertfinder gehen nach Zeitplan nur über echte Kunden (`app_hint_orgs`, Migration 0146). Für Demo-Mandanten startet sie nur die Regie („Neuer Tag“, „Auf Datum springen“). Sonst wiederholt die Vorschau jede Nacht den 23.11. und verändert den Stand der Drehbücher (B-39) | Demo ändert sich über Nacht | DM-01 |
| E-K2-12 | Was geschieht in K2-c mit den alten Seiten unter `/lieferanten/<id>`? | Gründer am 27.11.2026: schrittweise. Die Akte unter `/beziehungen/<id>` wird der Einstieg. Alte Seiten, deren Inhalt in der Akte steht, leiten mit 301 weiter; die übrigen (Termine K3, Gemeinsamer Plan K4-e, Wirkung K4-b, Segmentierung K2-e, Feedback K2-f, Pflege von Spend, Scorecard und Lieferantenplan) bleiben aus der Akte erreichbar, bis ihr Paket sie ersetzt | Seiten ohne neuen Ort wären bis zu ihrem Paket nicht erreichbar | AK-01, NAV-10 |
| E-K2-13 | Wer bekommt nach der Freigabe einer Mail-Zusage den Bestätigungslink? | Gründer am 27.11.2026: jede Person des Lieferanten, die eine Zusage trägt, mit ihren Zusagen; die Absenderin der Mail dazu mit den Zusagen der Käuferseite, um die sie gebeten hat (PO-01 Schritt 4, BL-01 Regel 1) | nur die Absenderin für alle (Bildvorlage K2-Mail-Zusage) | PO-01, BL-01 |
| E-K2-14 | Wie entsteht der Passkey ohne Konto (E-K0-06)? | Gründer am 27.11.2026: Reziproq prüft den Passkey selbst (WebAuthn mit SimpleWebAuthn, MIT, fest gepinnt); der Einmalcode geht über den Mailausgang von Reziproq | Nutzer in Zitadel, also doch ein Konto | BL-01 |
| E-K2-15 | Wie geht die Antwort an den Lieferanten raus? | Gründer am 27.11.2026: über den Mailausgang von Reziproq im Namen der Person, Antworten an ihre Adresse; Senden aus dem eigenen Postfach (Microsoft 365) kommt mit KA-01 in K7 | Senden über Microsoft 365 schon jetzt | PO-01, KA-01 |
| E-K2-16 | Wann schlägt Reziproq „Ruf <Person> an“ vor (Inventar Heute, L-Ueberblick, T2-09)? | Gründer am 29.11.2026: wenn eine Zusage des Lieferanten seit mehr als 7 Tagen überfällig ist und mindestens zwei Erinnerungen von Reziproq ohne neuen Termin blieben; Fokus-Thema „Gespräch“ mit „Gesprächspunkte“ und „Doch eine Mail“ (öffnet Schreiben) | jede Zusage, die mehr als 14 Tage überfällig ist; ein eigenes Paket später | HE-01, ZQ-01, AK-01 |
| E-K2-17 | Was zeigt „Im Hintergrund“ in der Seitenleiste (NAV-10, Drehbuch K2 Schritt 2)? | Gründer am 29.11.2026: neben dem laufenden Lauf auch das zuletzt Erledigte, noch 10 Minuten lang (z. B. „Mail Rheintal zugeordnet“); Erledigt bleibt der vollständige Ort | nur laufende Läufe, Drehbuch anpassen | NAV-10, HE-01, DM-01 |
| E-K2-18 | Wie bestätigt Kim Kaiser im Drehbuch K2 (Schritt 5)? | Gründer am 29.11.2026: auf dem echten Weg mit Einmalcode und Passkey, auch in der Demo. Die Regie öffnet ihre Link-Seite im zweiten Fenster; weil nur der Hash des Tokens gespeichert ist, stellt sie dafür in der Demo ein neues Token für Kims offenen Link aus (der Link aus der Mail gilt danach nicht mehr) | Abkürzung ohne Code und Passkey nur in der Demo | DM-01, BL-01 |
| E-K2-19 | Welche Skala hat eine Bewertung je Kriterium (BZ-01, K2-Bewertung, SEG-04)? | Gründer am 29.11.2026: ein Wert 1 bis 5 je Kriterium wie BZ-01 und Vorlage, Begründung Pflicht bei 1 oder 5. Gespeichert weiter als 0 bis 100 in Schritten von 25 (1 = 0 … 5 = 100); vorhandene Werte bleiben gültig, Soll entfällt in der neuen Karte und bleibt gespeichert | 1 bis 5 mit Ist und Soll; Ist und Soll 0 bis 100 wie SEG-04 | BZ-01, SEG-04, UX-20 §3 |
| E-K2-20 | Was empfiehlt die Segment-Mappe für Kessler (Qualität 2, 4, 5)? | Gründer am 29.11.2026: „3 festlegen“ wie DM-01. Reziproq empfiehlt den abgerundeten Mittelwert (3,7 → 3); die Mappe nennt die vom Code berechnete Folge je Option (3: bleibt „Entwickeln“, 4: „Strategisch“). Der Seed bleibt; „bleibt strategisch“ aus der Vorlage gilt nicht | Seed nach Vorlage (Kessler strategisch); Median 4, Kessler wird strategisch | BZ-01, DM-01, K2-Segment-Mappe |
| E-K2-21 | Woher kommt die vorausgefüllte Bewertung von Baltic Logistics (Drehbuch K2, Zusatzfall)? | Gründer am 29.11.2026: im Seed wie DM-01. Kurz prüfen zählt am Mo 23.11. einen Entwurf mehr, das Drehbuch K1 wird angepasst | Lauf bei „Neuer Tag“; eigenes Signal der Regie | DM-01, BZ-01, HE-01 |
| E-K2-22 | Ab wann gelten Bewertungen eines Lieferanten als strittig (BZ-01, SEG-07)? | Gründer am 29.11.2026: wenn bei einem Kriterium die Spanne zwischen niedrigster und höchster Bewertung mindestens 2 Stufen auf der Skala 1 bis 5 beträgt (BZ-01, UX-20 §3). Die Einstellung im Segmentmodell bleibt, als „Spanne in Stufen“ 1 bis 4 mit Standard 2; der bisherige Wert „Abweichung vom Mittel in Punkten“ entfällt | Abweichung vom Mittel über 30 Punkte wie bisher | BZ-01, SEG-07, UX-20 |
| E-K2-23 | Woraus rechnet „Segment vorschlagen“ den Vorschlag (BZ-01: aus Spend, Kritikalität und Zusagen)? | Gründer am 29.11.2026: aus Zusagen und Spend. Qualität aus der Zusagequote des Lieferanten, wenn in 12 Monaten mindestens 8 Zusagen fällig waren; Wertbeitrag eine Stufe höher oder tiefer, wenn der Spend um mindestens 25 % zum Vorjahr gestiegen oder gefallen ist; die übrigen Werte aus der letzten Entscheidung. Ergibt das Modell ein anderes Segment, entsteht ein Vorschlag. Kritikalität gibt es im Datenmodell nicht. Hollmann: nur Alpen Kunststofftechnik, Entwickeln → Strategisch | Fokuslieferant als hohes Versorgungsrisiko dazu (drei Vorschläge); Vorschlag nur im Seed | BZ-01, MA-01, K2-Segmente |
| E-K2-24 | Wo nimmt man einen Segment-Vorschlag an? | Gründer am 29.11.2026: in der Segment-Mappe des Lieferanten, wie bei einer strittigen Bewertung: Herleitung, Folge, Begründung Pflicht, Festlegen nur mit Token; Verwerfen geht dort auch | als Karte in Kurz prüfen; Lieferant in die laufende Runde nehmen | BZ-01, MA-01, K2-Segment-Mappe |
| E-K2-25 | Wie weit baut K2-e.4 „für die Runde vorgeschlagen“ und die Erinnerung an Bewertende (Vorlage K2-Segmente)? | Gründer am 29.11.2026: anzeigen, handeln später. Lieferanten ohne Bewertung ab 300 T€ Spend gelten als für die Runde vorgeschlagen (Hollmann: drei, wie in der Vorlage). Nachnominieren über Frag Reziproq und die Erinnerung an Bewertende folgen mit einem späteren Paket; bis dahin zeigt die Zeile der Runde die Frist | Nachnominieren mit Aufträgen für SRO und Einkauf; dazu eine wöchentliche Erinnerung | BZ-01, K2-Segmente |
| E-K2-26 | Wann schlägt Reziproq eine neue Bewertungsrunde vor (BZ-01 Bewertungsrunde Schritt 1, T2-I15)? | Gründer am 29.11.2026: wenn genug fällig ist. Täglich mit der Aufgabe „Bewertung vorausfüllen“ (Vorlage Mein Agent: „Bewertungsrunden aus Daten vorbereiten“): Ist keine Runde offen oder angelegt und sind mindestens 3 aktive Lieferanten fällig, liegt ein Entwurf in Kurz prüfen der Admins | einmal im Jahr zu einem Stichtag; nur auf Anstoß eines Admins | BZ-01, MA-01, SEG-03 |
| E-K2-27 | Welche Lieferanten schlägt Reziproq für die Runde vor? | Gründer am 29.11.2026: fällig nach Zyklus. Fokuslieferanten mit Segment älter als 12 Monate (ZYK-01, Schritt Segment), aktive ohne Bewertung ab 300 T€ (wie E-K2-25), übrige mit Segment älter als 2 Jahre; je mit Grund in „Wie die Runde entstand“ | wie die Vorlage: alle Fokuslieferanten, neue über 250 T€, Bewertung älter als 2 Jahre | BZ-01, ZYK-01, K2-Segmente |
| E-K2-28 | Wie besetzt der Entwurf die Runde, und was heißt Übernehmen? | Gründer am 29.11.2026: Bewertende wie im bisherigen Ablauf (Team mit passender Funktion, sonst Standardfunktion, SEG-03). Lieferanten mit weniger als 2 Bewertenden bleiben mit Grund draußen. Übernehmen startet die Runde mit Einladungen; Anpassen legt sie als Entwurf an und öffnet den bisherigen Ablauf | ohne Mindestzahl; Übernehmen legt nur an | BZ-01, SEG-03, HE-01 |
| E-K2-29 | Wie kommt der Entwurf „Runde vorschlagen“ in der Demo vor? | Gründer am 29.11.2026: nur in Tests, an einem eigenen Test-Mandanten. In Hollmann läuft die Runde 2027; dort zeigt „Wie die Runde entstand“ den bestätigten Vorschlag | Zusatzfall in der Regie mit Uhr auf März 2027; Entwurf im Seed | BZ-01, DM-01 |
| E-K2-30 | Was heißt „Gewichte änderbar“ in K2-e.5? | Gründer am 30.11.2026: das Gewicht je Segmenttyp für Heute (E-K0-17, 0,1 bis 10, Start 1,0, „Strategisch“ 2,0) ändert ein Admin in Einstellungen › Segmentmodell. „Kriterien und Gewicht“ in der Linse nennt dazu die Gewichte der Kriterien je Achse | nur anzeigen | BZ-01, SEG-01, HE-01 |
| E-K2-31 | Welche alten Seiten der Bewertungsrunden und der Bewertung leiten weiter? | Gründer am 30.11.2026: was ein neues Zuhause hat. Runde ansehen und Liste der Runden führen zur Linse Segmente (#runde). Der Ablauf zum Anlegen, Ändern und Nachnominieren bleibt (E-K2-25, E-K2-28). Eine Bewertung mit offenem Entwurf führt in Kurz prüfen; ohne Entwurf bleibt die Bewertungsseite | alles wie BZ-01, Runden nur als Vorschlag, Bewerten nur in Kurz prüfen | BZ-01, SEG-03, SEG-04 |
| E-K2-32 | Übernimmt die Segment-Mappe die Segmentierung eines Lieferanten? | Gründer am 30.11.2026: ja. `/lieferanten/<id>/strategie/segmentierung/…` leitet auf `/mappe/segment/<id>`. Die Mappe bekommt „Segment festlegen“ auch ohne Streit (SEG-07, Pflicht zur Konsolidierung), den Verlauf der Entscheidungen und je Kriterium die Bewertungen mit Begründung | Seite bleibt vorerst | BZ-01, SEG-06, SEG-07, SEG-11 |
| E-K2-33 | Was geschieht mit den übrigen Seiten unter `/portfolio`? | Gründer am 30.11.2026: nur „Offene Entscheidungen“ leitet zur Linse Segmente. Fokuslieferanten bleiben (nur dort lässt sich Fokus setzen), Matrix mit Filtern bleibt bis zu den Warengruppen (G-9), Stand der Zyklen bis K3 | alle bleiben | BZ-01, SEG-02, ZYK-04, WG-18 |
| E-K2-34 | Widerspruch in E-K2-31: Die Seite einer Runde ist zugleich „Runde ansehen“ und der Ort zum Ändern (Frist, Schließen, Nachnominieren); „Neue Runde“ steht auf der Liste. Wie leiten wir weiter? | Gründer am 30.11.2026: Die Liste der Runden (`/portfolio/runden`) leitet zur Linse Segmente (#runde). Die Seite einer Runde bleibt als Ort zum Ändern. In der Rundenkarte führen für Admins „Runde ändern“ dorthin und „Neue Runde anlegen“ in den Ablauf; „Alle Bewertungsrunden“ entfällt | beides bleibt; beides weiter mit Blättern an der Rundenkarte | BZ-01, SEG-03 |
| E-K2-35 | Widerspruch AK-01 ↔ HE-01: Feedback-Welle, Spielregel-Änderungen und Einladung als Entwurf in Kurz prüfen, aber was an das Gegenüber geht, nie aus Kurz prüfen? | Gründer am 30.11.2026: prüfen, dann freigeben. Kurz prüfen übernimmt den Entwurf intern (Welle, Änderungen, Einladung liegen bereit). Das Senden an den Lieferanten bestätigt die Person danach am Objekt mit Token („Freigeben“ bzw. „So teilen“), wie HE-01 verlangt | Übernehmen sendet direkt; Fokus-Thema in Heute statt Kurz prüfen | AK-01, HE-01, MA-01 |
| E-K2-36 | Welche Feedback-Wellen liegen im Seed Hollmann (Vorlage K2-Feedback)? | Gründer am 30.11.2026: wie die Vorlage. Rheintal: Jahres-Feedback 2026 aufgedeckt (9 und 8 Antworten, Prognosen 3,9 zu 2,6), Puls Herbst 2026 läuft bis Sa 28.11. (4 von 5 und 1 von 5, Jan-Lukas Antwort fehlt), Puls Frühjahr 2026 aufgedeckt; daraus die Zusage „Prognose monatlich teilen“ (Ida Roth) | nur das aufgedeckte Jahres-Feedback | AK-01, DM-01 |
| E-K2-37 | Wie weit geht „Daraus geworden“ in K2-f? | Gründer am 30.11.2026: Aus einer Lücke legt Reziproq eine Zusage als Entwurf an (Kurz prüfen); bestehende Zusagen und JBP-Themen aus der Welle zeigt die Seite. Ein neues JBP-Thema daraus kommt mit dem Gemeinsamen Plan (K4-e) | nur anzeigen | AK-01, PUL-06 |
| E-K2-38 | Schnitt von K2-f | Gründer am 30.11.2026: K2-f.1 Feedback-Seite nach Vorlage mit Seed und Weiterleitungen (T2-13, T2-I29); K2-f.2 Welle vorbereiten als Entwurf (T2-I28); K2-f.3 Spielregeln-Änderungen teilen (T2-I27); K2-f.4 Einladung als Entwurf und annehmen (T2-I24, LP-01) | Einladung zuerst | AK-01, Umsetzungsplan |
| E-K2-39 | Wann bereitet Reziproq eine Feedback-Welle als Entwurf vor? | Gründer am 30.11.2026: vor QBR und JBP. Puls vor einem QBR, Jahres-Feedback vor dem JBP. Der Entwurf entsteht 3 bis 6 Wochen vor dem Termin, Frist eine Woche vor dem Termin, nur wenn die letzte Welle dieser Art älter als 5 Monate ist und keine läuft oder bereitliegt (Lauf täglich 06:00, in der Demo bei „Neuer Tag“) | feste Kadenz; nur auf Knopfdruck | AK-01, MA-01 |
| E-K2-40 | Wo wird eine übernommene Welle freigegeben? | Gründer am 30.11.2026: auf der Feedback-Seite. Als Nächstes „<Welle> freigeben“ mit Art, Frist, Personen beider Seiten und Mail-Vorschau; „Freigeben“ holt den Token im Hintergrund, dann gehen die Einladungen an beide Seiten. Dazu ein Fokus-Thema in Heute, das dorthin führt | nur auf der Feedback-Seite | AK-01, HE-01 |
| E-K2-41 | Was wird aus „Welle starten“ und dem Ablauf in drei Schritten? | Gründer am 30.11.2026: Reziproq bereitet vor. „Welle vorbereiten“ auf der Feedback-Seite legt sofort einen Entwurf an und öffnet ihn in Kurz prüfen. „Im Ablauf anpassen“ öffnet den bisherigen Ablauf mit dem Entwurf vorausgefüllt; Starten dort ist das Freigeben. Der Ablauf bleibt nur dafür | Ablauf bleibt daneben; Ablauf entfällt, Felder in Kurz prüfen | AK-01, PUL-02a |
| E-K2-42 | Was zeigt der Seed Hollmann zu K2-f.2? | Gründer am 30.11.2026: wie die Vorlage. Kein Entwurf am 23.11. (Kurz prüfen bleibt bei 5). Im Seed ein QBR Q1 2027 mit Rheintal (Mi 14.04.2027), damit „Nächste Welle: Puls Frühjahr 2027 · als Entwurf ab März“ erscheint. Über die Regie „Datum“ entsteht der Entwurf; Tests prüfen den ganzen Weg | Entwurf schon im Seed; nur in Tests | AK-01, DM-01 |
| E-K2-43 | Wann entsteht der Entwurf „Änderungen teilen“ (Spielregeln), und was heißt Übernehmen? | Gründer am 30.11.2026: nach dem Speichern. Speichert der SRO eine neue Fassung, legt Reziproq sofort „Änderungen an den Spielregeln mit <Lieferant> teilen“ in Kurz prüfen an: was sich gegenüber der geteilten Fassung ändert (neu, entfällt, Takt), mit Quellen. Übernehmen ersetzt „intern freigeben“: Die Fassung ist freigegeben und liegt zum Teilen bereit. Verwerfen lässt sie als Entwurf | erst intern freigeben, dann Entwurf | AK-01, PLB-03, SEG-10 |
| E-K2-44 | Wo wird mit dem Lieferanten geteilt (E-K2-35)? | Gründer am 30.11.2026: im Blatt Spielregeln. „So sieht <Lieferant> es“ zeigt Typ mit Beschreibung und genau die bereitliegende Fassung; „Mit <Lieferant> teilen“ ist die Hauptaktion, Token im Hintergrund. Kein Dialog über dem Blatt; der Baustein „So teilen“ kommt mit K3-d. Dazu ein Fokus-Thema in Heute „Spielregeln mit <Lieferant> teilen“ | Dialog „So teilen“ jetzt | AK-01, SEG-10, HE-01 |
| E-K2-45 | Was wird aus den bisherigen Seiten der Spielregeln? | Gründer am 30.11.2026: Übersicht und Teilen leiten mit 301 ins Blatt (Teilen auf „So sieht <Lieferant> es“). „Bearbeiten“ und „Vorschlag“ bleiben als Ablauf, das Blatt führt hin. Abweichung von AK-01 (Teilen → Kurz prüfen), weil der Entwurf nicht immer existiert | wie AK-01 | AK-01 |
| E-K2-46 | Wie erscheinen „Vorschläge von <Lieferant>“ zu den Spielregeln (T2-I27)? | Gründer am 30.11.2026: Kommentare des Lieferanten zu den Spielregeln stehen im Blatt unter „Vorschläge von <Lieferant>“ mit Person, Datum und Fassung; Reziproq macht daraus noch keinen Entwurf. Seed unverändert; Tests legen Änderung und Kommentar selbst an | Kommentar im Seed; Vorschläge erst mit K5-b | AK-01, QS-02 |
| E-K2-47 | Wann entwirft Reziproq eine Einladung für eine Person des Gegenübers (T2-I24)? | Gründer am 30.11.2026: bei Zusagen ohne Zugang. Der tägliche Lauf um 06:00 sucht Ansprechpartner ohne eure Einladung, die eine offene geteilte Zusage verantworten, an die Reziproq schon erinnert hat, und legt höchstens einen Entwurf je Beziehung an, beim SRO (einladen dürfen nur Admin und SRO; die Vorlage K2-Profil nennt Ida Roth, die Rechte gehen vor). Dazu „Einladen“ an jedem Ansprechpartner im Profil-Blatt, das den Entwurf von Hand anlegt; `/team/einladen` leitet ins Profil-Blatt `#team`. Seed: Nils Ott (8D-Bericht Charge 4711, zweimal erinnert) | nur auf Knopfdruck; für jeden Ansprechpartner | AK-01, LIF-01 |
| E-K2-48 | Wo geht die übernommene Einladung hinaus (E-K2-35)? | Gründer am 30.11.2026: im Profil-Blatt, Team. Als Nächstes „Einladung an <Person> senden“ mit Rolle, Ablauf und Mail-Vorschau; „Senden“ holt den Token im Hintergrund. Dazu ein Fokus-Thema in Heute, das dorthin führt. Bis dahin heißt die Zeile in „<Gegenüber> in Reziproq“ „Einladung liegt bereit“ | Senden an der Zeile in der Akte | AK-01, HE-01 |
| E-K2-49 | Wie sieht die Seite zum Annehmen aus? | Gründer am 30.11.2026: wie L5-Einladung, ein Schritt plus Passkey. Name, Rolle (vom Einladenden vorgeschlagen und änderbar, gespeichert an der Einladung), was du bekommst, was <Kunde> nie sieht, „Weiter zum Passkey“, „Der Link gilt bis …“. Die bisherigen drei Schrittseiten leiten auf die eine Seite | drei Schritte behalten | LP-01, LIF-01 |
| E-K2-50 | Erinnert Reziproq vor dem Ablauf, und wie sieht der Seed aus? | Gründer am 30.11.2026: am Tag vor dem Ablauf erinnert Reziproq per Mail mit einem neuen Link; der alte bleibt gültig, beide enden zum selben Zeitpunkt. Die Zeile heißt „Einladung läuft am <Datum> ab · Reziproq erinnert heute“. Seed wie die Vorlage: Lea Brandt eingeladen bis Di 24.11.; der Entwurf für Nils Ott liegt am Mo 23.11. in Kurz prüfen von Jan-Luka, dort also 6 statt 5 Entwürfe (Drehbuch K1, Schritt 1) | Entwurf erst mit „Neuer Tag“; keine Erinnerung | AK-01, DM-01 |
| E-K2-10 | Welche Lieferanten zeigt die Liste unter „Lieferanten“? | Gründer am 27.11.2026: die aktiven Beziehungen (angebunden, PLT-03 `active`), wie die Vorlage mit 16. Die Linse Segmente zeigt das ganze Portfolio mit den importierten Lieferanten ohne Anbindung (`draft`), wie die Vorlage mit 46. Entwürfe findet man in der Liste über „Mehr Filter: Portfolio“ | alle in der Liste; oder nach Team | BZ-01 |
| E-K2-9 | Braucht die Akte eine Tabelle `shared_item` mit `author_side` für „Von <Gegenüber>“? | nein (Gründer am 26.11.2026): „Von <Gegenüber>“ ergibt sich aus dem Raum der vorhandenen Objekte (`app_row_space` = `shared`) und der Seite der besitzenden Organisation (E-K0-31). `prepared_by` und `summary_items` der Feedback-Welle kommen mit K2-f an `survey_wave` | eigene Tabelle, doppelte Daten | AK-01 |
| E-K2-8 | Wie heißen die Hauptpunkte Beziehungen und Wert? | Gründer am 26.11.2026: Lieferanten und Ergebnisse, „das macht sonst für mich keinen Sinn“. Gilt für Navigation, Seitentitel und Zurück-Links; die Adressen `/beziehungen` und `/wert` bleiben, beim Lieferanten bleibt Kunden. Beziehung bleibt der Begriff für die Beziehung selbst, Wert für Wertkonto, Wertart und Wertbericht | Beziehungen und Wert wie in NAV-10 2.0 | NAV-10, BZ-01, WK-01, Designsprache, Glossar |

## Kapitel 3: Termin

| Kennung | Frage | Entscheidung | Folge, wenn anders | Specs |
|---|---|---|---|---|
| E-K3-1 | Ist Ziel 1 „Prognose gegen Preis und Lieferzeit“? | ja | Mappe aus Kapitel 1 führt nicht ins JBP | TE-01, Seed |
| E-K3-2 | Gehen Agenda und Beitragsanfragen mit einer Freigabe raus? | ja; Anfragen lassen sich im Dialog abwählen | zwei Schritte | BE-01 |
| E-K3-3 | Baut Reziproq das Deck selbst nach der Frist? | ja, als Entwurf (Bauen auf Erledigen, Teilen durch Menschen) | Engpass vor dem JBP bleibt | DK-01 |
| E-K3-4 | Vorlauf des Briefings vor einem JBP | 10 Tage (statt 7) | Briefing kommt nach der Agenda-Frist | TE-01, KI-07 |
| E-K3-5 | Darf Reziproq Beiträge aus vorhandenen Unterlagen als „liegt vor“ zuordnen? | ja, mit Fundstelle und Datum der Fundstelle; die andere Seite kann ersetzen | alles wird angefragt | BE-01 |
| E-K3-6 | Stehen Zitate aus dem Transkript im Protokoll? | nein, nur bei euch zum Prüfen | Vertrauen im Termin leidet | PR-01 |
| E-K3-7 | Wie lange bleibt der Rohtext eines Transkripts? **(einzeln entschieden)** | 90 Tage als Standard; Admin wählt 30, 90 oder 180 Tage; länger nur mit Einwilligung beider Seiten; Transkripte nur, wenn eine Betriebsvereinbarung hinterlegt ist | – | PR-01, KA-01 |

## Kapitel 4: Wert

| Kennung | Frage | Entscheidung | Folge, wenn anders | Specs |
|---|---|---|---|---|
| E-K4-1 | Wie bestätigt das Controlling? | Link mit Token wie bei Beiträgen; Konto optional für häufige Nutzer | Konto für jede Person im Controlling | WK-01 |
| E-K4-2 | Woher kommen die Stunden für die Beziehungsrendite? **(einzeln entschieden)** | nur Summen je Beziehung aus gemeinsamen Terminen und erledigten Aufgaben; nie je Person sichtbar, gespeichert als Auswertung oder exportierbar; keine Zeiterfassung; Stunden des Lieferanten als Schätzung; Funktion ist standardmäßig aus und wird vom Admin eingeschaltet, wenn eine Betriebsvereinbarung vorliegt (im Demo-Mandanten an) | – | WK-01, Rechte |
| E-K4-3 | Wer pflegt die Kostensätze für Reibung? | Startwerte je Ereignisart in den Einstellungen, änderbar durch Lead, jede Änderung versioniert | – | WK-01 |
| E-K4-4 | Braucht der Verlauf je Kennzahl ein eigenes Board? | nein, Blatt aus der Scorecard-Zeile | – | GP-01 |
| E-K4-5 | Darf der Wertfinder Lieferanten außerhalb des Fokus prüfen? | ja auf Knopf; automatisch monatlich nur Fokuslieferanten | Kosten und Rauschen | WK-01 |

## Kapitel 5: Deal und Lieferantenseite

| Kennung | Frage | Entscheidung | Folge, wenn anders | Specs |
|---|---|---|---|---|
| E-K5-1 | Eigene Wert-Sicht für Lieferanten über alle Kunden? | nicht in Kapitel 5; Wert je Deal steht in der Mappe; Wertkonto für Lieferanten später (Kann) | – | LP-01 |
| E-K5-2 | Wer darf bei Hollmann außerhalb des Mandats annehmen? | der Lead der Beziehung; Vertretung in den Einstellungen; sonst bietet Reziproq die Option nicht an | – | DL-01, MD-01 |
| E-K5-3 | Eigene Freigaberegel beim Lieferanten? | optional (z. B. zweite Person ab einem Wert); Standard: eine Person mit Rolle Sponsor | – | LP-01 |
| E-K5-4 | Was passiert, wenn der Lieferant seine Kostenspanne zurückzieht? | die Spanne verlässt die Mitte; Hollmanns Bewertung wird als „Spanne zurückgezogen“ markiert und rechnet wieder mit Branchenwerten | – | DL-01, LA-01 |
| E-K5-5 | Darf ein Lieferant denselben Deal mehreren Kunden vorschlagen? **(einzeln entschieden, abweichend von der Empfehlung)** | Vorlagen erlaubt, Daten nicht: Der Lieferant darf eigene Vorlagen (Aufbau und Text eines Vorschlags) wiederverwenden. Eine Vorlage enthält nie Konditionen, Mengen, Kosten oder andere Daten aus einer Kundenakte; Reziproq füllt sie je Akte nur mit Daten dieser Akte. Jeder Vorschlag wird je Akte einzeln gesendet. Der Agent sieht immer nur eine Akte. | – | LA-01, LP-01, DL-01 |
| E-K5-6 | Wer spielt Kim Kaiser in Kundendemos? | standardmäßig der Simulator; zweite Person nur mit Zeit für eine Probe | – | SI-01 |

## Kapitel 6: Warengruppe

| Kennung | Frage | Entscheidung | Folge, wenn anders | Specs |
|---|---|---|---|---|
| E-K6-1 | Wie oft schreibt Reziproq eine Strategie fort? | als Entwurf bei jedem übernommenen Marktsignal und jeder neuen Bewertungsrunde; eine neue Version nur auf Knopf oder vor dem Quartals-Review | – | ST-01 |
| E-K6-2 | Wer hält eine Freigabe fest? | Lead der Warengruppe; Vertretung in den Einstellungen; Beschluss mit Datum und Notiz | – | ST-01 |
| E-K6-3 | Was passiert mit Mandat-Vorschlägen, die niemand bearbeitet? | Erinnerung nach 5 Arbeitstagen, nach 10 Tagen Hinweis an den Lead; bis dahin gilt das alte Mandat | – | MV-01 |
| E-K6-4 | Ändert ein Marktsignal Lieferantenpläne direkt? | nein: Hinweis in der Akte und Entwurf in der Strategie; Pläne folgen der freigegebenen Strategie | – | MS-01 |
| E-K6-5 | Woher kommen Marktsignale? **(einzeln entschieden)** | im MVP nur frei nutzbare Quellen (öffentliche Indizes mit erlaubter Nutzung, eigene Verträge); lizenzpflichtige Börsendaten erst nach dem Pilot mit Lizenz; die Demo nutzt eine synthetische Kupferkurve und nennt keine Börse | – | MS-01, DM-01 |
| E-K6-6 | Jan-Luka steht in keinem Team | in Seed und Boards als SRO Rheintal und Mitglied Leiterplatten eintragen (Konsistenzrunde) | – | DM-01 |

## Kapitel 7: Kanäle

| Kennung | Frage | Entscheidung | Folge, wenn anders | Specs |
|---|---|---|---|---|
| E-K7-1 | Welche Plattformen zuerst? | Microsoft 365 (Add-in für Mail und Kalender, Chat-App); Google Workspace und Slack in Stufe 2 | – | KA-01 |
| E-K7-2 | Interne Freigaben im Chat standardmäßig an? | ja für Wert und Plan intern; Admin kann sie abschalten | – | KA-01 |
| E-K7-3 | Sprache auch am Desktop? | nein, zuerst nur mobil | – | KA-01 |
| E-K7-4 | Mails, die mehrere Lieferanten betreffen | Zuordnung als Entwurf in Kurz prüfen, je Lieferant ein Eintrag; nie automatisch in mehrere Akten | – | PO-01, KA-01 |
| E-K7-5 | Chat-Karten für Lieferanten? | nicht in Kapitel 7; Benachrichtigung per Mail mit Link in die Akte | – | KA-01, LP-01 |

## Kapitel 8: Warengruppe steuert sich

| Kennung | Frage | Entscheidung | Folge, wenn anders | Specs |
|---|---|---|---|---|
| E-K8-1 | Wie weit geht die Vergabe? **(einzeln entschieden)** | bis zur Vergabe-Mappe, dazu Verhandlung der Agenten: nur unverbindlich, nur im vom Menschen freigegebenen Rahmen, höchstens 3 Runden, jederzeit stoppbar; bindend nur das vom Lieferanten bestätigte Angebot und die Vergabe durch den Lead | ohne Agenten-Verhandlung entfallen K8-e, `negotiation_*` und L8-Angebot (Runden) | VG-01, LA-01, LP-01 |
| E-K8-2 | Wie heißen Hebel? **(einzeln entschieden)** | Hypothese mit Annahmen; nie „Wette“ | – | WT-01, ST-01 |
| E-K8-3 | Wer entscheidet Anteile und Vergaben? | Lead der Warengruppe, Vertretung in den Einstellungen; der Commodity Manager bereitet vor und gibt den Verhandlungsrahmen frei | – | SZ-01, VG-01 |
| E-K8-4 | Wie wird Abhängigkeit gemessen? | Anteil des Bedarfs mit nur einer qualifizierten Quelle (Einzelquelle); die Grenze steht in der Strategie (Demo 15 %) | – | SZ-01, WT-01 |
| E-K8-5 | Woher kommen Soll-Kosten? | eigene Daten und frei nutzbare Quellen, Sicherheit sichtbar; nie Daten anderer Kunden, nie Zahlen an Lieferanten | – | WZ-01, VG-01 |
| E-K8-6 | Muss der Lieferant Agenten-Verhandlungen zulassen? | ja, je Anfrage; Standard aus; ohne Zulassung gehen Runden als Entwurf an einen Menschen beim Lieferanten | – | VG-01, LP-01, LA-01 |
| E-K8-7 | Wann entsteht die Review-Vorlage? | 10 Arbeitstage vor dem Review; nur Abweichungen und Entscheidungen | – | RV-01 |

## Paket K0: Klärungen zum Bestand (24.11.2026)

Aus der Prüfung der Specs gegen den Code (`docs/k0-abweichungen.md`, Fragen F-01 bis F-24 und Widersprüche C-01 bis C-17). Jan-Luka hat am 24.11. alle Empfehlungen übernommen. Die Nummer der Entscheidung entspricht der Frage (E-K0-01 = F-01); E-K0-25 bis E-K0-32 lösen Widersprüche zwischen Specs. C-02, C-07 und C-18 sind am selben Tag nachentschieden (E-K0-33 bis E-K0-35).

| Kennung | Frage | Entscheidung | Folge, wenn anders | Specs |
|---|---|---|---|---|
| E-K0-01 | Blatt, Überlagerung und Dialoge, obwohl PLT-10 Pop-ups verbietet? | ja, eng: erlaubt sind nur das Blatt (620 px von rechts, Esc schließt, Fokus bleibt im Blatt, mobil volle Seite), die Überlagerung „Frag Reziproq“ (⌘K, mobil Vollbild) und die Dialoge „So teilen“ (DK-01) und „Agenda freigeben“ (BE-01). Toasts, Popover und andere Überlagerungen bleiben verboten; der Test gegen Pop-ups führt ab K1-d eine feste Liste dieser Bausteine | ohne Blatt werden Details wieder eigene Seiten, gegen G-8 | PLT-10, NAV-10, Designsprache, AK-01, DK-01, BE-01 |
| E-K0-02 | Seitenleiste fixiert oder so hoch wie die Seite? | so hoch wie der Bildschirm; sie scrollt nicht mit, nur der Inhalt scrollt (Entscheidung vom 23.11. bleibt) | – | NAV-10, Designsprache |
| E-K0-03 | Raum je Zeile (ZA-01): neue Spalte an allen Tabellen oder abgeleitet? | abgeleitet: Bestehende Tabellen bekommen `space` aus ihrer Ebene im Register, der besitzenden Seite und `visibility`; die Policies aus PLT-04 bleiben. Die technische Form (Spalte mit Trigger oder Sicht) legt K1-a fest. Neue Tabellen bekommen `space` als Spalte. `origin` und `confirm_state` werden echte Spalten an den Objekten, die die Specs nennen | Umbau aller 162 Tabellen und ihrer Policies | ZA-01 |
| E-K0-04 | Demo-Mandant | Hollmann Antriebe ist ein eigener Demo-Mandant (`org.is_demo`) mit eigenem Seed und synthetischen Personen nach DM-01. Test-OEM, Zweit-OEM und Test-Lieferant bleiben Grundlage der automatischen Tests. `pnpm demo:setup` richtet weiter die echten Konten ein | – | DM-01, CLAUDE.md |
| E-K0-05 | Rollenwechsel der Demo-Regie bei Anmeldung über Zitadel | Demo-Sitzung je Person ohne Zitadel, nur wenn `org.is_demo` gilt und nie in Produktion; Bestätigungslinks nutzen echte Passkeys | Konten je Person im Zitadel-Testmandanten | DM-01, SI-01 |
| E-K0-06 | Passkey ohne Konto (BL-01) | beim ersten Öffnen ein Einmalcode an die Mailadresse der Person, dann Passkey anlegen; die Identität gehört zu Person und Link. Ein weitergeleiteter Link scheitert am Code | – | BL-01, BE-01, WK-01 |
| E-K0-07 | Wer ist „Lead der Beziehung“? | der Lead der Haupt-Warengruppe der Beziehung; Vertretung je Lead unter Einstellungen › Organisation. Die Vertretung gilt auch für E-K6-2 und E-K8-3 | – | MD-01, DL-01, ST-01, SZ-01, VG-01 |
| E-K0-08 | Rollen beim Lieferanten | die Teamrolle `sro` beim Lieferanten heißt Key Account (Migration, Rechte unverändert); Sponsor und Mitglied bleiben | – | LP-01, LIF-01 |
| E-K0-09 | Wer ist „strategisch“? | Fokuslieferanten (SEG-02); gilt für die Pflicht zum Mandat (E-K2-4) und den Filter „Strategisch“ | Segment „Strategisch“ aus der Konsolidierung | MD-01, BZ-01 |
| E-K0-10 | Geldbeträge in neuen Tabellen | Ganzzahl in Cent (`bigint`) mit Währung, Spannen als `low_cents` und `high_cents`, Anteile wie im Bestand in Basispunkten. Die SQL in den Specs ist eine Skizze | – | WK-01, DL-01, LA-01, MS-01, WZ-01, SZ-01, VG-01 |
| E-K0-11 | Wertart „strategisch“ (im Code, nicht in WK-01) | bleibt als Wirkungsart ohne Euro; erscheint nicht in Kacheln, Pipeline oder Summen | – | WK-01, WT-01, PNL-07 |
| E-K0-12 | Bestätigung durch das Controlling | per Link mit Token (E-K4-1) oder mit Konto und Recht Controlling | – | WK-01, PNL-06 |
| E-K0-13 | Eigene Agenten (KI-09) sind gebaut | in K1-f Oberfläche und Routen entfernen, Funktion aus; die Tabellen bleiben, bis über KN-54 entschieden ist | – | KI-09, MA-01 |
| E-K0-14 | Gilt der Pilotpfad vom 23.11. weiter? | ja, parallel: Durchstich D, sobald die Zugänge da sind; C1 bis C6 nach K2-g | Pilot erst nach Paket Z | Umsetzungsplan |
| E-K0-15 | Offene Schritte des alten Plans | ruhen. 32 und 33 gehen in ST-01 auf, 35 (KI-19) entfällt, 36 und 37 gehen in DL-01 und SZ-01 auf, 38 in WB-01, 39 in LA-01; 34 (KI-18) wird Teil von K3-d; 31b wird nicht gebaut | – | Umsetzungsplan |
| E-K0-16 | Freigegebener Plan nimmt keine neuen Zusagen an (JBP-06, F15) | Zusagen hängen an der Beziehung, nicht an der Planversion; ein freigegebener Plan blockiert keine Zusage | – | ZQ-01, GP-01, JBP-05, JBP-06 |
| E-K0-17 | Gewicht des Segments in der Triage | Gewicht je Segmenttyp im Segmentmodell, Start 1,0, für den strategischen Typ 2,0; einstellbar unter Einstellungen › Segmentierung | – | HE-01, SEG-01 |
| E-K0-18 | EBIT-Ziel je Warengruppe | die Initiative bekommt die Warengruppe; Ziel je Warengruppe in Cent | – | ST-01, WK-01 |
| E-K0-19 | Termin der Freigabe einer Strategie | Feld „Freigabe geplant am“ an der Strategie-Version; erscheint als Chip und in den Terminen | – | ST-01 |
| E-K0-20 | Widersprüche zwischen Specs | entschieden in E-K0-25 bis E-K0-35 | – | – |
| E-K0-21 | Beziehungsnetz und ältere Specs | das Netz zeigt Funktionen und Gesprächspaare mit „Draht“ (wie K2-Akte-Privat), keine Haltung je Person (CLAUDE.md: keine Bewertung einzelner Personen). Ältere Specs tragen einen Statuskopf „abgelöst“ oder „gilt weiter mit Änderungen“ | – | AK-01, Inventar T2-I25 und T2-I26 |
| E-K0-22 | Umsetzungsnotizen der ersetzten KI-Specs | zurück als Abschnitt „Umsetzung bis 23.11.2026“ | – | KI-03, KI-07, KI-08, KI-09, KI-11, KI-15, KI-16, KI-17 |
| E-K0-23 | CLAUDE.md | nachgezogen: kein Push (G-1), Demo (E-K0-04), fünfzehn Regeln, Rangfolge, Verweis auf diese Datei | – | CLAUDE.md |
| E-K0-24 | UX-Plan in `docs/plan/` | abgelöst durch den Umsetzungsplan; F-UX-03 (JBP-Termin) entfällt durch TE-01, F-UX-02 (Beziehungsnetz) geht in E-K0-21 auf | – | – |
| E-K0-25 | Akte-Kopf auf Termin und Plan (C-01) | nein (E-K2-7): Der Termin hat seinen eigenen Kopf (TE-01), der Gemeinsame Plan den Zurück-Link „‹ <Beziehung>“ und einen eigenen Titel. Wertkonto, Mandat und Deal behalten den Akte-Kopf | – | AK-01, GP-01 |
| E-K0-26 | Gruppen der Ansicht Alles (C-03) | Für dich, Bei anderen, Zuordnen, Hinweise, Zusagen und Aufgaben; „Maßnahmen“ und „Weitere Hinweise“ im Inventar meinen diese Gruppen | – | HE-01, Inventar |
| E-K0-27 | Zusage des Käufers aus einer Mail (C-04) | Fokus-Thema, nie Kurz prüfen (HE-01, PO-01); Drehbuch K2 öffnet den Entwurf aus Heute; das Board K2-Mail-Zusage gilt nur für den Aufbau | – | DM-01, PO-01, HE-01 |
| E-K0-28 | Wer bestätigt einen Strategie-Teil (C-05) | der Lead der Warengruppe oder ein Commodity Manager im Team (ST-01); die Zeile der Rechte-Ergänzung ist angepasst | – | ST-01, Rechte |
| E-K0-29 | Anfrage an einen neuen Lieferanten nach einer Entscheidung (C-06) | der Commodity Manager, im Demo Jonas Feld | – | SZ-01 |
| E-K0-30 | Briefing in der Demo am Mo 23.11. (C-08) | der automatische Vorlauf bleibt 10 Tage; im Seed hat Jan-Luka das Briefing am Fr 20.11. von Hand gestartet (KI-07 erlaubt Läufe von Hand) | – | DM-01, TE-01 |
| E-K0-31 | Bedeutung von „Von <Gegenüber>“ (C-09) | immer: was das Gegenüber aktiv geteilt hat (AK-01). Was der Lieferant im Wertkonto sieht, steht als Zeile „Was <Lieferant> sieht“ | – | WK-01 |
| E-K0-32 | Designsprache in sich (C-10) | „Fünfzehn Regeln“; Bausteine, deren Board nicht beiliegt, folgen dem ähnlichsten Board (L-Ueberblick, W-Initiative, K6-Strategie) | – | Designsprache |

**Am 24.11. nachentschieden (Jan-Luka: „Empfehlungen übernehmen“):**

| Kennung | Frage | Entscheidung | Folge, wenn anders | Specs |
|---|---|---|---|---|
| E-K0-33 | Segment-Matrix (C-02): BZ-01 und Board K2-Segmente zeigen 2 × 2 („Versorgungsrisiko und Wertbeitrag“: Strategisch, Hebeln, Absichern, Entwickeln), Glossar, Designsprache, SEG-01 und Code 3 × 3 | Die Größe der Matrix ist je Segmentmodell einstellbar (2 × 2 oder 3 × 3), Achsen und Namen je Kunde. Standard bleibt 3 × 3 (Business Impact × Beziehungsqualität); Hollmann nutzt 2 × 2 wie im Board | ein festes Raster für alle Kunden | BZ-01, SEG-01, Designsprache, Glossar |
| E-K0-34 | Monat des Wertberichts (C-07) | Regel aus WB-01: am ersten Montag für den Vormonat, nach dem Monatsabschluss. Im Demo ist am Mo 23.11. der Bericht Oktober noch Entwurf (Frist Mo 30.11.), nach „Monat vorspulen“ der Bericht November | Bericht für den laufenden Monat | WB-01, DM-01 |
| E-K0-35 | Designsprache oder Spec (C-18) | Im Aussehen gilt die Designsprache vor der Spec (CLAUDE.md, Oberfläche, Regel 7); für Inhalt und Verhalten gilt die Rangfolge aus LIESMICH | – | CLAUDE.md |
| E-K0-36 | Push trotz G-1 | Jan-Luka erlaubt am 24.11. wieder den Push des Arbeitsbranchs zu `origin` nach jedem grünen Commit (Sicherung); nie `main`, nie `--force`, weiter kein `gh` und keine GitHub Actions. G-1 ist angepasst | nur lokal | CLAUDE.md |

## Festgelegte Grundregeln (ohne offene Frage, gelten überall)

| Kennung | Regel |
|---|---|
| G-1 | Lokal entwickeln: kein `gh`, keine GitHub Actions; `git push` nur des Arbeitsbranchs zu `origin` nach grünem `pnpm check`, nie `main`, nie `--force` (geändert am 24.11., E-K0-36). Keine Zugangsdaten im Repo; der Modell-Schlüssel steht nur in der lokalen Konfiguration. |
| G-2 | Lieferanten sehen nie private Daten der Käuferseite, und die Käuferseite sieht nie die private Seite des Lieferanten. Durchgesetzt in der Datenbank (Row Level Security), nicht nur in der Oberfläche. |
| G-3 | Wertarten (EBIT, Kostenvermeidung, Cash) werden nie addiert, in keiner Sicht, keinem Export, keinem Satz. |
| G-4 | Claims, Risiko und Vertrag bleiben ausgeschaltet und werden nicht umgesetzt (KN-39 Vertragsleck ebenfalls nicht). |
| G-5 | Bindende Werkzeuge laufen nur mit Bestätigungs-Token eines Menschen. Die Stufe eines Mandats kann Reziproq nur bremsen, nie weiter lassen als Mein Agent. |
| G-6 | Der Code rechnet, das Modell erklärt. Jede gebuchte oder angezeigte Zahl kommt aus der Wert-Engine oder aus Daten; ein Satz mit einer Zahl, die nicht belegt ist, wird nicht angezeigt. |
| G-7 | Jede Nachricht in die Mitte trägt eine Kennzeichnung: Mensch, mit Reziproq oder Reziproq. |
| G-8 | Eine Seite gibt es nur für ein Objekt, eine Entscheidung (Mappe) oder eine Einstellung. Schritte werden Entwürfe in Kurz prüfen, eine Mappe oder ein Abschnitt einer Akte. |
| G-9 | Warengruppen kommen nach dem Lieferantenmanagement. |
| G-10 | Keine Inhalte aus Unterlagen echter Kunden in Seed, Tests oder Texten; nur der Demo-Mandant Hollmann mit synthetischen Daten. |
