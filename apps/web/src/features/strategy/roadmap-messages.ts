import { defineMessages } from '@/lib/i18n';

// WZ-01 (K8-b.3, E-K8-13, T8-16): Roadmaps der Lieferanten in Teil 2 der Strategie. Reziproq
// bereitet die Anfrage vor, ein Mensch gibt sie frei; die Antwort ist eine Quelle für Teil 2.

export const roadmapMessages = defineMessages({
  de: {
    heading: 'Roadmaps der Lieferanten',
    intro:
      'Kapazität und Technologie der Lieferanten; jede Antwort ist eine Quelle für Teil 2 und Beleg für Annahmen.',
    request: 'Roadmap anfragen',
    requestLabel: (supplier: string) => `Roadmap bei ${supplier} anfragen`,
    statuses: {
      entwurf: 'Entwurf',
      angefragt: 'angefragt',
      beantwortet: 'beantwortet',
      abgelaufen: 'abgelaufen',
    },
    draftDetail: 'Entwurf von Reziproq, noch nicht gesendet',
    askedDetail: (person: string | null, due: string) =>
      person ? `Angefragt bei ${person}, Antwort bis ${due}` : `Angefragt, Antwort bis ${due}`,
    answeredDetail: (date: string) => `Quelle: Roadmap vom ${date}`,
    candidateDetail: (contact: string | null) =>
      contact ? `an ${contact}` : 'ohne Ansprechpartner',
    review: 'Prüfen und senden',
    sheetTitle: (supplier: string) => `Roadmap-Anfrage an ${supplier}`,
    sheetSubtitle: 'Entwurf von Reziproq · geht erst nach deiner Freigabe hinaus',
    draftBy: 'Entwurf von Reziproq',
    questionLabel: 'Text an den Lieferanten',
    fieldsLabel: 'Was der Lieferant ausfüllt',
    dueLabel: 'Antwort bis',
    to: (person: string | null) => (person ? `An ${person}` : 'Ohne Ansprechpartner'),
    guardrailTitle: 'Leitplanke',
    guardrailChip: 'Regel',
    guardrail:
      'Der Text nennt nie Anteile, Hypothesen oder Soll-Kosten. Der Lieferant sieht nur, was du hier freigibst.',
    release: 'Freigeben und senden',
    leaks: (words: string) => `Der Text nennt Internes (${words}). Bitte entfernen.`,
    noPerson: 'Für diesen Lieferanten ist kein Ansprechpartner hinterlegt.',
    failed: 'Das ließ sich nicht speichern. Bitte noch einmal.',
    sent: 'Freigegeben. Der Link ist unterwegs.',
    prepared: 'Entwurf von Reziproq liegt bereit.',
    close: 'Schließen',
    loading: 'Roadmaps werden geladen',
    loadFailed: 'Die Roadmaps ließen sich nicht laden.',
  },
  en: {
    heading: 'Supplier roadmaps',
    intro:
      'Capacity and technology of suppliers; every answer is a source for part 2 and evidence for assumptions.',
    request: 'Request roadmap',
    requestLabel: (supplier: string) => `Request roadmap from ${supplier}`,
    statuses: {
      entwurf: 'Draft',
      angefragt: 'requested',
      beantwortet: 'answered',
      abgelaufen: 'expired',
    },
    draftDetail: 'Draft by Reziproq, not sent yet',
    askedDetail: (person: string | null, due: string) =>
      person ? `Requested from ${person}, answer by ${due}` : `Requested, answer by ${due}`,
    answeredDetail: (date: string) => `Source: roadmap of ${date}`,
    candidateDetail: (contact: string | null) => (contact ? `to ${contact}` : 'no contact'),
    review: 'Review and send',
    sheetTitle: (supplier: string) => `Roadmap request to ${supplier}`,
    sheetSubtitle: 'Draft by Reziproq · only goes out after your approval',
    draftBy: 'Draft by Reziproq',
    questionLabel: 'Text to the supplier',
    fieldsLabel: 'What the supplier fills in',
    dueLabel: 'Answer by',
    to: (person: string | null) => (person ? `To ${person}` : 'No contact'),
    guardrailTitle: 'Guardrail',
    guardrailChip: 'Rule',
    guardrail:
      'The text never names shares, hypotheses or should cost. The supplier only sees what you approve here.',
    release: 'Approve and send',
    leaks: (words: string) => `The text names internal matters (${words}). Please remove them.`,
    noPerson: 'There is no contact for this supplier.',
    failed: 'That could not be saved. Please try again.',
    sent: 'Approved. The link is on its way.',
    prepared: 'Draft by Reziproq is ready.',
    close: 'Close',
    loading: 'Loading roadmaps',
    loadFailed: 'The roadmaps could not be loaded.',
  },
});
