// NAV-10 2.0, TN-07, UX-20 TU-07 (K1-d): Tabelle alt → neu für jede Adresse der App. Grundlage ist
// der Routenbaum (apps/web/src/routeTree.gen.ts); ein Test prüft, dass jede Route genau einer Regel
// folgt, und erzeugt daraus docs/weiterleitungen.md.
//
// - aktiv: Die alte Adresse leitet weiter, mit 301 vom Server und in der App. Das Ziel besteht.
// - geplant: Das Paket, das das Ziel baut, schaltet die Regel ein (K0, B-13). Bis dahin bleibt die
//   alte Seite, wie sie ist.
// - bleibt: Die Adresse gilt auch nach NAV-10 2.0.
//
// Muster wie im Routenbaum: `$name` ist ein Abschnitt, `*` am Ende beliebig viele weitere (auch
// keiner). Die erste passende Regel gilt, deshalb stehen genaue Regeln vor allgemeinen.

export type RouteMoveStatus = 'aktiv' | 'geplant' | 'bleibt';

export interface RouteMove {
  from: string;
  /** Ziel mit denselben Parametern (`$name`, `*`); null, solange das Paket es noch festlegt */
  to: string | null;
  /** Paket, das die Regel einschaltet oder die Adresse gebaut hat */
  package: string;
  status: RouteMoveStatus;
  note?: string;
}

const move = (
  from: string,
  to: string | null,
  pkg: string,
  status: RouteMoveStatus,
  note?: string,
): RouteMove => ({ from, to, package: pkg, status, ...(note ? { note } : {}) });

