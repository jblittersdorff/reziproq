import { describe, expect, it } from 'vitest';
import { fallbackSummary, sentencesOf, validSummary } from './mail-text.js';

// K2-d.3c: Zusammenfassung ohne Modell (Testanbieter, Demo ohne Aufzeichnung) und die Zählung der
// Sätze. Die Mail ist das Regie-Signal „Mail von Kim Kaiser“ (DM-01), wie sie weitergeleitet ankommt.
const body =
  '-----Ursprüngliche Nachricht-----\nVon: Kim Kaiser <kim.kaiser@rheintal.example>\nAn: jan-luka@hollmann.example\nBetreff: Musterteile Starrflex und 8D 4711\n\nHallo Herr von Blittersdorff, die Musterteile Starrflex können wir bis 11.12. liefern, wenn wir Ihre Zeichnung Rev. C bis 30.11. haben. Den 8D-Bericht zur Charge 4711 schickt Herr Ott bis Freitag. Viele Grüße Kim Kaiser';
const subject = 'Musterteile Starrflex und 8D 4711';

describe('Zusammenfassung ohne Modell (K2-d.3c)', () => {
  it('überspringt den Kopf der Weiterleitung und nimmt den Text nach der Anrede', () => {
    const summary = fallbackSummary(subject, body);
    expect(summary).toBe(
      'Mail zum Thema „Musterteile Starrflex und 8D 4711“. Die Musterteile Starrflex können wir bis 11.12. liefern, wenn wir Ihre Zeichnung Rev. C bis 30.11. haben.',
    );
    // Sie besteht die Prüfung: zwei Sätze, jede Zahl steht in der Mail
    expect(validSummary(summary, `${subject}\n${body}`)).toBe(summary);
  });

  it('Anrede in einer eigenen Zeile, englischer Kopf, „Hinweis“ ist keine Anrede', () => {
    expect(
      fallbackSummary(
        'Angebot',
        '---------- Forwarded message ---------\nFrom: Tom <tom@saar.example>\nDate: Mon, 23 Nov 2026\nSubject: Angebot\nTo: anna@oem.example\n\nHallo Anna,\n\nanbei das Angebot für 2027. Gruß Tom',
      ),
    ).toBe('Mail zum Thema „Angebot“. Anbei das Angebot für 2027.');
    expect(fallbackSummary('Info', 'Hinweis: Werk Saar steht am 5. Dezember still. Danke.')).toBe(
      'Mail zum Thema „Info“. Hinweis: Werk Saar steht am 5. Dezember still.',
    );
  });
});

describe('Sätze zählen (K2-d.3c)', () => {
  it('Datum, Ordnungszahl, Abkürzung und klein weiter beenden keinen Satz', () => {
    expect(
      sentencesOf(
        'Rheintal liefert die Musterteile bis 11.12. Die Zeichnung Rev. C kommt am 5. Dezember. Danach z. B. Serie.',
      ),
    ).toEqual([
      'Rheintal liefert die Musterteile bis 11.12. Die Zeichnung Rev. C kommt am 5. Dezember.',
      'Danach z. B. Serie.',
    ]);
    expect(sentencesOf('Preis sinkt. Menge steigt! Wann kommt der Plan? ok.')).toEqual([
      'Preis sinkt.',
      'Menge steigt!',
      'Wann kommt der Plan? ok.',
    ]);
  });

  it('eine Zusammenfassung mit Datum gilt als ein Satz, drei Sätze werden verworfen', () => {
    const source = 'Musterteile bis 11.12., Zeichnung bis 30.11.';
    expect(
      validSummary('Rheintal liefert bis 11.12., wenn die Zeichnung bis 30.11. da ist.', source),
    ).not.toBeNull();
    expect(validSummary('Eins. Zwei. Drei.', source)).toBeNull();
  });
});
