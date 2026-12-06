import { z } from 'zod';

// VG-01 Verhandlung der Agenten (K8-e, E-K8-21, E-K8-22): unverbindlich, nur im Rahmen, den ein
// Mensch freigegeben hat, nur mit Zulassung durch den Lieferanten, höchstens 3 Runden, jederzeit
// stoppbar. Die Zahlen jeder Runde rechnet der Code (G-6); Reziproq formuliert aus Vorlagen, und ein
// Prüfschritt verwirft jede Runde mit verbotenen Fakten (T8-10). Prozent heißt immer „gegen heute“:
// negativ ist günstiger.

export const negotiationArgumentKeys = [
  'galvanik',
  'ausschuss',
  'material',
  'kupferklausel',
  'lieferzeit',
] as const;
export type NegotiationArgument = (typeof negotiationArgumentKeys)[number];

/** Argumente über Marktniveau („Galvanik und Ausschuss liegen über Marktniveau“) */
const aboveMarket: Partial<Record<NegotiationArgument, string>> = {
  galvanik: 'Galvanik',
  ausschuss: 'Ausschuss',
  material: 'Material',
};
const fixedArguments: Partial<Record<NegotiationArgument, string>> = {
  kupferklausel: 'Kupferklausel in beide Richtungen',
  lieferzeit: 'Lieferzeit höchstens 6 Wochen',
};

export const negotiationProgramSchema = z.object({
  /** Wie der Käufer-Agent es anbietet: „ein gemeinsames Programm gegen Ausschuss“ */
  offer: z.string().trim().min(1).max(120),
  /** Wie es heißt, wenn es angenommen ist: „Ausschuss-Programm“ */
  name: z.string().trim().min(1).max(60),
  /** Ziel des Programms, wird Prüfpunkt im Vertrag: „3 % bis Q4/2027“ */
  goal: z.string().trim().min(1).max(60),
});
export type NegotiationProgram = z.infer<typeof negotiationProgramSchema>;

/** Rahmen je Bieter (käuferprivat): Ziel, Argumente, Grenzen (E-K8-21) */
export const negotiationFrameSchema = z
  .object({
    /** Ziel: höchstens so viel Prozent über Soll */
    targetGapPercent: z.number().min(0).max(50),
    arguments: z.array(z.enum(negotiationArgumentKeys)).min(1).max(5),
    /** Mengenzusage höchstens, Cent im Jahr */
    volumeLimitCents: z.number().int().min(0),
    /** Exklusivität ist nie Teil des Rahmens */
    exclusivity: z.literal(false),
    maxRounds: z.number().int().min(1).max(3),
    program: negotiationProgramSchema.nullable(),
  })
  .strict();
export type NegotiationFrame = z.infer<typeof negotiationFrameSchema>;

/** Einstellung des Lieferanten je Anfrage (lieferantenprivat, E-K8-22) */
export const supplierNegotiationSchema = z
  .object({
    allowed: z.boolean(),
    /** Untergrenze gegen heute, z. B. −4,5 */
    floorPercent: z.number().min(-50).max(0).nullable(),
    /** Die Untergrenze gilt nur ab dieser Menge im Jahr */
    minVolumeCents: z.number().int().min(0).nullable(),
    note: z.string().trim().max(500).nullable(),
  })
  .strict();
export type SupplierNegotiation = z.infer<typeof supplierNegotiationSchema>;

export const negotiationSides = ['buyer', 'supplier'] as const;
export type NegotiationSide = (typeof negotiationSides)[number];

/** Zahlen einer Runde (der Code setzt sie, nie das Modell) */
export const roundProposalSchema = z.object({
  percent: z.number(),
  volumeCents: z.number().int().nullable(),
  /** Angebotenes oder angenommenes Programm */
  program: z.boolean(),
  /** Der Lieferant nennt die Bedingung seiner Untergrenze (Mindestmenge) */
  needsVolume: z.boolean(),
  /** Heutiger Preis des Bieters je Einheit; sein eigener Preis, Grundlage der Prozente */
  todayCents: z.number().int().optional(),
  /** Das angebotene Programm, damit der Agent des Lieferanten es ohne den Rahmen kennt */
  programDetail: negotiationProgramSchema.optional(),
});
export type RoundProposal = z.infer<typeof roundProposalSchema>;

