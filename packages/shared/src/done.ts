import { z } from 'zod';
import { workerLevelSchema } from './workers.js';

// HE-01 Erledigt im Hintergrund (K1-e.3): was Reziproq für die Person getan hat, aus ihren Läufen.
// Jede Handlung auf Stufe Erledigen hat einen undo_payload und lässt sich 30 Tage zurücknehmen,
// solange das Objekt unverändert ist (Dienst 3). Fehlgeschlagene Läufe stehen mit „fehlgeschlagen“.

/** Rücknahme bis 30 Tage nach der Handlung */
export const undoDays = 30;

/** Was eine Handlung rückgängig macht; je Art ein eigener Aufbau (in agent_run.undo_payload) */
export const undoPayloadSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('inbound_assign'),
    inboundItemId: z.uuid(),
    subject: z.string(),
    relationshipId: z.uuid(),
    meetings: z.array(
      z.object({
        id: z.uuid(),
        /** Stand beim Anlegen; weicht er ab, ist die Rücknahme nicht mehr möglich */
        snapshot: z.object({
          title: z.string(),
          startsAt: z.string(),
          durationMinutes: z.number().int(),
          location: z.string().nullable(),
          status: z.string(),
          type: z.string(),
          visibility: z.string(),
          participants: z.number().int(),
          agendaItems: z.number().int(),
        }),
      }),
    ),
  }),
  // K1-g.2: Mail, die das Postfach auf Stufe Erledigen selbst abgelegt hat. Zurücknehmen legt sie
  // wieder an den Eingang („Zuordnen“), solange die abgelegte Mail unverändert beim Lieferanten liegt.
  z.object({
    kind: z.literal('mail_assign'),
    inboundItemId: z.uuid(),
    mailId: z.uuid(),
    subject: z.string(),
    /** Name des Absenders aus den Ansprechpartnern, sonst seine Adresse */
    sender: z.string(),
    relationshipId: z.uuid(),
  }),
  // ZQ-01 Regel 5 (K2-b.6): Erinnerung an eine Zusage des Lieferanten, als Nachricht von Reziproq
  // (E-K1-5). Eine gesendete Mail lässt sich nicht zurückholen: Erledigt zeigt sie ohne Rücknahme.
  z.object({
    kind: z.literal('commitment_remind'),
    commitmentId: z.uuid(),
    title: z.string(),
    relationshipId: z.uuid(),
    dueOn: z.iso.date(),
    /** Name der Person beim Lieferanten, die die Erinnerung bekam */
    recipient: z.string(),
  }),
  // PO-01 Ablauf 7 (K7-b.2, KA-01 Mail): Eine Mail des Lieferanten erfüllt seine Zusage (etwa das
  // zugesagte Angebot); Reziproq bucht sie mit der Mail als Beleg, zurücknehmbar
  z.object({
    kind: z.literal('commitment_kept'),
    commitmentId: z.uuid(),
    title: z.string(),
    relationshipId: z.uuid(),
    mailId: z.uuid(),
    /** Absender der Mail, die den Beleg gibt */
    sender: z.string(),
  }),
  // WT-01 Ablauf 2 (K8-a.2): Der Morgenlauf hat eine Annahme als verletzt erkannt und die Sicherheit
  // gesenkt; Beleg als Satz. Nichts zum Zurücknehmen, die Hypothese zeigt den Verlauf
  z.object({
    kind: z.literal('hypothesis_check'),
    hypothesisId: z.uuid(),
    groupId: z.uuid(),
    code: z.string(),
    claim: z.string(),
    assumption: z.object({ code: z.string(), text: z.string() }),
    from: z.enum(['hoch', 'mittel', 'niedrig']),
    to: z.enum(['hoch', 'mittel', 'niedrig']),
    evidence: z.string(),
  }),
  // T2-09 (K2-d.7, E-K2-16): Der Vorschlag „Ruf <Person> an“ ist erledigt, weil die überfällige
  // Zusage einen neuen Termin hat (Ersatz, etwa aus einer Mail). Nichts zum Zurücknehmen.
  z.object({
    kind: z.literal('call_resolved'),
    commitmentId: z.uuid(),
    title: z.string(),
    person: z.string(),
    relationshipId: z.uuid(),
    newDueOn: z.iso.date(),
  }),
  // BE-01 Schritt 4 (K3-c.4, E-K3-20, E-K3-21): Erinnerung an offene Beiträge zwei Tage vor der
  // Frist, je Person eine. Beim Lieferanten eine Mail mit neuem Link, die eine Stunde in der
  // Ausgangspost wartet; im eigenen Haus eine Benachrichtigung zur Aufgabe. Zurücknehmen geht,
  // solange nichts gesendet ist.
  z.object({
    kind: z.literal('contribution_remind'),
    meetingId: z.uuid(),
    meetingTitle: z.string(),
    relationshipId: z.uuid(),
    side: z.enum(['buyer', 'supplier']),
    contributionIds: z.array(z.uuid()).min(1),
    /** Titel der Anfragen, wie sie in der Agenda stehen */
    titles: z.array(z.string()).min(1),
    /** Name der Person, die erinnert wurde */
    recipient: z.string(),
    dueAt: z.iso.datetime({ offset: true }),
    /** Lieferant: die Mail in der Ausgangspost und der neue Link darin */
    outboxEventId: z.uuid().nullable(),
    linkId: z.uuid().nullable(),
    /** Im eigenen Haus: wer die Benachrichtigung bekommt */
    userId: z.string().nullable(),
  }),
  // AU-01 (K5-f.3, E-K5-27): Routineantwort, die Reziproq auf Erledigen selbst sendet. Sie wartet
  // 15 Minuten in der Ausgangspost; so lange nimmt Erledigt sie zurück. Zurücknehmen setzt die Stufe
  // der Aufgabe auf die vorige zurück (AU-01 Regel 5).
  z.object({
    kind: z.literal('routine_reply'),
    draftId: z.uuid(),
    outboxEventId: z.uuid(),
    mailId: z.uuid(),
    relationshipId: z.uuid(),
    replyKind: z.enum(['routine_receipt', 'routine_meeting']),
    /** Betreff der Mail, auf die Reziproq antwortet */
    subject: z.string(),
    /** Wer die Antwort bekommt, z. B. „Kim Kaiser“ */
    recipient: z.string(),
    /** K5-f.4 (T5-18): die Antwort im Verlauf der Akte; Zurücknehmen entfernt sie dort */
    sentMailId: z.uuid().optional(),
  }),
  // DK-01 (K3-d.3, E-K3-3): Deck nach der Frist gebaut (Aufgabe „Deck bauen“, Erledigen).
  // Zurücknehmen löscht den Entwurf, solange niemand ihn geteilt hat.
  z.object({
    kind: z.literal('deck_built'),
    deckId: z.uuid(),
    meetingId: z.uuid(),
    meetingTitle: z.string(),
    relationshipId: z.uuid(),
    slides: z.number().int(),
    gaps: z.number().int(),
  }),
  // DL-01 (K5-c.3, T5-DL3, E-K5-15): Zusagen aus einem geltenden Deal (Aufgabe „Folgen aus Deals“,
  // Erledigen). Zurücknehmen löscht sie, solange niemand sie geändert hat.
  z.object({
    kind: z.literal('deal_commitments'),
    dealId: z.uuid(),
    dealTitle: z.string(),
    relationshipId: z.uuid(),
    commitmentIds: z.array(z.uuid()).min(1),
    /**
     * K5-d.6 (T5-DL3): Initiative aus dem Potenzial, im Planentwurf, mit erreichter Reife.
     * Zurücknehmen löscht sie und gibt das Potenzial frei; ein dabei übernommenes Thema bleibt.
     */
    initiative: z
      .object({
        id: z.uuid(),
        title: z.string(),
        level: z.number().int().min(1).max(5),
        potentialId: z.uuid(),
        potentialStatus: z.string(),
        topicCreated: z.boolean(),
      })
      .nullable()
      .optional(),
  }),
]);
export type UndoPayload = z.infer<typeof undoPayloadSchema>;

