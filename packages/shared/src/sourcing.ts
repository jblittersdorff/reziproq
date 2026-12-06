import { z } from 'zod';

// VG-01 Vergabe (K8-d, E-K8-18 bis E-K8-20): Reziproq bereitet eine Vergabe vor (Shortlist,
// Anfragen je Akte), vergleicht die Angebote gegen heute und gegen Soll und legt dem Lead Optionen
// vor. Die Zahlen rechnet die Wert-Engine (G-6): Abstand je Angebot, EBIT je Lieferant aus Volumen
// mal Ersparnis gegen heute, Abstand zu Soll im Los gewichtet mit dem Volumen. Kapazität, höchster
// Anteil nach Regel und Konflikte mit Hypothesen werden geprüft; empfohlen ist nie eine Option mit
// verletzter Regel oder Konflikt.

export const sourcingStates = [
  'vorbereiten',
  'anfragen',
  'angebote',
  'verhandeln',
  'vergeben',
  'abgeschlossen',
] as const;
export type SourcingState = (typeof sourcingStates)[number];

/** Ablauf der Seite Vergabe (Vorlage K8-Vergabe) */
export const sourcingSteps = [
  'vorbereiten',
  'anfragen',
  'angebote',
  'verhandeln',
  'vergeben',
] as const;
export type SourcingStep = (typeof sourcingSteps)[number];

export const sourcingCriterionSchema = z.object({
  key: z.string().min(1).max(40),
  label: z.string().min(1).max(60),
  weight: z.number().int().min(0).max(100),
});
export type SourcingCriterion = z.infer<typeof sourcingCriterionSchema>;

/** VG-01 Ablauf 1: Standard Preis 50, Qualität 25, Kapazität 15, Nachhaltigkeit 10 */
export const defaultSourcingCriteria: SourcingCriterion[] = [
  { key: 'preis', label: 'Preis', weight: 50 },
  { key: 'qualitaet', label: 'Qualität', weight: 25 },
  { key: 'kapazitaet', label: 'Kapazität', weight: 15 },
  { key: 'nachhaltigkeit', label: 'Nachhaltigkeit', weight: 10 },
];

/**
 * Angaben an einer Vergabe in Teil 4 (Aussage „vergabe“), mit denen Reziproq sie bei der Freigabe
 * vorbereitet (E-K8-19): Titel, Teilefamilie der Soll-Kosten, Start, Hypothese, verantwortliche
 * Person und Pflichtbedingungen für alle Bieter
 */
export const sourcingConfigSchema = z.object({
  title: z.string().trim().min(1).max(200),
  family: z.string().min(1).max(40),
  startsOn: z.iso.date(),
  hypothesis: z.string().regex(/^H\d+$/),
  ownerUserId: z.string().min(1),
  mandatory: z.array(z.string().trim().min(1).max(200)).max(10),
});
export type SourcingConfig = z.infer<typeof sourcingConfigSchema>;

export const shortlistGroups = ['bestand', 'ausbau', 'nicht'] as const;
export type ShortlistGroup = (typeof shortlistGroups)[number];

export const shortlistEntrySchema = z.object({
  relationshipId: z.uuid(),
  name: z.string(),
  group: z.enum(shortlistGroups),
  reason: z.string(),
});
export type ShortlistEntry = z.infer<typeof shortlistEntrySchema>;

type MapEntry = { title: string; targetType?: string | undefined; relation?: string | undefined };

/**
 * Shortlist aus den Lieferanten der Warengruppe und der Supplier Map (E-K8-19): Bestand, wenn die
 * Beziehung „stark“ ist, sonst Ausbau; wer ausläuft (Ziel-Typ „beenden“), wird nicht angefragt
 */
export function shortlistOf(
  suppliers: { relationshipId: string; name: string }[],
  map: MapEntry[],
  version: number,
): ShortlistEntry[] {
  const entries = suppliers.map((supplier): ShortlistEntry => {
    const item = map.find((entry) => entry.title === supplier.name);
    if (item?.targetType === 'beenden') {
      return { ...supplier, group: 'nicht', reason: `Ausstieg laut Strategie V${version}` };
    }
    if (item?.relation === 'stark') {
      return { ...supplier, group: 'bestand', reason: `Bestand · Soll-Typ ${item.targetType}` };
    }
    return {
      ...supplier,
      group: 'ausbau',
      reason: item?.targetType
        ? `Ausbau · Soll-Typ ${item.targetType}`
        : 'Ausbau · ohne Ziel in der Supplier Map',
    };
  });
  return shortlistGroups.flatMap((group) => entries.filter((entry) => entry.group === group));
}