export type RoundEntry = { round: number; side: NegotiationSide; proposal: RoundProposal };

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Ziel gegen heute: Soll mal (1 + Ziel) im Verhältnis zum heutigen Preis */
export function targetPercent(frame: NegotiationFrame, todayCents: number, shouldCents: number) {
  if (todayCents <= 0 || shouldCents <= 0) return 0;
  return round1(
    ((shouldCents * (1 + frame.targetGapPercent / 100) - todayCents) / todayCents) * 100,
  );
}

const lastOf = (rounds: RoundEntry[], side: NegotiationSide) =>
  [...rounds].reverse().find((entry) => entry.side === side)?.proposal ?? null;

/**
 * Gebot des Käufer-Agenten (E-K8-21): Runde 1 das Ziel in ganzen Prozent, danach der halbe Weg zum
 * letzten Angebot, mit Mengenzusage bis zur Grenze und dem Programm
 */
export function buyerProposal(
  frame: NegotiationFrame,
  rounds: RoundEntry[],
  todayCents: number,
  shouldCents: number,
): RoundProposal {
  const target = targetPercent(frame, todayCents, shouldCents);
  const lastBuyer = lastOf(rounds, 'buyer');
  const lastSupplier = lastOf(rounds, 'supplier');
  if (!lastBuyer || !lastSupplier) {
    return { percent: Math.round(target), volumeCents: null, program: false, needsVolume: false };
  }
  const halfway = Math.round((lastBuyer.percent + lastSupplier.percent) / 2);
  return {
    // Nie weniger verlangen, als der Lieferant schon bietet
    percent: Math.min(halfway, lastSupplier.percent),
    volumeCents: Math.min(
      frame.volumeLimitCents,
      lastSupplier.volumeCents ?? frame.volumeLimitCents,
    ),
    program: frame.program !== null,
    needsVolume: false,
  };
}

/**
 * Antwort des Lieferanten-Agenten (E-K8-21): innerhalb der Untergrenze angenommen, sonst die
 * Untergrenze mit ihrer Bedingung; ein Programm nimmt er an
 */
export function supplierProposal(
  setting: SupplierNegotiation,
  ask: RoundProposal,
  /** Eigenes Angebot gegen heute; ohne Untergrenze bleibt der Entwurf dabei */
  currentPercent: number | null = null,
): RoundProposal {
  if (setting.floorPercent === null) {
    return {
      percent: currentPercent ?? 0,
      volumeCents: ask.volumeCents,
      program: false,
      needsVolume: false,
    };
  }
  const floor = setting.floorPercent;
  if (ask.percent >= floor) {
    return { ...ask, needsVolume: false };
  }
  const minimum = setting.minVolumeCents ?? 0;
  return {
    percent: floor,
    volumeCents: minimum > 0 ? Math.max(minimum, ask.volumeCents ?? 0) : ask.volumeCents,
    program: ask.program,
    needsVolume: minimum > 0 && (ask.volumeCents ?? 0) < minimum,
  };
}

export const negotiationStatuses = ['laeuft', 'pause', 'ziel', 'ende', 'gestoppt'] as const;
export type NegotiationStatus = (typeof negotiationStatuses)[number];

/**
 * Stand der Verhandlung: Ziel erreicht, höchstens Runden, gestoppt; nach einer vollen Runde ohne
 * Bewegung des Lieferanten wartet sie auf einen Menschen (Pause)
 */
export function negotiationStatusOf(
  frame: NegotiationFrame,
  rounds: RoundEntry[],
  todayCents: number,
  shouldCents: number,
  stopped: boolean,
  /** Bis zu dieser Runde hat ein Mensch weitere Runden freigegeben */
  releasedRounds = 0,
): { status: NegotiationStatus; completed: number } {
  const supplier = rounds.filter((entry) => entry.side === 'supplier');
  const completed = supplier.length;
  if (stopped) return { status: 'gestoppt', completed };
  const last = supplier.at(-1)?.proposal;
  if (last && last.percent <= targetPercent(frame, todayCents, shouldCents)) {
    return { status: 'ziel', completed };
  }
  if (completed >= frame.maxRounds) return { status: 'ende', completed };
  const before = supplier.at(-2)?.proposal;
  if (last && before && last.percent === before.percent && completed >= releasedRounds) {
    return { status: 'pause', completed };
  }
  return { status: 'laeuft', completed };
}