/** Arten, die sich nicht zurücknehmen lassen; Erledigt nennt sie ohne Knopf (Grund „ohne“) */
export const doneWithoutUndo: readonly UndoPayload['kind'][] = [
  'commitment_remind',
  'call_resolved',
];

/**
 * Warum eine Rücknahme nicht (mehr) geht; gesendet: Die Erinnerung an einen Beitrag ist schon raus
 * (E-K3-20)
 */
export const undoBlockers = [
  'geaendert',
  'abgelaufen',
  'zurueckgenommen',
  'ohne',
  'gesendet',
] as const;
export type UndoBlocker = (typeof undoBlockers)[number];

/**
 * Was getan wurde: Zuordnung von Termin oder Mail, Erinnerung an eine Zusage des Lieferanten,
 * erledigter Anruf-Vorschlag, vorbereiteter Entwurf oder ein anderer Lauf
 */
export const doneActions = [
  'inbound_assign',
  'mail_assign',
  'commitment_remind',
  'call_resolved',
  // PO-01 Ablauf 7 (K7-b.2): Zusage mit einer Mail als Beleg erfüllt gebucht
  'commitment_kept',
  // KA-01 (K7-d, T7-10): interne Freigabe der Person über einen Kanal (Chat), mit Token
  'channel_release',
  // WT-01 (K8-a.2): Annahme verletzt, Sicherheit gesenkt, mit Beleg
  'hypothesis_check',
  // BE-01 (K3-c.4): Erinnerung an einen Beitrag zum Termin
  'contribution_remind',
  // DK-01 (K3-d.3): Deck nach der Frist gebaut
  'deck_built',
  // DL-01 (K5-c.3): Zusagen aus einem geltenden Deal
  'deal_commitments',
  // AU-01 (K5-f.3): Routineantwort von Reziproq gesendet
  'routine_reply',
  'prepared',
  'run',
] as const;
export type DoneAction = (typeof doneActions)[number];

