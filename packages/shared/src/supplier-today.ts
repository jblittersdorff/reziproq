import { z } from 'zod';

// LP-01 (K5-b.3b, nach Vorlage L5-Heute): Heute beim Lieferanten. Der Fokus entsteht je Kunde in
// dessen Kontext aus der Akte (Gemeinsam); zwischen den Akten fließt nichts. Bindend ist nur das
// Bestätigen von Zusagen, mit Token über den Stand (T5-01).

const base = {
  relationshipId: z.uuid(),
  /** Name des Kunden */
  customer: z.string(),
};

export const supplierFocusItemSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('confirm'),
    ...base,
    /** Zusagen, die der Kunde eingetragen hat und die auf eure Bestätigung warten */
    commitments: z.array(
      z.object({ id: z.uuid(), title: z.string(), ownerName: z.string(), dueOn: z.iso.date() }),
    ),
    /** Stand der Zusagen; das Bestätigen gilt nur für diesen Stand */
    token: z.string(),
  }),
  z.object({
    kind: z.literal('plan'),
    ...base,
    year: z.number().int().nullable(),
    version: z.number().int(),
  }),
  z.object({ kind: z.literal('scorecard'), ...base, year: z.number().int().nullable() }),
  z.object({
    kind: z.literal('overdue'),
    ...base,
    commitmentId: z.uuid(),
    title: z.string(),
    dueOn: z.iso.date(),
  }),
  // Offener Fragebogen einer Feedback-Welle (PUL-02b, bisher auf dem Start des Lieferanten)
  z.object({
    kind: z.literal('feedback'),
    customer: z.string(),
    participantId: z.uuid(),
    dueDate: z.iso.date().nullable(),
    href: z.string(),
  }),
  z.object({
    kind: z.literal('meeting'),
    ...base,
    meetingId: z.uuid(),
    title: z.string(),
    startsAt: z.iso.datetime({ offset: true }),
  }),
]);
export type SupplierFocusItem = z.infer<typeof supplierFocusItemSchema>;

export const supplierWeekItemSchema = z.object({
  ...base,
  kind: z.enum(['meeting', 'commitment']),
  id: z.uuid(),
  /** Tag (JJJJ-MM-TT) */
  date: z.iso.date(),
  title: z.string(),
  /** Bei Terminen der Beginn */
  startsAt: z.iso.datetime({ offset: true }).nullable(),
  /** Bei Fristen: eigene Zusage oder die des Kunden */
  side: z.enum(['buyer', 'supplier']).nullable(),
});
export type SupplierWeekItem = z.infer<typeof supplierWeekItemSchema>;

export const supplierTodaySchema = z.object({
  /** Fachtag (Demo-Uhr), JJJJ-MM-TT */
  today: z.iso.date(),
  /** Fokus, das Dringendste zuerst: Bestätigen, Freigabe, Unterschrift, Feedback, Überfälliges, Termin */
  focus: z.array(supplierFocusItemSchema),
  /** Termine und Fristen der nächsten sieben Tage über alle Kunden */
  week: z.array(supplierWeekItemSchema),
});
export type SupplierToday = z.infer<typeof supplierTodaySchema>;

export const confirmCommitmentsSchema = z
  .object({ ids: z.array(z.uuid()).min(1).max(50), token: z.string().min(1) })
  .strict();
export type ConfirmCommitments = z.infer<typeof confirmCommitmentsSchema>;

// LP-01 (K5-b.4, BE-01, T5-12): Beiträge, die der Kunde beim Lieferanten angefragt hat; der
// Lieferant schreibt sie im Blatt über dem Termin.
export const supplierContributionStatuses = [
  'automatisch',
  'liegt_vor',
  'offen',
  'angefragt',
  'fehlt',
] as const;

export const supplierContributionSchema = z.object({
  id: z.uuid(),
  meetingId: z.uuid(),
  agendaTitle: z.string(),
  title: z.string(),
  question: z.string().nullable(),
  fields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      unit: z.string().nullable(),
      hint: z.string().nullable(),
    }),
  ),
  answer: z.record(z.string(), z.string()).nullable(),
  status: z.enum(supplierContributionStatuses),
  personName: z.string().nullable(),
  dueAt: z.iso.datetime({ offset: true }).nullable(),
  answeredAt: z.iso.datetime({ offset: true }).nullable(),
});
export type SupplierContribution = z.infer<typeof supplierContributionSchema>;

export const supplierContributionsSchema = z.object({
  contributions: z.array(supplierContributionSchema),
});
export type SupplierContributions = z.infer<typeof supplierContributionsSchema>;

export const sendSupplierContributionSchema = z
  .object({ answers: z.record(z.string().max(100), z.string().max(1000)) })
  .strict();
export type SendSupplierContribution = z.infer<typeof sendSupplierContributionSchema>;

// LP-01 (K5-b.5, T5-03): Person einladen in die Akte beim Lieferanten. Annehmen über
// /einladung/<token> wie bei der Einladung des Käufers (E-K2-49); die Person kommt in die
// Organisation des Lieferanten und in sein Team dieser Akte.
export const colleagueTeamRoles = ['sro', 'sponsor', 'member'] as const;

export const colleagueInvitationSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  teamRole: z.enum(colleagueTeamRoles).nullable(),
  status: z.enum(['open', 'accepted', 'expired']),
  expiresAt: z.iso.datetime({ offset: true }),
  acceptedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type ColleagueInvitation = z.infer<typeof colleagueInvitationSchema>;

export const colleagueInvitationsSchema = z.object({
  invitations: z.array(colleagueInvitationSchema),
  /** Admin, Sponsor oder Key Account der Akte */
  canInvite: z.boolean(),
});
export type ColleagueInvitations = z.infer<typeof colleagueInvitationsSchema>;

export const inviteColleagueSchema = z
  .object({
    email: z.email().max(254),
    firstName: z.string().trim().min(1).max(80).nullable().default(null),
    teamRole: z.enum(colleagueTeamRoles),
  })
  .strict();
export type InviteColleague = z.infer<typeof inviteColleagueSchema>;
