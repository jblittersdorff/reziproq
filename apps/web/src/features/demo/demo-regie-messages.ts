import { defineMessages } from '@/lib/i18n';

// DM-01 Demo-Regie (K1-g.4, Vorlage Demo-Regie)

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const demoScenarioKeys = [
  'morgen',
  'warum',
  'mail',
  'jbp',
  'monat',
  'deal',
  'privat',
  'autonomie',
  'strategie',
  'kanaele',
  'warengruppe',
] as const;
export type DemoScenarioKey = (typeof demoScenarioKeys)[number];

/**
 * Bereit ist, was die Pakete bis heute bauen; sonst das Paket, mit dem das Drehbuch kommt. Seit Z
 * sind alle Drehbücher gebaut (Z-b, Lückensuche F3: vorher stand bei K5 bis K8 noch „folgt mit“).
 */
export const demoScenarioPackage: Record<DemoScenarioKey, string | null> = {
  morgen: null,
  // K4-d.4: Mappe und Warum; K4-f.4: Monat vorspulen
  warum: null,
  mail: null,
  // K3-f.1: JBP-Woche mit Sprungmarken
  jbp: null,
  monat: null,
  deal: null,
  privat: null,
  autonomie: null,
  strategie: null,
  kanaele: null,
  warengruppe: null,
};

type Scenario = { title: string; detail: string };

