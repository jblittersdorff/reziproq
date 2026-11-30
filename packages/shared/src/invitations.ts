import { z } from 'zod';

// LIF-01a: Personen des Lieferanten einladen und Einladung annehmen.

/** Gültigkeit eines Einladungslinks. */
export const invitationValidDays = 7;

/** Token im Link /einladung/<token>: 32 Zufallsbytes als base64url (43 Zeichen). */
export const invitationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{20,100}$/);

export const inviteSupplierRequestSchema = z
  .object({
    email: z.string().trim().max(254).pipe(z.email()),
    message: z.string().trim().max(500).optional(),
  })
  .strict();

/** Stand einer Einladung aus Sicht der einladenden Organisation. */
export const invitationStatuses = ['open', 'expired', 'accepted', 'revoked'] as const;
export type InvitationStatus = (typeof invitationStatuses)[number];

/**
 * Rolle der eingeladenen Person im Team ihrer Seite. sro ist auf der Lieferantenseite der Key
 * Account Manager; es gibt ihn je Beziehung nur einmal.
 */
export const supplierTeamRoles = ['sro', 'sponsor', 'member'] as const;
export type SupplierTeamRole = (typeof supplierTeamRoles)[number];

export const invitationSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  /** K2-f.4: Name aus den Kontakten (PLT-07b), sonst null */
  name: z.string().nullable(),
  status: z.enum(invitationStatuses),
  invitedBy: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  expiresAt: z.iso.datetime({ offset: true }),
  acceptedAt: z.iso.datetime({ offset: true }).nullable(),
  /** K2-f.4 (E-K2-49): vorgeschlagene Rolle, sonst null */
  teamRole: z.enum(supplierTeamRoles).nullable(),
  /**
   * K2-f.4 (E-K2-50): Reziproq erinnert heute, weil die offene Einladung morgen abläuft (oder hat
   * heute schon erinnert)
   */
  remindsToday: z.boolean(),
});

/** K2-f.4 (E-K2-47): Stand eines Entwurfs „Einladung“ zu einem Ansprechpartner */
export const invitationDraftStateSchema = z.object({
  id: z.uuid(),
  /** draft: in Kurz prüfen; ready: übernommen, wartet auf „Senden“ */
  state: z.enum(['draft', 'ready']),
  /** Wessen Kurz prüfen (Name), bei ready wer übernommen hat */
  owner: z.string(),
  /** Nur für die Person, in deren Kurz prüfen der Entwurf liegt */
  review: z.string().nullable(),
});

/**
 * K2-f.4 (E-K2-48): übernommene Einladung, die hinausgehen kann. Mail-Vorschau mit Platzhalter statt
 * Link; validUntil ist der Tag, bis zu dem der Link gilt, wenn sie heute hinausgeht.
 */
export const invitationReadySchema = z.object({
  draftId: z.uuid(),
  contactId: z.uuid(),
  name: z.string(),
  email: z.string(),
  function: z.string().nullable(),
  teamRole: z.enum(supplierTeamRoles),
  validUntil: z.iso.date(),
  mail: z.object({ subject: z.string(), text: z.string() }),
  /** Wer übernommen hat; senden dürfen Admin und SRO (lieferanten.einladen) */
  acceptedBy: z.string(),
});

export const invitationListSchema = z.object({
  invitations: z.array(invitationSchema),
  /** Admin oder SRO der Beziehung, und die Beziehung ist nicht beendet */
  canInvite: z.boolean(),
  /**
   * Vorschläge aus den Kontakten des Lieferanten (PLT-07b), ohne offene und angenommene Einladung.
   * K2-f.4: mit Kontakt, Funktion und dem Stand eines Einladungsentwurfs
   */
  suggestions: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      email: z.string(),
      function: z.string().nullable(),
      draft: invitationDraftStateSchema.nullable(),
    }),
  ),
  /** K2-f.4 (E-K2-48): übernommene Einladungen, die auf „Senden“ warten */
  ready: z.array(invitationReadySchema),
});