/** Angebot je Bieter, strukturiert (VG-01 Ablauf 3) */
export const offerBodySchema = z.object({
  /** Preis je Einheit der Teilefamilie in Cent */
  lines: z
    .array(
      z.object({
        family: z.string().min(1),
        priceCents: z.number().int().min(1),
        unit: z.string().min(1),
      }),
    )
    .min(1),
  /** Freie Kapazität im Jahr in Cent */
  capacityCents: z.number().int().min(0),
  /** Kapazität anderweitig vorgesehen, z. B. für Starrflex (Hypothese H2) */
  reserved: z.object({ hypothesis: z.string(), for: z.string() }).nullable(),
  conditions: z.array(z.string().min(1).max(200)),
});
export type OfferBody = z.infer<typeof offerBodySchema>;

/** Vorschlag einer Aufteilung des Volumens (E-K8-18) */
export const sourcingPathSchema = z.object({
  key: z.string().regex(/^[A-Z]$/),
  title: z.string().min(1).max(120),
  allocation: z
    .array(z.object({ relationshipId: z.uuid(), volumeCents: z.number().int().min(1) }))
    .min(1),
});
export type SourcingPath = z.infer<typeof sourcingPathSchema>;

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Abstand eines Preises gegen heute und gegen Soll in Prozent, eine Nachkommastelle */
export function offerMetrics(priceCents: number, todayCents: number, shouldCents: number) {
  return {
    vsTodayPercent: todayCents > 0 ? round1(((priceCents - todayCents) / todayCents) * 100) : 0,
    // Ohne Soll-Kosten (noch kein Modell) kein Abstand, nie eine Division durch null
    vsShouldPercent: shouldCents > 0 ? round1(((priceCents - shouldCents) / shouldCents) * 100) : 0,
  };
}

export type OfferInput = {
  relationshipId: string;
  name: string;
  priceCents: number;
  todayCents: number;
  capacityCents: number;
  reserved: { hypothesis: string; for: string } | null;
};

export const sourcingViolationKinds = ['kapazitaet', 'anteil_max', 'kein_angebot'] as const;

export const sourcingOptionSchema = z.object({
  key: z.string(),
  title: z.string(),
  allocation: z.array(
    z.object({
      relationshipId: z.uuid(),
      name: z.string(),
      volumeCents: z.number().int(),
      /** Ersparnis gegen heute in Prozent (positiv heißt günstiger) */
      savingsPercent: z.number(),
      ebitCents: z.number().int(),
      vsShouldPercent: z.number(),
    }),
  ),
  ebitYearCents: z.number().int(),
  /** EBIT im Jahr im Verhältnis zum Volumen in Prozent */
  ebitPercent: z.number(),
  /** Anteilig im ersten Jahr ab dem Start */
  startYearCents: z.number().int(),
  gapToShouldPercent: z.number(),
  violated: z.array(z.object({ kind: z.enum(sourcingViolationKinds), text: z.string() })),
  /** Hypothesen, gegen die die Option geht, z. B. „H2“ */
  against: z.array(z.object({ hypothesis: z.string(), text: z.string() })),
  recommended: z.boolean(),
});
export type SourcingOption = z.infer<typeof sourcingOptionSchema>;