export const demoRegieMessages = defineMessages({
  de: {
    title: 'Demo-Regie',
    where: 'Nur im Demo-Mandanten Hollmann · öffnet mit ⌥D über jeder Seite · Kunden sehen sie nie',
    loading: 'Die Regie wird geladen …',
    failed: 'Die Regie ließ sich nicht laden.',
    retry: 'Erneut versuchen',
    notDemo: 'Die Demo-Regie gibt es nur im Demo-Mandanten.',
    scenario: {
      label: 'Szenario',
      ready: 'bereit',
      follows: (pkg: string) => `folgt mit ${pkg}`,
      items: {
        morgen: { title: 'Morgen mit Reziproq', detail: 'Heute, Kurz prüfen, Erledigt · 5 Min.' },
        warum: { title: 'Warum 63 T€?', detail: 'Mappe und Herleitung · 2 Min.' },
        mail: {
          title: 'Mail rein, Zusage raus',
          detail: 'Mail von Kim Kaiser, Zusagen, Bestätigung · 5 Min.',
        },
        jbp: { title: 'JBP-Woche', detail: 'Briefing, Termin, Protokoll mit Zusagen · 10 Min.' },
        monat: {
          title: 'Monat vorspulen',
          detail: 'Wert-Engine bucht, Controlling bestätigt · 5 Min.',
        },
        deal: { title: 'Deal Rheintal', detail: 'Zwei Fenster, Kim Kaiser bestätigt · 10 Min.' },
        privat: {
          title: 'Privat bleibt privat',
          detail: 'Rolle wechseln, Zielpreis suchen · 3 Min.',
        },
        autonomie: {
          title: 'Autonomie wird verdient',
          detail: 'Annahmequote setzen, Angebot annehmen · 3 Min.',
        },
        strategie: {
          title: 'Strategie wirkt',
          detail: 'Freigabe festhalten, Mandat-Vorschläge bestätigen · 5 Min.',
        },
        kanaele: {
          title: 'Kanäle',
          detail: 'Freigabe im Chat, Briefing im Kalender, Mail prüfen, Sprache · 5 Min.',
        },
        warengruppe: {
          title: 'Warengruppe steuert sich',
          detail: 'Annahme kippt, Anteile, Vergabe mit Verhandlung der Agenten, Review · 8 Min.',
        },
      } satisfies Record<DemoScenarioKey, Scenario>,
    },
    signals: {
      label: 'Signale einspielen',
      mailKimKaiser: 'Mail von Kim Kaiser',
      mailPrice: 'Mail mit Preis −4 %',
      // K4-d.4c (Drehbuch K1, Schritt 7)
      rush: 'Eilabruf Rheintal',
      // K5-f.4 (AU-01): Drehbuch „Autonomie wird verdient“
      // SI-01 (K5-g.1): Drehbuch „Deal Rheintal“, Schritt 2
      deal: 'Rheintal schlägt Deal vor',
      // PO-01 Ablauf 7 (K7-b.1): Drehbuch K7, Schritt 4
      offer: 'Mail Kupferangebot',
      playedOffer:
        'Mail Kupferangebot ist da: zugeordnet und gegen Zusage und Protokoll geprüft. Der Entwurf mit der Abweichung liegt in Kurz prüfen.',
      // WT-01 (K8-a.2): Drehbuch K8, Schritt 1
      sample: 'Erstmuster Moldau verschoben',
      playedSample: (applied: boolean): string =>
        applied
          ? 'Erstmuster Moldau verschoben: Mail in der Akte, Termin auf 31.05.; der 06:00-Lauf hat die Annahmen geprüft.'
          : 'Es gilt keine Strategie mit Hypothesen; der Termin ist verschoben, sonst ist nichts passiert.',
      // VG-01 (K8-d.2): Drehbuch K8, Schritt 5
      offers: 'Angebote Mehrlagen eingegangen',
      // SI-01 (K8-g): Drehbuch K8, Schritt 6
      saarConfirm: 'Simulator: Saar bestätigt das Angebot',
      playedSaarConfirm: (applied: boolean): string =>
        applied
          ? 'Lena Schuster hat das Angebot von Saar bestätigt (Simulator, mit Token). Die Mappe rechnet jetzt damit.'
          : 'Bei Saar gibt es gerade nichts zu bestätigen.',
      // Demo-Folge K8 (E-K8-25): Zusagen von Rheintal aus dem JBP, an denen H5 und H3 hängen
      clause: 'Rheintal bestätigt die Kupferklausel',
      playedClause: (applied: boolean): string =>
        applied
          ? 'Lea Brandt hat die Zusage „Angebot Preisgleitklausel Kupfer“ als gehalten gebucht, Basis Oktober 2026. Der 06:00-Lauf prüft H5.'
          : 'Es gibt keine offene Zusage zur Kupferklausel; nichts ist passiert.',
      capacity: 'Rheintal legt den Kapazitätsplan vor',
      playedCapacity: (applied: boolean): string =>
        applied
          ? 'Mia Kuhn hat den Kapazitätsplan 2028 vorgelegt und die Zusage als gehalten gebucht. Der 06:00-Lauf prüft H3.'
          : 'Es gibt keine offene Zusage zum Kapazitätsplan; nichts ist passiert.',
      playedOffers: (applied: boolean): string =>
        applied
          ? 'Angebote Mehrlagen eingegangen: Anfragen vom 20.01., vier Angebote in der Vergabe, gegen heute und gegen Soll.'
          : 'Die Angebote liegen schon vor; es ist nichts dazugekommen.',
      // MS-01 (K6-e.3): Drehbuch K6, Schritt 2
      copper: 'Kupferpreis +8 %',
      playedCopper: (applied: boolean): string =>
        applied
          ? 'Kupferpreis +8 %: Reziproq hat das Signal im 06:00-Lauf erkannt und auf die Beziehungen der Warengruppe Leiterplatten abgebildet.'
          : 'Das Signal Kupfer +8 % liegt schon an der Warengruppe; es ist nichts Neues passiert.',
      playedDeal: (applied: boolean): string =>
        applied
          ? 'Rheintal hat „Prognose gegen Preis“ vorgeschlagen und die Spanne geteilt. Die Mappe liegt bei Jan-Luka in Heute.'
          : 'Rheintal hat schon vorgeschlagen; es ist nichts Neues passiert.',
      quota: 'Annahmequote setzen',
      playedQuota:
        'Annahmequote gesetzt: Jan-Luka hat 45 von 46 Routineantworten unverändert gesendet. Das Angebot erscheint in Heute.',
      mailReceipt: 'Mail mit 8D-Bericht',
      playedReceipt: (where: 'filed' | 'review' | 'other'): string =>
        where === 'filed'
          ? 'Mail mit 8D-Bericht ist da und zugeordnet. Die Empfangsbestätigung steht je nach Stufe in Erledigt oder Kurz prüfen.'
          : where === 'review'
            ? 'Mail mit 8D-Bericht ist da: Die Zuordnung wartet in Kurz prüfen.'
            : 'Mail mit 8D-Bericht ist da.',
      playedRush:
        'Eilabruf Rheintal ist da: als Reibung gebucht, „Prognose gegen Preis“ ist nachgerechnet.',
      note: 'Jedes Signal läuft durch dieselben Dienste wie im Betrieb: Triage, Worker, Entwürfe, Erledigt.',
      // KA-01 (K7-b.2): Kanal Mail als Vorschau im Browser
      mailPreview: 'Mailprogramm als Vorschau öffnen',
      calendarPreview: 'Kalender als Vorschau öffnen',
      chatPreview: 'Chat als Vorschau öffnen',
      voice: 'Sprache öffnen (Telefon)',
      more: 'Lieferverzug Silesia Guss und Rheintal meldet Liefertreue folgen noch.',
      played: (where: 'filed' | 'review' | 'other'): string =>
        where === 'filed'
          ? 'Mail von Kim Kaiser ist da: Reziproq hat sie selbst zugeordnet (Erledigt).'
          : where === 'review'
            ? 'Mail von Kim Kaiser ist da: Die Zuordnung wartet in Kurz prüfen.'
            : 'Mail von Kim Kaiser ist da.',
      playedPrice: (where: 'filed' | 'review' | 'other'): string =>
        where === 'filed'
          ? 'Mail mit Preis −4 % ist da: zugeordnet und gegen das Mandat geprüft (Erledigt).'
          : where === 'review'
            ? 'Mail mit Preis −4 % ist da: Die Zuordnung wartet in Kurz prüfen.'
            : 'Mail mit Preis −4 % ist da.',
      failed: 'Das Signal ließ sich nicht einspielen.',
    },
    time: {
      label: 'Zeit',
      clock: 'Demo-Uhr',
      newDay: 'Neuer Tag (06:00-Lauf)',
      hour: 'Eine Stunde weiter',
      jump: 'Auf Datum springen',
      station: 'Station',
      go: 'Springen',
      // K3-f.1: Sprungmarken der JBP-Woche (DM-01, Drehbuch K3)
      marks: 'Sprungmarken JBP-Woche',
      markNames: {
        beitraege: 'Beiträge und Erinnerungen',
        frist: 'Frist erreicht',
        teilen: 'Deck teilen',
        termin: 'Im Termin',
      },
      mark: (when: string, name: string) => `${when} · ${name}`,
      marksNote:
        'Springt auf Tag und Uhrzeit des Schritts; unterwegs laufen die fälligen Läufe. Was schon vorbei ist, ist ausgegraut.',
      endMeeting: 'Termin beenden (Transkript)',
      ended: (clock: string, blocked: string | null) =>
        blocked
          ? `JBP Rheintal um 11:51 beendet, Uhr auf ${clock}. Kein Transkript: ${blocked === 'zustimmung_fehlt' ? 'Zustimmung fehlt' : blocked === 'betriebsvereinbarung_fehlt' ? 'Betriebsvereinbarung fehlt' : blocked}.`
          : `JBP Rheintal um 11:51 beendet, Uhr auf ${clock}. Transkript übernommen, das Protokoll wartet in Danach.`,
      endTooEarly: 'Erst auf Fr 04.12. springen: Der JBP beginnt um 10:00.',
      // K4-f.4 (E-K4-35, Drehbuch K4 Schritt 4)
      monthForward: 'Monat vorspulen (bis Mo 21.12.)',
      monthForwarded: (
        clock: string,
        months: number,
        rushOrders: number,
        controlling: 'bestaetigt' | 'nicht_freigegeben' | 'schon_bestaetigt',
      ) =>
        `Uhr auf ${clock}. ${months} ${plural(months, 'Monat', 'Monate')} aus dem ERP abgeschlossen, ${rushOrders} ${plural(rushOrders, 'Eilabruf', 'Eilabrufe')} Rheintal, ${
          controlling === 'bestaetigt'
            ? 'das Controlling hat Q3 bestätigt.'
            : controlling === 'schon_bestaetigt'
              ? 'Q3 war schon bestätigt.'
              : 'Q3 ist nicht freigegeben, das Controlling hat nichts bestätigt.'
        }`,
      monthForwardRunning:
        'Reziproq spult vor: vier Wochen mit allen Läufen, das dauert etwa eine Minute.',
      monthForwardDone: 'Monat vorspulen ist schon gelaufen: Die Uhr steht nach Mo 21.12., 07:30.',
      moved: (clock: string, runs: number) =>
        runs === 0
          ? `Uhr auf ${clock}, kein Lauf fällig.`
          : `Uhr auf ${clock}, ${runs} ${plural(runs, 'Lauf', 'Läufe')} ausgeführt.`,
      failed: 'Die Uhr ließ sich nicht vorstellen.',
    },
    role: {
      label: 'Rolle',
      janLuka: 'Jan-Luka · SRO',
      saraOst: 'Sara Ost · Lead',
      kimKaiser: 'Kim Kaiser · Rheintal',
      // K3-f.2: Personen von Rheintal aus Kapitel 3
      tomWeber: 'Tom Weber · Rheintal',
      miaKuhn: 'Mia Kuhn · Rheintal',
      // E-K4-12 (K4-c.5): Controlling bei Hollmann
      ninaGraf: 'Nina Graf · Controlling',
      // Z-b (S20): Personen der Drehbücher K4, K6 und K8
      maraWeiss: 'Mara Weiß · Sponsor',
      jonasFeld: 'Jonas Feld · Commodity Manager',
      tomBerg: 'Tom Berg · Lead Elektronik',
      paulHahn: 'Paul Hahn · Lead Guss',
      maxKlein: 'Max Klein · Lead Kunststoff',
      lenaSchuster: 'Lena Schuster · Saar Circuits',
      active: 'aktiv',
      note: 'Rheintal hat eine eigene Akte mit eigener Seite. Die Rolle wechselt das Fenster, nicht die Daten.',
      // E-K2-18 (K2-d.7c), E-K3-37 (K3-f.2): Link-Seite einer Person von Rheintal im zweiten Fenster
      links: 'Offene Links',
      openLink: (name: string) => `Link von ${name} öffnen`,
      linkNote:
        'Öffnet die Link-Seite im zweiten Fenster, mit Code und Passkey wie im Betrieb. Dafür gibt es ein neues Token; der Link aus der Mail gilt danach nicht mehr.',
      linkOpened: (
        name: string,
        count: number,
        purpose: 'commitment' | 'contribution' | 'value_confirmation',
      ) =>
        `Die Link-Seite von ${name} ist im zweiten Fenster offen: ${
          purpose === 'value_confirmation'
            ? 'Wirkung bestätigen'
            : purpose === 'contribution'
              ? count === 1
                ? '1 Anfrage'
                : `${count} Anfragen`
              : count === 1
                ? '1 Zusage'
                : `${count} Zusagen`
        }.`,
      linkManual: 'Link-Seite öffnen',
      noLinks:
        'Gerade hat niemand einen offenen Link. Links entstehen mit Zusagen aus einer Mail, Anfragen für Beiträge, dem geteilten Protokoll und „An das Controlling geben“.',
      noLink: (name: string) => `${name} hat keinen offenen Link mehr.`,
      linkFailed: 'Der Link ließ sich nicht öffnen.',
    },
    // SI-01 (K5-g.2, Vorlage K5-Zwei-Fenster)
    two: {
      title: 'Demo: Zwei-Fenster-Modus',
      regie: 'Demo-Regie',
      script: (step: number, total: number, when: string) =>
        `Drehbuch „Deal Rheintal“ · Schritt ${step} von ${total} · ${when}`,
      mode: 'Zwei Fenster',
      simulator: 'Simulator spielt Kim Kaiser',
      buyer: 'Käuferfenster',
      buyerWho: 'Hollmann · Jan-Luka',
      supplier: 'Lieferantenfenster',
      supplierWho: 'Rheintal · Kim Kaiser',
      checks: 'Prüfpunkte im Drehbuch',
      done: 'erledigt',
      steps: [
        ['Reibung', 'Wertkonto zeigt 23 Eilabrufe, Rheintal teilt seine Spanne'],
        ['Rheintal schlägt vor', 'Regie „Rheintal schlägt Deal vor“ · Mappe erscheint in Heute'],
        ['Mandat prüft', 'ein Punkt außerhalb, Empfehlung „mit Bedingung“'],
        ['Varianten', '1,8 % neu rechnen: für Rheintal womöglich ein Minus'],
        ['Annehmen, Kim bestätigt', 'Bestätigung erscheint live im Käuferfenster'],
        ['Folgen', 'Zusagen in der Akte, Initiative R3, Plan Version 3'],
      ] as [string, string][],
      note: 'Beide Fenster laufen auf demselben Demo-Mandanten. Was in der Mitte entsteht, erscheint auf beiden Seiten; Privates bleibt im eigenen Fenster. Ohne zweite Person spielt der Simulator Kim Kaiser nach Drehbuch.',
      notDemo: 'Den Zwei-Fenster-Modus gibt es nur im Demo-Mandanten.',
      back: 'Demo-Regie',
      // DM-01 Drehbuch K8 Schritt 6: Verhandlung der Agenten mit Saar Circuits
      k8: {
        script: (step: number, total: number, when: string) =>
          `Drehbuch „Warengruppe steuert sich“, Verhandlung · Schritt ${step} von ${total} · ${when}`,
        simulator: 'Simulator spielt Saar Circuits',
        buyerWho: 'Hollmann · Jonas Feld',
        supplierWho: 'Saar Circuits · Lena Schuster',
        steps: [
          [
            'Angebote Mehrlagen',
            'Regie „Angebote Mehrlagen eingegangen“ · links Saar 6,6 % über Soll',
          ],
          ['Rahmen freigeben', 'Jonas Feld gibt den Rahmen für Saar frei, mit Token'],
          [
            'Agenten verhandeln',
            'unverbindlich, höchstens 3 Runden; rechts kein Soll, kein Rahmen, keine anderen Bieter, kein Rang',
          ],
          ['Saar bestätigt', 'Lena Schuster bestätigt mit Token; links rechnet die Mappe damit'],
        ] as [string, string][],
        note: 'Links verhandelt der Agent von Hollmann im Rahmen, rechts der Agent von Saar innerhalb seiner Untergrenze. Saar sieht weder Soll-Kosten noch Rahmen, andere Bieter oder Rang. Ohne zweite Person bestätigt der Simulator als Lena Schuster, mit Token wie ein Mensch.',
      },
    },
    counterpart: {
      label: 'Gegenüber',
      one: 'Ein Fenster',
      // SI-01 (K5-g.1): Simulator spielt Kim Kaiser nach Drehbuch
      step: 'Simulator: Kim Kaiser ist am Zug',
      // SI-01 (K5-g.2): Zwei Fenster öffnen
      twoWindows: 'Zwei Fenster öffnen',
      // DM-01 Drehbuch K8 Schritt 6: Verhandlung mit Saar in zwei Fenstern
      twoWindowsK8: 'Zwei Fenster: Verhandlung mit Saar',
      played: (action: 'vorschlag' | 'bestaetigung' | null): string =>
        action === 'vorschlag'
          ? 'Kim Kaiser hat den Deal vorgeschlagen und die Spanne geteilt.'
          : action === 'bestaetigung'
            ? 'Kim Kaiser hat bestätigt. Der Deal gilt.'
            : 'Kim Kaiser ist gerade nicht am Zug.',
      note: 'Ohne zweite Person spielt der Simulator Kim Kaiser nach Drehbuch, mit ihren Rechten und ihrer Kennzeichnung.',
    },
    ai: {
      label: 'Antworten der KI',
      modes: { record: 'Aufzeichnen', replay: 'Abspielen', live: 'Live', fake: 'Testmodell' },
      note: 'Abspielen läuft jedes Mal gleich. Live beweist, dass nichts gestellt ist.',
      failed: 'Der Modus ließ sich nicht umstellen.',
    },
    reset: {
      label: 'Zurücksetzen',
      text: 'Demo auf Mo 23.11., 07:30 zurücksetzen. Alle eingespielten Signale und Entscheidungen gehen verloren.',
      action: 'Zurücksetzen',
      question: 'Wirklich zurücksetzen?',
      confirm: 'Ja, zurücksetzen',
      cancel: 'Abbrechen',
      done: (clock: string) => `Zurückgesetzt auf ${clock}.`,
      missing: 'Es gibt noch keinen Stand. Erst pnpm demo:hollmann ausführen.',
      failed: 'Das Zurücksetzen ist fehlgeschlagen.',
      // K4-f.5 (E-K4-36): Stand laden, DM-01
      standText:
        'Oder den Stand nach Schritt 4 des Drehbuchs K4 laden (Monat vorgespult, Mo 21.12.). Beim ersten Mal entsteht er aus den Schritten 2 bis 4, das dauert etwa eine Minute.',
      standAction: 'Stand laden: Mo 21.12.',
      standQuestion: 'Stand vom 21.12. laden?',
      standConfirm: 'Ja, laden',
      standRunning: 'Reziproq lädt den Stand vom 21.12. …',
      standDone: (clock: string, built: boolean) =>
        built
          ? `Stand vom 21.12. aus den Schritten 2 bis 4 erzeugt und geladen, Uhr auf ${clock}.`
          : `Stand vom 21.12. geladen, Uhr auf ${clock}.`,
      standFailed: 'Der Stand ließ sich nicht laden.',
      // SI-01 (K5-g.4, T5-SI3): Notfall im Drehbuch „Deal Rheintal“
      standK5Text:
        'Für das Drehbuch „Deal Rheintal“: den Stand vor Schritt 5 laden (Mandat Rheintal gilt, Rheintal hat am Do 10.12. vorgeschlagen). Beim ersten Mal entsteht er aus den Schritten, das dauert etwa eine Minute.',
      standK5Action: 'Stand laden: vor Schritt 5 (Deal Rheintal)',
      standK5Question: 'Stand vor Schritt 5 laden?',
      standK5Running: 'Reziproq lädt den Stand vor Schritt 5 …',
      standK5Done: (clock: string, built: boolean) =>
        built
          ? `Stand vor Schritt 5 aus den Schritten erzeugt und geladen, Uhr auf ${clock}.`
          : `Stand vor Schritt 5 geladen, Uhr auf ${clock}.`,
      // K6-e.3 (DM-01 Drehbuch K6): Notfall nach der Freigabe der Strategie
      standK6Text:
        'Für das Drehbuch „Strategie wirkt“: den Stand nach der Freigabe laden (Kupfer-Signal übernommen, Strategie Leiterplatten Version 3 am Mi 09.12. freigegeben, Mandat-Vorschläge liegen bei Jan-Luka und Paul Hahn). Beim ersten Mal entsteht er aus den Schritten, das dauert etwa eine Minute.',
      standK6Action: 'Stand laden: nach Freigabe (Strategie wirkt)',
      standK6Question: 'Stand nach der Freigabe laden?',
      standK6Running: 'Reziproq lädt den Stand nach der Freigabe …',
      standK6Done: (clock: string, built: boolean) =>
        built
          ? `Stand nach der Freigabe aus den Schritten erzeugt und geladen, Uhr auf ${clock}.`
          : `Stand nach der Freigabe geladen, Uhr auf ${clock}.`,
      // K8-g (DM-01 Drehbuch K8): Notfall nach Runde 2 der Verhandlung
      standK8Text:
        'Für das Drehbuch „Warengruppe steuert sich“: den Stand nach Runde 2 laden (Anteile B entschieden, Angebote Mehrlagen da, die Agenten haben mit Saar zwei Runden verhandelt, Saar hat das Angebot bestätigt; Uhr Mi 03.02.). Beim ersten Mal entsteht er aus den Schritten, das dauert einige Minuten.',
      standK8Action: 'Stand laden: nach Runde 2 (Verhandlung)',
      standK8Question: 'Stand nach Runde 2 laden?',
      standK8Running: 'Reziproq lädt den Stand nach Runde 2 …',
      standK8Done: (clock: string, built: boolean) =>
        built
          ? `Stand nach Runde 2 aus den Schritten erzeugt und geladen, Uhr auf ${clock}.`
          : `Stand nach Runde 2 geladen, Uhr auf ${clock}.`,
    },
  },
  en: {
    title: 'Demo control',
    where: 'Only in the Hollmann demo tenant · opens with ⌥D on any page · customers never see it',
    loading: 'Loading the demo control …',
    failed: 'The demo control could not be loaded.',
    retry: 'Try again',
    notDemo: 'The demo control only exists in the demo tenant.',
    scenario: {
      label: 'Scenario',
      ready: 'ready',
      follows: (pkg: string) => `comes with ${pkg}`,
      items: {
        morgen: { title: 'Morning with Reziproq', detail: 'Today, quick review, done · 5 min' },
        warum: { title: 'Why €63k?', detail: 'Folder and derivation · 2 min' },
        mail: {
          title: 'Mail in, commitment out',
          detail: 'Mail from Kim Kaiser, commitments, confirmation · 5 min',
        },
        jbp: { title: 'JBP week', detail: 'Briefing, meeting, minutes with commitments · 10 min' },
        monat: {
          title: 'Fast-forward a month',
          detail: 'Value engine books, controlling confirms · 5 min',
        },
        deal: { title: 'Deal with Rheintal', detail: 'Two windows, Kim Kaiser confirms · 10 min' },
        privat: {
          title: 'Private stays private',
          detail: 'Switch role, look for the target price · 3 min',
        },
        autonomie: {
          title: 'Autonomy is earned',
          detail: 'Set the acceptance rate, accept the offer · 3 min',
        },
        strategie: {
          title: 'Strategy works',
          detail: 'Record the approval, confirm mandate proposals · 5 min',
        },
        kanaele: {
          title: 'Channels',
          detail: 'Approval in chat, briefing in the calendar, check mail, voice · 5 min',
        },
        warengruppe: {
          title: 'Category steers itself',
          detail: 'Assumption flips, shares, award with agent negotiation, review · 8 min',
        },
      } satisfies Record<DemoScenarioKey, Scenario>,
    },
    signals: {
      label: 'Play signals',
      mailKimKaiser: 'Mail from Kim Kaiser',
      mailPrice: 'Mail with price −4 %',
      note: 'Every signal runs through the same services as in production: triage, workers, drafts, done.',
      mailPreview: 'Open mail program preview',
      calendarPreview: 'Open calendar preview',
      chatPreview: 'Open chat preview',
      voice: 'Open voice (phone)',
      rush: 'Rheintal rush call-off',
      deal: 'Rheintal proposes a deal',
      offer: 'Copper offer mail',
      playedOffer:
        'Copper offer mail arrived: assigned and checked against the commitment and the minutes. The draft with the deviation is in Quick review.',
      sample: 'Moldau first article postponed',
      playedSample: (applied: boolean): string =>
        applied
          ? 'Moldau first article postponed: mail filed, meeting moved to 31 May; the 06:00 run checked the assumptions.'
          : 'No strategy with hypotheses is in force; the meeting moved, nothing else happened.',
      offers: 'Multilayer offers received',
      saarConfirm: 'Simulator: Saar confirms the offer',
      playedSaarConfirm: (applied: boolean): string =>
        applied
          ? 'Lena Schuster confirmed Saar’s offer (simulator, with token). The folder now uses it.'
          : 'There is nothing to confirm at Saar right now.',
      clause: 'Rheintal confirms the copper clause',
      playedClause: (applied: boolean): string =>
        applied
          ? 'Lea Brandt marked the commitment “Copper price adjustment clause offer” as kept, base October 2026. The 06:00 run checks H5.'
          : 'There is no open commitment on the copper clause; nothing happened.',
      capacity: 'Rheintal submits the capacity plan',
      playedCapacity: (applied: boolean): string =>
        applied
          ? 'Mia Kuhn submitted the 2028 capacity plan and marked the commitment as kept. The 06:00 run checks H3.'
          : 'There is no open commitment on the capacity plan; nothing happened.',
      playedOffers: (applied: boolean): string =>
        applied
          ? 'Multilayer offers received: requests from 20 Jan, four offers in the sourcing event, against today and against should cost.'
          : 'The offers are already in; nothing was added.',
      copper: 'Copper price +8 %',
      playedCopper: (applied: boolean): string =>
        applied
          ? 'Copper price +8 %: Reziproq detected the signal in the 06:00 run and mapped it to the relationships of the PCB category.'
          : 'The copper +8 % signal is already at the category; nothing new happened.',
      playedDeal: (applied: boolean): string =>
        applied
          ? 'Rheintal proposed “Forecast for price” and shared its range. The folder is in Jan-Luka’s Today.'
          : 'Rheintal has already proposed; nothing new happened.',
      quota: 'Set acceptance rate',
      playedQuota:
        'Acceptance rate set: Jan-Luka sent 45 of 46 routine replies unchanged. The offer appears in Today.',
      mailReceipt: 'Mail with 8D report',
      playedReceipt: (where: 'filed' | 'review' | 'other'): string =>
        where === 'filed'
          ? 'Mail with 8D report is in and assigned. Depending on the level, the receipt confirmation is under Done or in quick review.'
          : where === 'review'
            ? 'Mail with 8D report is in: the assignment waits in quick review.'
            : 'Mail with 8D report is in.',
      playedRush:
        'Rheintal rush call-off is in: booked as friction, “Forecast for price” is recalculated.',
      more: 'Silesia Guss delivery delay and Rheintal reports delivery performance are still to come.',
      played: (where: 'filed' | 'review' | 'other'): string =>
        where === 'filed'
          ? 'Mail from Kim Kaiser is in: Reziproq assigned it itself (done).'
          : where === 'review'
            ? 'Mail from Kim Kaiser is in: the assignment waits in quick review.'
            : 'Mail from Kim Kaiser is in.',
      playedPrice: (where: 'filed' | 'review' | 'other'): string =>
        where === 'filed'
          ? 'Mail with price −4 % is in: assigned and checked against the mandate (done).'
          : where === 'review'
            ? 'Mail with price −4 % is in: the assignment waits in quick review.'
            : 'Mail with price −4 % is in.',
      failed: 'The signal could not be played.',
    },
    time: {
      label: 'Time',
      clock: 'Demo clock',
      newDay: 'New day (06:00 run)',
      hour: 'One hour later',
      jump: 'Jump to a date',
      station: 'Station',
      go: 'Jump',
      marks: 'Jump marks JBP week',
      markNames: {
        beitraege: 'Contributions and reminders',
        frist: 'Deadline reached',
        teilen: 'Share the deck',
        termin: 'In the meeting',
      },
      mark: (when: string, name: string) => `${when} · ${name}`,
      marksNote:
        'Jumps to the day and time of the step; due runs happen on the way. What has passed is greyed out.',
      endMeeting: 'End meeting (transcript)',
      ended: (clock: string, blocked: string | null) =>
        blocked
          ? `JBP Rheintal ended at 11:51, clock at ${clock}. No transcript: ${blocked === 'zustimmung_fehlt' ? 'consent missing' : blocked === 'betriebsvereinbarung_fehlt' ? 'works agreement missing' : blocked}.`
          : `JBP Rheintal ended at 11:51, clock at ${clock}. Transcript received, the minutes wait in After.`,
      endTooEarly: 'Jump to Fri 04.12. first: the JBP starts at 10:00.',
      monthForward: 'Fast-forward a month (to Mon 21.12.)',
      monthForwarded: (
        clock: string,
        months: number,
        rushOrders: number,
        controlling: 'bestaetigt' | 'nicht_freigegeben' | 'schon_bestaetigt',
      ) =>
        `Clock at ${clock}. ${months} ${months === 1 ? 'month' : 'months'} closed from the ERP, ${rushOrders} rush ${rushOrders === 1 ? 'order' : 'orders'} Rheintal, ${
          controlling === 'bestaetigt'
            ? 'controlling confirmed Q3.'
            : controlling === 'schon_bestaetigt'
              ? 'Q3 was already confirmed.'
              : 'Q3 is not released, controlling confirmed nothing.'
        }`,
      monthForwardRunning:
        'Reziproq is fast-forwarding: four weeks with all runs, this takes about a minute.',
      monthForwardDone: 'Fast-forward has already run: the clock is past Mon 21.12., 07:30.',
      moved: (clock: string, runs: number) =>
        runs === 0
          ? `Clock at ${clock}, no run due.`
          : `Clock at ${clock}, ${runs} ${plural(runs, 'run', 'runs')} done.`,
      failed: 'The clock could not be moved.',
    },
    role: {
      label: 'Role',
      janLuka: 'Jan-Luka · SRO',
      saraOst: 'Sara Ost · Lead',
      kimKaiser: 'Kim Kaiser · Rheintal',
      tomWeber: 'Tom Weber · Rheintal',
      miaKuhn: 'Mia Kuhn · Rheintal',
      ninaGraf: 'Nina Graf · Controlling',
      maraWeiss: 'Mara Weiß · Sponsor',
      jonasFeld: 'Jonas Feld · Commodity Manager',
      tomBerg: 'Tom Berg · Lead Electronics',
      paulHahn: 'Paul Hahn · Lead Castings',
      maxKlein: 'Max Klein · Lead Plastics',
      lenaSchuster: 'Lena Schuster · Saar Circuits',
      active: 'active',
      note: 'Rheintal has its own file with its own page. The role changes the window, not the data.',
      links: 'Open links',
      openLink: (name: string) => `Open ${name}’s link`,
      linkNote:
        'Opens the link page in a second window, with code and passkey as in production. This issues a new token; the link from the mail no longer works.',
      linkOpened: (
        name: string,
        count: number,
        purpose: 'commitment' | 'contribution' | 'value_confirmation',
      ) =>
        `${name}’s link page is open in a second window: ${
          purpose === 'value_confirmation'
            ? 'confirm impact'
            : purpose === 'contribution'
              ? count === 1
                ? '1 request'
                : `${count} requests`
              : count === 1
                ? '1 commitment'
                : `${count} commitments`
        }.`,
      linkManual: 'Open link page',
      noLinks:
        'Nobody has an open link right now. Links come with commitments from a mail, requests for contributions, the shared minutes and “Send to controlling”.',
      noLink: (name: string) => `${name} no longer has an open link.`,
      linkFailed: 'The link could not be opened.',
    },
    two: {
      title: 'Demo: two-window mode',
      regie: 'Demo director',
      script: (step: number, total: number, when: string) =>
        `Script “Deal Rheintal” · step ${step} of ${total} · ${when}`,
      mode: 'Two windows',
      simulator: 'Simulator plays Kim Kaiser',
      buyer: 'Buyer window',
      buyerWho: 'Hollmann · Jan-Luka',
      supplier: 'Supplier window',
      supplierWho: 'Rheintal · Kim Kaiser',
      checks: 'Checkpoints in the script',
      done: 'done',
      steps: [
        ['Friction', 'Value account shows 23 rush call-offs, Rheintal shares its range'],
        ['Rheintal proposes', 'Director “Rheintal proposes a deal” · folder appears in Today'],
        ['Mandate checks', 'one point outside, recommendation “with condition”'],
        ['Variants', 'recalculate 1.8 %: possibly a minus for Rheintal'],
        ['Accept, Kim confirms', 'confirmation appears live in the buyer window'],
        ['Consequences', 'commitments in the file, initiative R3, plan version 3'],
      ] as [string, string][],
      note: 'Both windows run on the same demo tenant. What arises in the shared space appears on both sides; private content stays in its own window. Without a second person, the simulator plays Kim Kaiser by script.',
      notDemo: 'Two-window mode exists only in the demo tenant.',
      back: 'Demo director',
      k8: {
        script: (step: number, total: number, when: string) =>
          `Script “Category steers itself”, negotiation · step ${step} of ${total} · ${when}`,
        simulator: 'Simulator plays Saar Circuits',
        buyerWho: 'Hollmann · Jonas Feld',
        supplierWho: 'Saar Circuits · Lena Schuster',
        steps: [
          [
            'Multilayer offers',
            'Director “Multilayer offers received” · left: Saar 6.6 % above should cost',
          ],
          ['Release the frame', 'Jonas Feld releases the frame for Saar, with token'],
          [
            'Agents negotiate',
            'non-binding, at most 3 rounds; right: no should cost, no frame, no other bidders, no rank',
          ],
          ['Saar confirms', 'Lena Schuster confirms with token; left: the folder uses it'],
        ] as [string, string][],
        note: 'On the left, Hollmann’s agent negotiates within its frame; on the right, Saar’s agent within its floor. Saar sees neither should cost nor frame, other bidders or rank. Without a second person, the simulator confirms as Lena Schuster, with a token like a person.',
      },
    },
    counterpart: {
      label: 'Counterpart',
      one: 'One window',
      step: 'Simulator: Kim Kaiser’s turn',
      twoWindows: 'Open two windows',
      twoWindowsK8: 'Two windows: negotiation with Saar',
      played: (action: 'vorschlag' | 'bestaetigung' | null): string =>
        action === 'vorschlag'
          ? 'Kim Kaiser proposed the deal and shared the range.'
          : action === 'bestaetigung'
            ? 'Kim Kaiser confirmed. The deal applies.'
            : 'It is not Kim Kaiser’s turn right now.',
      note: 'Without a second person, the simulator plays Kim Kaiser by script, with her rights and her marking.',
    },
    ai: {
      label: 'AI answers',
      modes: { record: 'Record', replay: 'Replay', live: 'Live', fake: 'Test model' },
      note: 'Replay runs the same every time. Live proves that nothing is staged.',
      failed: 'The mode could not be changed.',
    },
    reset: {
      label: 'Reset',
      text: 'Reset the demo to Mon 23 Nov, 07:30. All played signals and decisions are lost.',
      action: 'Reset',
      question: 'Really reset?',
      confirm: 'Yes, reset',
      cancel: 'Cancel',
      done: (clock: string) => `Reset to ${clock}.`,
      missing: 'There is no state yet. Run pnpm demo:hollmann first.',
      failed: 'The reset failed.',
      standText:
        'Or load the state after step 4 of script K4 (month fast-forwarded, Mon 21.12.). The first time it is built from steps 2 to 4, which takes about a minute.',
      standAction: 'Load state: Mon 21.12.',
      standQuestion: 'Load the state of 21.12.?',
      standConfirm: 'Yes, load',
      standRunning: 'Reziproq is loading the state of 21.12. …',
      standDone: (clock: string, built: boolean) =>
        built
          ? `State of 21.12. built from steps 2 to 4 and loaded, clock at ${clock}.`
          : `State of 21.12. loaded, clock at ${clock}.`,
      standFailed: 'The state could not be loaded.',
      standK5Text:
        'For the script “Deal Rheintal”: load the state before step 5 (mandate Rheintal applies, Rheintal proposed on Thu 10.12.). The first time it is built from the steps, which takes about a minute.',
      standK5Action: 'Load state: before step 5 (Deal Rheintal)',
      standK5Question: 'Load the state before step 5?',
      standK5Running: 'Reziproq is loading the state before step 5 …',
      standK5Done: (clock: string, built: boolean) =>
        built
          ? `State before step 5 built from the steps and loaded, clock at ${clock}.`
          : `State before step 5 loaded, clock at ${clock}.`,
      standK6Text:
        'For the script “Strategy takes effect”: load the state after approval (copper signal adopted, PCB strategy version 3 approved on Wed 09.12., mandate suggestions with Jan-Luka and Paul Hahn). The first time it is built from the steps, which takes about a minute.',
      standK6Action: 'Load state: after approval (Strategy takes effect)',
      standK6Question: 'Load the state after approval?',
      standK6Running: 'Reziproq is loading the state after approval …',
      standK6Done: (clock: string, built: boolean) =>
        built
          ? `State after approval built from the steps and loaded, clock at ${clock}.`
          : `State after approval loaded, clock at ${clock}.`,
      standK8Text:
        'For the script “Category steers itself”: load the state after round 2 (shares B decided, multilayer offers in, the agents negotiated two rounds with Saar, Saar confirmed the offer; clock Wed 03.02.). The first time it is built from the steps, which takes a few minutes.',
      standK8Action: 'Load state: after round 2 (Negotiation)',
      standK8Question: 'Load the state after round 2?',
      standK8Running: 'Reziproq is loading the state after round 2 …',
      standK8Done: (clock: string, built: boolean) =>
        built
          ? `State after round 2 built from the steps and loaded, clock at ${clock}.`
          : `State after round 2 loaded, clock at ${clock}.`,
    },
  },
});
