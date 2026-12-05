import { z } from 'zod';
import { mandateCheckSchema } from './mandate-check.js';
import { offerCheckSchema } from './offer-check.js';

// IN-04: Wichtige Mails mit Lieferanten ablegen, über das Outlook-Add-in oder per Weiterleitung.
// Nur die Käuferseite sieht sie; „Nur ich“ (private) nur die Person, die sie abgelegt hat.

export const filedMailVisibilities = ['team', 'private'] as const;
export type FiledMailVisibility = (typeof filedMailVisibilities)[number];
/** K2-d.6: sent = über Reziproq im Namen der Person gesendet */
export const filedMailSources = ['addin', 'forward', 'sent'] as const;

/** Anhänge über dieser Größe werden nicht gespeichert, nur genannt. */
export const maxAttachmentBytes = 25 * 1024 * 1024;

/** Outlook-Add-in in einer gelesenen Mail: Absender und Empfänger, um den Lieferanten zu finden */
export const mailDetectRequestSchema = z.object({
  from: z.email(),
  to: z.array(z.email()).max(200).default([]),
  cc: z.array(z.email()).max(200).default([]),
});
export type MailDetectRequest = z.input<typeof mailDetectRequestSchema>;

/** „In Reziproq ablegen“: die Mail kommt über Microsoft Graph, nur diese eine, nur auf Klick */
export const fileMailRequestSchema = z
  .object({
    // ID der Nachricht im Postfach (Office.js item.itemId, für Graph umgewandelt)
    itemId: z.string().trim().min(1).max(1000),
    relationshipId: z.uuid(),
    visibility: z.enum(filedMailVisibilities).default('team'),
  })
  .strict();
export type FileMailRequest = z.input<typeof fileMailRequestSchema>;

export const fileMailResultSchema = z.object({
  // false: diese Mail war bei dem Lieferanten schon abgelegt
  created: z.boolean(),
  mailId: z.uuid().nullable(),
  href: z.string(),
});
export type FileMailResult = z.infer<typeof fileMailResultSchema>;

export const filedMailAttachmentSchema = z.object({
  id: z.uuid(),
  fileName: z.string(),
  mime: z.string(),
  size: z.number().int(),
  // false: zu groß, nicht gespeichert
  stored: z.boolean(),
});

/** Eine abgelegte Mail im Verlauf; der Text kommt erst beim Aufklappen */
export const filedMailSummarySchema = z.object({
  id: z.uuid(),
  fromEmail: z.string(),
  fromName: z.string().nullable(),
  sentAt: z.string(),
  // Zwei Sätze von Reziproq (Entwurf); null, wenn keine gültige Zusammenfassung entstand
  summary: z.string().nullable(),
  source: z.enum(filedMailSources),
  attachments: z.array(filedMailAttachmentSchema),
});
export type FiledMailSummary = z.infer<typeof filedMailSummarySchema>;

export const filedMailBodySchema = z.object({
  id: z.uuid(),
  subject: z.string(),
  toEmails: z.array(z.string()),
  bodyText: z.string(),
});
export type FiledMailBody = z.infer<typeof filedMailBodySchema>;

// PO-01 (K2-d.3b, K2-d.4): Entwurf „Zusagen aus Mail“ zum Prüfen, Anpassen und Freigeben

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const mailCommitmentSchema = z.object({
  title: z.string(),
  side: z.enum(['buyer', 'supplier']),
  ownerName: z.string(),
  /** Person der eigenen Seite mit Konto; beim Lieferanten null */
  ownerUserId: z.string().nullable(),
  dueOn: isoDay.nullable(),
  quote: z.string(),
  /** Textstelle im Mailtext, [Anfang, Ende) */
  span: z.tuple([z.number().int(), z.number().int()]).nullable(),
  /** Offene Zusage, die diese ersetzt (E-K2-2) */
  replaces: z.object({ id: z.uuid(), title: z.string(), dueOn: isoDay }).nullable(),
});
export type MailCommitment = z.infer<typeof mailCommitmentSchema>;

export const mailMandateSchema = z.object({
  blocked: z.boolean(),
  missing: z.boolean(),
  version: z.number().int().nullable(),
  lead: z.string().nullable(),
  checks: z.array(mandateCheckSchema),
});
export type MailMandate = z.infer<typeof mailMandateSchema>;

