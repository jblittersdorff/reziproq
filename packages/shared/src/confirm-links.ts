import { z } from 'zod';
import { roadmapLinkViewSchema } from './roadmap.js';
import { valueFolderSchema } from './value.js';

// BL-01 (K2-d.5): Bestätigen per Link ohne Konto (/b/<token>). Erst ein Einmalcode an die Adresse
// der Person, dann ein Passkey (E-K0-06, E-K2-14); erst mit ihm zeigt der Link seine Zusagen.

/** open; used (schon bestätigt oder abgelehnt, mit Datum); expired (abgelaufen oder Beziehung beendet) */
export const confirmLinkStatuses = ['open', 'used', 'expired'] as const;
/**
 * code: Einmalcode anfordern und eingeben; passkey: Code war richtig, jetzt den Passkey anlegen;
 * login: mit dem Passkey anmelden; ready: angemeldet, Zusagen sichtbar
 */
export const confirmLinkStages = ['code', 'passkey', 'login', 'ready'] as const;

/** Kopfzeile der Sitzung nach dem Passkey; nur im Speicher des Tabs, nie in einer URL */
export const confirmSessionHeader = 'x-bestaetigen-sitzung';

export const confirmLinkCommitmentSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  /** Wer zusagt: der Lieferant („Ihre Seite“) oder die Käuferseite */
  side: z.enum(['buyer', 'supplier']),
  ownerName: z.string(),
  dueOn: z.string(),
  /** Beide Seiten haben bestätigt */
  confirmed: z.boolean(),
});
export type ConfirmLinkCommitment = z.infer<typeof confirmLinkCommitmentSchema>;

/**
 * BE-01 (K3-c.3): Anfrage für einen Beitrag, wie die Person sie über den Link sieht: Frage, Felder,
 * Frist und der Punkt im Termin. Nur ihre eigenen Anfragen (T3-05).
 */
export const confirmLinkContributionSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  question: z.string().nullable(),
  fields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      unit: z.string().nullable().default(null),
      hint: z.string().nullable().default(null),
    }),
  ),
  answer: z.record(z.string(), z.string()).nullable(),
  status: z.enum(['automatisch', 'liegt_vor', 'offen', 'angefragt', 'fehlt']),
  dueAt: z.string().nullable(),
  meetingTitle: z.string(),
  meetingStartsAt: z.string(),
  agendaPosition: z.number().int(),
  agendaTitle: z.string(),
});
export type ConfirmLinkContribution = z.infer<typeof confirmLinkContributionSchema>;

/** „Beitrag senden“: je Anfrage die Werte der Felder */
export const sendContributionSchema = z
  .object({
    answers: z.record(z.uuid(), z.record(z.string().max(40), z.string().max(1000))),
  })
  .strict();
export type SendContribution = z.infer<typeof sendContributionSchema>;

export const confirmLinkViewSchema = z.object({
  status: z.enum(confirmLinkStatuses),
  stage: z.enum(confirmLinkStages),
  /** Person beim Lieferanten, der der Link gehört */
  name: z.string(),
  /** Ihre Adresse, gekürzt (k•••@rheintal.example), damit sie weiß, wohin der Code geht */
  emailHint: z.string(),
  buyer: z.string(),
  supplier: z.string(),
  /** Wer beim Käufer freigegeben hat */
  sender: z.string().nullable(),
  /** Wann ihre Mail ankam, aus der die Zusagen stammen */
  mailSentAt: z.string().nullable(),
  expiresAt: z.string(),
  usedAt: z.string().nullable(),
  result: z.enum(['confirmed', 'declined']).nullable(),
  /** Nur mit Passkey-Sitzung (T2-BL1); sonst null */
  commitments: z.array(confirmLinkCommitmentSchema).nullable(),
  /** BE-01 (K3-c.3): wofür der Link gilt; bei Beiträgen die Anfragen der Person */
  purpose: z
    .enum(['commitment', 'contribution', 'value_confirmation', 'roadmap'])
    .default('commitment'),
  contributions: z.array(confirmLinkContributionSchema).nullable().default(null),
  /** PR-01 (K3-e.4): Zusagen aus dem Protokoll eines Termins („aus dem JBP am 04.12.“) */
  meetingTitle: z.string().nullable().default(null),
  meetingStartsAt: z.string().nullable().default(null),
  /** WK-01 (K4-c.4): beim Controlling die Mappe „Wirkung freigeben“, nur mit Sitzung */
  value: valueFolderSchema.nullable().default(null),
  /** WZ-01 (K8-b.3): Roadmap-Anfrage, nur der freigegebene Text, nur mit Sitzung */
  roadmap: roadmapLinkViewSchema.nullable().default(null),
});
export type ConfirmLinkView = z.infer<typeof confirmLinkViewSchema>;

export const confirmCodeSentSchema = z.object({ emailHint: z.string() });
export type ConfirmCodeSent = z.infer<typeof confirmCodeSentSchema>;

export const confirmCodeCheckSchema = z.object({ code: z.string().regex(/^\d{6}$/) });
export type ConfirmCodeCheck = z.infer<typeof confirmCodeCheckSchema>;

/** WebAuthn-Optionen und -Antworten als JSON (SimpleWebAuthn); geprüft wird auf dem Server */
const webAuthnJson = z.record(z.string(), z.unknown());

export const confirmRegistrationSchema = z.object({ registration: webAuthnJson });
export type ConfirmRegistration = z.infer<typeof confirmRegistrationSchema>;

export const confirmAuthenticationSchema = z.object({ authentication: webAuthnJson });
export type ConfirmAuthentication = z.infer<typeof confirmAuthenticationSchema>;

export const confirmCredentialResponseSchema = z.object({ response: webAuthnJson });
export type ConfirmCredentialResponse = z.infer<typeof confirmCredentialResponseSchema>;

export const confirmSessionSchema = z.object({ session: z.string().min(20) });
export type ConfirmSession = z.infer<typeof confirmSessionSchema>;

export const confirmDeclineSchema = z.object({ reason: z.string().trim().min(1).max(1000) });
export type ConfirmDecline = z.infer<typeof confirmDeclineSchema>;
