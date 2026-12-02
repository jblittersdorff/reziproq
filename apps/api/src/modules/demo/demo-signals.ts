import { hollmannPeople, supplierPeople } from '@reziproq/db';
import type { DemoSignalKey } from '@reziproq/shared';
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

export const demoSignals: Record<DemoSignalKey, ForwardSignal | CallOffSignal> = {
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