export const doneRowSchema = z.object({
  /** Lauf (agent_run) */
  id: z.uuid(),
  at: z.iso.datetime({ offset: true }),
  /** Schlüssel der Aufgabe (MA-01) oder des Agenten */
  task: z.string(),
  /** Name der Aufgabe, wie der Lauf ihn führt */
  taskName: z.string(),
  status: z.enum(['done', 'failed', 'undone']),
  action: z.enum(doneActions),
  /** Titel des Objekts, z. B. Betreff des Termins */
  subject: z.string().nullable(),
  /** Absender einer zugeordneten Mail (K1-g.2) */
  sender: z.string().nullable().optional(),
  /** Wer beim Lieferanten an seine Zusage erinnert wurde (K2-b.6), wer an seinen Beitrag (K3-c.4) */
  recipient: z.string().nullable().optional(),
  /** K3-c.4: Termin des Beitrags und die Seite der Person (Lieferant oder eigenes Haus) */
  meeting: z.string().nullable().optional(),
  side: z.enum(['buyer', 'supplier']).nullable().optional(),
  /** K3-d.3: Folien und Lücken des gebauten Decks */
  slides: z.number().int().nullable().optional(),
  gaps: z.number().int().nullable().optional(),
  /** K5-f.3: Art der Routineantwort (Empfang oder Termin bestätigt) */
  replyKind: z.enum(['routine_receipt', 'routine_meeting']).nullable().optional(),
  /** K5-c.3: Zahl der Zusagen aus dem Deal */
  count: z.number().int().nullable().optional(),
  /** K5-d.6: Initiative aus dem Deal und ihre Reife */
  initiative: z.object({ title: z.string(), level: z.number().int() }).nullable().optional(),
  /** K2-d.7 (T2-09): wen Reziproq anzurufen vorschlug, und der neue Termin, der es erledigt hat */
  person: z.string().nullable().optional(),
  newDueOn: z.iso.date().nullable().optional(),
  counterpart: z.string().nullable(),
  /** K7-d (T7-10): Kanal, über den die Person gehandelt hat */
  channel: z.enum(['mail', 'kalender', 'chat', 'sprache']).nullable().optional(),
  /** K8-a.2 (WT-01): verletzte Annahme, Sicherheit vorher und nachher, Beleg */
  hypothesis: z
    .object({
      code: z.string(),
      assumption: z.string(),
      from: z.string(),
      to: z.string(),
      evidence: z.string(),
    })
    .nullable()
    .optional(),
  /** Ort zum Ansehen: Objekt oder Kurz prüfen; null ohne Ziel */
  href: z.string().nullable(),
  /** Offene Entwürfe des Laufs in Kurz prüfen */
  openDrafts: z.number().int().min(0),
  undo: z.object({
    possible: z.boolean(),
    blocker: z.enum(undoBlockers).nullable(),
  }),
});
export type DoneRow = z.infer<typeof doneRowSchema>;

/** Stufe je Aufgabe der Person, rechts auf Erledigt (Verweis auf Mein Agent) */
export const doneTaskSchema = z.object({
  key: z.string(),
  level: workerLevelSchema,
});

export const doneListSchema = z.object({
  /** Gestern 18:00 in Berlin: Beginn von „Erledigt im Hintergrund“ */
  since: z.iso.datetime({ offset: true }),
  /** Seit gestern 18:00 */
  recent: z.number().int().min(0),
  /** Läufe der letzten 30 Tage, neueste zuerst */
  rows: z.array(doneRowSchema),
  tasks: z.array(doneTaskSchema),
});
export type DoneList = z.infer<typeof doneListSchema>;

export const undoResultSchema = z.object({ state: z.literal('undone') });
