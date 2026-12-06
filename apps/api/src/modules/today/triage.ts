import { createHash } from 'node:crypto';
import {
  backedSentence,
  captureItemSchema,
  type DueItem,
  daysBetween,
  type FocusTopicKind,
  type FocusTopicLevel,
  type Hint,
  type ImpactSeverity,
  relationshipOfHref,
  type SentenceFact,
  toolByKey,
  type WorkerLevel,
} from '@reziproq/shared';

// HE-01 Dienst 1 (K1-c): Aus jedem Ergebnis eines Moduls wird genau ein Fokus-Thema. Hier nur die
// Abbildung ohne Datenbank: Stufe, Art, Titel und der Satz mit seinen Fakten (G-6).

export type Locale = 'de' | 'en';

export const sourceTypes = ['due', 'hint', 'ai_draft', 'agent_run', 'inbound'] as const;
export type SourceType = (typeof sourceTypes)[number];

/** Ein Ergebnis, bevor die Triage es speichert; Punktzahl kommt im Dienst dazu */
export interface TriageCandidate {
  sourceType: SourceType;
  sourceId: string;
  level: FocusTopicLevel;
  kind: FocusTopicKind;
  title: string;
  sentence: string;
  facts: SentenceFact[];
  objectType: string;
  objectId: string | null;
  relationshipId: string | null;
  counterpart: string | null;
  dueDate: string | null;
  href: string | null;
  severity: ImpactSeverity | null;
  /** Kurz prüfen: geschätzte Sekunden je Entwurf */
  reviewSeconds: number | null;
  /** „Als Nächstes“ im Format von Start und Mein Tag, bis K1-e sie ablöst */
  dueItem: DueItem | null;
  /** K2-d.7: Zusage, die ein Entwurf „Zusagen aus Mail“ ersetzt */
  replacesCommitmentId?: string | null;
}

export const keyOf = (candidate: { sourceType: string; sourceId: string }) =>
  `${candidate.sourceType}:${candidate.sourceId}`;

/**
 * Feste ID eines Ergebnisses ohne eigene UUID (Fristen kommen mit zusammengesetzten IDs), damit die
 * Triage es bei jedem Lauf wiederfindet. Form einer UUID der Version 8 (RFC 9562).
 */
