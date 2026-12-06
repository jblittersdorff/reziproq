import { z } from 'zod';
import { nextMeetingSchema } from './meetings.js';
import { workerLevelSchema } from './workers.js';

// NAV-05: Start zeigt, was für die Person fällig ist. Jedes Modul meldet seine Aufgaben als DueItem.

export const dueKinds = [
  'rating',
  'cycle',
  'contribution',
  'action',
  'approval',
  'commitment',
  'milestone',
  'review',
  'signature',
  'validation',
  // QS-02: Erwähnung in einem Kommentar, bis sie geöffnet wurde
  'mention',
  // Feedback in der App: offener Fragebogen, zu dem die Person eingeladen ist
  'feedback',
  // WG-04: nächster offener Schritt einer Warengruppenstrategie
  'strategy',
  'ai_budget',
  // KI-16: Regel oft als nicht hilfreich bewertet, Schwelle prüfen (nur Admins)
  'hint_rule_review',
  // IN-01: Verbindung mit Fehler, etwa wenn das Erneuern der Zugangsdaten scheiterte
  'connection_renew',
  // IN-02: neue Person aus der Firmen-Domain prüfen und freigeben (nur Admins)
  'member_review',
  // KI-09: eigener Agent wartet auf Freigabe (nur Admins)
  'agent_approval',
  // WG-07: zugewiesene Sicht einer Warengruppenstrategie kommentieren (Funktion im Team)
  'view_assignment',
  // WG-12: Quartals-Review einer freigegebenen Warengruppenstrategie (Lead)
  'category_review',
  // WG-16: Unterschrift oder Freigabe einer Warengruppenstrategie
  'category_approval',
  // WG-20: Widerspruch zwischen Warengruppen abstimmen (SRO, Leads)
  'category_conflict',
  // WG-20: Segment einer Warengruppe neuer als das Gesamtsegment (SRO)
  'overall_segment_check',
  // HE-01 (K1-c): offener Hinweis als Fokus-Thema; nur in „Als Nächstes“, nie in der Liste der
  // Fristen. detail ist die Regel.
  'hint',
  // BL-01 Regel 6 (K2-d.5c): „Etwas stimmt nicht“ über den Bestätigungslink, beim Absender, bis
  // er es als geklärt markiert; führt zur Seite der Zusagen aus der Mail
  'confirm_declined',
  // E-K2-16 (K2-d.7): „Ruf <Person> an“, wenn eine Zusage des Lieferanten seit mehr als 7 Tagen
  // überfällig ist und zwei Erinnerungen ohne neuen Termin blieben; Gespräch statt Mail
  'call',
  // AK-01 (K2-f.2, E-K2-40): übernommene, vorbereitete Feedback-Welle freigeben; führt zur
  // Feedback-Seite, dort „Freigeben“ mit Token. detail ist „<Welle> freigeben“
  'feedback_release',
  // AK-01 (K2-f.3, E-K2-44): freigegebene Spielregeln mit dem Lieferanten teilen; führt ins Blatt
  'rules_share',
  // AK-01 (K2-f.4, E-K2-48): übernommene Einladung senden; führt ins Profil-Blatt, dort „Senden“
  // mit Token. detail ist „Einladung an <Person> senden“
  'invitation_send',
  // MD-01 (K2-g.2, E-K2-51): Mandat eines Fokuslieferanten bestätigen; führt auf die Seite Mandat,
  // dort „Bestätigen“ mit Token. detail ist „Mandat für <Lieferant> bestätigen“
  'mandate_confirm',
  // MV-01 (K6-d.2, E-K6-15): Mandat an eine freigegebene Strategie anpassen, bei der zuständigen
  // Person; führt in die Mappe /mappe/mandat/<Vorschlag>. detail ist der Lieferant
  'mandate_proposal',
  // DL-01 (K5-d.3): Vorschlag des Lieferanten entscheiden, bei SRO, Sponsor, Admin und Lead der
  // Beziehung; führt in die Mappe /mappe/deal/<Deal>. detail ist der Titel des Deals
  'deal_decide',
  // AU-01 (K5-f.1, E-K5-25): Angebot verdienter Autonomie für die Person; führt in die Mappe
  // /mappe/autonomie/<Angebot>. detail ist der Schlüssel der Aufgabe, autonomy trägt die Zahlen
  'autonomy_offer',
  // AU-01 Regel 5 (K5-f.3): Reziproq sagt in Heute, warum eine Stufe zurückgesetzt ist; führt zu
  // Mein Agent. detail ist der Schlüssel der Aufgabe, note der Grund
  'autonomy_reset',
  // WK-01 (K4-c.5, E-K4-16): Monate einer Initiative in Prüfung freigeben, beim SRO der Beziehung
  // (ohne SRO bei den Admins); führt in die Mappe „Wirkung freigeben“. detail ist die Initiative
  'value_release',
  // WK-01 (K4-c.5, E-K4-13, E-K4-17): Grund aus „Zurückstellen“ oder „Etwas stimmt nicht“ an die
  // verantwortliche Person der Initiative, solange die Monate in Prüfung stehen. person nennt, wer
  // ihn gab, note den Grund
  'value_deferred',
  'value_rejected',
  // WK-01 (K4-d.4, Vorlagen Main und K1-Mappe): Wertpotenzial fürs JBP, je Beziehung mit geplantem
  // JBP das offene Potenzial mit Nutzen für beide Seiten, bei der Person, die entscheidet; führt in
  // die Mappe /mappe/potenzial/<Potenzial>. detail ist der Titel des Potenzials
  'value_potential',
  // GP-01 (K4-e.2a, E-K4-27): Gemeinsamen Plan intern freigeben, beim Sponsor der Beziehung; führt
  // auf die Seite des Plans. detail ist „Gemeinsamer Plan <Jahr>, Version <n>“
  'plan_release',
  // WB-01 (K4-f.2, E-K4-32): Wertbericht prüfen und senden, bei den Admins, die den Bericht
  // verantworten (senden dürfen auch Leads), bis zur Frist vier Wochen nach dem Entwurf; führt auf
  // /wert/bericht/<jahr-monat>. detail ist der Berichtsmonat als Datum (`2026-10-01`), person die
  // Empfängerin aus den Einstellungen
  'value_report',
  // WT-01 Ablauf 2 (K8-a.2): Hypothese gefährdet, weil eine Annahme verletzt ist; bei Lead der
  // Warengruppe und verantwortlicher Person; führt auf die Hypothese (bis K8-c die Mappe „Anteile
  // anpassen“ bringt). detail ist „<Code> · <Behauptung>“, hypothesis trägt Annahme und Sicherheit
  'hypothesis_risk',
  // VG-01 (K8-d, E-K8-19, E-K8-20): Schritt einer Vergabe beim Menschen: Anfragen senden und
  // Zuschläge und Absagen senden beim Commodity Manager (führt auf die Vergabe), Vergeben beim Lead
  // (führt in die Mappe). detail ist der Titel der Vergabe, sourcing trägt Schritt und Familie
  'sourcing',
  // RV-01 (K8-f, E-K8-7): Review-Vorlage prüfen und senden, beim Lead bis zum Senden; führt in die
  // Mappe /mappe/review/<id>. detail ist der Titel („Review Leiterplatten Q1“)
  'review_pack',
  // SZ-01 Weitergabe (K8-c.3, E-K8-16, E-K6-3): Entwurf aus einer Entscheidung über Anteile liegt
  // seit einer Woche (Erinnerung bei der Person, führt in Kurz prüfen) oder seit 10 Tagen (Hinweis
  // an den Lead, führt in die Mappe). detail ist der Titel des Entwurfs, holder die Person
  'cascade_open',
] as const;

