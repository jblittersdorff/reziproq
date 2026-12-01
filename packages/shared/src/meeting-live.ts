import { z } from 'zod';
import { slideViewSchema } from './deck.js';

// PR-01 (K3-e.1, E-K3-27): Im Termin festhalten. Knöpfe Zusage, Entscheidung, Offene Frage und
// Änderung (an einer bestehenden Zusage); einen Knopf „Maßnahme“ gibt es nicht (T3-10). Jeder Punkt
// trägt Zeit, Person, Agendapunkt und Seite, dazu eine private Notiz. Zusagen stehen bis zum Teilen
// des Protokolls als Entwurf mit Seite und Frist. Alles hier sieht nur der Käufer.

export const pointKindValues = ['zusage', 'entscheidung', 'frage', 'aenderung'] as const;
export type PointKind = (typeof pointKindValues)[number];
export const pointOriginValues = ['human', 'transcript', 'notes'] as const;
export type PointOrigin = (typeof pointOriginValues)[number];
export const pointSideValues = ['buyer', 'supplier', 'both'] as const;
export type PointSide = (typeof pointSideValues)[number];

export const pointPersonSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    side: z.enum(['buyer', 'supplier']),
  })
  .strict();
export type PointPerson = z.infer<typeof pointPersonSchema>;

export const pointChangeSchema = z.union([
  z.object({ status: z.literal('kept') }).strict(),
  z.object({ dueOn: z.iso.date() }).strict(),
]);
export type PointChange = z.infer<typeof pointChangeSchema>;

export const meetingPointSchema = z.object({
  id: z.uuid(),
  kind: z.enum(pointKindValues),
  text: z.string(),
  people: z.array(pointPersonSchema),
  side: z.enum(pointSideValues).nullable(),
  dueOn: z.iso.date().nullable(),
  /** „ab Januar 2027“ statt „bis …“ */
  dueFrom: z.boolean(),
  agendaItemId: z.uuid().nullable(),
  agendaPosition: z.number().int().nullable(),
  agendaTitle: z.string().nullable(),
  origin: z.enum(pointOriginValues),
  /** Ergänzung aus dem Transkript: Zitat, Uhrzeit (HH:MM) und wer es sagte */
  quote: z.string().nullable(),
  quoteAt: z.string().nullable(),
  quoteBy: z.string().nullable(),
  /** Ergänzung aus Notizen: der Satz als Fundstelle */
  sourceText: z.string().nullable(),
  internal: z.boolean(),
  /** Festgehaltenes: true; Ergänzungen offen (null), übernommen oder verworfen */
  accepted: z.boolean().nullable(),
  /** Änderung: die bestehende Zusage und was sich ändert */
  target: z
    .object({
      id: z.uuid(),
      title: z.string(),
      dueOn: z.iso.date(),
      side: z.enum(['buyer', 'supplier']),
    })
    .nullable(),
  change: pointChangeSchema.nullable(),
  /** Frage zu einem anderen Punkt („zur Zusage Starrflex-Muster“) */
  related: z.object({ id: z.uuid(), text: z.string() }).nullable(),
  /** Private Notiz zum Punkt */
  note: z.string().nullable(),
  capturedAt: z.iso.datetime({ offset: true }),
  capturedByName: z.string(),
});
export type MeetingPoint = z.infer<typeof meetingPointSchema>;

const text = z.string().trim().min(1).max(500);
const note = z.string().trim().max(2000).nullable();

export const newMeetingPointSchema = z
  .object({
    kind: z.enum(pointKindValues),
    text,
    agendaItemId: z.uuid().nullable(),
    /** Zusage: wer zusagt (bei beiden Seiten je Seite eine Person); Entscheidung: wer entschied;
     * Frage: an wen */
    people: z.array(pointPersonSchema).max(2).default([]),
    dueOn: z.iso.date().nullable().default(null),
    dueFrom: z.boolean().default(false),
    targetCommitmentId: z.uuid().nullable().default(null),
    change: pointChangeSchema.nullable().default(null),
    note: note.default(null),
    internal: z.boolean().default(false),
  })
  .strict()
  .superRefine((value, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (value.kind === 'zusage') {
      if (value.people.length === 0) issue('people', 'wer_fehlt');
      if (!value.dueOn) issue('dueOn', 'frist_fehlt');
    }
    if (value.kind === 'frage' && value.people.length > 1) issue('people', 'eine_person');
    if (value.kind === 'aenderung') {
      if (!value.targetCommitmentId) issue('targetCommitmentId', 'zusage_fehlt');
      if (!value.change) issue('change', 'aenderung_fehlt');
    }
    if (value.people.length === 2 && value.people[0]?.side === value.people[1]?.side) {
      issue('people', 'je_seite_eine');
    }
  });
export type NewMeetingPoint = z.input<typeof newMeetingPointSchema>;

