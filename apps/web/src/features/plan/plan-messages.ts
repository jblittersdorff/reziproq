import { defineMessages } from '@/lib/i18n';

// GP-01 (K4-e.3, Vorlage P-Freigabe): Texte der Seite des Gemeinsamen Plans. Der Plan nennt keine
// Werte; sie stehen im Wertkonto.

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const de = {
  title: (year: number | null) => (year ? `Gemeinsamer Plan ${year}` : 'Gemeinsamer Plan'),
  loading: 'Der Plan wird geladen …',
  failed: 'Der Plan ließ sich nicht laden.',
  retry: 'Erneut versuchen',
  empty: 'Noch kein Gemeinsamer Plan',
  emptyText: 'Der Plan entsteht im JBP; danach entwirft Reziproq die Version aus dem Protokoll.',
  validLine: (version: number, day: string) =>
    `Version ${version} · gilt · freigegeben ${day} von beiden Seiten`,
  draftLine: (version: number, by: string | null) =>
    by ? `Version ${version} · Entwurf ${by}` : `Version ${version} · Entwurf`,
  sponsorLine: (version: number, name: string) => `Version ${version} · liegt bei ${name}`,
  supplierLine: (version: number, name: string) => `Version ${version} · liegt bei ${name}`,
  byReziproq: (day: string | null) =>
    day ? `von Reziproq aus dem Protokoll vom ${day}` : 'von Reziproq',
  kickerFor: (sponsor: string | null, contact: string | null) =>
    [
      'Als Nächstes',
      [sponsor ? `für ${sponsor}` : null, contact ? `dann ${contact}` : null]
        .filter(Boolean)
        .join(', '),
    ]
      .filter(Boolean)
      .join(' · '),
  submitTitleReziproq: (year: number | null, version: number) =>
    `${year ? `Gemeinsamer Plan ${year}, ` : ''}Version ${version}: Reziproq hat die Ergebnisse aus dem JBP eingearbeitet`,
  submitTitle: (version: number) => `Version ${version} zur Freigabe geben`,
  submitText: (news: string[], version: number) =>
    `${news.length > 0 ? `Neu sind ${news.join(', ')}. ` : ''}Erst wenn beide Seiten freigeben, gilt Version ${version} und wird eingefroren.`,
  submitTo: (name: string | null) => (name ? `Zur Freigabe an ${name}` : 'Zur Freigabe geben'),
  showChanges: 'Unterschiede ansehen',
  releaseKicker: 'Als Nächstes · Interne Freigabe',
  releaseTitle: (version: number) => `Version ${version} freigeben`,
  releaseText: (supplier: string, contact: string | null) =>
    `Mit deiner Freigabe geht die Version an ${contact ? `${contact} bei ${supplier}` : supplier}. Erst wenn auch ${supplier} freigibt, gilt sie und wird eingefroren.`,
  release: 'Freigeben',
  returnAction: 'Zurückgeben',
  returnReason: 'Warum gibst du die Version zurück?',
  returnSend: 'Zurückgeben',
  cancel: 'Abbrechen',
  released: 'Freigegeben. Die Version liegt jetzt beim Lieferanten.',
  submitted: 'Zur Freigabe gegeben.',
  returned: 'Zurückgegeben.',
  actionFailed: 'Das hat nicht geklappt. Bitte die Seite neu laden und noch einmal versuchen.',
  waitingSponsor: (name: string, day: string | null) =>
    day
      ? `Liegt seit ${day} bei ${name} zur internen Freigabe.`
      : `Liegt bei ${name} zur internen Freigabe.`,
  waitingSupplier: (supplier: string, contact: string | null) =>
    `Liegt bei ${supplier}${contact ? ` (${contact})` : ''} zur Freigabe.`,
  changesHeading: (draft: string | null) =>
    draft ? `Entwurf von Reziproq aus dem Protokoll vom ${draft}` : 'Was sich ändert',
  changesSources: ['Protokoll', 'Lieferantenplan', 'Scorecard'],
  changesStatement: (news: number, stricter: number, dropped: number) =>
    [
      news > 0
        ? `Die Version übernimmt ${news === 1 ? 'ein Ergebnis' : `${news} Ergebnisse`} aus dem JBP.`
        : null,
      stricter > 0
        ? stricter === 1
          ? 'Ein Ziel wird strenger.'
          : `${stricter} Ziele werden strenger.`
        : null,
      dropped > 0 ? (dropped === 1 ? 'Eines entfällt.' : `${dropped} entfallen.`) : null,
    ]
      .filter(Boolean)
      .join(' '),
  changeKinds: { neu: 'Neu', strenger: 'Strenger', entfaellt: 'Entfällt' } as Record<
    'neu' | 'strenger' | 'entfaellt',
    string
  >,
  initiativesLabel: (year: number | null, count: number) =>
    `Initiativen${year ? ` ${year}` : ''} · ${count}`,
  initiativeNext: (title: string, day: string) => `${title} bis ${day}`,
  initiativeChips: {
    planned: 'geplant',
    running: 'läuft',
    done: 'fertig',
    stopped: 'beendet',
  } as Record<'planned' | 'running' | 'done' | 'stopped', string>,
  initiativeNew: 'neu',
  doneTitle: (titles: string[]) => `Fertig: ${titles.join(', ')}`,
  topicsLabel: 'Themen ohne Initiative',
  topicFrom: (supplier: string, name: string) => `von ${supplier}, ${name}`,
  topicOwn: (name: string) => `von ${name}`,
  topicNext: 'ins nächste JBP',
  topicLater: 'später',
  topicParked: 'geparkt',
  topicParkedSince: (version: number) => `geparkt seit Version ${version}`,
  noTopics: 'Alle Themen stehen in Initiativen.',
  releaseLabel: 'Freigabe',
  stepDraft: (day: string | null) => (day ? `Entwurf im JBP ${day}` : 'Entwurf'),
  stepDraftDetail: 'gemeinsam erarbeitet',
  stepVersion: (version: number, reziproq: boolean) =>
    reziproq ? `Version ${version} von Reziproq` : `Version ${version}`,
  stepVersionDetail: (when: string | null) => (when ? `${when} aus dem Protokoll` : 'im Entwurf'),
  stepInternal: 'Interne Freigabe',
  stepInternalDetail: (name: string | null, day: string | null) =>
    [name ? `Sponsor ${name}` : 'SRO', day].filter(Boolean).join(' · '),
  stepSupplier: (supplier: string) => `Freigabe ${supplier}`,
  stepSupplierDetail: (name: string | null, day: string | null) =>
    [name, day].filter(Boolean).join(' · ') || 'Lieferant',
  stepValid: 'Plan gilt',
  stepValidDetail: (version: number, day: string | null) =>
    day ? `Version ${version} eingefroren am ${day}` : `Version ${version} wird eingefroren`,
  scorecardLabel: 'Scorecard im Plan',
  scorecardTitle: (count: number) => `${count} ${plural(count, 'Kennzahl', 'Kennzahlen')}`,
  scorecardDetail: (items: string[], more: number) =>
    `${items.join(', ')}${more > 0 ? ` und ${more} weitere` : ''}`,
  privateTitle: 'Nur für euch',
  privateChip: 'privat',
  privateText: (supplier: string) =>
    `Werte der Initiativen stehen im Wertkonto. ${supplier} sieht im Plan Ziel, Nutzen für beide Seiten, Meilensteine und Zusagen.`,
  toAccount: 'Zum Wertkonto',
  validTitle: (version: number) => `Version ${version} · gilt`,
  validDetail: (day: string) => `freigegeben ${day} von beiden Seiten`,
  versionsTitle: 'Alle Versionen',
  versionsDetail: 'eingefroren und lesbar',
  workLabel: 'Im Plan arbeiten',
  workTopics: 'Themen sammeln und parken',
  workInitiative: 'Initiative anlegen',
  workVersions: 'Freigaben und neue Version',
};