export function sourceIdOf(type: SourceType, key: string): string {
  const hex = createHash('sha256').update(`${type}:${key}`).digest('hex');
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const uuidPattern = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const firstUuid = (value: string) => uuidPattern.exec(value)?.[0] ?? null;
const titleOf = (...values: (string | null | undefined)[]) =>
  (values.map((value) => value?.trim()).find(Boolean) ?? '').slice(0, 300);

/** Vorlage ohne Zahl je Art (HE-01 Dienst 2): gilt, wenn ein Satz eine unbelegte Zahl hat */
const templates: Record<Locale, Record<FocusTopicKind, string>> = {
  de: {
    decision: 'Braucht deine Entscheidung.',
    approval: 'Wartet auf deine Freigabe.',
    conversation: 'Wartet auf deine Antwort.',
    draft: 'Entwurf von Reziproq zum Prüfen.',
    info: 'Von Reziproq erledigt.',
  },
  en: {
    decision: 'Needs your decision.',
    approval: 'Waiting for your approval.',
    conversation: 'Waiting for your reply.',
    draft: 'Draft by Reziproq to review.',
    info: 'Done by Reziproq.',
  },
};

export const templateOf = (locale: Locale, kind: FocusTopicKind) => templates[locale][kind];

/**
 * Satz, der angezeigt oder gespeichert wird (HE-01 Dienst 2, G-6): der Satz, wenn jede Zahl darin
 * in den Fakten steht, sonst die Vorlage ohne Zahl für die Art.
 */
export function shownSentence(
  sentence: string | null,
  facts: readonly SentenceFact[],
  kind: FocusTopicKind,
  locale: Locale,
): string {
  return backedSentence(sentence, facts, templateOf(locale, kind));
}

/** Freigaben unter den Fristen; Erwähnungen sind Gespräche, alles andere Entscheidungen */
const approvalDue = new Set<DueItem['kind']>([
  'approval',
  'signature',
  'validation',
  'review',
  'member_review',
  'agent_approval',
  'category_approval',
  // K2-f.2 (E-K2-40): vorbereitete Feedback-Welle freigeben
  'feedback_release',
  // K2-f.3 (E-K2-44): Spielregeln mit dem Lieferanten teilen
  'rules_share',
  // K2-f.4 (E-K2-48): übernommene Einladung senden
  'invitation_send',
  // K2-g.2 (E-K2-51): Mandat eines Fokuslieferanten bestätigen
  'mandate_confirm',
  // K4-c.5 (E-K4-16): Monate einer Initiative an das Controlling geben
  'value_release',
  // K4-e.2a (E-K4-27): Gemeinsamen Plan intern freigeben
  'plan_release',
  // K4-f.2 (E-K4-32): Wertbericht prüfen und senden
  'value_report',
]);

export function kindOfDue(kind: DueItem['kind']): FocusTopicKind {
  // Erwähnung und „Ruf <Person> an“ (K2-d.7) sind Gespräche
  if (kind === 'mention' || kind === 'call') return 'conversation';
  // K5-f.3: Der Grund eines Rücksetzens ist eine Information von Reziproq
  if (kind === 'autonomy_reset') return 'info';
  return approvalDue.has(kind) ? 'approval' : 'decision';
}

/** Satz zur Frist; die Zahl der Tage steht als Fakt dabei */
export function dueSentence(
  locale: Locale,
  dueDate: string,
  today: string,
  source: { objectType: string; objectId: string | null },
): { sentence: string; facts: SentenceFact[] } {
  const overdue = daysBetween(dueDate, today);
  const days = Math.abs(overdue);
  const fact: SentenceFact = {
    key: overdue > 0 ? 'overdue_days' : 'days_left',
    value: days,
    unit: 'd',
    source: {
      objectType: source.objectType,
      ...(source.objectId ? { objectId: source.objectId } : {}),
      label: locale === 'de' ? 'Frist' : 'Deadline',
    },
  };
  const de = locale === 'de';
  if (overdue === 0) return { sentence: de ? 'Heute fällig.' : 'Due today.', facts: [] };
  if (overdue === -1) return { sentence: de ? 'Morgen fällig.' : 'Due tomorrow.', facts: [] };
  if (overdue < 0) {
    return { sentence: de ? `Fällig in ${days} Tagen.` : `Due in ${days} days.`, facts: [fact] };
  }
  const sentence = de
    ? days === 1
      ? 'Seit 1 Tag überfällig.'
      : `Seit ${days} Tagen überfällig.`
    : days === 1
      ? '1 day overdue.'
      : `${days} days overdue.`;
  return { sentence, facts: [fact] };
}

/**
 * WK-01 (K4-c.5, E-K4-13): der Grund aus „Zurückstellen“ oder „Etwas stimmt nicht“ mit der Person,
 * die ihn gab. Zahlen darin hat kein Fakt belegt; dann gilt die Vorlage ohne Zahl (G-6).
 */
function reasonSentence(
  locale: Locale,
  item: DueItem,
): { sentence: string; facts: SentenceFact[] } {
  const by = item.person ?? item.supplier;
  const note = (item.note ?? '').trim().replace(/[.!]$/, '');
  return { sentence: locale === 'de' ? `${by}: „${note}“.` : `${by}: “${note}”.`, facts: [] };
}

/** WK-01 (K4-d.4, Vorlage Main): „Wertpotenzial fürs JBP: Prognose gegen Preis und Lieferzeit“ */
function potentialTitle(locale: Locale, item: DueItem): string {
  const what = item.detail ?? '';
  return titleOf(
    locale === 'de' ? `Wertpotenzial fürs JBP: ${what}` : `Value potential for the JBP: ${what}`,
  );
}

/** Tausend in der Sprache der Person, ohne Zeichen (63 oder 1.250) */
const thousandsOf = (locale: Locale, cents: number) =>
  new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', { maximumFractionDigits: 0 }).format(
    Math.round(cents / 100_000),
  );

/**
 * WK-01 (K4-d.4, Vorlage Main): „Unsere Eilabrufe kosten Rheintal geschätzt 70 bis 100 T€ im Jahr.
 * Als Thema im JBP am 04.12. bringt das uns 63 T€ EBIT und Rheintal netto 7 bis 37 T€.“ Jede Zahl
 * steht als Fakt mit dem Potenzial oder dem Termin als Quelle (G-6). Den ersten Satz gibt es nur,
 * wenn der Rechenweg Eilabrufe kennt.
 */