export const mailCommitmentsViewSchema = z.object({
  draftId: z.uuid(),
  status: z.enum(['draft', 'accepted', 'discarded']),
  createdAt: z.string(),
  relationship: z.object({ id: z.uuid(), name: z.string() }),
  /** Name der eigenen Organisation („Antwort im Ton von …“) */
  ownOrganization: z.string(),
  mail: z.object({
    id: z.uuid(),
    subject: z.string(),
    fromName: z.string(),
    fromEmail: z.string(),
    sentAt: z.string(),
    /** Zwei Sätze von Reziproq (IN-04); null ohne gültige Zusammenfassung */
    summary: z.string().nullable(),
    assignedBy: z.enum(['reziproq', 'human']),
  }),
  commitments: z.array(mailCommitmentSchema),
  reply: z.object({ to: z.string(), subject: z.string(), text: z.string() }),
  /**
   * MD-01 Ablauf 3 (K2-g.3, E-K2-53): Bedingungen der Mail gegen das Mandat. blocked: Reziproq hat
   * keine Antwort vorbereitet, weil eine Bedingung außerhalb liegt oder bei einem Fokuslieferanten
   * kein bestätigtes Mandat gilt (missing). null, wenn die Mail keine solche Bedingung nennt.
   */
  mandate: mailMandateSchema.nullable(),
  /** PO-01 Ablauf 7 (K7-b.1, T7-12): Angebot gegen Zusage und Protokoll; null ohne Angebot */
  offer: offerCheckSchema.nullable().default(null),
  /**
   * K7-b.2 (Vorlage K7-Mail): Die Mail erfüllt eine offene Zusage des Lieferanten (etwa das
   * zugesagte Angebot); gebucht auf Erledigen, sonst vorbereitet
   */
  fulfilled: z
    .object({
      commitmentId: z.uuid(),
      title: z.string(),
      dueOn: z.iso.date(),
      booked: z.boolean(),
    })
    .nullable()
    .default(null),
  /** Darf anpassen, verwerfen und freigeben */
  canDecide: z.boolean(),
  /** Nach der Freigabe (K2-d.4): was angelegt und gesendet wurde; sonst null */
  outcome: z
    .object({
      commitments: z.number().int().min(0),
      replyTo: z.string(),
      /** Je Person des Lieferanten ein Link mit ihren Zusagen (E-K2-13) und seinem Stand */
      links: z.array(
        z.object({
          id: z.uuid(),
          name: z.string(),
          count: z.number().int().min(1),
          /** open: wartet; confirmed; declined („Etwas stimmt nicht“); expired: ungenutzt abgelaufen */
          status: z.enum(['open', 'confirmed', 'declined', 'expired']),
          /** Wann bestätigt oder abgelehnt */
          at: z.string().nullable(),
          /** Grund bei „Etwas stimmt nicht“ (BL-01 Regel 6) */
          reason: z.string().nullable(),
          /** Die Ablehnung ist geklärt; dann kein Fokus-Thema mehr (K2-d.5c) */
          handled: z.boolean(),
        }),
      ),
      /** Personen mit Zusage, aber ohne bekannte Adresse: kein Link */
      withoutAddress: z.array(z.string()),
    })
    .nullable(),
});
export type MailCommitmentsView = z.infer<typeof mailCommitmentsViewSchema>;

/**
 * PO-01 (K2-d.4, T2-07): Freigeben und senden ist bindend (MA-01). Wer freigibt, holt zuerst je
 * bindendem Werkzeug ein Token (15 Minuten, einmal): `mail.send` immer, `commitment.create_buyer`
 * nur mit einer Zusage der eigenen Seite. Ohne gültiges Token lehnt die Freigabe ab.
 */
export const mailApprovalTokensSchema = z.object({
  send: z.uuid(),
  createBuyer: z.uuid().nullable(),
});
export type MailApprovalTokens = z.infer<typeof mailApprovalTokensSchema>;

export const mailApproveSchema = z.object({
  tokens: z
    .object({ send: z.uuid().optional(), createBuyer: z.uuid().nullable().optional() })
    .optional(),
});
export type MailApprove = z.input<typeof mailApproveSchema>;

export const mailCommitmentsUpdateSchema = z
  .object({
    commitments: z
      .array(
        z.object({
          index: z.number().int().min(0).max(19),
          title: z.string().trim().min(1).max(200).optional(),
          ownerName: z.string().trim().min(1).max(200).optional(),
          dueOn: isoDay.optional(),
        }),
      )
      .max(20)
      .optional(),
    replyText: z.string().trim().min(1).max(4000).optional(),
  })
  .refine((value) => value.commitments !== undefined || value.replyText !== undefined);