const mio = (cents: number) =>
  (cents / 100_000_000).toLocaleString('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

/**
 * Optionen der Vergabe aus den Wegen und Angeboten (E-K8-18): EBIT je Lieferant = Volumen mal
 * Ersparnis gegen heute; im Jahr, anteilig ab dem Startmonat und im Verhältnis zum Volumen; Abstand
 * zu Soll im Los gewichtet mit dem Volumen. Kapazität, höchster Anteil (`shareMax` in Prozent) und
 * vorgesehene Kapazität (Konflikt mit einer Hypothese) werden geprüft. Empfohlen: ohne verletzte
 * Regel und ohne Konflikt, mit dem höchsten EBIT.
 */
export function sourcingOptions(
  paths: SourcingPath[],
  offers: OfferInput[],
  shouldCents: number,
  shareMax: number | null,
  startsOn: string,
): SourcingOption[] {
  const startMonth = Number(startsOn.slice(5, 7));
  const options = paths.map((path): SourcingOption => {
    const total = path.allocation.reduce((sum, entry) => sum + entry.volumeCents, 0);
    const violated: SourcingOption['violated'] = [];
    const against: SourcingOption['against'] = [];
    let weightedGap = 0;
    const allocation = path.allocation.map((entry) => {
      const offer = offers.find((candidate) => candidate.relationshipId === entry.relationshipId);
      if (!offer) {
        violated.push({ kind: 'kein_angebot', text: 'ohne Angebot' });
        return {
          relationshipId: entry.relationshipId,
          name: '',
          volumeCents: entry.volumeCents,
          savingsPercent: 0,
          ebitCents: 0,
          vsShouldPercent: 0,
        };
      }
      const savings =
        offer.todayCents > 0 ? (offer.todayCents - offer.priceCents) / offer.todayCents : 0;
      const vsShould = shouldCents > 0 ? ((offer.priceCents - shouldCents) / shouldCents) * 100 : 0;
      weightedGap += entry.volumeCents * vsShould;
      if (entry.volumeCents > offer.capacityCents) {
        violated.push({
          kind: 'kapazitaet',
          text: `${offer.name} hat nur ${mio(offer.capacityCents)} Mio. € frei`,
        });
      }
      if (shareMax !== null && total > 0 && (entry.volumeCents / total) * 100 > shareMax) {
        violated.push({ kind: 'anteil_max', text: `${offer.name} über ${shareMax} %` });
      }
      if (offer.reserved) {
        against.push({
          hypothesis: offer.reserved.hypothesis,
          text: `nimmt ${offer.reserved.for} die Kapazität`,
        });
      }
      return {
        relationshipId: entry.relationshipId,
        name: offer.name,
        volumeCents: entry.volumeCents,
        savingsPercent: round1(savings * 100),
        ebitCents: Math.round(entry.volumeCents * savings),
        vsShouldPercent: round1(vsShould),
      };
    });
    const ebitYearCents = allocation.reduce((sum, entry) => sum + entry.ebitCents, 0);
    return {
      key: path.key,
      title: path.title,
      allocation,
      ebitYearCents,
      ebitPercent: total > 0 ? round1((ebitYearCents / total) * 100) : 0,
      startYearCents: Math.round((ebitYearCents * (13 - startMonth)) / 12),
      gapToShouldPercent: total > 0 ? round1(weightedGap / total) : 0,
      violated,
      against,
      recommended: false,
    };
  });
  const best = options
    .filter((option) => option.violated.length === 0 && option.against.length === 0)
    .sort((a, b) => b.ebitYearCents - a.ebitYearCents)[0];
  return options.map((option) => ({ ...option, recommended: option.key === best?.key }));
}

/** Angebot auf der Seite Vergabe: gegen heute und gegen Soll (Vorlage K8-Vergabe) */
export const sourcingOfferViewSchema = z.object({
  relationshipId: z.uuid(),
  name: z.string(),
  receivedOn: z.iso.date(),
  version: z.number().int().min(1),
  capacityCents: z.number().int(),
  reserved: z.string().nullable(),
  conditions: z.array(z.string()),
  confirmed: z.boolean(),
  vsTodayPercent: z.number(),
  vsShouldPercent: z.number(),
  /** K8-e: Verhandlung der Agenten mit diesem Bieter, z. B. Runde 2 von 3 */
  negotiation: z
    .object({ status: z.string(), completed: z.number().int(), max: z.number().int() })
    .nullable(),
});
export type SourcingOfferView = z.infer<typeof sourcingOfferViewSchema>;

export const sourcingInviteStates = ['entwurf', 'gesendet'] as const;
export const sourcingOutcomes = ['zuschlag', 'absage'] as const;
export type SourcingOutcome = (typeof sourcingOutcomes)[number];

export const noticeStates = ['geplant', 'entwurf', 'gesendet'] as const;

/** Zuschlag oder Absage je Akte (E-K8-20): erst geplant, nach der Vergabe Entwurf, dann gesendet */
export const sourcingNoticeSchema = z.object({
  relationshipId: z.uuid(),
  name: z.string(),
  kind: z.enum(sourcingOutcomes),
  /** Was der Lieferant liest; eine Absage nennt nie andere Bieter */
  text: z.string(),
  state: z.enum(noticeStates),
});
export type SourcingNotice = z.infer<typeof sourcingNoticeSchema>;

/** Seite Vergabe (`/warengruppen/<id>/vergaben/<vid>`, Vorlage K8-Vergabe), nur Käufer */
export const sourcingViewSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  group: z.object({ id: z.uuid(), name: z.string() }),
  volumeCents: z.number().int(),
  currency: z.string(),
  startsOn: z.iso.date(),
  owner: z.object({ id: z.string(), name: z.string() }).nullable(),
  state: z.enum(sourcingStates),
  criteria: z.array(sourcingCriterionSchema),
  mandatory: z.array(z.string()),
  shortlist: z.array(shortlistEntrySchema),
  invites: z.object({
    state: z.enum(sourcingInviteStates),
    sentBy: z.string().nullable(),
    sentAt: z.iso.datetime({ offset: true }).nullable(),
    dueOn: z.iso.date().nullable(),
    entries: z.array(
      z.object({
        id: z.uuid(),
        relationshipId: z.uuid(),
        name: z.string(),
        state: z.enum(sourcingInviteStates),
        outcome: z.enum(sourcingOutcomes).nullable(),
      }),
    ),
  }),
  offers: z.array(sourcingOfferViewSchema),
  /** Abstand zu Soll gewichtet über die Familie heute (WZ-01) */
  weightedGapPercent: z.number().nullable(),
  hypothesis: z
    .object({
      code: z.string(),
      claim: z.string(),
      state: z.string(),
      certainty: z.enum(['hoch', 'mittel', 'niedrig']),
      href: z.string(),
    })
    .nullable(),
  canSend: z.boolean(),
  /** E-K8-20: Zuschläge und Absagen nach der Vergabe; senden nur der Commodity Manager mit Token */
  notices: z.array(sourcingNoticeSchema),
  canSendNotices: z.boolean(),
  /** Mappe für den Lead, sobald alle Angebote da sind */
  folderHref: z.string().nullable(),
  award: z
    .object({ option: z.string(), by: z.string(), at: z.iso.datetime({ offset: true }) })
    .nullable(),
});
export type SourcingView = z.infer<typeof sourcingViewSchema>;