function potentialSentence(
  locale: Locale,
  item: DueItem,
  objectId: string | null,
): { sentence: string; facts: SentenceFact[] } {
  const potential = item.potential;
  if (!potential) return { sentence: templateOf(locale, 'decision'), facts: [] };
  const de = locale === 'de';
  const euro = potential.currency === 'EUR';
  const sign = euro ? '€' : potential.currency;
  const amount = (low: number, high: number) => {
    const from = thousandsOf(locale, low);
    const to = thousandsOf(locale, high);
    const range = from === to ? from : de ? `${from} bis ${to}` : `${from} to ${to}`;
    return de ? `${range} T${sign}` : euro ? `€${range}k` : `${range}k ${sign}`;
  };
  const [year, month, day] = potential.meetingOn.split('-');
  const date = de
    ? `${day}.${month}.`
    : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
        new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))),
      );
  const source = (label: string) => ({
    objectType: 'value_opportunity',
    ...(objectId ? { objectId } : {}),
    label,
  });
  const buyer = amount(potential.buyerLowCents, potential.buyerHighCents);
  const supplier = amount(potential.supplierLowCents, potential.supplierHighCents);
  const facts: SentenceFact[] = [
    { key: 'meeting_on', value: date, source: { objectType: 'meeting', label: 'JBP' } },
    { key: 'buyer_value', value: buyer, source: source(de ? 'Wert für euch' : 'Value for you') },
    {
      key: 'supplier_value',
      value: supplier,
      source: source(de ? 'Schätzung für den Lieferanten' : 'Estimate for the supplier'),
    },
  ];
  const name = item.supplier;
  // Auch der Name kann Ziffern tragen (z. B. „Lieferant 1“)
  facts.push({ key: 'supplier', value: name, source: source(de ? 'Beziehung' : 'Relationship') });
  let friction = '';
  if (potential.frictionLowCents !== null && potential.frictionHighCents !== null) {
    const cost = amount(potential.frictionLowCents, potential.frictionHighCents);
    facts.push({ key: 'friction', value: cost, source: source(de ? 'Eilabrufe' : 'Rush orders') });
    friction = de
      ? `Unsere Eilabrufe kosten ${name} geschätzt ${cost} im Jahr. `
      : `Our rush orders cost ${name} an estimated ${cost} a year. `;
  }
  return {
    sentence: de
      ? `${friction}Als Thema im JBP am ${date} bringt das uns ${buyer} EBIT und ${name} netto ${supplier}.`
      : `${friction}As a topic in the JBP on ${date}, this brings us ${buyer} EBIT and ${name} ${supplier} net.`,
    facts,
  };
}

/** K8-a.2 (WT-01, Vorlage K8-Mobil): „Hypothese H2 gefährdet: Moldau PCB übernimmt 20 % …“ */
function hypothesisTitle(locale: Locale, item: DueItem): string {
  const code = item.hypothesis?.code ?? '';
  const claim = (item.detail ?? '').replace(/^H\d+ · /, '');
  // SZ-01 (K8-c.2, Vorlage K8-Mobil): beim Lead die Mappe „Anteile <Warengruppe> <Jahr> anpassen“
  const folder = item.hypothesis?.folder;
  if (folder && item.hypothesis) {
    return locale === 'de'
      ? `Anteile ${item.hypothesis.group} ${folder.year} anpassen`
      : `Adjust ${item.hypothesis.group} shares ${folder.year}`;
  }
  return locale === 'de'
    ? `Hypothese ${code} gefährdet: ${claim}`
    : `Hypothesis ${code} at risk: ${claim}`;
}

/** VG-01 (K8-d): „Anfragen … senden“, „Mehrlagen vergeben“, „Zuschläge und Absagen … senden“ */
function sourcingTitle(locale: Locale, item: DueItem): string {
  const detail = item.detail ?? '';
  const step = item.sourcing?.step;
  if (step === 'vergeben') {
    return locale === 'de'
      ? `${item.sourcing?.family ?? detail} vergeben`
      : `Award ${item.sourcing?.family ?? detail}`;
  }
  if (step === 'mitteilen') {
    return locale === 'de'
      ? `Zuschläge und Absagen senden: ${detail}`
      : `Send awards and rejections: ${detail}`;
  }
  return locale === 'de' ? `Anfragen senden: ${detail}` : `Send the requests: ${detail}`;
}

/** SZ-01 (K8-c.3, E-K8-16): Erinnerung bei der Person, Hinweis an den Lead */
function cascadeTitle(locale: Locale, item: DueItem): string {
  const detail = item.detail ?? '';
  if (item.holder) {
    return locale === 'de'
      ? `Entwurf bei ${item.holder} liegt noch: ${detail}`
      : `Draft still with ${item.holder}: ${detail}`;
  }
  return locale === 'de'
    ? `Entwurf aus der Entscheidung prüfen: ${detail}`
    : `Review the draft from the decision: ${detail}`;
}

const certaintyWords: Record<Locale, Record<'hoch' | 'mittel' | 'niedrig', string>> = {
  de: { hoch: 'hoch', mittel: 'mittel', niedrig: 'niedrig' },
  en: { hoch: 'high', mittel: 'medium', niedrig: 'low' },
};