export const dueItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(dueKinds),
  supplier: z.string(),
  // Zusatz zum Titel, z. B. die Business Unit.
  detail: z.string().nullable(),
  dueDate: z.iso.date(),
  href: z.string(),
  /** Beziehung, wenn das Ziel sie nicht in der Adresse trägt (K2-d.5c: /mappe/mail/<Entwurf>) */
  relationshipId: z.uuid().optional(),
  /** K8-a.2 (WT-01): verletzte Annahme, neuer Termin aus dem Beleg, Sicherheit vorher und nachher */
  hypothesis: z
    .object({
      code: z.string(),
      group: z.string(),
      assumption: z.string(),
      moved: z.string().nullable(),
      from: z.enum(['hoch', 'mittel', 'niedrig']),
      to: z.enum(['hoch', 'mittel', 'niedrig']),
      /** SZ-01 (K8-c.2): beim Lead die Mappe „Anteile anpassen“ für dieses Jahr */
      folder: z.object({ year: z.number().int() }).optional(),
    })
    .optional(),
  /** VG-01 (K8-d): Schritt der Vergabe und Name der Teilefamilie (z. B. „Mehrlagen vergeben“) */
  sourcing: z
    .object({ step: z.enum(['anfragen', 'vergeben', 'mitteilen']), family: z.string() })
    .optional(),
  /** SZ-01 (K8-c.3): bei wem ein Entwurf der Weitergabe liegt (Hinweis an den Lead) */
  holder: z.string().optional(),
  /** Person beim Gegenüber (K2-d.7: „Ruf <Person> an“) */
  person: z.string().optional(),
  /** K2-d.7 (E-K2-16): Erinnerungen von Reziproq zur selben Frist, ohne neuen Termin */
  reminders: z.number().int().min(0).optional(),
  /** WK-01 (K4-c.5): Grund aus „Zurückstellen“ oder „Etwas stimmt nicht“ */
  note: z.string().max(1000).optional(),
  /** AU-01 (K5-f.1): unverändert gesendete von entschiedenen Entwürfen, für den Satz in Heute */
  autonomy: z
    .object({
      unchanged: z.number().int().min(0),
      decided: z.number().int().min(0),
      /** K5-f.3: Stufe nach dem Rücksetzen und der Grund */
      level: workerLevelSchema.optional(),
      reason: z.enum(['zurueckgenommen', 'korrigiert']).optional(),
    })
    .optional(),
  /** WK-01 (K4-d.4): Zahlen des Wertpotenzials fürs JBP für den Satz in Heute (G-6), in Cent */
  potential: z
    .object({
      currency: z.string(),
      buyerLowCents: z.number().int(),
      buyerHighCents: z.number().int(),
      supplierLowCents: z.number().int(),
      supplierHighCents: z.number().int(),
      /** Prognose gegen Preis: Kosten der Eilabrufe beim Lieferanten im Jahr */
      frictionLowCents: z.number().int().nullable(),
      frictionHighCents: z.number().int().nullable(),
      meetingOn: z.iso.date(),
    })
    .optional(),
});