export const routeMoves: readonly RouteMove[] = [
  // Neue Hauptadressen (K1-d); ihre Seiten kommen mit K1-e (Heute), K2-b, K4-b und K1-f.
  move('/heute', '/heute', 'K1-e', 'bleibt', 'Fokus und Alles'),
  move(
    '/beziehungen',
    '/beziehungen',
    'K1-d',
    'bleibt',
    'Seite Lieferanten mit Liste (K2-b.4) und Segmenten',
  ),
  move('/beziehungen/$id', '/beziehungen/$id', 'K2-c', 'bleibt', 'Akte mit drei Sichten'),
  move('/beziehungen/$id/profil', '/beziehungen/$id/profil', 'K2-c', 'bleibt', 'Blatt Profil'),
  move('/beziehungen/$id/mandat', '/beziehungen/$id/mandat', 'K2-g.2', 'bleibt', 'Mandat (MD-01)'),
  move('/beziehungen/$id/wert', '/beziehungen/$id/wert', 'K4-b.4', 'bleibt', 'Wertkonto (WK-01)'),
  move(
    '/beziehungen/$id/plan',
    '/beziehungen/$id/plan',
    'K4-e.3',
    'bleibt',
    'Gemeinsamer Plan (GP-01)',
  ),
  move(
    '/beziehungen/$id/initiativen/$initiativeId',
    '/beziehungen/$id/initiativen/$initiativeId',
    'K4-e.4',
    'bleibt',
    'Initiative (GP-01)',
  ),
  move('/termine/$meetingId', '/termine/$meetingId', 'K3-a.2', 'bleibt', 'Termin mit drei Phasen'),
  move('/termine/$meetingId/deck', '/termine/$meetingId/deck', 'K3-d.3', 'bleibt', 'Deck (DK-01)'),
  move(
    '/moderation/$meetingId',
    '/moderation/$meetingId',
    'K3-e.2',
    'bleibt',
    'Präsentationsmodus, Moderatoransicht im Vollbild (PR-01)',
  ),
  move(
    '/folien/$meetingId',
    '/folien/$meetingId',
    'K3-e.2',
    'bleibt',
    'Folienfenster „Reziproq · Folien“ für den geteilten Bildschirm (E-K3-28)',
  ),
  move(
    '/beziehungen/$id/feedback',
    '/beziehungen/$id/feedback',
    'K2-f.1',
    'bleibt',
    'Feedback als Objekt',
  ),
  move(
    '/beziehungen/$id/schreiben',
    '/beziehungen/$id/schreiben',
    'K2-d',
    'bleibt',
    'Blatt Schreiben',
  ),
  move(
    '/beziehungen/$id/gespraech/$commitmentId',
    '/beziehungen/$id/gespraech/$commitmentId',
    'K2-d',
    'bleibt',
    'Blatt Gesprächspunkte',
  ),
  move(
    '/beziehungen/$id/spielregeln',
    '/beziehungen/$id/spielregeln',
    'K2-c',
    'bleibt',
    'Blatt Spielregeln',
  ),
  move(
    '/beziehungen/$id/kennzahlen/$kpiId',
    '/beziehungen/$id/kennzahlen/$kpiId',
    'K2-c',
    'bleibt',
    'Blatt Kennzahl-Verlauf',
  ),
  move('/wert', '/wert', 'K1-d', 'bleibt', 'seit K4-b.3 Ergebnisse nach WK-01'),
  move('/wert/bericht/$monat', '/wert/bericht/$monat', 'K4-f.2', 'bleibt', 'Wertbericht (WB-01)'),
  move('/mein-agent', '/mein-agent', 'K1-f.3', 'bleibt', 'Mein Agent'),
  // DM-01, E-K0-05 (K1-b.2): Demo-Sitzung je Person, nur im Demo-Mandanten
  move('/demo/als/$person', '/demo/als/$person', 'K1-b.2', 'bleibt', 'Demo-Sitzung'),
  move('/demo', '/demo', 'K1-g.4', 'bleibt', 'Demo-Regie'),
  // SI-01 (K5-g.2): Zwei Fenster, nur im Demo-Mandanten
  move('/demo/zwei-fenster', '/demo/zwei-fenster', 'K5-g.2', 'bleibt', 'Zwei Fenster'),
  // KA-01 (K7-b.2, K7-c): Kanäle als Vorschau, nur im Demo-Mandanten
  move('/demo/mail', '/demo/mail', 'K7-b.2', 'bleibt', 'Vorschau Mail'),
  move('/demo/kalender', '/demo/kalender', 'K7-c', 'bleibt', 'Vorschau Kalender'),
  move('/demo/chat', '/demo/chat', 'K7-d', 'bleibt', 'Vorschau Chat'),
  // KA-01 (K7-e): Sprache, zuerst nur mobil
  move('/sprache', '/sprache', 'K7-e', 'bleibt', 'Sprache'),
  // KA-01 (K7-f): was Reziproq in welchem Kanal darf
  move('/einstellungen/kanaele', '/einstellungen/kanaele', 'K7-f', 'bleibt', 'Kanäle'),
  // WT-01 (K8-a.3): Hypothese der geltenden Strategie einer Warengruppe
  move(
    '/warengruppen/$id/hypothesen/$code',
    '/warengruppen/$id/hypothesen/$code',
    'K8-a',
    'bleibt',
    'Hypothese',
  ),
  // VG-01 (K8-e.3): Anfrage eines Kunden beim Lieferanten
  move('/kunden/$id/anfragen/$vid', '/kunden/$id/anfragen/$vid', 'K8-e', 'bleibt', 'Anfrage'),
  // VG-01 (K8-d.2): Vergabe einer Warengruppe
  move(
    '/warengruppen/$id/vergaben/$vid',
    '/warengruppen/$id/vergaben/$vid',
    'K8-d',
    'bleibt',
    'Vergabe',
  ),
  move('/kurz-pruefen', '/kurz-pruefen', 'K1-e.2', 'bleibt', 'Kurz prüfen'),
  move('/erledigt', '/erledigt', 'K1-e.3', 'bleibt', 'Erledigt im Hintergrund'),
  move('/warum/$id', '/warum/$id', 'K1-e.4', 'bleibt', 'Warum'),
  move('/mappe/$art/$id', '/mappe/$art/$id', 'K1-e.4', 'bleibt', 'Fokus-Mappe'),

  // Aktiv seit K1-d
  move('/mein-tag', '/heute', 'K1-d', 'aktiv'),
  move('/start', '/heute', 'K1-d', 'aktiv'),
  move('/uebersicht', '/wert', 'K1-d', 'aktiv'),
  move('/lieferanten', '/beziehungen', 'K1-d', 'aktiv'),
  move('/agenten', '/mein-agent', 'K1-d', 'aktiv'),
  move('/einstellungen/ki/agenten', '/mein-agent', 'K1-d', 'aktiv'),
  // Frag Reziproq ist eine Überlagerung (E-K0-01); ?frag öffnet sie, q, lieferant und kunde bleiben.
  move('/fragen', '/heute?frag=1', 'K1-d', 'aktiv', 'öffnet Frag Reziproq'),
  // Leitete schon in der App auf die Übersicht weiter (PNL-10); Sicht und Geschäftsjahr bleiben.
  move('/wirkung', '/wert', 'K1-d', 'aktiv'),

  // Heute (HE-01): Alle Aufgaben, Maßnahmen, Hinweise und Neu eingegangen gehen in die Ansicht Alles.
  // Neu eingegangen geht seit K1-e.3 in Heute auf: Zuordnungen in Kurz prüfen, „Heute selbst
  // zugeordnet“ in Erledigt, „Wie Termine ankommen“ unter Anbindungen. Die Hinweise gehen seit K1-e.4
  // in Alles (Liste) und Warum (ein Hinweis) auf. Alle
  // Aufgaben und Maßnahmen braucht der Start der Lieferantenseite bis K5-b; der Käufer erreicht sie
  // von Heute aus nicht mehr.
  move('/mein-tag/eingang', '/heute?ansicht=alles', 'K1-e.3', 'aktiv', 'Gruppe Zuordnen'),
  move('/start/faellig', '/heute?ansicht=alles', 'K5-b', 'geplant', 'beim Käufer schon Alles'),
  move('/start/massnahmen', '/heute?ansicht=alles', 'K5-b', 'geplant', 'Zusagen und Aufgaben'),
  move('/hinweise', '/heute?ansicht=alles', 'K1-e.4', 'aktiv', 'Gruppe Hinweise'),
  move('/hinweise/$id', '/warum/$id', 'K1-e.4', 'aktiv', 'Warum zum Hinweis'),

  // Mein Agent (MA-01); eigene Agenten entfallen (E-K0-13).
  // MA-01 T1-MA5 (K1-f.5): keine Seite Agenten mehr; der Lauf steht im Warum (K1-e.4), eigene
  // Agenten sind aus (E-K0-13)
  move('/einstellungen/ki/agenten/laeufe/$id', '/warum/$id', 'K1-f.5', 'aktiv', 'Warum zum Lauf'),
  move('/einstellungen/ki/agenten/*', '/mein-agent', 'K1-f.5', 'aktiv'),

  // Bausteine: eine Seite statt drei; eigener kleiner Schritt K1-d.3 (steht nicht im Paket K1-d)
  move('/bausteine', '/bausteine', 'UX-20', 'bleibt'),
  move('/design', '/bausteine', 'K1-d.3', 'geplant'),
  move('/styleguide', '/bausteine', 'K1-d.3', 'geplant'),

  // Beziehungen (BZ-01) und Akte (AK-01)
  move('/lieferanten/neu', null, 'K2-b', 'geplant'),
  move(
    '/beziehungen/$id/deals/$dealId',
    '/beziehungen/$id/deals/$dealId',
    'K5-c.2',
    'bleibt',
    'Deal (DL-01)',
  ),
  move('/lieferanten/importieren', null, 'K2-b', 'geplant'),
  // E-K2-12 (K2-c.7): Alte Seiten, deren Inhalt samt Funktionen in der Akte steht, leiten weiter.
  move(
    '/lieferanten/$id/aktivitaeten',
    '/beziehungen/$id?sicht=privat#verlauf',
    'K2-c.7',
    'aktiv',
    'Verlauf in Nur für dich',
  ),
  // Die übrigen bleiben aus der Akte erreichbar, bis ihr Paket sie ersetzt (E-K2-12).
  // K4-c.6: Die Zielkarte (AW-01) steht im Wertkonto. E-K4-30 (K4-e.6): Der Überblick bleibt, weil
  // nur er den Jahreszyklus mit „JBP-Termin setzen“ und „Nächsten Zyklus starten“ hat; die Adresse ist
  // auch das Gerüst der Seiten darunter (route.tsx). Kein Paket des Plans nennt den Umzug bisher.
  move(
    '/lieferanten/$id',
    '/beziehungen/$id',
    'offen',
    'geplant',
    'Überblick mit Jahreszyklus, bis er in der Akte steht (E-K4-30)',
  ),
  // TE-01, E-K3-10 (K3-a.2): Der Termin ist ein Objekt unter /termine/<id>; die Liste steht in der
  // Akte („Nächste Wochen“). Neu und Bearbeiten bleiben bis zu ihren Paketen. K3-e.4b: Agenda (in
  // Vorbereiten seit K3-c), Notiz und Protokoll (Im Termin und Danach, PR-01) leiten zum Termin.
  move('/lieferanten/$id/umsetzung', '/beziehungen/$id', 'K3-a.2', 'aktiv', 'Termine in der Akte'),
  move(
    '/lieferanten/$id/umsetzung/termine',
    '/beziehungen/$id',
    'K3-a.2',
    'aktiv',
    'Termine in der Akte',
  ),
  move('/lieferanten/$id/umsetzung/termine/neu', null, 'K3-b', 'geplant', 'Termin anlegen'),
  move(
    '/lieferanten/$id/umsetzung/termine/$meetingId',
    '/termine/$meetingId',
    'K3-a.2',
    'aktiv',
    'Termin als Objekt (TE-01)',
  ),
  move(
    '/lieferanten/$id/umsetzung/termine/$meetingId/bearbeiten',
    null,
    'K3-b',
    'geplant',
    'Kopf des Termins',
  ),
  move(
    '/lieferanten/$id/umsetzung/termine/$meetingId/agenda',
    '/termine/$meetingId',
    'K3-e.4b',
    'aktiv',
    'Agenda in Vorbereiten (K3-c)',
  ),
  move(
    '/lieferanten/$id/umsetzung/termine/$meetingId/*',
    '/termine/$meetingId',
    'K3-e.4b',
    'aktiv',
    'Notiz und Protokoll in Im Termin und Danach',
  ),
  // GP-01, E-K4-30 (K4-e.6): Der Einstieg leitet auf den Gemeinsamen Plan. Die Seiten zum Bearbeiten
  // (Themen, Initiativen mit Meilensteinen, Status und Kommentaren, Freigaben und neue Version,
  // frühere Versionen, Scorecard, Zusagen, Vorbereitung) bleiben, bis der Plan selbst bearbeitet;
  // Plan und Initiative führen zu ihnen
  move(
    '/lieferanten/$id/plan',
    '/beziehungen/$id/plan',
    'K4-e.6',
    'aktiv',
    'Gemeinsamer Plan (GP-01)',
  ),
  move(
    '/lieferanten/$id/plan/*',
    '/beziehungen/$id/plan',
    'offen',
    'geplant',
    'Bearbeiten, bis der Gemeinsame Plan es kann (E-K4-30)',
  ),
  // E-K4-11 (K4-b.5): Brücke, Ergebnisse je Initiative und der Einstieg leiten auf das Wertkonto.
  // E-K4-30 (K4-e.6): Die Wirkung einer Initiative (einrichten, Baseline, Reifegrad, Monate,
  // Teilung) bleibt, bis die Initiative im Gemeinsamen Plan sie bearbeitet; sie führt mit
  // „Wirkung im Detail“ dorthin
  move(
    '/lieferanten/$id/wirkung/initiativen/$initiativeId/*',
    '/beziehungen/$id/initiativen/$initiativeId',
    'offen',
    'geplant',
    'Wirkung bearbeiten, bis die Initiative es kann (E-K4-30)',
  ),
  move(
    '/lieferanten/$id/wirkung/wertpotenziale',
    '/beziehungen/$id/wert',
    'K4-d.5',
    'aktiv',
    'Potenziale im Wertkonto',
  ),
  move(
    '/lieferanten/$id/wirkung/*',
    '/beziehungen/$id/wert',
    'K4-b.5',
    'aktiv',
    'Wertkonto statt Brücke und Ergebnisse je Initiative',
  ),
  // E-K2-32 (K2-e.5b): die Segment-Mappe übernimmt Segmentierung, Konsolidieren und Kriterien
  move(
    '/lieferanten/$id/strategie/segmentierung/*',
    '/mappe/segment/$id',
    'K2-e.5b',
    'aktiv',
    'Segment-Mappe',
  ),
  // AK-01 (K2-f.1): Liste und Welle leiten auf das Objekt Feedback. Einladen und Frist der laufenden
  // Welle bleiben, die Feedback-Seite führt für SRO und Admins zu ihnen. E-K2-41 (K2-f.2): Der Ablauf
  // „Neue Welle“ bleibt nur für „Im Ablauf anpassen“ eines Entwurfs von Reziproq (?entwurf=)
  move(
    '/lieferanten/$id/beziehung/feedback/neu',
    '/lieferanten/$id/beziehung/feedback/neu',
    'K2-f.2',
    'bleibt',
    'Im Ablauf anpassen (E-K2-41)',
  ),
  move(
    '/lieferanten/$id/beziehung/feedback/$waveId/einladen',
    '/lieferanten/$id/beziehung/feedback/$waveId/einladen',
    'K2-f.1',
    'bleibt',
    'Weitere einladen, von der Feedback-Seite',
  ),
  move(
    '/lieferanten/$id/beziehung/feedback/$waveId/frist',
    '/lieferanten/$id/beziehung/feedback/$waveId/frist',
    'K2-f.1',
    'bleibt',
    'Frist ändern, von der Feedback-Seite',
  ),
  move(
    '/lieferanten/$id/beziehung/feedback/*',
    '/beziehungen/$id/feedback',
    'K2-f.1',
    'aktiv',
    'Feedback als Objekt',
  ),
  // AK-01 (K2-f.4, E-K2-47): Einladen geht im Profil-Blatt am Ansprechpartner; Reziproq schreibt den
  // Entwurf, er öffnet sich in Kurz prüfen. Abweichung von AK-01 (Ziel Kurz prüfen), weil es den
  // Entwurf erst nach „Einladen“ gibt
  move(
    '/lieferanten/$id/beziehung/team/einladen',
    '/beziehungen/$id/profil#team',
    'K2-f.4',
    'aktiv',
    'Einladung als Entwurf aus dem Profil-Blatt',
  ),
  // AK-01 (K2-f.3, E-K2-45): Übersicht und Teilen leiten ins Blatt Spielregeln (Teilen auf „So sieht
  // <Lieferant> es“); Freigeben geht über Kurz prüfen (E-K2-43). Bearbeiten und Vorschlag bleiben
  // als Ablauf, das Blatt führt hin.
  move(
    '/lieferanten/$id/beziehung/spielregeln/teilen',
    '/beziehungen/$id/spielregeln#teilen',
    'K2-f.3',
    'aktiv',
    'Blatt Spielregeln, Teilen mit Token',
  ),
  move(
    '/lieferanten/$id/beziehung/spielregeln/bearbeiten',
    '/lieferanten/$id/beziehung/spielregeln/bearbeiten',
    'K2-f.3',
    'bleibt',
    'Ablauf Bearbeiten, vom Blatt aus',
  ),
  move(
    '/lieferanten/$id/beziehung/spielregeln/vorschlag',
    '/lieferanten/$id/beziehung/spielregeln/vorschlag',
    'K2-f.3',
    'bleibt',
    'Vorschlag aus dem Segment, vom Blatt aus',
  ),
  move(
    '/lieferanten/$id/beziehung/spielregeln',
    '/beziehungen/$id/spielregeln',
    'K2-f.3',
    'aktiv',
    'Blatt Spielregeln',
  ),
  // Pflege (Zusagen und Aufgaben, Team, Kontaktpunkte, Profil, Spend, Lieferantenplan,
  // Warengruppen, Jahreszyklus): Der Plan nennt dafür noch kein Paket.
  move('/lieferanten/$id/*', null, 'offen', 'geplant', 'Pflege, aus der Akte erreichbar'),
  move('/portfolio', '/beziehungen?linse=segmente', 'K2-b', 'aktiv', 'Linse Segmente'),
  // E-K2-31, E-K2-33, E-K2-34 (K2-e.5c): die Liste der Runden und die offenen Entscheidungen haben
  // ihr Zuhause in der Linse Segmente; die Seite einer Runde und der Ablauf bleiben zum Anlegen und
  // Ändern, Fokuslieferanten bleiben (nur dort Fokus setzen), Matrix mit Filtern bis zu den
  // Warengruppen (G-9), Stand der Zyklen bis K3
  move(
    '/portfolio/runden',
    '/beziehungen?linse=segmente#runde',
    'K2-e.5c',
    'aktiv',
    'Bewertungsrunde',
  ),
  move(
    '/portfolio/offen',
    '/beziehungen?linse=segmente',
    'K2-e.5c',
    'aktiv',
    'Klären und Rundenkarte',
  ),
  move(
    '/portfolio/runden/*',
    '/portfolio/runden/*',
    'K2-e.5c',
    'bleibt',
    'Runde anlegen und ändern',
  ),
  move('/portfolio/fokus/*', '/portfolio/fokus/*', 'K2-e.5c', 'bleibt', 'Fokus setzen'),
  move(
    '/portfolio/matrix',
    '/portfolio/matrix',
    'K2-e.5c',
    'bleibt',
    'bis zu den Warengruppen (G-9)',
  ),
  move('/portfolio/zyklen', '/portfolio/zyklen', 'K2-e.5c', 'bleibt', 'bis K3'),
  // E-K2-31 (K2-e.5c): Die Seite einer Bewertung bleibt für das Bewerten selbst
  move('/bewertungen/*', '/bewertungen/*', 'K2-e.5c', 'bleibt', 'Bewerten ohne Vorausfüllung'),
  // AK-01 (K2-f.1): Antworten in der App bleiben; die Feedback-Seite führt dorthin
  move('/feedback/*', '/feedback/*', 'K2-f.1', 'bleibt', 'Eigene Fragebögen beantworten'),

  // Wert (WK-01, WB-01)
  move('/uebersicht/ergebnisse', '/wert', 'K4-b.5', 'aktiv', 'Ergebnisse (WK-01)'),
  // K4-d.5: Der Wertfinder über alle steht in Ergebnisse (Punkt Potenzial, Vorlage Uebersicht)
  move('/uebersicht/wertpotenziale', '/wert', 'K4-d.5', 'aktiv', 'Wertfinder in Ergebnisse'),
  // K4-c.5 (E-K4-15, E-K4-18): Die Mappe öffnet auch über die Anfrage; die Liste ist Ergebnisse
  move(
    '/wirkung/freigaben/$validationId',
    '/mappe/wert/$validationId',
    'K4-c.5',
    'aktiv',
    'Mappe Wirkung freigeben (WK-01)',
  ),
  move('/wirkung/freigaben', '/wert', 'K4-c.5', 'aktiv', 'Ergebnisse (WK-01)'),

  // Warengruppen (ST-01, nach K5-g, G-9)
  move('/warengruppen', '/warengruppen', 'WG-01', 'bleibt'),
  move(
    '/warengruppen/$id/strategie',
    '/warengruppen/$id/strategie',
    'K6-a',
    'bleibt',
    'Strategie in vier Teilen (ST-01)',
  ),
  // E-K6-7 (K6-b.3): Die zehn Schritte und das Review sind in der Strategie in vier Teilen
  // aufgegangen; die alten Adressen führen auf die Strategie der Warengruppe
  move(
    '/warengruppen/$id/strategie/$step',
    '/warengruppen/$id/strategie',
    'K6-b.3',
    'aktiv',
    'Strategie in vier Teilen (ST-01)',
  ),
  move(
    '/warengruppen/$id/review/$reviewId',
    '/warengruppen/$id/strategie',
    'K6-b.3',
    'aktiv',
    'Strategie (ST-01)',
  ),
  // Die Segmentierung je Warengruppe (WG-18) bleibt: Segmente kommen aus der Bewertungsrunde (ST-01)
  move('/warengruppen/$id/segmentierung', '/warengruppen/$id/segmentierung', 'WG-18', 'bleibt'),
  move('/warengruppen/$id', '/warengruppen/$id', 'WG-01', 'bleibt'),

  // Lieferantenseite (LP-01): Kunden und Akte des Kunden bleiben, Unterseiten folgen mit K5-b.
  move('/kunden', '/kunden', 'LIF-02', 'bleibt'),
  move('/kunden/$id', '/kunden/$id', 'K5-b.2', 'bleibt', 'Akte mit drei Sichten (LP-01)'),
  // LP-01 (K5-b.2, T5-06): Die Akte ersetzt den Überblick und die Reiter. Bereiche, deren Seiten die
  // Akte zeigt oder verlinkt, leiten auf sie; die übrigen Seiten bleiben aus der Akte erreichbar, bis
  // ihr Paket sie ersetzt (wie E-K2-12 beim Käufer). Der Plan behält seine Übersicht (Freigabe,
  // Themen, Initiativen, Scorecard, Vorbereitung), bis der Gemeinsame Plan beim Lieferanten kommt.
  move(
    '/kunden/$id/beziehung',
    '/kunden/$id',
    'K5-b.2',
    'aktiv',
    'Spielregeln, Feedback und Team in der Akte',
  ),
  move(
    '/kunden/$id/umsetzung',
    '/kunden/$id',
    'K5-b.2',
    'aktiv',
    'Termine und Zusagen in der Akte',
  ),
  move(
    '/kunden/$id/eigene-sicht',
    '/kunden/$id?sicht=privat#eigene-sicht',
    'K5-b.2',
    'aktiv',
    'Eigene Sicht in Nur für dich',
  ),
  move(
    '/kunden/$id/*',
    null,
    'K5-b',
    'geplant',
    'Seiten unter der Akte, bis ihr Paket sie ersetzt',
  ),

  // Ohne Änderung
  move('/', '/', 'NAV-10', 'bleibt', 'Startseite der Person'),
  move('/$', '/$', 'PLT-11', 'bleibt', 'Seite nicht gefunden'),
  move('/menu', '/menu', 'PLT-11', 'bleibt'),
  move('/einstellungen/*', '/einstellungen/*', 'NAV-10', 'bleibt'),
  move('/profil/*', '/profil/*', 'PLT-09', 'bleibt'),
  move('/betreiber/*', '/betreiber/*', 'PLT-13', 'bleibt'),
  move('/einladung/*', '/einladung/*', 'LP-01', 'bleibt', 'ohne Rahmen'),
  move('/umfrage/*', '/umfrage/*', 'PUL-01', 'bleibt', 'ohne Rahmen'),
  move('/b/*', '/b/*', 'BL-01', 'bleibt', 'ohne Rahmen, Bestätigen per Link'),
  move('/auth/*', '/auth/*', 'PLT-01', 'bleibt', 'ohne Rahmen'),
  move('/addin/*', '/addin/*', 'IN-04', 'bleibt', 'ohne Rahmen'),
];