export const editMeetingPointSchema = z
  .object({
    text: text.optional(),
    agendaItemId: z.uuid().nullable().optional(),
    people: z.array(pointPersonSchema).max(2).optional(),
    dueOn: z.iso.date().nullable().optional(),
    dueFrom: z.boolean().optional(),
    note: note.optional(),
    internal: z.boolean().optional(),
  })
  .strict();
export type EditMeetingPoint = z.infer<typeof editMeetingPointSchema>;

export const liveAgendaItemSchema = z.object({
  id: z.uuid(),
  position: z.number().int(),
  title: z.string(),
  /** Beginn laut Agenda (HH:MM) und Länge */
  start: z.string().nullable(),
  minutes: z.number().int().nullable(),
  leads: z.array(pointPersonSchema),
  /** Festgehaltenes zu diesem Punkt */
  points: z.number().int().min(0),
});
export type LiveAgendaItem = z.infer<typeof liveAgendaItemSchema>;

export const liveCaptureSchema = z.object({
  meetingId: z.uuid(),
  title: z.string(),
  startsAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.number().int(),
  /** Uhr des Mandanten beim Laden */
  now: z.iso.datetime({ offset: true }),
  agenda: z.array(liveAgendaItemSchema),
  /** Punkt, der laut Agenda und Uhr gerade dran ist */
  currentAgendaItemId: z.uuid().nullable(),
  /** Wer: Teilnehmende beider Seiten, dazu Ansprechpartner und Team für gemeinsame Zusagen */
  people: z.array(pointPersonSchema.extend({ participant: z.boolean() })),
  /** Offene Zusagen der Beziehung für „Änderung“ */
  openCommitments: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      ownerName: z.string(),
      side: z.enum(['buyer', 'supplier']),
      dueOn: z.iso.date(),
    }),
  ),
  /** Festgehaltenes, nach der Zeit */
  points: z.array(meetingPointSchema),
  counts: z.object({
    zusage: z.number().int(),
    entscheidung: z.number().int(),
    frage: z.number().int(),
    aenderung: z.number().int(),
  }),
  /** Transkript eingeschaltet (Opt-in am Termin) */
  transcript: z.boolean(),
  canCapture: z.boolean(),
  /** Festhalten geht ab Beginn des Termins */
  started: z.boolean(),
});
export type LiveCapture = z.infer<typeof liveCaptureSchema>;

/** Seite eines Punktes aus den Personen: beide, eine oder keine */
export function pointSide(kind: PointKind, people: PointPerson[]): PointSide | null {
  const sides = new Set(people.map((person) => person.side));
  if (kind === 'entscheidung') return 'both';
  if (sides.size === 2) return 'both';
  const [side] = [...sides];
  return side ?? null;
}

/** Pause der Agenda: ohne führende Person und mit dem Titel „Pause“ (KI-07 schreibt sie so) */
export function agendaBreak(item: { title: string; leads: unknown[] }): boolean {
  return item.leads.length === 0 && /^(pause|break)$/i.test(item.title.trim());
}

// PR-01 (K3-e.2, E-K3-28, Vorlage J-Moderation): Moderatoransicht. Auf dem geteilten Bildschirm die
// zuletzt geteilte Fassung des Decks; nur auf dem eigenen Bildschirm Ziele mit Stand und die Fragen
// aus der Vorbereitung.

export const moderationGoalSchema = z.object({
  id: z.uuid(),
  position: z.number().int(),
  title: z.string(),
  achievedWhen: z.string().nullable(),
  /** Punkte der Agenda, die dieses Ziel verfolgen */
  agendaItemIds: z.array(z.uuid()),
  /** Stand: Festgehaltenes zu diesen Punkten */
  captured: z.object({
    zusage: z.number().int(),
    entscheidung: z.number().int(),
    frage: z.number().int(),
    aenderung: z.number().int(),
  }),
});
export type ModerationGoal = z.infer<typeof moderationGoalSchema>;

export const moderationQuestionSchema = z.object({
  key: z.string(),
  /** ask: Frage an den Lieferanten; expected: was er fragen wird, mit Antwortvorschlag */
  kind: z.enum(['ask', 'expected']),
  goalPosition: z.number().int().nullable(),
  text: z.string(),
  answer: z.string().nullable(),
});
export type ModerationQuestion = z.infer<typeof moderationQuestionSchema>;

export const moderationViewSchema = z.object({
  live: liveCaptureSchema,
  deck: z
    .object({
      version: z.number().int(),
      sharedAt: z.iso.datetime({ offset: true }),
      slides: z.array(slideViewSchema),
    })
    .nullable(),
  goals: z.array(moderationGoalSchema),
  questions: z.array(moderationQuestionSchema),
  location: z.string().nullable(),
  online: z.boolean(),
  participants: z.number().int(),
});
export type ModerationView = z.infer<typeof moderationViewSchema>;

/** Folien für das Folienfenster: nur die geteilte Fassung, nichts Privates */
export const presentationSlidesSchema = z.object({
  title: z.string(),
  deck: moderationViewSchema.shape.deck,
});
export type PresentationSlides = z.infer<typeof presentationSlidesSchema>;
