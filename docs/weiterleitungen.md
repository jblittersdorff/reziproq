# Weiterleitungen alt → neu

Erzeugt aus `packages/shared/src/route-moves.ts` und dem Routenbaum der App (`pnpm weiterleitungen`); ein Test schlägt fehl, wenn die Datei veraltet ist. Grundlage: NAV-10 2.0, TN-07 und UX-20 TU-07.

- **aktiv** (39): leitet mit 301 vom Server und in der App weiter.
- **geplant** (127): Das genannte Paket baut das Ziel und schaltet die Regel ein; bis dahin bleibt die Seite.
- **bleibt** (133): Die Adresse gilt auch nach NAV-10 2.0.

| Adresse | Neue Adresse | Paket | Stand |
|---|---|---|---|
| `/` | – (Startseite der Person) | NAV-10 | bleibt |
| `/$` | – (Seite nicht gefunden) | PLT-11 | bleibt |
| `/addin/outlook` | – (ohne Rahmen) | IN-04 | bleibt |
| `/agenten` | `/mein-agent` | K1-d | aktiv |
| `/auth/callback` | – (ohne Rahmen) | PLT-01 | bleibt |
| `/b/$token` | – (ohne Rahmen, Bestätigen per Link) | BL-01 | bleibt |
| `/bausteine` | – | UX-20 | bleibt |
| `/betreiber/kunden` | – | PLT-13 | bleibt |
| `/bewertungen` | – (Bewerten ohne Vorausfüllung) | K2-e.5c | bleibt |
| `/bewertungen/$id` | – (Bewerten ohne Vorausfüllung) | K2-e.5c | bleibt |
| `/bewertungen/$id/qualitaet` | – (Bewerten ohne Vorausfüllung) | K2-e.5c | bleibt |
| `/bewertungen/$id/zusammenfassung` | – (Bewerten ohne Vorausfüllung) | K2-e.5c | bleibt |
| `/beziehungen` | – (Seite Lieferanten mit Liste (K2-b.4) und Segmenten) | K1-d | bleibt |
| `/beziehungen/$id` | – (Akte mit drei Sichten) | K2-c | bleibt |
| `/beziehungen/$id/deals/$dealId` | – (Deal (DL-01)) | K5-c.2 | bleibt |
| `/beziehungen/$id/feedback` | – (Feedback als Objekt) | K2-f.1 | bleibt |
| `/beziehungen/$id/gespraech/$commitmentId` | – (Blatt Gesprächspunkte) | K2-d | bleibt |
| `/beziehungen/$id/initiativen/$initiativeId` | – (Initiative (GP-01)) | K4-e.4 | bleibt |
| `/beziehungen/$id/kennzahlen/$kpiId` | – (Blatt Kennzahl-Verlauf) | K2-c | bleibt |
| `/beziehungen/$id/mandat` | – (Mandat (MD-01)) | K2-g.2 | bleibt |
| `/beziehungen/$id/plan` | – (Gemeinsamer Plan (GP-01)) | K4-e.3 | bleibt |
| `/beziehungen/$id/profil` | – (Blatt Profil) | K2-c | bleibt |
| `/beziehungen/$id/schreiben` | – (Blatt Schreiben) | K2-d | bleibt |
| `/beziehungen/$id/spielregeln` | – (Blatt Spielregeln) | K2-c | bleibt |
| `/beziehungen/$id/wert` | – (Wertkonto (WK-01)) | K4-b.4 | bleibt |
| `/demo` | – (Demo-Regie) | K1-g.4 | bleibt |
| `/demo/als/$person` | – (Demo-Sitzung) | K1-b.2 | bleibt |
| `/demo/chat` | – (Vorschau Chat) | K7-d | bleibt |
| `/demo/kalender` | – (Vorschau Kalender) | K7-c | bleibt |
| `/demo/mail` | – (Vorschau Mail) | K7-b.2 | bleibt |
| `/demo/zwei-fenster` | – (Zwei Fenster) | K5-g.2 | bleibt |
| `/design` | `/bausteine` | K1-d.3 | geplant |
| `/einladung/$token` | – (ohne Rahmen) | LP-01 | bleibt |
| `/einladung/$token/name` | – (ohne Rahmen) | LP-01 | bleibt |
| `/einladung/$token/passkey` | – (ohne Rahmen) | LP-01 | bleibt |
| `/einstellungen` | – | NAV-10 | bleibt |
| `/einstellungen/anbindungen` | – | NAV-10 | bleibt |
| `/einstellungen/business-units` | – | NAV-10 | bleibt |
| `/einstellungen/business-units/$id/bearbeiten` | – | NAV-10 | bleibt |
| `/einstellungen/business-units/neu` | – | NAV-10 | bleibt |
| `/einstellungen/daten/import` | – | NAV-10 | bleibt |
| `/einstellungen/daten/import/$batchId` | – | NAV-10 | bleibt |
| `/einstellungen/erinnerungen` | – | NAV-10 | bleibt |
| `/einstellungen/export` | – | NAV-10 | bleibt |
| `/einstellungen/fragebogen` | – | NAV-10 | bleibt |
| `/einstellungen/fragebogen/$kind` | – | NAV-10 | bleibt |
| `/einstellungen/fragebogen/$kind/$questionKey` | – | NAV-10 | bleibt |
| `/einstellungen/fragebogen/$kind/neu` | – | NAV-10 | bleibt |
| `/einstellungen/fragebogen/$kind/vorschau` | – | NAV-10 | bleibt |
| `/einstellungen/geschaeftsjahr` | – | NAV-10 | bleibt |
| `/einstellungen/guv-zeilen` | – | NAV-10 | bleibt |
| `/einstellungen/guv-zeilen/$key/bearbeiten` | – | NAV-10 | bleibt |
| `/einstellungen/guv-zeilen/neu` | – | NAV-10 | bleibt |
| `/einstellungen/hinweise` | – | NAV-10 | bleibt |
| `/einstellungen/kanaele` | – (Kanäle) | K7-f | bleibt |
| `/einstellungen/ki` | – | NAV-10 | bleibt |
| `/einstellungen/ki/agenten` | `/mein-agent` | K1-d | aktiv |
| `/einstellungen/ki/agenten/*` | `/mein-agent` | K1-f.5 | aktiv |
| `/einstellungen/ki/agenten/laeufe/$id` | `/warum/$id` (Warum zum Lauf) | K1-f.5 | aktiv |
| `/einstellungen/organisation` | – | NAV-10 | bleibt |
| `/einstellungen/organisation/$nutzer` | – | NAV-10 | bleibt |
| `/einstellungen/rollen` | – | NAV-10 | bleibt |
| `/einstellungen/segmentmodell` | – | NAV-10 | bleibt |
| `/einstellungen/segmentmodell/gewichte` | – | NAV-10 | bleibt |
| `/einstellungen/segmentmodell/grenzen` | – | NAV-10 | bleibt |
| `/einstellungen/segmentmodell/kriterium/$key` | – | NAV-10 | bleibt |
| `/einstellungen/segmentmodell/raster` | – | NAV-10 | bleibt |
| `/einstellungen/segmentmodell/typ/$pair` | – | NAV-10 | bleibt |
| `/einstellungen/spielregeln` | – | NAV-10 | bleibt |
| `/einstellungen/spielregeln/formate` | – | NAV-10 | bleibt |
| `/einstellungen/spielregeln/formate/$id` | – | NAV-10 | bleibt |
| `/einstellungen/spielregeln/formate/neu` | – | NAV-10 | bleibt |
| `/einstellungen/spielregeln/rechte` | – | NAV-10 | bleibt |
| `/einstellungen/spielregeln/rechte/$id` | – | NAV-10 | bleibt |
| `/einstellungen/spielregeln/rechte/neu` | – | NAV-10 | bleibt |
| `/einstellungen/spielregeln/typ/$typ` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/$id/bearbeiten` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/$id/teilen` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/$id/zusammenlegen` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/bezeichnung` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/freigabeweg` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/hebel` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/import` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/kennzahlen` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/leitfragen` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/neu` | – | NAV-10 | bleibt |
| `/einstellungen/warengruppen/vergabe` | – | NAV-10 | bleibt |
| `/einstellungen/wert` | – | NAV-10 | bleibt |
| `/einstellungen/zielkategorien` | – | NAV-10 | bleibt |
| `/einstellungen/zielkategorien/$key/bearbeiten` | – | NAV-10 | bleibt |
| `/einstellungen/zielkategorien/neu` | – | NAV-10 | bleibt |
| `/einstellungen/zyklus` | – | NAV-10 | bleibt |
| `/erledigt` | – (Erledigt im Hintergrund) | K1-e.3 | bleibt |
| `/feedback` | – (Eigene Fragebögen beantworten) | K2-f.1 | bleibt |
| `/feedback/$id` | – (Eigene Fragebögen beantworten) | K2-f.1 | bleibt |
| `/folien/$meetingId` | – (Folienfenster „Reziproq · Folien“ für den geteilten Bildschirm (E-K3-28)) | K3-e.2 | bleibt |
| `/fragen` | `/heute?frag=1` (öffnet Frag Reziproq) | K1-d | aktiv |
| `/heute` | – (Fokus und Alles) | K1-e | bleibt |
| `/hinweise` | `/heute?ansicht=alles` (Gruppe Hinweise) | K1-e.4 | aktiv |
| `/hinweise/$id` | `/warum/$id` (Warum zum Hinweis) | K1-e.4 | aktiv |
| `/kunden` | – | LIF-02 | bleibt |
| `/kunden/$id` | – (Akte mit drei Sichten (LP-01)) | K5-b.2 | bleibt |
| `/kunden/$id/anfragen/$vid` | – (Anfrage) | K8-e | bleibt |
| `/kunden/$id/beziehung` | `/kunden/$id` (Spielregeln, Feedback und Team in der Akte) | K5-b.2 | aktiv |
| `/kunden/$id/beziehung/feedback` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/beziehung/feedback/$waveId` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/beziehung/feedback/$waveId/einladen` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/beziehung/kontaktpunkte` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/beziehung/spielregeln` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/beziehung/team` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/beziehung/team/bearbeiten` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/deals/$dealId` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/deals/neu` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/eigene-sicht` | `/kunden/$id?sicht=privat#eigene-sicht` (Eigene Sicht in Nur für dich) | K5-b.2 | aktiv |
| `/kunden/$id/eigene-sicht/sicht` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/eigene-sicht/ziele/$objectiveId` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/eigene-sicht/ziele/neu` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/eigene-sicht/zusammenfassung` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/freigabe` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/initiativen` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/initiativen/$initiativeId` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/initiativen/$initiativeId/bearbeiten` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/initiativen/neu` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/scorecard` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/scorecard/$kpiId` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/scorecard/$kpiId/bearbeiten` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/scorecard/$kpiId/wert` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/scorecard/import` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/scorecard/neu` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/scorecard/unterschreiben` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/themen` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/themen/$topicId` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/themen/neu` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/themen/zusammenfuehren` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/versionen` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/vorbereitung` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/vorbereitung/geschaeftsupdate` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/zusagen` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/zusagen/$commitmentId` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/plan/zusagen/neu` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/umsetzung` | `/kunden/$id` (Termine und Zusagen in der Akte) | K5-b.2 | aktiv |
| `/kunden/$id/umsetzung/massnahmen` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/umsetzung/massnahmen/$actionId` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/umsetzung/massnahmen/neu` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/umsetzung/termine` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/umsetzung/termine/$meetingId` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/umsetzung/termine/$meetingId/agenda` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/umsetzung/termine/$meetingId/bearbeiten` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/umsetzung/termine/$meetingId/notiz` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/umsetzung/termine/$meetingId/protokoll` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/umsetzung/termine/neu` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/wirkung` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kunden/$id/wirkung/initiativen/$initiativeId/nutzen` | offen (Seiten unter der Akte, bis ihr Paket sie ersetzt) | K5-b | geplant |
| `/kurz-pruefen` | – (Kurz prüfen) | K1-e.2 | bleibt |
| `/lieferanten` | `/beziehungen` | K1-d | aktiv |
| `/lieferanten/$id` | `/beziehungen/$id` (Überblick mit Jahreszyklus, bis er in der Akte steht (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/aktivitaeten` | `/beziehungen/$id?sicht=privat#verlauf` (Verlauf in Nur für dich) | K2-c.7 | aktiv |
| `/lieferanten/$id/beziehung` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/beziehung/feedback/*` | `/beziehungen/$id/feedback` (Feedback als Objekt) | K2-f.1 | aktiv |
| `/lieferanten/$id/beziehung/feedback/$waveId/einladen` | – (Weitere einladen, von der Feedback-Seite) | K2-f.1 | bleibt |
| `/lieferanten/$id/beziehung/feedback/$waveId/frist` | – (Frist ändern, von der Feedback-Seite) | K2-f.1 | bleibt |
| `/lieferanten/$id/beziehung/feedback/neu` | – (Im Ablauf anpassen (E-K2-41)) | K2-f.2 | bleibt |
| `/lieferanten/$id/beziehung/kontaktpunkte` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/beziehung/kontaktpunkte/$touchpointId` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/beziehung/kontaktpunkte/neu` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/beziehung/spielregeln` | `/beziehungen/$id/spielregeln` (Blatt Spielregeln) | K2-f.3 | aktiv |
| `/lieferanten/$id/beziehung/spielregeln/bearbeiten` | – (Ablauf Bearbeiten, vom Blatt aus) | K2-f.3 | bleibt |
| `/lieferanten/$id/beziehung/spielregeln/teilen` | `/beziehungen/$id/spielregeln#teilen` (Blatt Spielregeln, Teilen mit Token) | K2-f.3 | aktiv |
| `/lieferanten/$id/beziehung/spielregeln/vorschlag` | – (Vorschlag aus dem Segment, vom Blatt aus) | K2-f.3 | bleibt |
| `/lieferanten/$id/beziehung/team` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/beziehung/team/bearbeiten` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/beziehung/team/einladen` | `/beziehungen/$id/profil#team` (Einladung als Entwurf aus dem Profil-Blatt) | K2-f.4 | aktiv |
| `/lieferanten/$id/beziehung/team/sro` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/plan` | `/beziehungen/$id/plan` (Gemeinsamer Plan (GP-01)) | K4-e.6 | aktiv |
| `/lieferanten/$id/plan/freigabe` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/initiativen` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/initiativen/$initiativeId` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/initiativen/$initiativeId/bearbeiten` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/initiativen/neu` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/scorecard` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/scorecard/$kpiId` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/scorecard/$kpiId/bearbeiten` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/scorecard/$kpiId/wert` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/scorecard/import` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/scorecard/neu` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/scorecard/unterschreiben` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/themen` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/themen/$topicId` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/themen/neu` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/themen/uebernehmen` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/themen/zusammenfuehren` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/versionen` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/vorbereitung` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/vorbereitung/geschaeftsupdate` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/zusagen` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/zusagen/$commitmentId` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/plan/zusagen/neu` | `/beziehungen/$id/plan` (Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/strategie` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/lieferantenplan` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/lieferantenplan/beitraege/neu` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/lieferantenplan/beitrag/$contributionId` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/lieferantenplan/freigabe` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/lieferantenplan/themen/$topicId/bearbeiten` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/lieferantenplan/themen/neu` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/lieferantenplan/versionen` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/lieferantenplan/ziele/$objectiveId/bearbeiten` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/lieferantenplan/ziele/neu` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/lieferantenplan/zusammenfassung/bearbeiten` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/profil` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/profil/bearbeiten` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/profil/einschaetzung` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/profil/geschaeftsleitung` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/profil/kennzahlen/$kennzahl` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/profil/kennzahlen/import` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/profil/kennzahlen/neu` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/profil/unternehmen` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/profil/zuordnung` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/segmentierung/*` | `/mappe/segment/$id` (Segment-Mappe) | K2-e.5b | aktiv |
| `/lieferanten/$id/strategie/spend` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/spend/$eintrag` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/spend/neu` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/strategie/warengruppen` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/umsetzung` | `/beziehungen/$id` (Termine in der Akte) | K3-a.2 | aktiv |
| `/lieferanten/$id/umsetzung/massnahmen` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/umsetzung/massnahmen/$actionId` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/umsetzung/massnahmen/neu` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/umsetzung/termine` | `/beziehungen/$id` (Termine in der Akte) | K3-a.2 | aktiv |
| `/lieferanten/$id/umsetzung/termine/$meetingId` | `/termine/$meetingId` (Termin als Objekt (TE-01)) | K3-a.2 | aktiv |
| `/lieferanten/$id/umsetzung/termine/$meetingId/*` | `/termine/$meetingId` (Notiz und Protokoll in Im Termin und Danach) | K3-e.4b | aktiv |
| `/lieferanten/$id/umsetzung/termine/$meetingId/agenda` | `/termine/$meetingId` (Agenda in Vorbereiten (K3-c)) | K3-e.4b | aktiv |
| `/lieferanten/$id/umsetzung/termine/$meetingId/bearbeiten` | offen (Kopf des Termins) | K3-b | geplant |
| `/lieferanten/$id/umsetzung/termine/neu` | offen (Termin anlegen) | K3-b | geplant |
| `/lieferanten/$id/wirkung/*` | `/beziehungen/$id/wert` (Wertkonto statt Brücke und Ergebnisse je Initiative) | K4-b.5 | aktiv |
| `/lieferanten/$id/wirkung/initiativen/$initiativeId` | `/beziehungen/$id/initiativen/$initiativeId` (Wirkung bearbeiten, bis die Initiative es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/wirkung/initiativen/$initiativeId/baseline` | `/beziehungen/$id/initiativen/$initiativeId` (Wirkung bearbeiten, bis die Initiative es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/wirkung/initiativen/$initiativeId/einrichten` | `/beziehungen/$id/initiativen/$initiativeId` (Wirkung bearbeiten, bis die Initiative es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/wirkung/initiativen/$initiativeId/freigabe` | `/beziehungen/$id/initiativen/$initiativeId` (Wirkung bearbeiten, bis die Initiative es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/wirkung/initiativen/$initiativeId/import` | `/beziehungen/$id/initiativen/$initiativeId` (Wirkung bearbeiten, bis die Initiative es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/wirkung/initiativen/$initiativeId/monat` | `/beziehungen/$id/initiativen/$initiativeId` (Wirkung bearbeiten, bis die Initiative es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/wirkung/initiativen/$initiativeId/reifegrad` | `/beziehungen/$id/initiativen/$initiativeId` (Wirkung bearbeiten, bis die Initiative es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/wirkung/initiativen/$initiativeId/savings` | `/beziehungen/$id/initiativen/$initiativeId` (Wirkung bearbeiten, bis die Initiative es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/wirkung/initiativen/$initiativeId/teilung` | `/beziehungen/$id/initiativen/$initiativeId` (Wirkung bearbeiten, bis die Initiative es kann (E-K4-30)) | offen | geplant |
| `/lieferanten/$id/wirkung/wertpotenziale` | `/beziehungen/$id/wert` (Potenziale im Wertkonto) | K4-d.5 | aktiv |
| `/lieferanten/$id/zyklus/archiv` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/zyklus/neu` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/zyklus/start` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/$id/zyklus/termin` | offen (Pflege, aus der Akte erreichbar) | offen | geplant |
| `/lieferanten/importieren` | offen | K2-b | geplant |
| `/lieferanten/neu` | offen | K2-b | geplant |
| `/mappe/$art/$id` | – (Fokus-Mappe) | K1-e.4 | bleibt |
| `/mein-agent` | – (Mein Agent) | K1-f.3 | bleibt |
| `/mein-tag` | `/heute` | K1-d | aktiv |
| `/mein-tag/eingang` | `/heute?ansicht=alles` (Gruppe Zuordnen) | K1-e.3 | aktiv |
| `/menu` | – | PLT-11 | bleibt |
| `/moderation/$meetingId` | – (Präsentationsmodus, Moderatoransicht im Vollbild (PR-01)) | K3-e.2 | bleibt |
| `/portfolio` | `/beziehungen?linse=segmente` (Linse Segmente) | K2-b | aktiv |
| `/portfolio/fokus` | – (Fokus setzen) | K2-e.5c | bleibt |
| `/portfolio/fokus/$id` | – (Fokus setzen) | K2-e.5c | bleibt |
| `/portfolio/matrix` | – (bis zu den Warengruppen (G-9)) | K2-e.5c | bleibt |
| `/portfolio/offen` | `/beziehungen?linse=segmente` (Klären und Rundenkarte) | K2-e.5c | aktiv |
| `/portfolio/runden` | `/beziehungen?linse=segmente#runde` (Bewertungsrunde) | K2-e.5c | aktiv |
| `/portfolio/runden/$id` | – (Runde anlegen und ändern) | K2-e.5c | bleibt |
| `/portfolio/runden/$id/bewertende` | – (Runde anlegen und ändern) | K2-e.5c | bleibt |
| `/portfolio/runden/$id/lieferanten` | – (Runde anlegen und ändern) | K2-e.5c | bleibt |
| `/portfolio/runden/$id/nachnominieren` | – (Runde anlegen und ändern) | K2-e.5c | bleibt |
| `/portfolio/runden/$id/name` | – (Runde anlegen und ändern) | K2-e.5c | bleibt |
| `/portfolio/runden/$id/pruefen` | – (Runde anlegen und ändern) | K2-e.5c | bleibt |
| `/portfolio/runden/neu` | – (Runde anlegen und ändern) | K2-e.5c | bleibt |
| `/portfolio/zyklen` | – (bis K3) | K2-e.5c | bleibt |
| `/profil` | – | PLT-09 | bleibt |
| `/profil/benachrichtigungen` | – | PLT-09 | bleibt |
| `/profil/sprache` | – | PLT-09 | bleibt |
| `/sprache` | – (Sprache) | K7-e | bleibt |
| `/start` | `/heute` | K1-d | aktiv |
| `/start/faellig` | `/heute?ansicht=alles` (beim Käufer schon Alles) | K5-b | geplant |
| `/start/massnahmen` | `/heute?ansicht=alles` (Zusagen und Aufgaben) | K5-b | geplant |
| `/styleguide` | `/bausteine` | K1-d.3 | geplant |
| `/termine/$meetingId` | – (Termin mit drei Phasen) | K3-a.2 | bleibt |
| `/termine/$meetingId/deck` | – (Deck (DK-01)) | K3-d.3 | bleibt |
| `/uebersicht` | `/wert` | K1-d | aktiv |
| `/uebersicht/ergebnisse` | `/wert` (Ergebnisse (WK-01)) | K4-b.5 | aktiv |
| `/uebersicht/wertpotenziale` | `/wert` (Wertfinder in Ergebnisse) | K4-d.5 | aktiv |
| `/umfrage/$token` | – (ohne Rahmen) | PUL-01 | bleibt |
| `/warengruppen` | – | WG-01 | bleibt |
| `/warengruppen/$id` | – | WG-01 | bleibt |
| `/warengruppen/$id/hypothesen/$code` | – (Hypothese) | K8-a | bleibt |
| `/warengruppen/$id/review/$reviewId` | `/warengruppen/$id/strategie` (Strategie (ST-01)) | K6-b.3 | aktiv |
| `/warengruppen/$id/segmentierung` | – | WG-18 | bleibt |
| `/warengruppen/$id/strategie` | – (Strategie in vier Teilen (ST-01)) | K6-a | bleibt |
| `/warengruppen/$id/strategie/$step` | `/warengruppen/$id/strategie` (Strategie in vier Teilen (ST-01)) | K6-b.3 | aktiv |
| `/warengruppen/$id/vergaben/$vid` | – (Vergabe) | K8-d | bleibt |
| `/warum/$id` | – (Warum) | K1-e.4 | bleibt |
| `/wert` | – (seit K4-b.3 Ergebnisse nach WK-01) | K1-d | bleibt |
| `/wert/bericht/$monat` | – (Wertbericht (WB-01)) | K4-f.2 | bleibt |
| `/wirkung` | `/wert` | K1-d | aktiv |
| `/wirkung/freigaben` | `/wert` (Ergebnisse (WK-01)) | K4-c.5 | aktiv |
| `/wirkung/freigaben/$validationId` | `/mappe/wert/$validationId` (Mappe Wirkung freigeben (WK-01)) | K4-c.5 | aktiv |
