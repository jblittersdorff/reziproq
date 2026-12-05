import { defineMessages } from '@/lib/i18n';

// PO-01 Ablauf 7 (K7-b.1, Vorlage K7-Mail): Texte der Angebotsprüfung

type From = 'zusage' | 'protokoll' | 'notiz';

export const offerCheckMessages = defineMessages({
  de: {
    heading: 'Geprüft von Reziproq',
    deviates: (from: From, offered: string, agreed: string) =>
      `Das Angebot weicht von ${
        from === 'zusage'
          ? 'der Zusage im JBP'
          : from === 'protokoll'
            ? 'dem Protokoll'
            : 'der Notiz in der Akte'
      } ab: Basis ${offered} statt ${agreed}.`,
    fits: (agreed: string) => `Das Angebot passt zur Vereinbarung: Basis ${agreed}.`,
    change: (material: string, from: string, to: string) => `${material} ${from} bis ${to}`,
    cost: 'Mehrkosten für euch im Jahr',
    calc: (volume: string, share: string, change: string) => `${volume} × ${share} % × ${change} %`,
    from: { zusage: 'Zusage', protokoll: 'Protokoll', notiz: 'Notiz' } satisfies Record<
      From,
      string
    >,
    contracts: 'Verträge',
  },
  en: {
    heading: 'Checked by Reziproq',
    deviates: (from: From, offered: string, agreed: string) =>
      `The offer deviates from ${
        from === 'zusage'
          ? 'the commitment in the JBP'
          : from === 'protokoll'
            ? 'the minutes'
            : 'the note in the file'
      }: base ${offered} instead of ${agreed}.`,
    fits: (agreed: string) => `The offer matches the agreement: base ${agreed}.`,
    change: (material: string, from: string, to: string) => `${material} ${from} to ${to}`,
    cost: 'Extra cost for you per year',
    calc: (volume: string, share: string, change: string) => `${volume} × ${share}% × ${change}%`,
    from: { zusage: 'Commitment', protokoll: 'Minutes', notiz: 'Note' } satisfies Record<
      From,
      string
    >,
    contracts: 'Contracts',
  },
});