/** K2-f.4 (E-K2-47): „Einladen“ an einem Ansprechpartner legt den Entwurf an */
export const prepareInvitationSchema = z.object({ contactId: z.uuid() }).strict();
export const preparedInvitationSchema = z.object({ draftId: z.uuid() });

/** K2-f.4 (E-K2-48): Senden nur mit Token (Werkzeug invitation.send, einmal gültig) */
export const invitationSendTokenRequestSchema = z.object({ draftId: z.uuid() }).strict();
export const invitationSendTokenSchema = z.object({ send: z.uuid() });
export const sendInvitationSchema = z.object({ draftId: z.uuid(), token: z.uuid() }).strict();

/**
 * K2-f.4 (E-K2-47): Inhalt des Entwurfs „Einladung“. Der Code rechnet alles aus den Daten (G-6):
 * Anlass sind offene geteilte Zusagen der Person, an die Reziproq schon erinnert hat.
 */
export const invitationDraftContentSchema = z.object({
  contactId: z.uuid(),
  name: z.string(),
  email: z.string(),
  function: z.string().nullable(),
  teamRole: z.enum(supplierTeamRoles),
  commitments: z.array(
    z.object({
      id: z.uuid(),
      title: z.string(),
      dueDate: z.iso.date(),
      reminders: z.number().int().min(0),
    }),
  ),
  /** Persönliche Nachricht in der Mail; in Kurz prüfen anpassbar */
  message: z.string().max(500),
  locale: z.enum(['de', 'en']),
});

/** K2-f.4: Vorschau in Kurz prüfen (Rolle, Ablauf, Mail) */
export const invitationPreviewSchema = z.object({
  name: z.string(),
  email: z.string(),
  function: z.string().nullable(),
  teamRole: z.enum(supplierTeamRoles),
  validUntil: z.iso.date(),
  mail: z.object({ subject: z.string(), text: z.string() }),
});

/** Was /einladung/<token> ohne Login zeigt; used heißt: schon angenommen. */
export const publicInvitationStatuses = ['open', 'expired', 'used', 'revoked'] as const;

export const publicInvitationSchema = z.object({
  status: z.enum(publicInvitationStatuses),
  customer: z.string(),
  sro: z.string().nullable(),
  supplier: z.string(),
  kamTaken: z.boolean(),
  /** K2-f.4 (E-K2-49, L5-Einladung): wer einlädt, vorgeschlagene Rolle, bis wann der Link gilt */
  inviter: z.string().nullable(),
  teamRole: z.enum(supplierTeamRoles).nullable(),
  expiresAt: z.iso.datetime({ offset: true }),
});

export const acceptInvitationRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    teamRole: z.enum(supplierTeamRoles),
    /** Sprache der Seite; gilt danach für Oberfläche und Mails der Person (PLT-09). */
    locale: z.enum(['de', 'en']).default('de'),
  })
  .strict();

/** Wohin es nach der Annahme geht: zur Einrichtung des Passkeys bei Zitadel. */
export const acceptInvitationResponseSchema = z.object({ next: z.string() });

export type InviteSupplierRequest = z.infer<typeof inviteSupplierRequestSchema>;
export type Invitation = z.infer<typeof invitationSchema>;
export type InvitationList = z.infer<typeof invitationListSchema>;
export type PublicInvitation = z.infer<typeof publicInvitationSchema>;
export type AcceptInvitationRequest = z.infer<typeof acceptInvitationRequestSchema>;
export type AcceptInvitationResponse = z.infer<typeof acceptInvitationResponseSchema>;
export type InvitationDraftState = z.infer<typeof invitationDraftStateSchema>;
export type InvitationReady = z.infer<typeof invitationReadySchema>;
export type PrepareInvitation = z.infer<typeof prepareInvitationSchema>;
export type SendInvitation = z.infer<typeof sendInvitationSchema>;
export type InvitationDraftContent = z.infer<typeof invitationDraftContentSchema>;
export type InvitationPreview = z.infer<typeof invitationPreviewSchema>;