/** „−6 %“, „−4,5 %“ */
export function percentText(value: number) {
  const abs = Math.abs(value);
  const text = Number.isInteger(abs) ? String(abs) : abs.toFixed(1).replace('.', ',');
  return `${value < 0 ? '−' : value > 0 ? '+' : ''}${text} %`;
}
const mioText = (cents: number) =>
  `${(cents / 100_000_000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mio. €`;

/** Begründung aus den freigegebenen Argumenten, ohne Zahlen */
export function argumentsText(keys: NegotiationArgument[]) {
  const above = keys.flatMap((key) => (aboveMarket[key] ? [aboveMarket[key]] : []));
  const fixed = keys.flatMap((key) => (fixedArguments[key] ? [fixedArguments[key]] : []));
  const first =
    above.length === 0
      ? null
      : above.length === 1
        ? `${above[0]} liegt über Marktniveau`
        : `${above.slice(0, -1).join(', ')} und ${above.at(-1)} liegen über Marktniveau`;
  return [first, ...fixed].filter(Boolean).join(', ');
}

/**
 * Text einer Runde aus der Vorlage (VG-01, Vorlagen K8-Verhandlung und L8-Angebot). Der Agent des
 * Lieferanten kennt den Rahmen nie, nur das Programm aus der Runde des Käufers.
 */
export function roundText(input: {
  side: NegotiationSide;
  round: number;
  proposal: RoundProposal;
  /** Freigegebene Argumente (nur der Käufer-Agent) */
  arguments: NegotiationArgument[];
  program: NegotiationProgram | null;
  previous: RoundProposal | null;
  buyerName: string;
}): string {
  const { proposal, program } = input;
  if (input.side === 'buyer') {
    if (input.round === 1) {
      return `${percentText(proposal.percent)} angefragt; Begründung: ${argumentsText(input.arguments)}`;
    }
    const volume = proposal.volumeCents ? ` bei ${mioText(proposal.volumeCents)}` : '';
    const offered = proposal.program && program ? `, dazu ${program.offer}` : '';
    return `${percentText(proposal.percent)}${volume}${offered}`;
  }
  if (proposal.needsVolume && proposal.volumeCents) {
    return `${percentText(proposal.percent)} möglich, wenn ${input.buyerName} mindestens ${mioText(proposal.volumeCents)} im Jahr zusagt`;
  }
  const held = input.previous && input.previous.percent === proposal.percent;
  const accepted =
    proposal.program && program ? `; ${program.name} mit Ziel ${program.goal} angenommen` : '';
  return `${percentText(proposal.percent)} ${held ? 'bleibt' : 'möglich'}${accepted}`;
}

/** Was eine Runde nie enthält (T8-10): andere Bieter, Zahlen aus Ziel, Mandat und Soll-Kosten */
export type ForbiddenFacts = {
  /** Namen anderer Bieter, auch kurz („Rheintal“) */
  names: string[];
  /** Beträge mit Einheit aus Ziel, Mandat und Soll-Kosten, z. B. „4 %“ oder „20,00 €“ */
  amounts: string[];
};

const comparisons =
  /\b(liegt|liegen|seid|sind|ist)\s+(ihr\s+)?(vorn|vorne|hinten|vorne\s+dran)\b|im\s+vergleich|g(ü|ue)nstiger\s+als|teurer\s+als|andere[nmrs]?\s+(bieter|anbieter|lieferanten)|wettbewerb|\brang\b/i;

/** Beträge im Text als „4 %“, „20,00 €“, „1,2 Mio. €“ in einheitlicher Form */
function amountsIn(text: string) {
  // Mit Vorzeichen: „−4 %“ gegen heute ist nicht „4 %“ über Soll
  return [...text.matchAll(/([−+-]?)(\d+(?:[.,]\d+)?)\s*(Mio\.\s*€|%|€)/g)].map(
    (match) =>
      `${(match[1] ?? '').replace('-', '−')}${(match[2] ?? '').replace('.', ',')} ${(match[3] ?? '').replace(/\s+/g, ' ')}`,
  );
}

/** Prüfschritt vor dem Senden: leer heißt, die Runde darf hinaus (T8-10) */
export function roundLeaks(text: string, forbidden: ForbiddenFacts): string[] {
  const found: string[] = [];
  const lower = text.toLowerCase();
  for (const name of forbidden.names) {
    if (name.trim() && lower.includes(name.toLowerCase())) found.push(`Name: ${name}`);
  }
  const amounts = new Set(amountsIn(text));
  for (const amount of forbidden.amounts.flatMap(amountsIn)) {
    if (amounts.has(amount)) found.push(`Zahl: ${amount}`);
  }
  if (comparisons.test(text)) found.push('Vergleich mit anderen');
  return found;
}

