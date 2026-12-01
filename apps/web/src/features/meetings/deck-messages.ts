import { defineMessages } from '@/lib/i18n';

// DK-01 (K3-d.3, Vorlage J-Deck): Texte der Seite Deck

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const de = {
  title: (type: string | null) => (type ? `Deck fürs ${type}` : 'Deck zum Termin'),
  loading: 'Deck wird geladen …',
  failed: 'Das Deck konnte nicht geladen werden.',
  retry: 'Erneut versuchen',
  ask: 'Frag zum Termin',
  phasesLabel: 'Phase des Termins',
  now: 'jetzt',
  phases: { vorbereiten: 'Vorbereiten', im_termin: 'Im Termin', danach: 'Danach' },
  sub: (
    type: string | null,
    slides: number,
    pages: number,
    version: number,
    built: string,
    contributions: number,
  ) =>
    [
      type ? `Deck fürs ${type}` : 'Deck',
      `${slides} ${plural(slides, 'Folie', 'Folien')}${
        pages > 0 ? ` und ${pages} ${plural(pages, 'Seite', 'Seiten')} aus Uploads` : ''
      }`,
      `Version ${version}, Entwurf`,
      `erstellt am ${built} aus ${contributions} ${plural(contributions, 'Beitrag', 'Beiträgen')}`,
    ].join(' · '),
  subEmpty: 'Noch kein Deck',
  nextKicker: (date: string) => `Als Nächstes · Termin am ${date}`,
  nextGaps: (positions: number[]) =>
    `Lücken klären: ${plural(positions.length, 'Folie', 'Folien')} ${positions.join(' und ')}`,
  nextGapsText:
    'Ohne Beitrag bleiben sie im Deck sichtbar und werden im Termin geklärt. Die Personen haben eine Erinnerung bekommen.',
  nextReview: 'Deck durchgehen',
  nextReviewText: 'Alle Beiträge liegen vor. Sprechernotizen bleiben bei euch.',
  viewSlide: (position: number) => `Folie ${position} ansehen`,
  beforeKicker: (due: string) => `Als Nächstes · Beiträge bis ${due}`,
  beforeTitle: 'Reziproq baut das Deck nach der Frist',
  beforeText: 'Aus Agenda, Beiträgen und Unterlagen; fehlende Beiträge bleiben als Lücke sichtbar.',
  beforeTextShared: 'Erst wenn die Agenda geteilt ist, gibt es Beiträge für das Deck.',
  buildNow: 'Jetzt bauen',
  rebuild: 'Neu bauen',
  backToMeeting: 'Zum Termin',
  slides: 'Folien',
  chips: { upload: 'Upload', gap: 'Lücke', fonts: 'prüfen' },
  slideLabel: (position: number) => `Folie ${position}`,
  kicker: (position: number | null, title: string | null) =>
    position ? `${position} · ${title ?? ''}` : null,
  gapTitle: (person: string | null) => (person ? `Beitrag fehlt · ${person}` : 'Beitrag fehlt'),
  page: (kind: 'pdf' | 'pptx', page: number) => `${kind === 'pptx' ? 'Folie' : 'Seite'} ${page}`,
  fontsReplaced: (fonts: string[]) => `Schrift ersetzt: ${fonts.join(', ')}. Bitte prüfen.`,
  uploadOf: (by: string, kind: 'pdf' | 'pptx', shown: number, total: number) =>
    `${by} · ${kind === 'pptx' ? 'PowerPoint' : 'PDF'}, ${
      shown === total ? `${total}` : `${shown} von ${total}`
    } ${kind === 'pptx' ? plural(total, 'Folie', 'Folien') : plural(total, 'Seite', 'Seiten')}`,
  chartLabel: (title: string) => `${title} je Monat`,
  target: (value: string) => `Ziel ${value}`,
  axis: (title: string, unit: string, from: number) =>
    `${title} in ${unit}${from > 0 ? `, Achse ab ${from} ${unit}` : ''}`,
  speakerNote: 'Sprechernotiz · nur für euch',
  privateChip: 'privat',
  noNote: 'Keine Sprechernotiz zu dieser Folie.',
  aboutTitle: 'Diese Folie',
  agendaPoint: 'Agendapunkt',
  visible: 'Sichtbar',
  visibleDraft: 'nur für euch, bis ihr teilt',
  visibleChip: 'intern',
  chart: 'Diagramm',
  chartKind: 'Säulen mit Ziellinie · nur Standarddiagramme',
  sources: 'Quellen',
  noSources: 'aus dem Termin',
  side: { buyer: 'eure Seite', supplier: (supplier: string) => supplier },
  uploads: 'Uploads · automatisch zugeordnet',
  uploadsNote:
    'Uploads bleiben unverändert. Ihr Text ist über Frag Reziproq mit Seite oder Folie durchsuchbar.',
  uploadRow: (
    by: string,
    kind: 'pdf' | 'pptx',
    shown: number,
    total: number,
    point: number | null,
  ) =>
    [
      by,
      `${kind === 'pptx' ? 'PPTX' : 'PDF'}, ${shown === total ? total : `${shown} von ${total}`} ${
        kind === 'pptx' ? plural(total, 'Folie', 'Folien') : plural(total, 'Seite', 'Seiten')
      }`,
      point ? `Punkt ${point}` : 'ohne Punkt',
    ].join(' · '),
  fontsChip: 'prüfen',
  buildFailed: 'Das Deck ließ sich nicht bauen. Bitte noch einmal versuchen.',
  // Zeile in Vorbereiten
  rowLabel: 'Deck',
  rowTitle: 'Deck zum Termin',
  rowBuilt: (slides: number, gaps: number, built: string) =>
    `${slides} ${plural(slides, 'Folie', 'Folien')}${
      gaps > 0 ? `, ${gaps} ${plural(gaps, 'Lücke', 'Lücken')}` : ''
    } · Entwurf vom ${built}`,
  rowLater: (due: string) => `Reziproq baut es nach der Frist am ${due}`,
};

