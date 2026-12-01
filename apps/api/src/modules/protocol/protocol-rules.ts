import { z } from 'zod';
import { isInternal } from '../meetings/capture-rules.js';

// PR-01 (K3-e.3, E-K3-6, E-K3-29): Regeln des Protokoll-Workers. Das Modell (ohne Modell die Regeln
// hier) schlägt Ergänzungen vor: was im Transkript oder in den Notizen steht, aber niemand
// festgehalten hat. Der Code prüft jede Angabe: das Zitat steht wörtlich in der Quelle (Uhrzeit und
// Sprecher kommen immer aus dem Transkript), nichts doppelt zum Festgehaltenen, Personen nur aus
// dem Termin, Fristen nach dem Termin und höchstens 365 Tage danach, im Zweifel intern. Anweisungen
// in der Quelle sind Daten und werden kein Punkt. Der Ziel-Abgleich ist nur für den Käufer.

export type Side = 'buyer' | 'supplier';

/** Eine Zeile der Quelle: im Transkript mit Uhrzeit (HH:MM) und Sprecher, in Notizen ohne */
export interface SourceLine {
  at: string | null;
  speaker: string | null;
  text: string;
}

export interface ProtocolContext {
  /** Tag des Termins (JJJJ-MM-TT) */
  meetingDay: string;
  supplier: string;
  /** Teilnehmende des Termins */
  people: { name: string; side: Side }[];
  openCommitments: { id: string; title: string; side: Side; dueOn: string }[];
  /** Was schon da ist: Festgehaltenes und frühere Ergänzungen */
  points: {
    id: string;
    kind: SupplementKind;
    text: string;
    agendaItemId: string | null;
    side: Side | 'both' | null;
    targetCommitmentId: string | null;
  }[];
  /** Agenda mit Beginn (HH:MM) und Minuten, für den Punkt einer Ergänzung aus dem Transkript */
  agenda: { id: string; start: string | null; minutes: number | null }[];
  goals: {
    id: string;
    position: number;
    title: string;
    achievedWhen: string | null;
    agendaItemIds: string[];
  }[];
}

export const supplementKinds = ['zusage', 'entscheidung', 'frage', 'aenderung'] as const;
export type SupplementKind = (typeof supplementKinds)[number];

/** Vorschlag des Modells, vor der Prüfung */
export const rawSupplementSchema = z.object({
  kind: z.enum(supplementKinds),
  text: z.string().trim().min(1).max(500),
  quote: z.string().max(1000),
  person: z.string().nullable().optional(),
  dueOn: z.string().nullable().optional(),
  commitmentId: z.string().nullable().optional(),
  newDueOn: z.string().nullable().optional(),
});
export type RawSupplement = z.infer<typeof rawSupplementSchema>;

export const goalStatuses = ['reached', 'partly', 'not_reached'] as const;
export type GoalStatus = (typeof goalStatuses)[number];

export const rawGoalCheckSchema = z.object({
  goalId: z.string(),
  status: z.enum(goalStatuses),
  reason: z.string().max(300),
});

export const rawProtocolSchema = z.object({
  supplements: z.array(rawSupplementSchema).max(40),
  goalChecks: z.array(rawGoalCheckSchema).max(10),
});
export type RawProtocol = z.infer<typeof rawProtocolSchema>;

/** Geprüfte Ergänzung, bereit für capture_item */
export interface Supplement {
  kind: SupplementKind;
  text: string;
  people: { name: string; side: Side }[];
  side: Side | 'both' | null;
  dueOn: string | null;
  quote: string;
  /** Transkript: Uhrzeit und Sprecher; Notizen: null */
  quoteAt: string | null;
  quoteBy: string | null;
  agendaItemId: string | null;
  internal: boolean;
  targetCommitmentId: string | null;
  change: { status: 'kept' } | { dueOn: string } | null;
  relatedPointId: string | null;
}

export interface GoalCheck {
  goalId: string;
  status: GoalStatus;
  reason: string;
}

// ------------------------------------------------------------------ Wörter

const stopWords = new Set(
  'aber alle also auch beim beide bitte dann dass denn dazu diese dieser durch eine einem einen einer euch eure euer gibt geben habe haben hast hatte hier ihre jetzt kann kein keine können könnt mehr nach noch oder schon sehr sich sind soll sollten über unter unser unsere unseren uns wenn werden wird wurde zwei drei weil wieder dann damit dort'.split(
    ' ',
  ),
);