export const roundAuthorKinds = ['reziproq', 'mit_reziproq', 'mensch'] as const;

/** Eine Runde, wie beide Seiten sie gleich gekennzeichnet sehen */
export const negotiationRoundViewSchema = z.object({
  id: z.uuid(),
  round: z.number().int(),
  side: z.enum(negotiationSides),
  text: z.string(),
  authorKind: z.enum(roundAuthorKinds),
  authorOrg: z.string(),
  state: z.enum(['entwurf', 'gesendet']),
  sentAt: z.iso.datetime({ offset: true }).nullable(),
});
export type NegotiationRoundView = z.infer<typeof negotiationRoundViewSchema>;

/** Blatt „Verhandlung der Agenten“ beim Käufer (Vorlage K8-Verhandlung), nur Käufer */
export const negotiationViewSchema = z.object({
  relationshipId: z.uuid(),
  supplier: z.string(),
  /** entwurf: Rahmen noch nicht frei; wartet: Antwort liegt bei einem Menschen des Lieferanten */
  status: z.enum([...negotiationStatuses, 'entwurf', 'wartet']),
  completed: z.number().int(),
  maxRounds: z.number().int(),
  frame: negotiationFrameSchema,
  released: z.object({ by: z.string(), at: z.iso.datetime({ offset: true }) }).nullable(),
  rounds: z.array(negotiationRoundViewSchema),
  /** Letztes Angebot des Lieferanten in der Verhandlung */
  current: z
    .object({
      percent: z.number(),
      gapToShouldPercent: z.number(),
      volumeCents: z.number().int().nullable(),
      program: z.boolean(),
    })
    .nullable(),
  /** Ob der Agent des Lieferanten antwortet; vor seiner ersten Runde unbekannt */
  agent: z.boolean().nullable(),
  confirmed: z.boolean(),
  canRelease: z.boolean(),
  /** VG-01 „Rahmen ändern“: Eigentümer, solange niemand bestätigt hat und nichts gestoppt ist */
  canEditFrame: z.boolean(),
  canContinue: z.boolean(),
  canStop: z.boolean(),
});
export type NegotiationView = z.infer<typeof negotiationViewSchema>;

export const negotiationTokenSchema = z.object({ token: z.string().min(1).max(100) }).strict();
export type NegotiationToken = z.infer<typeof negotiationTokenSchema>;

/** Anfrage beim Lieferanten (`/kunden/<id>/anfragen/<vid>`, Vorlage L8-Angebot) */
export const supplierInquirySchema = z.object({
  inviteId: z.uuid(),
  title: z.string(),
  customer: z.string(),
  sentAt: z.iso.datetime({ offset: true }).nullable(),
  dueOn: z.iso.date().nullable(),
  request: z.object({
    text: z.string(),
    family: z.string(),
    unit: z.string(),
    startsOn: z.iso.date(),
    period: z.string().nullable(),
    mandatory: z.array(z.string()),
  }),
  offers: z.array(
    z.object({
      version: z.number().int(),
      receivedOn: z.iso.date(),
      priceCents: z.number().int(),
      capacityCents: z.number().int(),
      conditions: z.array(z.string()),
      confirmed: z.boolean(),
    }),
  ),
  rounds: z.array(negotiationRoundViewSchema),
  setting: supplierNegotiationSchema,
  /** Was die Agenten ausgehandelt haben und ein Mensch bestätigen kann */
  proposal: z
    .object({
      percent: z.number(),
      priceCents: z.number().int(),
      volumeCents: z.number().int().nullable(),
      program: z.string().nullable(),
      aboveFloor: z.boolean(),
    })
    .nullable(),
  canConfirm: z.boolean(),
  outcome: z.object({ kind: z.enum(['zuschlag', 'absage']), text: z.string() }).nullable(),
});
export type SupplierInquiry = z.infer<typeof supplierInquirySchema>;

export const supplierInquiryListSchema = z.object({
  inquiries: z.array(
    z.object({
      inviteId: z.uuid(),
      title: z.string(),
      dueOn: z.iso.date().nullable(),
      offered: z.boolean(),
      outcome: z.enum(['zuschlag', 'absage']).nullable(),
      href: z.string(),
    }),
  ),
});
export type SupplierInquiryList = z.infer<typeof supplierInquiryListSchema>;
