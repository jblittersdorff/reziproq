import { hollmannPeople, supplierPeople } from '@reziproq/db';
import type { DemoSignalKey, NegotiationFrame, SupplierNegotiation } from '@reziproq/shared';
import type { ProviderItem } from '../integrations/fake-provider.js';

// DM-01 (K1-g.4): Signale der Regie. Jedes geht durch dieselben Dienste wie das echte Ereignis im
// Betrieb (T1-DM4). „Mail von Kim Kaiser“ ist eine Mail, die Jan-Luka an die Eingangsadresse
// weiterleitet; das Postfach ordnet sie nach seiner Stufe zu: auf Erledigen selbst (Erledigt), auf
// Vorbereiten als Entwurf in Kurz prüfen (Drehbuch K1, Schritt 8). Text wie in DM-01, Kapitel 2.
// „Mail mit Preis −4 %“ (K2-g.3) prüft Reziproq gegen das Mandat und entwirft keine Antwort.

export interface ForwardSignal {
  kind: 'forwarded_mail';
  /** Person des Demo-Mandanten, die weiterleitet */
  forwardedBy: string;
  subject: string;
  from: { name: string; email: string };
  body: string;
  /**
   * K7-b.1 (E-K7-8): Monatswert einer Reihe, der zur Mail feststeht (endgültiger Monatswert statt
   * des vorläufigen); die Regie schreibt ihn vor der Mail
   */
  series?: { source: string; period: string; value: number };
}

/**
 * K4-d.4c (E-K4-25, Drehbuch K1 Schritt 7): Abruf aus dem ERP mit wenig Vorlauf. Er geht durch
 * dieselbe Anbindung wie ein Import (Elementart erp_call_off) und wird dort zum Eilabruf.
 */
export interface CallOffSignal {
  kind: 'erp_call_off';
  /** Lieferant des Demo-Mandanten (Schlüssel in hollmannSuppliers) */
  supplier: string;
  reference: string;
  /** Tage zwischen Abruf und Liefertermin */
  leadDays: number;
}

/**
 * AU-01 (K5-f.4, DM-01 „Autonomie wird verdient“): Jan-Luka hat in acht Wochen 46 Routineantworten
 * entschieden, 45 unverändert (Empfang 24 von 24, Termin 21 von 22). Heute rechnet daraus das Angebot.
 */
export interface AutonomyQuotaSignal {
  kind: 'autonomy_quota';
  person: string;
}

/** SI-01 (K5-g.1): Rheintal schlägt den Deal vor; der Simulator handelt als Kim Kaiser */
export interface SimulatorSignal {
  kind: 'simulator';
}

/** MS-01 (K6-e.3): ein neuer Monatswert einer Reihe; der Lauf um 06:00 erkennt das Signal */
export interface MarketPointSignal {
  kind: 'market_point';
}

/**
 * WT-01 (K8-a.2, Drehbuch K8 Schritt 1): Ein Lieferant verschiebt einen Termin per Mail. Die Mail
 * liegt in der Akte (wie über das Add-in abgelegt), der Termin rückt wie über den Kalenderabgleich;
 * danach prüft der 06:00-Lauf die Annahmen wie im Betrieb.
 */
export interface MovedMeetingSignal {
  kind: 'meeting_moved';
  /** Lieferant des Demo-Mandanten (Schlüssel in hollmannSuppliers) */
  supplier: string;
  /** Stichwort im Titel des Termins */
  keyword: string;
  /** Neuer Tag und Uhrzeit in UTC */
  startsAt: string;
  filedBy: string;
  mail: { subject: string; from: { name: string; email: string }; sentAt: string; body: string };
}

/**
 * VG-01 (K8-d.2, Drehbuch K8 Schritt 5): Jonas Feld hat die Anfragen am 20.01. gesendet (wie auf
 * der Seite Vergabe mit Token); die Angebote kommen bis 02.02. Wer ein Konto hat (Rheintal, Saar
 * Circuits), legt sein Angebot selbst in seine Akte; die übrigen erfasst Jonas Feld aus der Mail.
 * Die Wege A bis C schlägt Reziproq aus den Angeboten vor (E-K8-18).
 */