/** Abschnitt „Vergaben“ an der Warengruppe (Vorlage K8-Warengruppe) */
export const sourcingListSchema = z.object({
  events: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      volumeCents: z.number().int(),
      state: z.enum(sourcingStates),
      owner: z.string().nullable(),
      /** Anfragen, die noch als Entwurf liegen */
      drafts: z.number().int(),
      href: z.string(),
    }),
  ),
});
export type SourcingList = z.infer<typeof sourcingListSchema>;

export const sourcingSendSchema = z
  .object({ token: z.string().min(1).max(100), dueOn: z.iso.date() })
  .strict();
export type SourcingSend = z.infer<typeof sourcingSendSchema>;

/** Was aus einer Option folgt (Vorlage K8-Vergabe-Mappe) */
export const sourcingFollowsSchema = z.object({
  notices: z.array(sourcingNoticeSchema),
  initiative: z.object({
    title: z.string(),
    ebitYearCents: z.number().int(),
    baselineOn: z.iso.date(),
    unit: z.string(),
  }),
  hypothesis: z.object({ code: z.string(), state: z.enum(['geplant', 'bestaetigt']) }).nullable(),
});
export type SourcingFollows = z.infer<typeof sourcingFollowsSchema>;

/** Mappe „<Familie> vergeben“ (`/mappe/vergabe/<id>`, Vorlage K8-Vergabe-Mappe), nur Käufer */
export const sourcingFolderSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  event: z.object({
    id: z.uuid(),
    title: z.string(),
    href: z.string(),
    volumeCents: z.number().int(),
    startsOn: z.iso.date(),
    owner: z.string().nullable(),
  }),
  lead: z.object({ id: z.string(), name: z.string() }).nullable(),
  offers: z.number().int(),
  confirmed: z.number().int(),
  options: z.array(sourcingOptionSchema),
  /** Folgen der gezeigten Option: der entschiedenen, sonst der empfohlenen */
  follows: sourcingFollowsSchema.nullable(),
  mandatory: z.array(z.string()),
  hypothesis: z.object({ code: z.string(), claim: z.string(), href: z.string() }).nullable(),
  canDecide: z.boolean(),
  decision: z
    .object({ option: z.string(), by: z.string(), at: z.iso.datetime({ offset: true }) })
    .nullable(),
});
export type SourcingFolder = z.infer<typeof sourcingFolderSchema>;

export const sourcingAwardSchema = z
  .object({ option: z.string().regex(/^[A-Z]$/), token: z.string().min(1).max(100) })
  .strict();
export type SourcingAward = z.infer<typeof sourcingAwardSchema>;

export const sourcingNoticeSendSchema = z.object({ token: z.string().min(1).max(100) }).strict();
export type SourcingNoticeSend = z.infer<typeof sourcingNoticeSendSchema>;