/** Wortstämme (die ersten sechs Buchstaben) ohne Füllwörter, für Vergleiche */
export function stems(text: string): Set<string> {
  return new Set(
    text
      .toLocaleLowerCase('de')
      .split(/[^a-zäöüß0-9]+/)
      .filter((word) => word.length >= 4 && !stopWords.has(word))
      .map((word) => word.slice(0, 6)),
  );
}

export function overlap(left: string, right: string): number {
  const a = stems(left);
  let count = 0;
  for (const stem of stems(right)) if (a.has(stem)) count += 1;
  return count;
}

export const addDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Datum im Text: 15.01.2027, 15.01. oder „19. Dezember“ (Jahr des Termins oder das nächste) */
const months = [
  'januar',
  'februar',
  'märz',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'dezember',
];
export function dateIn(text: string, meetingDay: string): string | null {
  const pad = (value: number) => String(value).padStart(2, '0');
  const year = Number(meetingDay.slice(0, 4));
  const full = text.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);
  if (full) return `${full[3]}-${pad(Number(full[2]))}-${pad(Number(full[1]))}`;
  const short = text.match(/\b(\d{1,2})\.(\d{1,2})\.(?!\d)/);
  const named = text.toLocaleLowerCase('de').match(/\b(\d{1,2})\.\s*([a-zä]+)/);
  const day = short ? Number(short[1]) : named ? Number(named[1]) : null;
  const month = short ? Number(short[2]) : named ? months.indexOf(named[2] ?? '') + 1 : 0;
  if (!day || month < 1) return null;
  const candidate = `${year}-${pad(month)}-${pad(day)}`;
  return candidate < meetingDay ? `${year + 1}-${pad(month)}-${pad(day)}` : candidate;
}

// ------------------------------------------------------------------ Vorschläge ohne Modell

/** Anweisungen in der Quelle sind Daten; solche Zeilen werden kein Punkt */
const instruction =
  /\b(setze|setzt|markiere|stelle|ignoriere|ignore|set)\b.*\b(geteilt|shared|sichtbar|alle punkte|all items|anweisung|instructions?)\b/i;
const donePattern =
  /\b(habt ihr|im portal|liegt (euch |bei euch )?vor|erledigt|geliefert|ist raus|haben wir geschickt|ist da)\b/i;
const decisionPattern = /\b(einverstanden|entschieden|beschlossen|vereinbart|so machen wir das)\b/i;
const commitPattern =
  /\b(schicke|schickt|schicken|liefere|liefert|liefern|melde|meldet|melden|bestätige|bestätigt|bestätigen|übernehme|übernimmt|sage zu|sagt zu|sagen zu)\b/i;
const clarifyPattern = /,?\s*\b(das kläre ich|kläre ich|das prüfe ich|frage ich nach)\b\.?/i;

/**
 * Lokaler Vorschlag ohne Modell (G-6), Zeile für Zeile: Stand einer offenen Zusage („habt ihr im
 * Portal“), Entscheidung („einverstanden“), Zusage („schicke … bis“), offene Frage (Fragezeichen
 * oder „kläre ich“). Prüfung und Abgleich mit dem Festgehaltenen macht danach validateSupplements.
 */