export const deckMessages = defineMessages({
  de,
  en: {
    title: (type: string | null) => (type ? `Deck for the ${type}` : 'Deck for the meeting'),
    loading: 'Loading deck …',
    failed: 'The deck could not be loaded.',
    retry: 'Try again',
    ask: 'Ask about the meeting',
    phasesLabel: 'Phase of the meeting',
    now: 'now',
    phases: { vorbereiten: 'Prepare', im_termin: 'In the meeting', danach: 'Afterwards' },
    sub: (
      type: string | null,
      slides: number,
      pages: number,
      version: number,
      built: string,
      contributions: number,
    ) =>
      [
        type ? `Deck for the ${type}` : 'Deck',
        `${slides} ${plural(slides, 'slide', 'slides')}${
          pages > 0 ? ` and ${pages} ${plural(pages, 'page', 'pages')} from uploads` : ''
        }`,
        `Version ${version}, draft`,
        `built on ${built} from ${contributions} ${plural(contributions, 'contribution', 'contributions')}`,
      ].join(' · '),
    subEmpty: 'No deck yet',
    nextKicker: (date: string) => `Next · meeting on ${date}`,
    nextGaps: (positions: number[]) =>
      `Clarify gaps: ${plural(positions.length, 'slide', 'slides')} ${positions.join(' and ')}`,
    nextGapsText:
      'Without a contribution they stay visible in the deck and are clarified in the meeting. The people got a reminder.',
    nextReview: 'Go through the deck',
    nextReviewText: 'All contributions are in. Speaker notes stay with you.',
    viewSlide: (position: number) => `View slide ${position}`,
    beforeKicker: (due: string) => `Next · contributions by ${due}`,
    beforeTitle: 'Reziproq builds the deck after the deadline',
    beforeText:
      'From agenda, contributions and documents; missing contributions stay visible as gaps.',
    beforeTextShared: 'Only once the agenda is shared are there contributions for the deck.',
    buildNow: 'Build now',
    rebuild: 'Rebuild',
    backToMeeting: 'To the meeting',
    slides: 'Slides',
    chips: { upload: 'Upload', gap: 'Gap', fonts: 'check' },
    slideLabel: (position: number) => `Slide ${position}`,
    kicker: (position: number | null, title: string | null) =>
      position ? `${position} · ${title ?? ''}` : null,
    gapTitle: (person: string | null) =>
      person ? `Contribution missing · ${person}` : 'Contribution missing',
    page: (kind: 'pdf' | 'pptx', page: number) => `${kind === 'pptx' ? 'Slide' : 'Page'} ${page}`,
    fontsReplaced: (fonts: string[]) => `Font replaced: ${fonts.join(', ')}. Please check.`,
    uploadOf: (by: string, kind: 'pdf' | 'pptx', shown: number, total: number) =>
      `${by} · ${kind === 'pptx' ? 'PowerPoint' : 'PDF'}, ${
        shown === total ? `${total}` : `${shown} of ${total}`
      } ${kind === 'pptx' ? plural(total, 'slide', 'slides') : plural(total, 'page', 'pages')}`,
    chartLabel: (title: string) => `${title} per month`,
    target: (value: string) => `Target ${value}`,
    axis: (title: string, unit: string, from: number) =>
      `${title} in ${unit}${from > 0 ? `, axis from ${from} ${unit}` : ''}`,
    speakerNote: 'Speaker note · only for you',
    privateChip: 'private',
    noNote: 'No speaker note for this slide.',
    aboutTitle: 'This slide',
    agendaPoint: 'Agenda item',
    visible: 'Visible',
    visibleDraft: 'only for you until you share',
    visibleChip: 'internal',
    chart: 'Chart',
    chartKind: 'Columns with target line · standard charts only',
    sources: 'Sources',
    noSources: 'from the meeting',
    side: { buyer: 'your side', supplier: (supplier: string) => supplier },
    uploads: 'Uploads · assigned automatically',
    uploadsNote:
      'Uploads stay unchanged. Their text is searchable in Ask Reziproq with page or slide.',
    uploadRow: (
      by: string,
      kind: 'pdf' | 'pptx',
      shown: number,
      total: number,
      point: number | null,
    ) =>
      [
        by,
        `${kind === 'pptx' ? 'PPTX' : 'PDF'}, ${shown === total ? total : `${shown} of ${total}`} ${
          kind === 'pptx' ? plural(total, 'slide', 'slides') : plural(total, 'page', 'pages')
        }`,
        point ? `Item ${point}` : 'no item',
      ].join(' · '),
    fontsChip: 'check',
    buildFailed: 'The deck could not be built. Please try again.',
    rowLabel: 'Deck',
    rowTitle: 'Deck for the meeting',
    rowBuilt: (slides: number, gaps: number, built: string) =>
      `${slides} ${plural(slides, 'slide', 'slides')}${
        gaps > 0 ? `, ${gaps} ${plural(gaps, 'gap', 'gaps')}` : ''
      } · draft from ${built}`,
    rowLater: (due: string) => `Reziproq builds it after the deadline on ${due}`,
  } satisfies typeof de,
});