const segments = (path: string) => path.split('/').filter(Boolean);

/** Adresse ohne abschließenden Schrägstrich, wie der Routenbaum Seiten ohne Unterseite führt */
export function normalizeRoute(path: string): string {
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/** Parameter, wenn `path` zum Muster passt; `*` hält den Rest. Sonst null. */
export function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const want = segments(pattern);
  const have = segments(normalizeRoute(path));
  const params: Record<string, string> = {};
  for (const [index, part] of want.entries()) {
    if (part === '*' && index === want.length - 1) {
      params['*'] = have.slice(index).join('/');
      return params;
    }
    const value = have[index];
    if (value === undefined) return null;
    // `$` allein ist die Fang-Route des Routenbaums und passt nur auf sich selbst.
    if (part.startsWith('$') && part.length > 1) params[part.slice(1)] = value;
    else if (part !== value) return null;
  }
  return have.length === want.length ? params : null;
}

/** Die Regel für eine Adresse; die erste passende gilt. */
export function routeMoveFor(
  path: string,
): { move: RouteMove; params: Record<string, string> } | null {
  for (const entry of routeMoves) {
    const params = matchRoute(entry.from, path);
    if (params) return { move: entry, params };
  }
  return null;
}

/**
 * Neue Adresse, wenn eine aktive Regel greift; der Suchteil der alten Adresse bleibt erhalten,
 * Angaben des Ziels gehen vor. Eine Sprungmarke des Ziels (`#verlauf`) steht am Ende. Sonst null.
 */