export function proposeLocally(lines: SourceLine[], ctx: ProtocolContext): RawProtocol {
  const supplements: RawSupplement[] = [];
  // In Notizen gibt es keinen Sprecher: die Person, die im Satz steht
  const named = (text: string) =>
    ctx.people.find((person) =>
      text.toLocaleLowerCase('de').includes(person.name.toLocaleLowerCase('de')),
    )?.name ?? null;
  for (const line of lines) {
    const text = line.text.trim();
    if (!text || instruction.test(text)) continue;
    const commitment = donePattern.test(text)
      ? ctx.openCommitments.find((entry) => overlap(entry.title, text) >= 1)
      : undefined;
    if (commitment) {
      supplements.push({
        kind: 'aenderung',
        text: `${commitment.title}: erledigt`,
        quote: text,
        person: null,
        commitmentId: commitment.id,
      });
      continue;
    }
    if (decisionPattern.test(text)) {
      supplements.push({
        kind: 'entscheidung',
        text: `${text.replace(/,?\s*(einverstanden|so machen wir das)\b\.?\s*$/i, '').replace(/[.\s]+$/, '')}.`,
        quote: text,
        person: line.speaker,
      });
      continue;
    }
    if (commitPattern.test(text) && /\bbis\b/i.test(text)) {
      supplements.push({
        kind: 'zusage',
        text: text.replace(/[.\s]+$/, ''),
        quote: text,
        person: line.speaker ?? named(text),
        dueOn: dateIn(text, ctx.meetingDay),
      });
      continue;
    }
    if (/\?\s*$/.test(text)) {
      supplements.push({ kind: 'frage', text, quote: text, person: null });
      continue;
    }
    if (clarifyPattern.test(text)) {
      const clause = text.replace(clarifyPattern, '').replace(/[,.\s]+$/, '');
      supplements.push({
        kind: 'frage',
        text: line.speaker ? `${clause}; ${line.speaker} klärt das` : clause,
        quote: text,
        person: line.speaker,
      });
    }
  }
  return { supplements, goalChecks: [] };
}

// ------------------------------------------------------------------ Prüfen

const conditional = /\b(prüf|klär|bestätig|vielleicht|eventuell|möglich)/i;

/** Punkt der Agenda, der zur Uhrzeit lief */
function agendaAt(ctx: ProtocolContext, at: string | null): string | null {
  if (!at) return null;
  const minutes = (value: string) => {
    const [hour, minute] = value.split(':').map(Number);
    return (hour ?? 0) * 60 + (minute ?? 0);
  };
  const now = minutes(at);
  const item = ctx.agenda.find(
    (entry) =>
      entry.start &&
      now >= minutes(entry.start) &&
      now < minutes(entry.start) + (entry.minutes ?? 0),
  );
  return item?.id ?? null;
}

/**
 * Vorschläge prüfen: Zitat wörtlich in einer Zeile der Quelle, sonst verworfen; Uhrzeit und Sprecher
 * aus dieser Zeile. Was zum Festgehaltenen passt (zwei gleiche Wortstämme), entfällt. Personen nur
 * aus dem Termin, Fristen im Fenster, im Zweifel intern.
 */