export interface SourcingOffersSignal {
  kind: 'sourcing_offers';
  title: string;
  sentBy: string;
  sentAt: string;
  dueOn: string;
  offers: {
    supplier: string;
    /** Person des Lieferanten mit Konto; sonst erfasst die Person der Vergabe */
    by: string | null;
    receivedOn: string;
    priceCents: number;
    capacityCents: number;
    reserved: { hypothesis: string; for: string } | null;
    conditions: string[];
  }[];
  paths: { key: string; title: string; allocation: [string, number][] }[];
  /** Kennzahl der Annahme der Hypothese (Zahl der Angebote) */
  kpi: string;
  /** K8-e: Zulassung und Untergrenze beim Lieferanten, Rahmen als Entwurf beim Käufer */
  negotiation: {
    supplier: string;
    by: string;
    setting: SupplierNegotiation;
    frame: NegotiationFrame;
  };
}

/**
 * SI-01 (K8-g, Drehbuch K8 Schritt 6): Der Simulator spielt die Key-Account-Managerin des
 * Lieferanten und bestätigt das Angebot der Verhandlung mit Token, sobald es zu bestätigen gibt
 */
export interface SupplierConfirmSignal {
  kind: 'supplier_confirm';
  supplier: string;
  by: string;
  title: string;
}

/** SI-01 (K8-g): Lena Schuster bestätigt das Angebot von Saar (Signal und Simulator in K8) */
export const saarConfirmSignal: SupplierConfirmSignal = {
  kind: 'supplier_confirm',
  supplier: 'saar',
  by: supplierPeople.lenaSchuster.id,
  title: 'Rahmenvertrag Mehrlagen 2027 bis 2029',
};

/**
 * Demo-Folge K8 (E-K8-25): Eine Person des Lieferanten bucht eine offene Zusage aus dem JBP als
 * gehalten, mit Beleg, über denselben Dienst wie in der Akte (Zusagen, Status „gehalten“)
 */
export interface CommitmentKeptSignal {
  kind: 'commitment_kept';
  supplier: string;
  by: string;
  /** Anfang des Titels der offenen Zusage */
  title: string;
  evidence: { kind: 'document' | 'confirmation'; note: string };
}

export const demoSignals: Record<
  DemoSignalKey,
  | ForwardSignal
  | CallOffSignal
  | AutonomyQuotaSignal
  | SimulatorSignal
  | MarketPointSignal
  | MovedMeetingSignal
  | SourcingOffersSignal
  | SupplierConfirmSignal
  | CommitmentKeptSignal