export const dueListSchema = z.object({ items: z.array(dueItemSchema) });

export const startRelationshipSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  // Soll-Typ aus der Konsolidierung (SEG-06); null, solange nichts entschieden ist
  target: z.string().nullable(),
});

export const startSchema = z.object({
  due: z.object({ items: z.array(dueItemSchema), total: z.number().int() }),
  relationships: z.object({
    items: z.array(startRelationshipSchema),
    total: z.number().int(),
  }),
  /** Nächster Termin aus den eigenen Beziehungen (QBR-01b); null ohne geplanten Termin */
  nextMeeting: nextMeetingSchema.nullable(),
  /** Zahlen und Fokuslieferanten für die Kacheln (Handschrift Bühne, A2); nur beim Käufer */
  portfolio: z
    .object({
      suppliers: z.number().int(),
      focusTotal: z.number().int(),
      openDecisions: z.number().int(),
      focus: z.array(z.object({ id: z.uuid(), name: z.string(), rulesShared: z.boolean() })),
    })
    .nullable(),
  /** Offene Maßnahmen der eigenen Beziehungen (QBR-03) */
  ownOpenDrafts: z.number().int().nonnegative().optional(),
  openActions: z.number().int(),
  /** FS-01: offene Hinweise der Organisation, nur beim Käufer */
  openHints: z.number().int().optional(),
});

export type DueItem = z.infer<typeof dueItemSchema>;
export type DueList = z.infer<typeof dueListSchema>;
export type StartData = z.infer<typeof startSchema>;
