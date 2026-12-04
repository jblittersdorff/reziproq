import { defineMessages } from '@/lib/i18n';

// LP-01 (K5-b.3a): Texte der Seite Kunden beim Lieferanten (Vorlage L5-Kunden).

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const customerListMessages = defineMessages({
  de: {
    title: 'Kunden',
    sub: (org: string, n: number) =>
      `${org} · ${n} ${plural(n, 'Kunde', 'Kunden')} in Reziproq · je Kunde eine eigene Akte`,
    ask: {
      label: 'Frag in deinen Akten',
      placeholder: 'z. B. Zielpreis Hollmann',
      submit: 'Fragen',
      heading: 'Antwort von Reziproq',
      none: (q: string) => `Zu „${q}“ findet Reziproq in euren Akten nichts.`,
      noneText:
        'Ziele, Zielpreise, Mandate und Bewertungen gehören zur eigenen Seite eines Kunden. Reziproq kann sie nicht lesen, auch nicht für deinen Agenten.',
      hits: (n: number) =>
        `${n} ${plural(n, 'Treffer', 'Treffer')} aus dem, was eure Kunden mit euch teilen, je Akte für sich.`,
      sources: 'Geteiltes je Akte',
      tooShort: (n: number) => `Mindestens ${n} Zeichen.`,
      failed: 'Die Suche hat nicht geklappt.',
    },
    list: {
      label: (n: number) => `Deine Kunden · ${n}`,
      typeNone: 'Typ noch nicht geteilt',
      revenue: (amount: string, year: number) => `${amount} Umsatz ${year}`,
      planWaiting: 'Plan wartet auf dich',
      nextMeeting: (date: string) => `nächster Termin ${date}`,
      rating: (rating: string) => `${rating}-Kunde`,
      hint: 'A-, B- und C-Kunde ist eure Einordnung und bleibt bei euch.',
    },
    rule: {
      label: 'Getrennte Akten',
      chip: 'Regel',
      title: 'Was ein Kunde mit euch teilt, sieht kein anderer Kunde.',
      text: 'Euer Agent nutzt es nur in der Akte dieses Kunden. Reziproq prüft das bei jeder neuen Version automatisch.',
    },
    states: {
      loading: 'Kunden werden geladen',
      failed: 'Die Kunden konnten nicht geladen werden.',
      emptyTitle: 'Noch keine Kunden in Reziproq',
      emptyText: 'Sobald ein Kunde euch einlädt, entsteht hier seine Akte.',
    },
  },
  en: {
    title: 'Customers',
    sub: (org: string, n: number) =>
      `${org} · ${n} ${plural(n, 'customer', 'customers')} in Reziproq · one file per customer`,
    ask: {
      label: 'Ask your files',
      placeholder: 'e.g. target price Hollmann',
      submit: 'Ask',
      heading: 'Answer from Reziproq',
      none: (q: string) => `Reziproq finds nothing about “${q}” in your files.`,
      noneText:
        'Goals, target prices, mandates and ratings belong to a customer’s own side. Reziproq cannot read them, not even for your agent.',
      hits: (n: number) =>
        `${n} ${plural(n, 'hit', 'hits')} from what your customers share with you, per file.`,
      sources: 'Shared, per file',
      tooShort: (n: number) => `At least ${n} characters.`,
      failed: 'The search did not work.',
    },
    list: {
      label: (n: number) => `Your customers · ${n}`,
      typeNone: 'type not shared yet',
      revenue: (amount: string, year: number) => `${amount} revenue ${year}`,
      planWaiting: 'plan waits for you',
      nextMeeting: (date: string) => `next meeting ${date}`,
      rating: (rating: string) => `${rating} customer`,
      hint: 'A, B and C customer is your own rating and stays with you.',
    },
    rule: {
      label: 'Separate files',
      chip: 'Rule',
      title: 'What one customer shares with you, no other customer sees.',
      text: 'Your agent uses it only in that customer’s file. Reziproq checks this automatically with every new version.',
    },
    states: {
      loading: 'Loading customers',
      failed: 'The customers could not be loaded.',
      emptyTitle: 'No customers in Reziproq yet',
      emptyText: 'As soon as a customer invites you, their file appears here.',
    },
  },
});
