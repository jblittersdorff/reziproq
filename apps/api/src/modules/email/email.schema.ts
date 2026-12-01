import { z } from 'zod';

export const emailTemplates = [
  'invitation',
  'reminder',
  'approval',
  'escalation',
  'supplier_invitation',
  'survey',
  // QS-02: Erwähnung in einem Kommentar; Titel des Objekts und Link, nie der Kommentartext
  'mention',
  // QS-03: Gesamtexport fertig; Dateiname als Titel, Ablauf als Frist, Link zur Einstellungsseite
  'export_ready',
  // IN-06: Benachrichtigung (Titel und Link) und Zusammenfassung des Tages
  'notification',
  'digest',
  // ZQ-01 Regel 5 (K2-b.6): Erinnerung an eine Zusage des Lieferanten, als Nachricht von Reziproq
  // im Auftrag des Kunden (sender); Titel der Zusage, Frist und Link
  'commitment_followup',
  // PO-01 (K2-d.4, E-K2-15): Antwort an den Lieferanten im Namen der Person, ohne Link; Antworten
  // gehen an ihre Adresse (replyTo)
  'mail_reply',
  // BL-01 (K2-d.4, E-K2-13): Link zum Bestätigen der eigenen Zusagen, ohne Konto
  'confirm_link',
  // BL-01 (K2-d.5, E-K0-06): Einmalcode für diesen Link, ohne Link; der Code ist der Titel
  'confirm_code',
  // BE-01 (K3-c.2): Link für einen Beitrag zum Termin, ohne Konto, bis zur Frist
  'contribution_link',
  // BE-01 (K3-c.4): Erinnerung an den Beitrag zwei Tage vor der Frist, mit neuem Link, als
  // Nachricht von Reziproq im Auftrag des Kunden (sender)
  'contribution_reminder',
  // WK-01, E-K4-12 (K4-c.2): Link an das Controlling, Wirkung zu bestätigen, ohne Konto
  'value_confirmation',
] as const;
export const emailTemplateSchema = z.enum(emailTemplates);
export const emailLocaleSchema = z.enum(['de', 'en']);

const shortText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !hasControlCharacters(value), 'Darf keine Steuerzeichen enthalten.');

const hasControlCharacters = (value: string) =>
  [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || code === 127;
  });

/** Längste Nachricht: der Text einer Antwort (mail_reply); alle anderen höchstens 500 Zeichen */
const messageLimit = 500;
const replyLimit = 5000;

/** Persönliche Nachricht: Zeilenumbrüche erlaubt, andere Steuerzeichen nicht. */
const messageText = z
  .string()
  .trim()
  .min(1)
  .max(replyLimit)
  .refine(
    (value) => !hasControlCharacters(value.replaceAll('\n', ' ').replaceAll('\r', ' ')),
    'Darf keine Steuerzeichen enthalten.',
  );

export const internalLinkSchema = z
  .string()
  .min(2)
  .max(512)
  .refine((value) => {
    if (
      !value.startsWith('/') ||
      value.startsWith('//') ||
      value.includes('?') ||
      value.includes('#') ||
      value.includes('\\') ||
      /\s/u.test(value) ||
      hasControlCharacters(value)
    ) {
      return false;
    }
    try {
      const url = new URL(value, 'https://reziproq.invalid');
      return url.origin === 'https://reziproq.invalid' && url.pathname === value;
    } catch {
      return false;
    }
  }, 'Der Link muss ein relativer Pfad dieser Anwendung sein.');

const contentShape = {
  template: emailTemplateSchema,
  locale: emailLocaleSchema,
  firstName: shortText(80).optional(),
  title: shortText(140),
  deadline: shortText(100).optional(),
  // Fehlt nur bei mail_reply: die Antwort ist eine Mail an den Lieferanten, kein Hinweis auf Reziproq
  link: internalLinkSchema.optional(),
  // supplier_invitation (LIF-01): wer einlädt und eine persönliche Nachricht mit Absätzen;
  // commitment_followup (K2-b.6): der Kunde, in dessen Auftrag Reziproq erinnert; confirm_link und
  // mail_reply (K2-d.4): Person und Organisation, in deren Namen die Mail geht.
  sender: shortText(120).optional(),
  message: messageText.optional(),
  // Nur mail_reply (E-K2-15): Antworten an die Adresse der Person
  replyTo: z.string().trim().max(254).pipe(z.email()).optional(),
};

/** Regeln je Vorlage: Link außer bei mail_reply, langer Text und Reply-To nur bei mail_reply */
function templateRules(
  value: {
    template: string;
    link?: string | undefined;
    message?: string | undefined;
    replyTo?: string | undefined;
    sender?: string | undefined;
  },
  context: z.RefinementCtx,
) {
  const reply = value.template === 'mail_reply';
  // Ohne Link: die Antwort an den Lieferanten und der Einmalcode
  const linkless = reply || value.template === 'confirm_code';
  if (value.template === 'confirm_code' && value.link) {
    context.addIssue({ code: 'custom', path: ['link'], message: 'Der Code kommt ohne Link.' });
  }
  if (!linkless && !value.link) {
    context.addIssue({ code: 'custom', path: ['link'], message: 'Link fehlt.' });
  }
  if (reply && (value.link || !value.message || !value.replyTo || !value.sender)) {
    context.addIssue({
      code: 'custom',
      path: ['template'],
      message: 'Eine Antwort braucht Text, Absender und Antwortadresse, aber keinen Link.',
    });
  }
  if (!reply && value.replyTo) {
    context.addIssue({ code: 'custom', path: ['replyTo'], message: 'Nur bei mail_reply.' });
  }
  if (!reply && (value.message?.length ?? 0) > messageLimit) {
    context.addIssue({ code: 'custom', path: ['message'], message: 'Nachricht zu lang.' });
  }
}

export const emailContentSchema = z.object(contentShape).strict().superRefine(templateRules);

const recipientSchema = z.string().trim().max(254).pipe(z.email());

export const emailNotificationSchema = z
  .object({ recipient: recipientSchema, ...contentShape })
  .strict()
  .superRefine(templateRules);

export const emailDeliverySchema = z
  .object({ id: z.uuid(), recipient: recipientSchema, ...contentShape })
  .strict()
  .superRefine(templateRules);

export type EmailContent = z.infer<typeof emailContentSchema>;
export type EmailNotification = z.infer<typeof emailNotificationSchema>;
export type EmailDelivery = z.infer<typeof emailDeliverySchema>;