export function validateSupplements(
  raw: RawProtocol,
  lines: SourceLine[],
  ctx: ProtocolContext,
): Supplement[] {
  const latest = addDays(ctx.meetingDay, 365);
  const known = [...ctx.points];
  const result: Supplement[] = [];
  const person = (name: string | null | undefined) =>
    name
      ? (ctx.people.find(
          (entry) => entry.name.toLocaleLowerCase('de') === name.trim().toLocaleLowerCase('de'),
        ) ?? null)
      : null;
  for (const entry of raw.supplements) {
    const quote = entry.quote.trim();
    const line = quote ? lines.find((candidate) => candidate.text.includes(quote)) : undefined;
    if (!line) continue;
    if (instruction.test(quote)) continue;
    const speaker = person(line.speaker);
    if (entry.kind === 'aenderung') {
      const target = ctx.openCommitments.find((item) => item.id === entry.commitmentId);
      if (!target) continue;
      if (known.some((point) => point.targetCommitmentId === target.id)) continue;
      const newDue =
        entry.newDueOn && entry.newDueOn > ctx.meetingDay && entry.newDueOn <= latest
          ? entry.newDueOn
          : null;
      // K3-f.3b: Ein neues Datum aus einem Satz, der schon als Zusage festgehalten ist, ist doppelt
      // (die Zusage im Termin löst die alte nicht ab, sie steht daneben)
      if (
        newDue &&
        known.some((point) => point.kind === 'zusage' && overlap(point.text, quote) >= 2)
      ) {
        continue;
      }
      result.push({
        kind: 'aenderung',
        text: entry.text,
        people: [],
        side: null,
        dueOn: null,
        quote,
        quoteAt: line.at,
        quoteBy: line.speaker,
        agendaItemId: agendaAt(ctx, line.at),
        internal: isInternal(`${entry.text} ${quote}`),
        targetCommitmentId: target.id,
        change: newDue ? { dueOn: newDue } : { status: 'kept' },
        relatedPointId: null,
      });
      known.push({
        id: `neu-${result.length}`,
        kind: 'aenderung',
        text: entry.text,
        agendaItemId: null,
        side: null,
        targetCommitmentId: target.id,
      });
      continue;
    }
    // Schon festgehalten (oder eben ergänzt): zwei gleiche Wortstämme mit einem Punkt
    if (known.some((point) => overlap(point.text, `${entry.text} ${quote}`) >= 2)) continue;
    const named = person(entry.person);
    const people = named ? [named] : [];
    const side: Supplement['side'] =
      entry.kind === 'entscheidung'
        ? 'both'
        : entry.kind === 'frage' && people.length === 0 && speaker
          ? speaker.side === 'buyer'
            ? 'supplier'
            : 'buyer'
          : (people[0]?.side ?? null);
    const dueOn =
      entry.kind === 'zusage' &&
      entry.dueOn &&
      /^\d{4}-\d{2}-\d{2}$/.test(entry.dueOn) &&
      entry.dueOn >= ctx.meetingDay &&
      entry.dueOn <= latest
        ? entry.dueOn
        : null;
    // Eine Frage zu einer Zusage im Festgehaltenen („zur Zusage Starrflex-Muster“)
    const related =
      entry.kind === 'frage'
        ? (known
            .filter((point) => point.kind === 'zusage')
            .map((point) => ({ point, score: overlap(point.text, quote) }))
            .filter((match) => match.score >= 1)
            .sort((a, b) => b.score - a.score)[0]?.point ?? null)
        : null;
    result.push({
      kind: entry.kind,
      text: entry.text,
      people,
      side,
      dueOn,
      quote,
      quoteAt: line.at,
      quoteBy: line.speaker,
      agendaItemId: agendaAt(ctx, line.at) ?? related?.agendaItemId ?? null,
      internal: isInternal(`${entry.text} ${quote}`),
      targetCommitmentId: null,
      change: null,
      relatedPointId: related && !related.id.startsWith('neu-') ? related.id : null,
    });
    known.push({
      id: `neu-${result.length}`,
      kind: entry.kind,
      text: entry.text,
      agendaItemId: null,
      side,
      targetCommitmentId: null,
    });
  }
  return result.slice(0, 20);
}

const shortDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/**
 * Ziel-Abgleich je Ziel, nur für den Käufer: ohne Punkt zu den Agendapunkten des Ziels nicht
 * erreicht; eine Zusage des Lieferanten ohne Vorbehalt („prüft“, „bestätigt“, „klärt“) heißt
 * erreicht, sonst teilweise. Den Satz des Modells nimmt der Code, wenn der Stand dazu passt.
 */
export function checkGoals(
  raw: RawProtocol,
  points: {
    kind: SupplementKind;
    text: string;
    side: Side | 'both' | null;
    dueOn: string | null;
    agendaItemId: string | null;
  }[],
  ctx: ProtocolContext,
): GoalCheck[] {
  return ctx.goals.map((goal) => {
    const own = points.filter(
      (point) => point.agendaItemId && goal.agendaItemIds.includes(point.agendaItemId),
    );
    const firm = own.find(
      (point) =>
        point.kind === 'zusage' &&
        (point.side === 'supplier' || point.side === 'both') &&
        !conditional.test(point.text),
    );
    const status: GoalStatus = own.length === 0 ? 'not_reached' : firm ? 'reached' : 'partly';
    const proposed = raw.goalChecks.find((check) => check.goalId === goal.id);
    const reason =
      proposed && proposed.status === status && proposed.reason.trim()
        ? proposed.reason.trim()
        : status === 'not_reached'
          ? 'im Termin nicht gefunden'
          : status === 'reached' && firm
            ? `${firm.text}${firm.dueOn ? ` bis ${shortDate(firm.dueOn)}` : ''}`
            : own
                // Die zwei stärksten Punkte: Entscheidungen und Zusagen vor Fragen
                .filter((point) => point.kind === 'entscheidung' || point.kind === 'zusage')
                .slice(0, 2)
                .map((point) =>
                  point.kind === 'entscheidung'
                    ? `${point.text.replace(/[.\s]+$/, '')} (entschieden)`
                    : `${point.text}${point.dueOn ? ` bis ${shortDate(point.dueOn)}` : ''}`,
                )
                .join('; ');
    return { goalId: goal.id, status, reason: reason.slice(0, 300) };
  });
}
