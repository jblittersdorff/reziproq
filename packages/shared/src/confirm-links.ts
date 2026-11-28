import { z } from 'zod';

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
