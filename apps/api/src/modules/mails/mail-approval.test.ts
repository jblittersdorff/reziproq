import { describe, expect, it } from 'vitest';
import { linkRecipients } from './mail-approval.js';
import type { MailCommitment } from './mail-commitments.js';

// PO-01 (K2-d.4), E-K2-13: Wer nach der Freigabe einen Bestätigungslink bekommt. Zusagen wie in der
// Mail von Kim Kaiser (DM-01).

const commitment = (
  title: string,
  side: 'buyer' | 'supplier',
  ownerName: string,
  dueOn: string,
): MailCommitment => ({
  title,
  side,
  ownerName,
  ownerUserId: null,
  dueOn,
  quote: title,
  span: null,
  replaces: null,
});

const sender = { name: 'Kim Kaiser', email: 'kim@rheintal.example' };
const contacts = [
  { id: 'c-kim', name: 'Kim Kaiser', email: 'Kim@Rheintal.example' },
  { id: 'c-nils', name: 'Nils Ott', email: 'nils@rheintal.example' },
];

describe('Links nach der Freigabe (E-K2-13)', () => {
  it('je Person mit Zusage ein Link; die Absenderin dazu mit den Zusagen der Käuferseite', () => {
    const { recipients, withoutAddress } = linkRecipients({
      sender,
      contacts,
      ownOrganization: 'Hollmann Antriebe',
      commitments: [
        {
          id: 'm',
          entry: commitment('Musterteile Starrflex', 'supplier', 'Kim Kaiser', '2026-12-11'),
        },
        { id: 'z', entry: commitment('Zeichnung Rev. C', 'buyer', 'Jan-Luka', '2026-11-30') },
        {
          id: '8d',
          entry: commitment('8D-Bericht Charge 4711', 'supplier', 'Nils Ott', '2026-11-27'),
        },
      ],
    });
    expect(recipients).toEqual([
      {
        name: 'Kim Kaiser',
        email: 'kim@rheintal.example',
        contactId: 'c-kim',
        commitmentIds: ['m', 'z'],
        lines: [
          'Musterteile Starrflex bis Fr 11.12. (Kim Kaiser)',
          'Zeichnung Rev. C bis Mo 30.11. (Hollmann Antriebe · Jan-Luka)',
        ],
      },
      {
        name: 'Nils Ott',
        email: 'nils@rheintal.example',
        contactId: 'c-nils',
        commitmentIds: ['8d'],
        lines: ['8D-Bericht Charge 4711 bis Fr 27.11. (Nils Ott)'],
      },
    ]);
    expect(withoutAddress).toEqual([]);
  });

  it('ohne bekannte Adresse kein Link, aber der Name steht dabei; die Absenderin bekommt die Käuferseite auch ohne eigene Zusage', () => {
    const { recipients, withoutAddress } = linkRecipients({
      sender,
      contacts: [],
      ownOrganization: 'Hollmann Antriebe',
      commitments: [
        { id: '8d', entry: commitment('8D-Bericht', 'supplier', 'Nils Ott', '2026-11-27') },
        { id: 'p', entry: commitment('Prüfplan', 'supplier', 'nils ott', '2026-12-01') },
        { id: 'z', entry: commitment('Zeichnung Rev. C', 'buyer', 'Jan-Luka', '2026-11-30') },
      ],
    });
    expect(withoutAddress).toEqual(['Nils Ott']);
    expect(recipients.map((entry) => [entry.name, entry.contactId, entry.commitmentIds])).toEqual([
      ['Kim Kaiser', null, ['z']],
    ]);
  });
});
