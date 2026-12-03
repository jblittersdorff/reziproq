import { defineMessages } from '@/lib/i18n';

// GP-01 (K4-e.4, Vorlage P-Initiative): Texte der Seite einer Initiative im Gemeinsamen Plan. Ziel,
// Nutzen, Meilensteine und Zusagen sehen beide Seiten; die Wirkung nur ihr.

const monthDe = (iso: string) =>
  new Intl.DateTimeFormat('de-DE', { month: 'long', timeZone: 'UTC' }).format(
    new Date(`${iso.slice(0, 7)}-01T00:00:00Z`),
  );
const monthEn = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(
    new Date(`${iso.slice(0, 7)}-01T00:00:00Z`),
  );

const de = {
  back: 'Gemeinsamer Plan',
  loading: 'Die Initiative wird geladen …',
  failed: 'Die Initiative ließ sich nicht laden.',
  retry: 'Erneut versuchen',
  documentTitle: (title: string) => `Initiative: ${title}`,
  // K4-f.3 (E-K4-34): eine interne Initiative sieht nur die eigene Organisation; über ein
  // Jahresende hinweg stehen beide Jahre im Zeitraum
  where: (from: string, to: string, supplier: string, internal = false) => {
    const year = to.slice(0, 4);
    const span =
      from.slice(0, 7) === to.slice(0, 7)
        ? `${monthDe(from)} ${year}`
        : from.slice(0, 4) === year
          ? `${monthDe(from)} bis ${monthDe(to)} ${year}`
          : `${monthDe(from)} ${from.slice(0, 4)} bis ${monthDe(to)} ${year}`;
    return internal
      ? `Initiative · ${span} · nur für euch, ${supplier} sieht das Thema`
      : `Initiative im Gemeinsamen Plan · ${span} · geteilt mit ${supplier}`;
  },
  nextKicker: (day: string) => `Als Nächstes · Meilenstein ${day}`,
  nextText: (supplier: string, internal = false) =>
    internal
      ? 'Meilenstein nur für euch, bis ihr die Initiative im Plan teilt.'
      : `Meilenstein im Gemeinsamen Plan; ${supplier} sieht ihn auch.`,
  goalLabel: (internal = false): string =>
    internal
      ? 'Ziel und Nutzen · nur für euch, bis ihr sie im Plan teilt'
      : 'Ziel und Nutzen · beide Seiten sehen das',
  goal: 'Ziel',
  benefitOwn: 'Nutzen für euch',
  benefitSupplier: (supplier: string) => `Nutzen für ${supplier}`,
  owners: 'Verantwortlich',
  milestonesLabel: 'Meilensteine und Zusagen',
  noMilestones: 'Noch keine Meilensteine und Zusagen.',
  milestoneOpen: 'offen',
  milestoneDone: (day: string) => `erledigt ${day}`,
  commitmentDetail: (side: string, day: string) => `Zusage ${side} · bis ${day}`,
  commitmentStatus: {
    open: 'offen',
    kept: 'gehalten',
    missed: 'verfehlt',
    replaced: 'ersetzt',
    withdrawn: 'zurückgezogen',
  } as Record<'open' | 'kept' | 'missed' | 'replaced' | 'withdrawn', string>,
  ownSide: 'von euch',
  valueTitle: 'Wirkung · nur für euch',
  valueChip: 'privat',
  confirmed: 'bestätigt',
  inReview: (from: string, to: string) =>
    from.slice(0, 7) === to.slice(0, 7)
      ? `${monthDe(from)} in Prüfung`
      : `${monthDe(from)} bis ${monthDe(to)} in Prüfung`,
  rule: (rule: string) => `Rechenregel · ${rule}`,
  noValue: 'Noch keine Wirkung eingerichtet.',
  noMonths: 'Wirkung eingerichtet; gebucht wird ab dem ersten Monat mit Werten.',
  toAccount: 'Im Wertkonto',
  historyLabel: 'Verlauf',
  editMilestones: 'Meilensteine und Status bearbeiten',
  valueDetail: 'Wirkung im Detail',
  valueDetailText: 'Rechenregel, Baseline, Reifegrad und Monate',
};

export const initiativeMessages = defineMessages({
  de,
  en: {
    back: 'Joint plan',
    loading: 'Loading the initiative …',
    failed: 'The initiative could not be loaded.',
    retry: 'Try again',
    documentTitle: (title: string) => `Initiative: ${title}`,
    where: (from: string, to: string, supplier: string, internal = false) => {
      const year = to.slice(0, 4);
      const span =
        from.slice(0, 7) === to.slice(0, 7)
          ? `${monthEn(from)} ${year}`
          : from.slice(0, 4) === year
            ? `${monthEn(from)} to ${monthEn(to)} ${year}`
            : `${monthEn(from)} ${from.slice(0, 4)} to ${monthEn(to)} ${year}`;
      return internal
        ? `Initiative · ${span} · only for you, ${supplier} sees the topic`
        : `Initiative in the joint plan · ${span} · shared with ${supplier}`;
    },
    nextKicker: (day: string) => `Next · milestone ${day}`,
    nextText: (supplier: string, internal = false) =>
      internal
        ? 'Milestone only for you until you share the initiative in the plan.'
        : `Milestone in the joint plan; ${supplier} sees it too.`,
    goalLabel: (internal = false) =>
      internal
        ? 'Goal and benefit · only for you until you share it in the plan'
        : 'Goal and benefit · both sides see this',
    goal: 'Goal',
    benefitOwn: 'Benefit for you',
    benefitSupplier: (supplier: string) => `Benefit for ${supplier}`,
    owners: 'Responsible',
    milestonesLabel: 'Milestones and commitments',
    noMilestones: 'No milestones or commitments yet.',
    milestoneOpen: 'open',
    milestoneDone: (day: string) => `done ${day}`,
    commitmentDetail: (side: string, day: string) => `Commitment ${side} · by ${day}`,
    commitmentStatus: {
      open: 'open',
      kept: 'kept',
      missed: 'missed',
      replaced: 'replaced',
      withdrawn: 'withdrawn',
    } as Record<'open' | 'kept' | 'missed' | 'replaced' | 'withdrawn', string>,
    ownSide: 'by you',
    valueTitle: 'Impact · only for you',
    valueChip: 'private',
    confirmed: 'confirmed',
    inReview: (from: string, to: string) =>
      from.slice(0, 7) === to.slice(0, 7)
        ? `${monthEn(from)} in review`
        : `${monthEn(from)} to ${monthEn(to)} in review`,
    rule: (rule: string) => `Rule · ${rule}`,
    noValue: 'No impact set up yet.',
    noMonths: 'Impact set up; booking starts with the first month with values.',
    toAccount: 'In the value account',
    historyLabel: 'History',
    editMilestones: 'Edit milestones and status',
    valueDetail: 'Impact in detail',
    valueDetailText: 'Rule, baseline, maturity and months',
  } satisfies typeof de,
});