/**
 * WT-01 Ablauf 2: welche Annahme verletzt ist, der neue Termin aus dem Beleg und die Sicherheit. Die
 * Annahme mit ihrer Frist und der Termin stehen als Fakten mit der Hypothese als Quelle (G-6).
 */
function hypothesisSentence(
  locale: Locale,
  item: DueItem,
  objectId: string | null,
): { sentence: string; facts: SentenceFact[] } {
  const hypothesis = item.hypothesis;
  if (!hypothesis) return { sentence: templateOf(locale, 'decision'), facts: [] };
  const source = {
    objectType: 'hypothesis',
    ...(objectId ? { objectId } : {}),
    label: hypothesis.code,
  };
  const facts: SentenceFact[] = [
    { key: 'assumption', value: hypothesis.assumption, source },
    ...(hypothesis.moved ? [{ key: 'moved_to', value: hypothesis.moved, source }] : []),
  ];
  const words = certaintyWords[locale];
  const lowered = hypothesis.from !== hypothesis.to;
  const sentence =
    locale === 'de'
      ? `Annahme ${hypothesis.assumption} ist verletzt${hypothesis.moved ? `, neuer Termin ${hypothesis.moved}` : ''}.${
          lowered
            ? ` Die Sicherheit sinkt von ${words[hypothesis.from]} auf ${words[hypothesis.to]}.`
            : ''
        }`
      : `Assumption ${hypothesis.assumption} is broken${hypothesis.moved ? `, new date ${hypothesis.moved}` : ''}.${
          lowered
            ? ` Certainty drops from ${words[hypothesis.from]} to ${words[hypothesis.to]}.`
            : ''
        }`;
  return { sentence, facts };
}

/** E-K2-16 (K2-d.7): „Ruf Nils Ott an: 8D-Bericht Charge 4711“ */
function callTitle(locale: Locale, item: DueItem): string {
  const person = item.person ?? item.supplier;
  const what = item.detail ?? '';
  return locale === 'de' ? `Ruf ${person} an: ${what}` : `Call ${person}: ${what}`;
}

/**
 * E-K2-16: Warum ein Gespräch. Tage und Erinnerungen stehen als Fakten mit der Zusage als Quelle
 * (G-6); ohne Zahl der Erinnerungen bleibt der Satz zur Frist.
 */
function callSentence(
  locale: Locale,
  item: DueItem,
  today: string,
  objectId: string | null,
): { sentence: string; facts: SentenceFact[] } {
  const due = dueSentence(locale, item.dueDate, today, { objectType: 'commitment', objectId });
  const reminders = item.reminders;
  if (!reminders) return due;
  const de = locale === 'de';
  const fact: SentenceFact = {
    key: 'reminders',
    value: reminders,
    source: {
      objectType: 'commitment',
      ...(objectId ? { objectId } : {}),
      label: de ? 'Erinnerungen' : 'Reminders',
    },
  };
  return {
    // Wie die Vorlage Main: „5 Tage überfällig, zwei Mails ohne Antwort“
    sentence: de
      ? `${due.sentence.replace(/\.$/, '')}, ${reminders} Erinnerungen ohne neuen Termin.`
      : `${due.sentence.replace(/\.$/, '')}, ${reminders} reminders without a new date.`,
    facts: [...due.facts, fact],
  };
}

/** Aufgaben mit Angebot verdienter Autonomie, Name im Titel (Vorlage K5-Autonomie) */
const autonomyTasks: Record<string, Record<Locale, string>> = {
  routine_replies: { de: 'Routineantworten', en: 'routine replies' },
};

/** AU-01 (K5-f.1): „Mehr Spielraum für Routineantworten?“ */
function autonomyTitle(locale: Locale, item: DueItem) {
  const name = autonomyTasks[item.detail ?? '']?.[locale] ?? item.detail ?? '';
  return locale === 'de' ? `Mehr Spielraum für ${name}?` : `More leeway for ${name}?`;
}

const levelNames: Record<Locale, Record<string, string>> = {
  de: { suggest: 'Vorschlagen', prepare: 'Vorbereiten', do: 'Erledigen' },
  en: { suggest: 'Suggest', prepare: 'Prepare', do: 'Do' },
};

/** AU-01 Regel 5 (K5-f.3): „Routineantworten wieder auf Vorbereiten“ */
function autonomyResetTitle(locale: Locale, item: DueItem) {
  const name = autonomyTasks[item.detail ?? '']?.[locale] ?? item.detail ?? '';
  const level = levelNames[locale][item.autonomy?.level ?? 'prepare'] ?? '';
  const task = locale === 'de' ? name : name.charAt(0).toUpperCase() + name.slice(1);
  return locale === 'de' ? `${task} wieder auf ${level}` : `${task} back to ${level}`;
}

