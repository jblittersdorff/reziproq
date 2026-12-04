import { defineMessages } from '@/lib/i18n';

// LP-01 (K5-b.4): Texte für Beiträge beim Lieferanten (Vorlagen L5-Termin, L5-Beitrag).

export const supplierContributionMessages = defineMessages({
  de: {
    kicker: (due: string | null, person: string | null) =>
      ['Als Nächstes', due ? `fällig ${due}` : null, person].filter(Boolean).join(' · '),
    title: (title: string) => `Beitrag „${title}“ senden`,
    write: 'Beitrag schreiben',
    label: (n: number) => `Eure Beiträge · ${n}`,
    detail: (agenda: string, person: string | null, due: string | null) =>
      [agenda, person ? `für ${person}` : null, due ? `bis ${due}` : null]
        .filter(Boolean)
        .join(' · '),
    status: {
      angefragt: 'offen',
      fehlt: 'fehlt',
      liegt_vor: 'liegt vor',
      automatisch: 'automatisch',
      offen: 'vorbereitet',
    } as Record<string, string>,
    sheet: {
      subtitle: (agenda: string, due: string | null) =>
        [`Agendapunkt „${agenda}“`, due ? `bis ${due}` : null].filter(Boolean).join(' · '),
      close: 'Schließen',
      send: 'Beitrag senden',
      later: 'Später',
      privateTitle: 'Bleibt bei euch',
      privateChip: 'privat',
      privateText: (customer: string) => `${customer} sieht nur, was du sendest.`,
      empty: 'Bitte mindestens ein Feld ausfüllen.',
      failed: 'Das Senden hat nicht geklappt.',
      closed: 'Dieser Beitrag ist schon gesendet oder nicht mehr offen.',
    },
    sent: 'Beitrag gesendet. Er steht jetzt in der Agenda des Kunden.',
  },
  en: {
    kicker: (due: string | null, person: string | null) =>
      ['Next', due ? `due ${due}` : null, person].filter(Boolean).join(' · '),
    title: (title: string) => `Send contribution “${title}”`,
    write: 'Write contribution',
    label: (n: number) => `Your contributions · ${n}`,
    detail: (agenda: string, person: string | null, due: string | null) =>
      [agenda, person ? `for ${person}` : null, due ? `by ${due}` : null]
        .filter(Boolean)
        .join(' · '),
    status: {
      angefragt: 'open',
      fehlt: 'missing',
      liegt_vor: 'available',
      automatisch: 'automatic',
      offen: 'prepared',
    } as Record<string, string>,
    sheet: {
      subtitle: (agenda: string, due: string | null) =>
        [`agenda item “${agenda}”`, due ? `by ${due}` : null].filter(Boolean).join(' · '),
      close: 'Close',
      send: 'Send contribution',
      later: 'Later',
      privateTitle: 'Stays with you',
      privateChip: 'private',
      privateText: (customer: string) => `${customer} only sees what you send.`,
      empty: 'Please fill in at least one field.',
      failed: 'Sending did not work.',
      closed: 'This contribution has already been sent or is no longer open.',
    },
    sent: 'Contribution sent. It now appears in the customer’s agenda.',
  },
});
