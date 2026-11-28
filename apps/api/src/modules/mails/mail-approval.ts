import { type MailCommitment, shortDate } from './mail-commitments.js';

// PO-01 (K2-d.4): Wer nach der Freigabe einen Bestätigungslink bekommt (E-K2-13, BL-01 Regel 1).
// Ohne Datenbank, damit sich die Regel einzeln prüfen lässt.

export interface Contact {
  id: string;
  name: string;
  email: string;
}

export interface LinkRecipient {
  name: string;
  email: string;
  contactId: string | null;
  commitmentIds: string[];
  /** Zeilen für die Mail: „Musterteile Starrflex bis Fr 11.12. (Kim Kaiser)“ */
  lines: string[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * E-K2-13: Jede Person des Lieferanten, die eine Zusage trägt, bekommt einen Link mit ihren
 * Zusagen; die Absenderin der Mail dazu die Zusagen der Käuferseite, um die sie gebeten hat. Die
 * Adresse kommt von der Absenderin oder aus den Ansprechpartnern; ohne Adresse gibt es keinen Link.
 */
export function linkRecipients(input: {
  sender: { name: string; email: string };
  /** Die angelegten Zusagen in der Reihenfolge des Entwurfs */
  commitments: { entry: MailCommitment; id: string }[];
  contacts: Contact[];
  /** Name der eigenen Organisation für Zusagen der Käuferseite */
  ownOrganization: string;
}): { recipients: LinkRecipient[]; withoutAddress: string[] } {
  const recipients = new Map<string, LinkRecipient>();
  const withoutAddress: string[] = [];
  const line = (entry: MailCommitment) =>
    `${entry.title}${entry.dueOn ? ` bis ${shortDate(entry.dueOn)}` : ''} (${
      entry.side === 'buyer' ? `${input.ownOrganization} · ${entry.ownerName}` : entry.ownerName
    })`;
  const add = (
    person: { name: string; email: string; contactId: string | null },
    created: { entry: MailCommitment; id: string },
  ) => {
    const key = person.email.trim().toLowerCase();
    const recipient = recipients.get(key) ?? {
      name: person.name,
      email: person.email.trim(),
      contactId: person.contactId,
      commitmentIds: [],
      lines: [],
    };
    recipient.commitmentIds.push(created.id);
    recipient.lines.push(line(created.entry));
    recipients.set(key, recipient);
  };
  const senderContact = input.contacts.find((contact) => same(contact.email, input.sender.email));
  const sender = {
    name: input.sender.name,
    email: input.sender.email,
    contactId: senderContact?.id ?? null,
  };

  for (const created of input.commitments.filter((item) => item.entry.side === 'supplier')) {
    const owner = created.entry.ownerName;
    if (same(owner, input.sender.name)) {
      add(sender, created);
      continue;
    }
    const contact = input.contacts.find((item) => same(item.name, owner));
    if (contact) add({ name: contact.name, email: contact.email, contactId: contact.id }, created);
    else if (!withoutAddress.some((name) => same(name, owner))) withoutAddress.push(owner);
  }
  for (const created of input.commitments.filter((item) => item.entry.side === 'buyer')) {
    add(sender, created);
  }
  return { recipients: [...recipients.values()], withoutAddress };
}