/** Warum: die Person hat eine Antwort von Reziproq zurückgenommen oder korrigiert */
function autonomyResetSentence(locale: Locale, item: DueItem) {
  const corrected = item.autonomy?.reason === 'korrigiert';
  if (locale === 'de') {
    return `Du hast eine Antwort von Reziproq ${corrected ? 'korrigiert' : 'zurückgenommen'}. Bis zu einem neuen Angebot bereitet Reziproq sie wieder nur vor.`;
  }
  return `You ${corrected ? 'corrected' : 'took back'} a reply sent by Reziproq. Until a new offer, Reziproq only prepares them again.`;
}

/** „45 von 46 Entwürfen hast du in 8 Wochen unverändert gesendet.“, die Zahlen als Fakten */
function autonomySentence(
  locale: Locale,
  item: DueItem,
  objectId: string | null,
): { sentence: string; facts: SentenceFact[] } {
  const numbers = item.autonomy;
  if (!numbers) return { sentence: templateOf(locale, 'decision'), facts: [] };
  const source = {
    objectType: 'autonomy_offer',
    ...(objectId ? { objectId } : {}),
    label: locale === 'de' ? 'Deine Entwürfe' : 'Your drafts',
  };
  return {
    sentence:
      locale === 'de'
        ? `${numbers.unchanged} von ${numbers.decided} Entwürfen hast du in 8 Wochen unverändert gesendet.`
        : `You sent ${numbers.unchanged} of ${numbers.decided} drafts unchanged in 8 weeks.`,
    facts: [
      { key: 'unchanged', value: numbers.unchanged, source },
      { key: 'decided', value: numbers.decided, source },
      { key: 'weeks', value: 8, source },
    ],
  };
}

/** Frist, Freigabe oder Gespräch aus einem Modul (DueItem) */
export function fromDue(item: DueItem, today: string, locale: Locale): TriageCandidate {
  const objectId = firstUuid(item.id);
  // ZQ-01 (K2-a.3): DueItem kind action ist eine Aufgabe. Die Quell-ID bleibt bei action, damit
  // vorhandene Fokus-Themen dieselben bleiben (Migration 0143 hat ihre Objektart umgestellt).
  const objectType = item.kind === 'action' ? 'task' : item.kind;
  const { sentence, facts } =
    item.kind === 'autonomy_reset'
      ? { sentence: autonomyResetSentence(locale, item), facts: [] }
      : item.kind === 'autonomy_offer'
        ? autonomySentence(locale, item, objectId)
        : item.kind === 'call'
          ? callSentence(locale, item, today, objectId)
          : (item.kind === 'value_deferred' || item.kind === 'value_rejected') && item.note
            ? reasonSentence(locale, item)
            : item.kind === 'value_potential' && item.potential
              ? potentialSentence(locale, item, objectId)
              : item.kind === 'hypothesis_risk'
                ? hypothesisSentence(locale, item, objectId)
                : dueSentence(locale, item.dueDate, today, { objectType, objectId });
  return {
    sourceType: 'due',
    sourceId: sourceIdOf('due', `${item.kind}:${item.id}`),
    level: 'focus',
    kind: kindOfDue(item.kind),
    title:
      item.kind === 'autonomy_reset'
        ? autonomyResetTitle(locale, item)
        : item.kind === 'autonomy_offer'
          ? autonomyTitle(locale, item)
          : item.kind === 'call'
            ? callTitle(locale, item)
            : item.kind === 'value_potential'
              ? potentialTitle(locale, item)
              : item.kind === 'hypothesis_risk'
                ? hypothesisTitle(locale, item)
                : item.kind === 'cascade_open'
                  ? cascadeTitle(locale, item)
                  : item.kind === 'sourcing'
                    ? sourcingTitle(locale, item)
                    : item.kind === 'review_pack'
                      ? locale === 'de'
                        ? `${item.detail ?? 'Review'} vorbereiten`
                        : `Prepare ${item.detail ?? 'review'}`
                      : titleOf(item.detail, item.supplier, item.kind),
    sentence,
    facts,
    objectType,
    objectId,
    relationshipId: item.relationshipId ?? relationshipOfHref(item.href),
    counterpart: item.supplier.trim() || null,
    dueDate: item.dueDate,
    href: item.href.startsWith('/') ? item.href : null,
    severity: null,
    reviewSeconds: null,
    dueItem: item,
  };
}