> = {
  mail_kim_kaiser: {
    kind: 'forwarded_mail',
    forwardedBy: hollmannPeople.janLuka.id,
    subject: 'Musterteile Starrflex und 8D 4711',
    from: { name: supplierPeople.kimKaiser.name, email: supplierPeople.kimKaiser.email },
    body: 'Hallo Herr von Blittersdorff, die Musterteile Starrflex können wir bis 11.12. liefern, wenn wir Ihre Zeichnung Rev. C bis 30.11. haben. Den 8D-Bericht zur Charge 4711 schickt Herr Ott bis Freitag. Viele Grüße Kim Kaiser',
  },
  // K2-g.3 (E-K2-53, Drehbuch K2 Zusatzfall „Mandat“): Preis −4 % und verbindliche Prognose über
  // 6 Monate; beides liegt außerhalb des Mandats Rheintal (−1,5 bis −3 %, höchstens 3 Monate)
  mail_preis_rheintal: {
    kind: 'forwarded_mail',
    forwardedBy: hollmannPeople.janLuka.id,
    subject: 'Preise 2027 und Prognose',
    from: { name: supplierPeople.tomWeber.name, email: supplierPeople.tomWeber.email },
    body: 'Hallo Herr von Blittersdorff, für 2027 können wir den Stückpreis um 4 % senken, wenn Hollmann uns eine verbindliche Prognose über 6 Monate gibt. Den Kapazitätsplan 2028 können wir bis 11.12. schicken. Viele Grüße Tom Weber',
  },
  rheintal_schlaegt_deal_vor: { kind: 'simulator' },
  // MS-01 (K6-e.3, Drehbuch K6 Schritt 2): Kupferindex (Demo-Daten) November 108 gegen Oktober 100
  kupferpreis_plus_8: { kind: 'market_point' },
  // K5-f.4 (AU-01): Quote, die das Angebot „Mehr Spielraum für Routineantworten?“ trägt
  annahmequote_setzen: { kind: 'autonomy_quota', person: hollmannPeople.janLuka.id },
  // K5-f.4 (AU-01): Unterlagen ohne Frage und ohne Zusage; Reziproq bestätigt den Empfang, auf
  // Erledigen selbst, gekennzeichnet „Von Reziproq für Hollmann Antriebe“
  mail_8d_bericht: {
    kind: 'forwarded_mail',
    forwardedBy: hollmannPeople.janLuka.id,
    subject: '8D-Bericht Charge 4711',
    from: { name: supplierPeople.nilsOtt.name, email: supplierPeople.nilsOtt.email },
    body: 'Hallo Herr von Blittersdorff,\nanbei der 8D-Bericht zur Charge 4711 wie besprochen.\nViele Grüße\nNils Ott',
  },
  // PO-01 Ablauf 7 (K7-b.1, Drehbuch K7 Schritt 4, Vorlage K7-Mail): Angebot mit Basis November
  // statt Oktober; Kupfer Oktober bis November endgültig +5 % (E-K7-8)
  mail_kupferangebot: {
    kind: 'forwarded_mail',
    forwardedBy: hollmannPeople.janLuka.id,
    subject: 'Angebot Preisgleitklausel Kupfer',
    from: { name: supplierPeople.leaBrandt.name, email: supplierPeople.leaBrandt.email },
    body: 'Hallo Herr Feld,\nwie im JBP zugesagt, anbei unser Angebot für die Preisgleitklausel Kupfer. Als Basis schlagen wir den November 2026 vor, Schwelle 5 %, Anpassung quartalsweise in beide Richtungen.\nViele Grüße\nLea Brandt',
    series: { source: 'Kupferindex (Demo-Daten)', period: '2026-11-01', value: 105 },
  },
  // WT-01 (K8-a.2, Drehbuch K8 Schritt 1, Vorlage K8-Hypothese): Mail von Moldau PCB vom 15.01.,
  // die Erstmusterprüfung Starrflex verschiebt sich von Do 25.03. auf Mo 31.05.
  erstmuster_moldau: {
    kind: 'meeting_moved',
    supplier: 'moldau',
    keyword: 'Erstmuster',
    startsAt: '2027-05-31T08:00:00.000Z',
    filedBy: hollmannPeople.tomBerg.id,
    mail: {
      subject: 'Erstmuster Starrflex: Prüfung verschoben',
      from: { name: 'Jana Svobodová', email: 'jana.svobodova@moldau.example' },
      sentAt: '2027-01-15T08:12:00.000Z',
      body: 'Guten Tag Herr Berg,\nunser Laminatlieferant liefert das Material für die Erstmuster Starrflex erst im April. Die Erstmusterprüfung verschiebt sich deshalb auf den 31.05.2027. Die Vorserie läuft unverändert.\nViele Grüße\nJana Svobodová',
    },
  },
  // VG-01 (K8-d.2, Vorlage K8-Vergabe): Preise je dm² gegen heute und gegen Soll (20,00 €):
  // Rheintal −2,1 % / +1,8 %, Saar −4,0 % / +6,6 %, Moldau −3,0 % / −1,1 %, Weser −3,5 % / +2,3 %
  angebote_mehrlagen: {
    kind: 'sourcing_offers',
    title: 'Rahmenvertrag Mehrlagen 2027 bis 2029',
    sentBy: hollmannPeople.jonasFeld.id,
    sentAt: '2027-01-20T09:00:00.000Z',
    dueOn: '2027-02-02',
    offers: [
      {
        supplier: 'rheintal',
        by: supplierPeople.kimKaiser.id,
        receivedOn: '2027-02-01',
        priceCents: 2036,
        capacityCents: 240_000_000,
        reserved: null,
        conditions: ['Kupferklausel beidseitig'],
      },
      {
        supplier: 'saar',
        by: supplierPeople.lenaSchuster.id,
        receivedOn: '2027-02-02',
        priceCents: 2132,
        capacityCents: 160_000_000,
        reserved: null,
        conditions: ['Kupferklausel beidseitig', 'Lieferzeit 5 Wochen'],
      },
      {
        supplier: 'moldau',
        by: null,
        receivedOn: '2027-01-29',
        priceCents: 1978,
        capacityCents: 40_000_000,
        reserved: { hypothesis: 'H2', for: 'Starrflex' },
        conditions: ['Kupferklausel beidseitig'],
      },
      {
        supplier: 'weser',
        by: null,
        receivedOn: '2027-02-02',
        priceCents: 2046,
        capacityCents: 40_000_000,
        reserved: null,
        conditions: ['Kupferklausel beidseitig'],
      },
    ],
    paths: [
      {
        key: 'A',
        title: 'Drei Lieferanten',
        allocation: [
          ['rheintal', 200_000_000],
          ['saar', 120_000_000],
          ['weser', 40_000_000],
        ],
      },
      {
        key: 'B',
        title: 'Ohne Saar Circuits',
        allocation: [
          ['rheintal', 280_000_000],
          ['weser', 80_000_000],
        ],
      },
      {
        key: 'C',
        title: 'Moldau einbeziehen',
        allocation: [
          ['rheintal', 200_000_000],
          ['saar', 80_000_000],
          ['moldau', 40_000_000],
          ['weser', 40_000_000],
        ],
      },
    ],
    kpi: 'angebote_mehrlagen',
    // VG-01 (K8-e, Vorlagen K8-Verhandlung und L8-Angebot): Rahmen Saar von Jonas Feld (02.02.),
    // Untergrenze von Lena Schuster: −4,5 % nur ab 1,2 Mio. € im Jahr
    negotiation: {
      supplier: 'saar',
      by: supplierPeople.lenaSchuster.id,
      setting: {
        allowed: true,
        floorPercent: -4.5,
        minVolumeCents: 120_000_000,
        note: 'Galvanik, Ausschuss, Material · Notiz von Lena Schuster',
      },
      frame: {
        targetGapPercent: 4,
        arguments: ['galvanik', 'ausschuss', 'kupferklausel'],
        volumeLimitCents: 120_000_000,
        exclusivity: false,
        maxRounds: 3,
        program: {
          offer: 'ein gemeinsames Programm gegen Ausschuss',
          name: 'Ausschuss-Programm',
          goal: '3 % bis Q4/2027',
        },
      },
    },
  },
  saar_bestaetigt: saarConfirmSignal,
  // Demo-Folge K8 (E-K8-25, Vorlage K8-Warengruppe: „Rheintal hat Basis Oktober am 22.12.
  // bestätigt“): Lea Brandt bucht ihre Zusage aus dem JBP mit dem Angebot als Beleg (H5)
  kupferklausel_bestaetigt: {
    kind: 'commitment_kept',
    supplier: 'rheintal',
    by: supplierPeople.leaBrandt.id,
    title: 'Angebot Preisgleitklausel Kupfer',
    evidence: {
      kind: 'document',
      note: 'Angebot Preisgleitklausel Kupfer mit Basis Oktober 2026, Schwelle 5 %, quartalsweise in beide Richtungen',
    },
  },
  // Demo-Folge K8 (E-K8-25, Vorlage K8-Anteile: „Kapazitätsplan Rheintal SMT-Linie 2“): Mia Kuhn
  // legt den Plan vor der Frist vor und bucht die Zusage aus dem JBP mit ihm als Beleg (H3)
  kapazitaetsplan_rheintal: {
    kind: 'commitment_kept',
    supplier: 'rheintal',
    by: supplierPeople.miaKuhn.id,
    title: 'Kapazitätsplan 2028',
    evidence: {
      kind: 'document',
      note: 'Kapazitätsplan 2028: SMT-Linie 2 mit zweiter Schicht ab April 2027',
    },
  },
  // K4-d.4c: der 24. Eilabruf in 12 Monaten, Baureihe X mit 4 Tagen Vorlauf
  eilabruf_rheintal: {
    kind: 'erp_call_off',
    supplier: 'rheintal',
    reference: 'Baureihe X',
    leadDays: 4,
  },
};