export function movedTo(pathname: string, search = ''): string | null {
  const found = routeMoveFor(pathname);
  if (found?.move.status !== 'aktiv' || !found.move.to) return null;
  const [address = '', hash = ''] = found.move.to.split('#');
  const [path = '', query = ''] = address.split('?');
  const target = segments(path)
    .map((part) =>
      part === '*'
        ? (found.params['*'] ?? '')
        : part.startsWith('$')
          ? (found.params[part.slice(1)] ?? '')
          : part,
    )
    .filter(Boolean)
    .join('/');
  const rest = mergeQuery(query, search);
  return `/${target}${rest ? `?${rest}` : ''}${hash ? `#${hash}` : ''}`;
}

/**
 * Suchteil des Ziels und der alten Adresse zusammen; Angaben des Ziels gehen vor. Die Teile bleiben,
 * wie sie kommen (kodiert), damit nichts doppelt kodiert wird. Ohne URLSearchParams, weil das Paket
 * weder Browser- noch Node-Typen kennt.
 */
function mergeQuery(own: string, search: string): string {
  const parts = (query: string) => query.replace(/^\?/, '').split('&').filter(Boolean);
  const keyOf = (part: string) => part.split('=')[0] ?? '';
  const ownParts = parts(own);
  const keys = new Set(ownParts.map(keyOf));
  return [...ownParts, ...parts(search).filter((part) => !keys.has(keyOf(part)))].join('&');
}

