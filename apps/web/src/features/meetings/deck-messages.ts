import { defineMessages } from '@/lib/i18n';

// DK-01 (K3-d.3, Vorlage J-Deck): Texte der Seite Deck

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const de = {
  title: (type: string | null) => (type ? `Deck fürs ${type}` : 'Deck zum Termin'),
  loading: 'Deck wird geladen …',
  failed: 'Das Deck konnte nicht geladen werden.',
  retry: 'Erneut versuchen',
  ask: 'Frag zum Termin',
  present: 'Präsentation starten',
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
    shared = false,
  ) =>
    [
      type ? `Deck fürs ${type}` : 'Deck',
      `${slides} ${plural(slides, 'Folie', 'Folien')}${
        pages > 0 ? ` und ${pages} ${plural(pages, 'Seite', 'Seiten')} aus Uploads` : ''
      }`,
      `Version ${version}, ${shared ? 'geteilt' : 'Entwurf'}`,
      `erstellt am ${built} aus ${contributions} ${plural(contributions, 'Beitrag', 'Beiträgen')}`,
    ].join(' · '),
  subEmpty: 'Noch kein Deck',
  nextKicker: (date: string) => `Als Nächstes · Termin am ${date}`,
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
  // K3-d.4: Prüfung vor dem Teilen und Teilen (DK-01 Schritt 3 und 4)
  shareKicker: (supplier: string, date: string) =>
    `Als Nächstes · Mit ${supplier} teilen bis ${date}`,
  checkTitle: (privateHits: number, slides: number) =>
    privateHits > 0
      ? `Deck prüfen und teilen: ${slides} ${plural(slides, 'Folie zeigt', 'Folien zeigen')} Privates`
      : slides > 0
        ? `Deck prüfen und teilen: Reziproq hat nichts Privates gefunden, ${
            slides === 1 ? 'eine Folie solltest du' : `${slides} Folien solltest du`
          } ansehen`
        : 'Deck prüfen und teilen: Reziproq hat nichts Privates gefunden',
  checkText: (positions: number[], gaps: number) =>
    [
      positions.length > 0
        ? `${plural(positions.length, 'Folie', 'Folien')} ${positions.join(' und ')} ${plural(
            positions.length,
            'nennt',
            'nennen',
          )} eure Zahlen in Euro oder Privates. Reziproq schlägt vor, das dort zu entfernen.`
        : null,
      gaps > 0
        ? `${gaps === 1 ? 'Eine Lücke bleibt' : `${gaps === 2 ? 'Zwei' : gaps} Lücken bleiben`} sichtbar und ${
            gaps === 1 ? 'wird' : 'werden'
          } im Termin geklärt.`
        : null,
    ]
      .filter(Boolean)
      .join(' '),
  adjustAndShare: (positions: number[]) =>
    `${plural(positions.length, 'Folie', 'Folien')} ${positions.join(' und ')} anpassen und teilen`,
  shareOpen: 'So teilen',
  sharedKicker: (version: number, at: string) => `Geteilt · Version ${version} am ${at}`,
  sharedTitle: (version: number, supplier: string) =>
    `Version ${version} ist mit ${supplier} geteilt`,
  sharedText:
    'Das Deck ist ohne Sprechernotizen geteilt. Baut ihr es neu, wird es eine neue Fassung.',
  sharedDone: (version: number, supplier: string) =>
    `Geteilt. ${supplier} sieht Version ${version}.`,
  dialogTitle: 'So teilen',
  dialogSubtitle: (supplier: string, version: number) => `Geht an ${supplier} · Version ${version}`,
  dialogClose: 'Schließen',
  dialogShare: 'Teilen',
  dialogCancel: 'Abbrechen',
  dialogWhat: 'Was geteilt wird',
  dialogSlides: (slides: number) =>
    `${slides} ${plural(slides, 'Folie', 'Folien')} mit Quellen und Seiten aus Uploads`,
  dialogNotes: 'ohne Sprechernotizen',
  dialogGaps: (positions: number[]) =>
    `${plural(positions.length, 'Lücke', 'Lücken')} auf ${plural(positions.length, 'Folie', 'Folien')} ${positions.join(', ')}`,
  dialogGapsDetail: 'bleiben sichtbar und werden im Termin geklärt',
  dialogHits: 'Treffer der Prüfung',
  dialogHit: (position: number, text: string) => `Folie ${position}: ${text}`,
  dialogRelease: 'bewusst mit teilen',
  dialogNote: (supplier: string) =>
    `${supplier} sieht die Folien mit Quellen, nie eure Sprechernotizen. Jeder Treffer bleibt nur, wenn du ihn bewusst mit teilst.`,
  shareFailed: 'Das Teilen hat nicht geklappt. Bitte noch einmal versuchen.',
  checked: 'Geprüft vor dem Teilen',
  checkOk: 'Gut',
  checkReview: 'Prüfen',
  checkGap: 'Lücke',
  checkReleased: 'mit geteilt',
  checkNothingPrivate: 'Nichts Privates: Ziele, Notizen und Mandat fehlen',
  checkSources: (sourced: number, all: number) =>
    sourced === all
      ? `Jede Zahl mit Quelle · ${all} ${plural(all, 'Folie', 'Folien')}`
      : `${sourced} von ${all} Folien mit Zahlen haben eine Quelle`,
  checkHit: (position: number, text: string) => `Folie ${position}: ${text}`,
  checkGaps: (gaps: { position: number; title: string }[]) =>
    gaps.map((gap) => `Folie ${gap.position} ${gap.title}`).join(', '),
  visibleShared: (supplier: string) => `geteilt mit ${supplier}`,
  visibleSharedChip: 'beide Seiten',
  // Lieferant (E-K3-25)
  supplierLabel: (version: number, at: string) => `Deck · Version ${version}, geteilt am ${at}`,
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
    present: 'Start presentation',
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
      shared = false,
    ) =>
      [
        type ? `Deck for the ${type}` : 'Deck',
        `${slides} ${plural(slides, 'slide', 'slides')}${
          pages > 0 ? ` and ${pages} ${plural(pages, 'page', 'pages')} from uploads` : ''
        }`,
        `Version ${version}, ${shared ? 'shared' : 'draft'}`,
        `built on ${built} from ${contributions} ${plural(contributions, 'contribution', 'contributions')}`,
      ].join(' · '),
    subEmpty: 'No deck yet',
    nextKicker: (date: string) => `Next · meeting on ${date}`,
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
    shareKicker: (supplier: string, date: string) => `Next · share with ${supplier} by ${date}`,
    checkTitle: (privateHits: number, slides: number) =>
      privateHits > 0
        ? `Check and share the deck: ${slides} ${plural(slides, 'slide shows', 'slides show')} private content`
        : slides > 0
          ? `Check and share the deck: Reziproq found nothing private, look at ${
              slides === 1 ? 'one slide' : `${slides} slides`
            }`
          : 'Check and share the deck: Reziproq found nothing private',
    checkText: (positions: number[], gaps: number) =>
      [
        positions.length > 0
          ? `${plural(positions.length, 'Slide', 'Slides')} ${positions.join(' and ')} ${plural(
              positions.length,
              'shows',
              'show',
            )} your figures in euro or private content. Reziproq suggests removing it there.`
          : null,
        gaps > 0
          ? `${gaps === 1 ? 'One gap stays' : `${gaps} gaps stay`} visible and ${gaps === 1 ? 'is' : 'are'} clarified in the meeting.`
          : null,
      ]
        .filter(Boolean)
        .join(' '),
    adjustAndShare: (positions: number[]) =>
      `Adjust ${plural(positions.length, 'slide', 'slides')} ${positions.join(' and ')} and share`,
    shareOpen: 'How to share',
    sharedKicker: (version: number, at: string) => `Shared · version ${version} on ${at}`,
    sharedTitle: (version: number, supplier: string) =>
      `Version ${version} is shared with ${supplier}`,
    sharedText:
      'The deck is shared without speaker notes. If you rebuild it, it becomes a new version.',
    sharedDone: (version: number, supplier: string) =>
      `Shared. ${supplier} sees version ${version}.`,
    dialogTitle: 'How to share',
    dialogSubtitle: (supplier: string, version: number) =>
      `Goes to ${supplier} · version ${version}`,
    dialogClose: 'Close',
    dialogShare: 'Share',
    dialogCancel: 'Cancel',
    dialogWhat: 'What is shared',
    dialogSlides: (slides: number) =>
      `${slides} ${plural(slides, 'slide', 'slides')} with sources and pages from uploads`,
    dialogNotes: 'without speaker notes',
    dialogGaps: (positions: number[]) =>
      `${plural(positions.length, 'Gap', 'Gaps')} on ${plural(positions.length, 'slide', 'slides')} ${positions.join(', ')}`,
    dialogGapsDetail: 'stay visible and are clarified in the meeting',
    dialogHits: 'Findings of the check',
    dialogHit: (position: number, text: string) => `Slide ${position}: ${text}`,
    dialogRelease: 'share deliberately',
    dialogNote: (supplier: string) =>
      `${supplier} sees the slides with sources, never your speaker notes. A finding only stays if you share it deliberately.`,
    shareFailed: 'Sharing did not work. Please try again.',
    checked: 'Checked before sharing',
    checkOk: 'Good',
    checkReview: 'Check',
    checkGap: 'Gap',
    checkReleased: 'shared too',
    checkNothingPrivate: 'Nothing private: goals, notes and mandate are absent',
    checkSources: (sourced: number, all: number) =>
      sourced === all
        ? `Every figure with a source · ${all} ${plural(all, 'slide', 'slides')}`
        : `${sourced} of ${all} slides with figures have a source`,
    checkHit: (position: number, text: string) => `Slide ${position}: ${text}`,
    checkGaps: (gaps: { position: number; title: string }[]) =>
      gaps.map((gap) => `Slide ${gap.position} ${gap.title}`).join(', '),
    visibleShared: (supplier: string) => `shared with ${supplier}`,
    visibleSharedChip: 'both sides',
    supplierLabel: (version: number, at: string) => `Deck · version ${version}, shared on ${at}`,
    rowLabel: 'Deck',
    rowTitle: 'Deck for the meeting',
    rowBuilt: (slides: number, gaps: number, built: string) =>
      `${slides} ${plural(slides, 'slide', 'slides')}${
        gaps > 0 ? `, ${gaps} ${plural(gaps, 'gap', 'gaps')}` : ''
      } · draft from ${built}`,
    rowLater: (due: string) => `Reziproq builds it after the deadline on ${due}`,
  } satisfies typeof de,
});