/** Der Abruf, wie er aus dem ERP kommt: Zeitpunkt des Abrufs und Liefertermin in Berlin */
export function callOffItem(
  signal: CallOffSignal,
  relationshipId: string,
  now: Date,
  externalId: string,
): ProviderItem {
  const neededOn = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(new Date(now.getTime() + signal.leadDays * 86_400_000));
  return {
    externalId,
    kind: signal.kind,
    relationshipId,
    text: `Abruf ${signal.reference}`,
    data: { reference: signal.reference, orderedAt: now.toISOString(), neededOn },
  };
}

/** Die weitergeleitete Mail, wie sie an der Eingangsadresse ankommt (mit SPF und DKIM) */
export function forwardedItem(
  signal: ForwardSignal,
  forwarderEmail: string,
  externalId: string,
): ProviderItem {
  return {
    externalId,
    kind: signal.kind,
    relationshipId: null,
    text: signal.body,
    data: {
      from: forwarderEmail,
      spf: 'pass',
      dkim: 'pass',
      subject: `WG: ${signal.subject}`,
      messageId: `<${externalId}@${forwarderEmail.split('@')[1]}>`,
      text: `-----Ursprüngliche Nachricht-----\nVon: ${signal.from.name} <${signal.from.email}>\nAn: ${forwarderEmail}\nBetreff: ${signal.subject}\n\n${signal.body}`,
    },
  };
}