/**
 * Tabelle für docs/weiterleitungen.md aus allen Routen des Routenbaums und den alten Adressen mit
 * aktiver Regel (TN-07, TU-07)
 */
export function routeMovesDoc(routes: readonly string[]): string {
  // Alte Adressen mit aktiver Regel haben keine eigene Seite mehr im Routenbaum; sie gehören dazu.
  const moved = routeMoves.filter((entry) => entry.status === 'aktiv').map((entry) => entry.from);
  const rows = [...new Set([...routes, ...moved].map(normalizeRoute))]
    .sort((a, b) => a.localeCompare(b, 'de'))
    .map((route) => {
      const found = routeMoveFor(route);
      if (!found) return `| \`${route}\` | – | – | ohne Regel |`;
      const { move: entry } = found;
      const target = entry.status === 'bleibt' ? '–' : entry.to ? `\`${entry.to}\`` : 'offen';
      const note = entry.note ? ` (${entry.note})` : '';
      return `| \`${route}\` | ${target}${note} | ${entry.package} | ${entry.status} |`;
    });
  const count = (status: RouteMoveStatus) =>
    rows.filter((row) => row.endsWith(`| ${status} |`)).length;
  return [
    '# Weiterleitungen alt → neu',
    '',
    'Erzeugt aus `packages/shared/src/route-moves.ts` und dem Routenbaum der App (`pnpm weiterleitungen`); ein Test schlägt fehl, wenn die Datei veraltet ist. Grundlage: NAV-10 2.0, TN-07 und UX-20 TU-07.',
    '',
    `- **aktiv** (${count('aktiv')}): leitet mit 301 vom Server und in der App weiter.`,
    `- **geplant** (${count('geplant')}): Das genannte Paket baut das Ziel und schaltet die Regel ein; bis dahin bleibt die Seite.`,
    `- **bleibt** (${count('bleibt')}): Die Adresse gilt auch nach NAV-10 2.0.`,
    '',
    '| Adresse | Neue Adresse | Paket | Stand |',
    '|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
}