const severityText: Record<Locale, Record<ImpactSeverity, string>> = {
  de: { low: 'niedrig', medium: 'mittel', high: 'hoch' },
  en: { low: 'low', medium: 'medium', high: 'high' },
};

/** Offener Hinweis: eine Entscheidung (annehmen oder verwerfen) */
export function fromHint(hint: Hint, today: string, locale: Locale): TriageCandidate {
  const severity = hint.severity as ImpactSeverity;
  return {
    sourceType: 'hint',
    sourceId: hint.id,
    level: 'focus',
    kind: 'decision',
    title: titleOf(hint.title, hint.ruleKey),
    sentence:
      locale === 'de'
        ? `Hinweis mit Schwere ${severityText.de[severity]}.`
        : `Hint with ${severityText.en[severity]} severity.`,
    facts: [],
    objectType: 'hint',
    objectId: hint.id,
    relationshipId: hint.relationshipId,
    counterpart: hint.supplier,
    dueDate: null,
    // Entschieden wird ein Hinweis in seinem Warum (K1-e.4)
    href: `/warum/${hint.id}`,
    severity,
    reviewSeconds: null,
    dueItem: {
      id: `hint-${hint.id}`,
      kind: 'hint',
      supplier: hint.supplier ?? '',
      detail: hint.ruleKey,
      dueDate: today,
      href: hint.href,
    },
  };
}

export interface DraftRow {
  id: string;
  kind: string;
  objectType: string;
  objectId: string;
  relationshipId: string | null;
  subject: string | null;
  content: string;
  claims: { key: string; text: string }[] | null;
  reviewSeconds: number | null;
  counterpart: string | null;
  href: string | null;
}

/**
 * Zusage im Namen der eigenen Seite aus dem Protokoll (side buyer oder unklar) und vorgeschlagene
 * Änderung einer Zusage: nie Kurz prüfen, sondern Fokus (HE-01, E-K0-27).
 */
const captureFields = captureItemSchema
  .pick({ title: true, side: true, commitmentTitle: true })
  .partial();

/** PO-01 (K2-d.3c): früheste Frist, die der Entwurf berührt; replacedId, wenn sie ersetzt wird */
type MailDue = { date: string; replacedId: string | null } | null;

interface Binding {
  title: string;
  due?: MailDue;
}

interface MailEntry {
  side?: unknown;
  dueOn?: unknown;
  replaces?: { id?: unknown; dueOn?: unknown } | null;
}

const isoDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * PO-01 (K2-d.3c): Die Frist eines Entwurfs „Zusagen aus Mail“ ist die früheste, die er berührt:
 * die seiner Zusagen und die der offenen Zusagen, die er ersetzt. Ersetzt er eine überfällige,
 * ist er so dringend wie sie (HE-01 Punktzahl); so öffnet das Drehbuch K2 ihn aus Heute (E-K0-27).
 */
function mailDue(entries: MailEntry[]): MailDue {
  let due: MailDue = null;
  for (const entry of entries) {
    if (isoDate(entry.dueOn) && (!due || entry.dueOn < due.date)) {
      due = { date: entry.dueOn, replacedId: null };
    }
    const replaced = entry.replaces;
    if (replaced && isoDate(replaced.dueOn) && (!due || replaced.dueOn < due.date)) {
      due = {
        date: replaced.dueOn,
        replacedId: typeof replaced.id === 'string' ? firstUuid(replaced.id) : null,
      };
    }
  }
  return due;
}

function bindingCapture(draft: DraftRow): Binding | null {
  // PO-01 (K2-d.3): Zusagen aus einer Mail sind ein Fokus-Thema, sobald eine der eigenen Seite dabei
  // ist (E-K0-27); sonst Kurz prüfen
  if (draft.kind === 'commitment_from_mail') {
    try {
      const content = JSON.parse(draft.content) as { commitments?: MailEntry[] };
      const entries = content.commitments ?? [];
      return entries.some((entry) => entry.side === 'buyer')
        ? { title: draft.subject ?? '', due: mailDue(entries) }
        : null;
    } catch {
      return null;
    }
  }
  if (draft.kind !== 'capture_commitment' && draft.kind !== 'capture_commitment_change') {
    return null;
  }
  let content: unknown;
  try {
    content = JSON.parse(draft.content);
  } catch {
    return { title: '' };
  }
  // Nur die Felder, die die Triage braucht; ältere Entwürfe haben nicht alle Felder.
  const item = captureFields.safeParse(content);
  if (!item.success) return { title: '' };
  if (draft.kind === 'capture_commitment' && item.data.side === 'supplier') return null;
  return { title: item.data.commitmentTitle ?? item.data.title ?? '' };
}