export type MailCommitmentsUpdate = z.input<typeof mailCommitmentsUpdateSchema>;

export const mailReplyVariants = ['kuerzer', 'foermlicher', 'englisch'] as const;
export type MailReplyVariant = (typeof mailReplyVariants)[number];
export const mailReplyVariantSchema = z.object({ variant: z.enum(mailReplyVariants) });

export const mailDiscardSchema = z.object({ reason: z.string().trim().min(1).max(500) });

// K2-d.6 (AK-01, KN-41): „Schreiben“ in der Akte. Reziproq entwirft, ein Mensch gibt frei; gesendet
// wird nur an Ansprechpartner des Lieferanten, mit Token (mail.send) im Namen der Person (E-K2-15).

export const composePurposes = ['zusagen', 'frei'] as const;
export type ComposePurpose = (typeof composePurposes)[number];

export const composeOptionsSchema = z.object({
  relationship: z.object({ id: z.uuid(), name: z.string() }),
  ownOrganization: z.string(),
  /** Ansprechpartner des Lieferanten mit Adresse; nur an sie geht eine Mail */
  recipients: z.array(z.object({ name: z.string(), email: z.string() })),
  /** Offene Zusagen des Lieferanten, die „Zusagen nachhalten“ nennt */
  openCommitments: z.number().int().min(0),
  canSend: z.boolean(),
});
export type ComposeOptions = z.infer<typeof composeOptionsSchema>;

export const composeDraftRequestSchema = z.object({
  purpose: z.enum(composePurposes),
  to: z.string().trim().max(254).pipe(z.email()),
});
export type ComposeDraftRequest = z.infer<typeof composeDraftRequestSchema>;

export const composeDraftSchema = z.object({
  to: z.string(),
  toName: z.string(),
  subject: z.string(),
  text: z.string(),
  /** Woraus der Entwurf stammt (KI-03): die Zusagen, die er nennt */
  sources: z.array(z.object({ key: z.string(), label: z.string() })),
});
export type ComposeDraft = z.infer<typeof composeDraftSchema>;

export const composeTokenSchema = z.object({ send: z.uuid() });
export type ComposeToken = z.infer<typeof composeTokenSchema>;

export const composeSendSchema = z.object({
  to: z.string().trim().max(254).pipe(z.email()),
  subject: z.string().trim().min(1).max(140),
  text: z.string().trim().min(1).max(4000),
  token: z.uuid().optional(),
});
export type ComposeSend = z.input<typeof composeSendSchema>;

export const composeSentSchema = z.object({
  mailId: z.uuid(),
  to: z.string(),
  /** Die gesendete Mail im Verlauf der Akte */
  href: z.string(),
});
export type ComposeSent = z.infer<typeof composeSentSchema>;

/**
 * KA-01 Mail (K7-b.2, Vorlage K7-Mail): Seitenbereich im Mailprogramm zu einer abgelegten Mail.
 * Zuordnung, Prüfung des Angebots, vorbereitete Schritte; nur die eigene Seite sieht ihn.
 */
export const mailChannelViewSchema = z.object({
  mail: z.object({
    id: z.uuid(),
    subject: z.string(),
    fromName: z.string(),
    sentAt: z.string(),
  }),
  relationship: z.object({ id: z.uuid(), name: z.string() }),
  assignedBy: z.enum(['reziproq', 'human']),
  offer: offerCheckSchema.nullable(),
  fulfilled: z
    .object({
      commitmentId: z.uuid(),
      title: z.string(),
      dueOn: z.iso.date(),
      booked: z.boolean(),
    })
    .nullable(),
  /** Antwortentwurf in Kurz prüfen; null ohne Entwurf */
  reply: z
    .object({
      draftId: z.uuid(),
      to: z.string(),
      /** Die Antwort verweist auf die vereinbarte Basis (Angebot weicht ab) */
      onBase: z.boolean(),
    })
    .nullable(),
});
export type MailChannelView = z.infer<typeof mailChannelViewSchema>;

/** K7-b.2: abgelegte Mails für die Vorschau des Mailprogramms in der Regie, neueste zuerst */
export const mailChannelListSchema = z.object({
  mails: z.array(
    z.object({
      id: z.uuid(),
      subject: z.string(),
      fromName: z.string(),
      sentAt: z.string(),
      relationship: z.object({ id: z.uuid(), name: z.string() }),
    }),
  ),
});
export type MailChannelList = z.infer<typeof mailChannelListSchema>;
