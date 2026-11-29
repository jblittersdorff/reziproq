import { defineMessages } from '@/lib/i18n';

// K2-d.7b (E-K2-16, AK-01): Texte zum Gespräch statt Mail, Karte in der Akte (Vorlage L-Ueberblick)
// und Blatt „Gesprächspunkte“.

const countDe = ['keine', 'Ein', 'Zwei', 'Drei'];
const countEn = ['No', 'One', 'Two', 'Three'];

export const callMessages = defineMessages({
  de: {
    kicker: 'Als Nächstes · Gespräch statt Mail',
    ready: (count: number) =>
      count === 1
        ? 'Ein Gesprächspunkt liegt bereit.'
        : `${countDe[count] ?? count} Gesprächspunkte liegen bereit.`,
    points: 'Gesprächspunkte',
    mail: 'Doch eine Mail',
    title: (person: string) => `Ruf ${person} an`,
    subtitle: (commitment: string, name: string) => `${commitment} · ${name}`,
    loading: 'Das Blatt lädt',
    failed: 'Das Blatt ließ sich nicht laden.',
    retry: 'Erneut versuchen',
    why: 'Warum ein Gespräch',
    draft: (count: number) => `Entwurf von Reziproq · ${count} Gesprächspunkte`,
    sources: 'Quellen',
    who: 'Mit wem',
    noAddress: 'keine Mailadresse hinterlegt',
    mailHint: 'Öffnet „Schreiben“ mit einem Entwurf zu den offenen Zusagen.',
    closed: 'Kein Gespräch nötig',
    privateTitle: 'Nur für dich',
    privateChip: 'privat',
    privateText: (name: string) =>
      `Grund und Gesprächspunkte bleiben auf eurer Seite; ${name} sieht sie nicht.`,
  },
  en: {
    kicker: 'Up next · Talk instead of mail',
    ready: (count: number) =>
      count === 1
        ? 'One talking point is ready.'
        : `${countEn[count] ?? count} talking points are ready.`,
    points: 'Talking points',
    mail: 'Send a mail after all',
    title: (person: string) => `Call ${person}`,
    subtitle: (commitment: string, name: string) => `${commitment} · ${name}`,
    loading: 'Loading the sheet',
    failed: 'The sheet could not be loaded.',
    retry: 'Try again',
    why: 'Why a conversation',
    draft: (count: number) => `Draft by Reziproq · ${count} talking points`,
    sources: 'Sources',
    who: 'Who',
    noAddress: 'no mail address recorded',
    mailHint: 'Opens “Write” with a draft about the open commitments.',
    closed: 'No conversation needed',
    privateTitle: 'Only for you',
    privateChip: 'private',
    privateText: (name: string) =>
      `Reason and talking points stay on your side; ${name} does not see them.`,
  },
});