/**
 * Entwürfe, die etwas an das Gegenüber geben: die Agenda eines Briefings (geteilt beim Übernehmen,
 * „Agenda freigeben“, BE-01) und eine Anfrage an den Lieferanten (KI-11). Nie Kurz prüfen, sondern
 * Freigabe im Fokus (HE-01, K1-e.2).
 */
const toCounterpart = new Set(['brief_agenda', 'data_request']);

/**
 * Offener Entwurf von Reziproq: Kurz prüfen. Teilen ohne Bestätigung (ZA-01) und alles, was an das
 * Gegenüber geht, ist eine Freigabe, eine Zusage der eigenen Seite eine Entscheidung; diese sind
 * Fokus-Themen.
 */
export function fromDraft(draft: DraftRow, locale: Locale, today?: string): TriageCandidate {
  const de = locale === 'de';
  const binding = bindingCapture(draft);
  const share = draft.kind === 'share_request';
  const release = toCounterpart.has(draft.kind);
  // MA-01 Leitplanken (K1-f.2): ein bindendes Werkzeug ohne Token; gegenüber dem Lieferanten eine
  // Freigabe, intern eine Entscheidung, nie Kurz prüfen
  const guarded =
    draft.kind === 'binding_request' ? (toolByKey(draft.subject ?? '') ?? null) : null;
  if (draft.kind === 'binding_request') {
    const outward = guarded?.bindingScope !== 'intern';
    return {
      ...fromDraftBase(draft),
      level: 'focus',
      kind: outward ? 'approval' : 'decision',
      title: titleOf(draft.content.split('\n')[0], draft.subject, draft.kind),
      sentence: outward
        ? de
          ? 'Reziproq will etwas tun, das deine Seite gegenüber dem Lieferanten bindet. Das braucht deine Freigabe.'
          : 'Reziproq wants to do something that binds your side towards the supplier. It needs your approval.'
        : de
          ? 'Reziproq will etwas tun, das deine Organisation bindet. Das braucht deine Entscheidung.'
          : 'Reziproq wants to do something that binds your organisation. It needs your decision.',
    };
  }
  const level: FocusTopicLevel = share || release || binding ? 'focus' : 'review';
  const kind: FocusTopicKind = share || release ? 'approval' : binding ? 'decision' : 'draft';
  const sentence = share
    ? de
      ? 'Reziproq will das teilen. Das braucht deine Bestätigung.'
      : 'Reziproq wants to share this. It needs your confirmation.'
    : release
      ? de
        ? 'Geht an das Gegenüber. Das braucht deine Freigabe.'
        : 'Goes to the counterpart. It needs your approval.'
      : binding
        ? de
          ? 'Zusage im Namen deiner Seite. Sie braucht deine Entscheidung.'
          : 'Commitment on behalf of your side. It needs your decision.'
        : templateOf(locale, 'draft');
  const replaced = replacedOverdue(binding?.due ?? null, today, locale);
  return {
    ...fromDraftBase(draft),
    level,
    kind,
    dueDate: binding?.due?.date ?? null,
    replacesCommitmentId: binding?.due?.replacedId ?? null,
    ...(replaced ?? {}),
    title: titleOf(
      binding?.title,
      // Ergebnisse nach dem Termin (KI-17): subject ist nur die Art des Punkts („action“); der
      // Titel steht in der Aussage (K1-g.3)
      draft.kind.startsWith('capture_') ? null : draft.subject,
      draft.claims?.[0]?.text,
      draft.content.split('\n')[0],
      draft.kind,
    ),
    sentence: replaced?.sentence ?? sentence,
  };
}

/**
 * PO-01 (K2-d.3c): Ersetzt der Entwurf eine überfällige Zusage, nennt der Satz das, mit den Tagen
 * als Fakt (G-6); Quelle ist die ersetzte Zusage.
 */
function replacedOverdue(
  due: MailDue,
  today: string | undefined,
  locale: Locale,
): { sentence: string; facts: SentenceFact[] } | null {
  if (!due?.replacedId || !today) return null;
  const days = daysBetween(due.date, today);
  if (days <= 0) return null;
  const de = locale === 'de';
  return {
    sentence: de
      ? `Ersetzt eine seit ${days} ${days === 1 ? 'Tag' : 'Tagen'} überfällige Zusage. Die Zusage deiner Seite braucht deine Entscheidung.`
      : `Replaces a commitment that is ${days} ${days === 1 ? 'day' : 'days'} overdue. The commitment for your side needs your decision.`,
    facts: [
      {
        key: 'overdue_days',
        value: days,
        unit: 'd',
        source: {
          objectType: 'commitment',
          objectId: due.replacedId,
          label: de ? 'Frist' : 'Deadline',
        },
      },
    ],
  };
}