export const planMessages = defineMessages({
  de,
  en: {
    title: (year: number | null) => (year ? `Joint plan ${year}` : 'Joint plan'),
    loading: 'Loading the plan …',
    failed: 'The plan could not be loaded.',
    retry: 'Try again',
    empty: 'No joint plan yet',
    emptyText:
      'The plan is created in the JBP; afterwards Reziproq drafts the version from the minutes.',
    validLine: (version: number, day: string) =>
      `Version ${version} · in force · released ${day} by both sides`,
    draftLine: (version: number, by: string | null) =>
      by ? `Version ${version} · draft ${by}` : `Version ${version} · draft`,
    sponsorLine: (version: number, name: string) => `Version ${version} · with ${name}`,
    supplierLine: (version: number, name: string) => `Version ${version} · with ${name}`,
    byReziproq: (day: string | null) =>
      day ? `by Reziproq from the minutes of ${day}` : 'by Reziproq',
    kickerFor: (sponsor: string | null, contact: string | null) =>
      [
        'Next',
        [sponsor ? `for ${sponsor}` : null, contact ? `then ${contact}` : null]
          .filter(Boolean)
          .join(', '),
      ]
        .filter(Boolean)
        .join(' · '),
    submitTitleReziproq: (year: number | null, version: number) =>
      `${year ? `Joint plan ${year}, ` : ''}version ${version}: Reziproq has worked in the JBP results`,
    submitTitle: (version: number) => `Submit version ${version} for release`,
    submitText: (news: string[], version: number) =>
      `${news.length > 0 ? `New are ${news.join(', ')}. ` : ''}Version ${version} only applies and is frozen once both sides release it.`,
    submitTo: (name: string | null) =>
      name ? `Send to ${name} for release` : 'Submit for release',
    showChanges: 'View differences',
    releaseKicker: 'Next · Internal release',
    releaseTitle: (version: number) => `Release version ${version}`,
    releaseText: (supplier: string, contact: string | null) =>
      `With your release the version goes to ${contact ? `${contact} at ${supplier}` : supplier}. It only applies and is frozen once ${supplier} releases it too.`,
    release: 'Release',
    returnAction: 'Return',
    returnReason: 'Why are you returning the version?',
    returnSend: 'Return',
    cancel: 'Cancel',
    released: 'Released. The version is now with the supplier.',
    submitted: 'Submitted for release.',
    returned: 'Returned.',
    actionFailed: 'That did not work. Please reload the page and try again.',
    waitingSponsor: (name: string, day: string | null) =>
      day
        ? `With ${name} for internal release since ${day}.`
        : `With ${name} for internal release.`,
    waitingSupplier: (supplier: string, contact: string | null) =>
      `With ${supplier}${contact ? ` (${contact})` : ''} for release.`,
    changesHeading: (draft: string | null) =>
      draft ? `Draft by Reziproq from the minutes of ${draft}` : 'What changes',
    changesSources: ['Minutes', 'Supplier plan', 'Scorecard'],
    changesStatement: (news: number, stricter: number, dropped: number) =>
      [
        news > 0
          ? `The version takes over ${news === 1 ? 'one result' : `${news} results`} from the JBP.`
          : null,
        stricter > 0
          ? stricter === 1
            ? 'One target gets stricter.'
            : `${stricter} targets get stricter.`
          : null,
        dropped > 0
          ? dropped === 1
            ? 'One item is dropped.'
            : `${dropped} items are dropped.`
          : null,
      ]
        .filter(Boolean)
        .join(' '),
    changeKinds: { neu: 'New', strenger: 'Stricter', entfaellt: 'Dropped' } as Record<
      'neu' | 'strenger' | 'entfaellt',
      string
    >,
    initiativesLabel: (year: number | null, count: number) =>
      `Initiatives${year ? ` ${year}` : ''} · ${count}`,
    initiativeNext: (title: string, day: string) => `${title} by ${day}`,
    initiativeChips: {
      planned: 'planned',
      running: 'running',
      done: 'done',
      stopped: 'stopped',
    } as Record<'planned' | 'running' | 'done' | 'stopped', string>,
    initiativeNew: 'new',
    doneTitle: (titles: string[]) => `Done: ${titles.join(', ')}`,
    topicsLabel: 'Topics without an initiative',
    topicFrom: (supplier: string, name: string) => `from ${supplier}, ${name}`,
    topicOwn: (name: string) => `from ${name}`,
    topicNext: 'for the next JBP',
    topicLater: 'later',
    topicParked: 'parked',
    topicParkedSince: (version: number) => `parked since version ${version}`,
    noTopics: 'All topics are part of initiatives.',
    releaseLabel: 'Release',
    stepDraft: (day: string | null) => (day ? `Draft in the JBP ${day}` : 'Draft'),
    stepDraftDetail: 'worked out together',
    stepVersion: (version: number, reziproq: boolean) =>
      reziproq ? `Version ${version} by Reziproq` : `Version ${version}`,
    stepVersionDetail: (when: string | null) => (when ? `${when} from the minutes` : 'in draft'),
    stepInternal: 'Internal release',
    stepInternalDetail: (name: string | null, day: string | null) =>
      [name ? `Sponsor ${name}` : 'SRO', day].filter(Boolean).join(' · '),
    stepSupplier: (supplier: string) => `Release by ${supplier}`,
    stepSupplierDetail: (name: string | null, day: string | null) =>
      [name, day].filter(Boolean).join(' · ') || 'Supplier',
    stepValid: 'Plan applies',
    stepValidDetail: (version: number, day: string | null) =>
      day ? `Version ${version} frozen on ${day}` : `Version ${version} will be frozen`,
    scorecardLabel: 'Scorecard in the plan',
    scorecardTitle: (count: number) => `${count} ${plural(count, 'KPI', 'KPIs')}`,
    scorecardDetail: (items: string[], more: number) =>
      `${items.join(', ')}${more > 0 ? ` and ${more} more` : ''}`,
    privateTitle: 'Only for you',
    privateChip: 'private',
    privateText: (supplier: string) =>
      `Values of the initiatives are in the value account. ${supplier} sees goal, benefit for both sides, milestones and commitments in the plan.`,
    toAccount: 'To the value account',
    validTitle: (version: number) => `Version ${version} · in force`,
    validDetail: (day: string) => `released ${day} by both sides`,
    versionsTitle: 'All versions',
    versionsDetail: 'frozen and readable',
    workLabel: 'Work on the plan',
    workTopics: 'Collect and park topics',
    workInitiative: 'Add an initiative',
    workVersions: 'Releases and new version',
  } satisfies typeof de,
});