/** Felder eines Entwurfs, die jede Abbildung gleich setzt */
function fromDraftBase(draft: DraftRow) {
  return {
    sourceType: 'ai_draft' as const,
    sourceId: draft.id,
    facts: [],
    objectType: draft.objectType,
    objectId: draft.objectId,
    relationshipId: draft.relationshipId,
    counterpart: draft.counterpart,
    dueDate: null,
    href: draft.href,
    severity: null,
    reviewSeconds: draft.reviewSeconds,
    dueItem: null,
  };
}

export interface RunRow {
  id: string;
  agentName: string;
  relationshipId: string | null;
  counterpart: string | null;
}

export interface InboundRow {
  id: string;
  kind: 'meeting' | 'mail';
  subject: string;
  /** Vorgeschlagene Beziehung, wenn genau eine; sonst null */
  relationshipId: string | null;
  counterpart: string | null;
}

/**
 * Eingang zum Zuordnen (IN-03, E-K0-26): ein Termin oder eine Mail, die Reziproq nicht selbst
 * zugeordnet hat. Die Stufe der Aufgabe Postfach entscheidet (MA-01, K1-f): Vorbereiten (und
 * Erledigen, wenn Reziproq unsicher war) ist ein Entwurf in Kurz prüfen (Inventar T1-I10);
 * Vorschlagen ein Vorschlag mit Begründung in Alles; ist die Aufgabe aus, ordnet die Person ohne
 * Vorschlag von Reziproq zu. Die Liste steht in Alles unter „Zuordnen“.
 */
export function fromInbound(
  item: InboundRow,
  locale: Locale,
  inboxLevel: WorkerLevel | null = 'prepare',
): TriageCandidate {
  const review = inboxLevel === 'prepare' || inboxLevel === 'do';
  const de = locale === 'de';
  return {
    sourceType: 'inbound',
    sourceId: item.id,
    level: review ? 'review' : 'focus',
    kind: review ? 'draft' : 'decision',
    title: titleOf(
      item.kind === 'mail'
        ? locale === 'de'
          ? `Mail zuordnen: ${item.subject}`
          : `Assign mail: ${item.subject}`
        : locale === 'de'
          ? `Termin zuordnen: ${item.subject}`
          : `Assign meeting: ${item.subject}`,
    ),
    sentence: review
      ? templateOf(locale, 'draft')
      : inboxLevel === 'suggest'
        ? de
          ? 'Reziproq schlägt eine Beziehung vor. Du ordnest zu.'
          : 'Reziproq suggests a relationship. You assign it.'
        : de
          ? 'Die Aufgabe Postfach ist aus. Du ordnest selbst zu.'
          : 'The inbox task is off. You assign it yourself.',
    facts: [],
    objectType: 'inbound_item',
    objectId: item.id,
    relationshipId: item.relationshipId,
    counterpart: item.counterpart,
    dueDate: null,
    href: '/kurz-pruefen',
    severity: null,
    reviewSeconds: inboundReviewSeconds,
    dueItem: null,
  };
}

/** Geschätzte Prüfzeit einer Zuordnung (MA-01, Aufgabe Postfach) */
const inboundReviewSeconds = 20;

/** Handlung von Reziproq auf Stufe Erledigen (mit undo_payload): Erledigt im Hintergrund */
export function fromRun(run: RunRow, locale: Locale): TriageCandidate {
  return {
    sourceType: 'agent_run',
    sourceId: run.id,
    level: 'done',
    kind: 'info',
    title: titleOf(run.agentName, 'Reziproq'),
    sentence: templateOf(locale, 'info'),
    facts: [],
    objectType: 'agent_run',
    objectId: run.id,
    relationshipId: run.relationshipId,
    counterpart: run.counterpart,
    dueDate: null,
    href: null,
    severity: null,
    reviewSeconds: null,
    dueItem: null,
  };
}

/**
 * E-K2-16 (K2-d.7): Wartet eine Mail, die die Zusage ersetzt, auf Entscheidung, steht das Gespräch
 * dahinter; die Mail kann den neuen Termin bringen. Beide bleiben Fokus-Themen.
 */
export const callBehindMail = 0.9;

export function callWaitsForMail(candidate: TriageCandidate, replaced: ReadonlySet<string>) {
  return (
    candidate.dueItem?.kind === 'call' &&
    candidate.objectId !== null &&
    replaced.has(candidate.objectId)
  );
}
