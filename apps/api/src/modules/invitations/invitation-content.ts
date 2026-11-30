import { currentTime } from '@reziproq/db';
import {
  type InvitationDraftContent,
  type InvitationPreview,
  invitationValidDays,
  type UserLocale,
} from '@reziproq/shared';
import { env } from '../../config/env.js';
import { buildEmailLink, renderEmail } from '../email/templates.js';
import { berlinDate } from '../today/berlin.js';

// AK-01 (K2-f.4, E-K2-47 bis E-K2-50): Inhalt, Aussagen und Vorschau einer Einladung als Entwurf.
// Der Code rechnet alles aus den Daten (G-6); ein Modell formuliert nichts.

export const invitationWorkerKey = 'invitation';
/** Werkzeug zum Senden; bindet gegenüber dem Lieferanten, nur mit Token (G-5) */
export const invitationSendTool = 'invitation.send';

/** Tage zu einem Datum JJJJ-MM-TT */
export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Bis wann der Link gilt, wenn die Einladung jetzt hinausgeht (Fachzeit) */
export const validUntilToday = () => berlinDate(addDaysTo(currentTime(), invitationValidDays));

export function addDaysTo(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

/** Mail, wie sie hinausgeht (Vorlage supplier_invitation), mit Platzhalter statt Link */
export function mailPreview(
  content: InvitationDraftContent,
  input: { buyer: string; sender: string; validUntil: string },
  locale: UserLocale,
): { subject: string; text: string } {
  const deadline = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'de-DE', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${input.validUntil}T00:00:00Z`));
  const path = '/einladung/persoenlicher-link';
  const placeholder = locale === 'en' ? '‹personal link›' : '‹persönlicher Link›';
  const rendered = renderEmail(
    {
      template: 'supplier_invitation',
      locale,
      firstName: firstNameOf(content.name),
      title: input.buyer,
      sender: input.sender,
      deadline,
      ...(content.message ? { message: content.message } : {}),
      link: path,
    },
    env.WEB_APP_URL,
  );
  return {
    subject: rendered.subject,
    text: rendered.text.replace(buildEmailLink(env.WEB_APP_URL, path), placeholder),
  };
}

export const firstNameOf = (name: string) => name.trim().split(/\s+/u)[0] ?? name;

/** Vorschau für Kurz prüfen und das Profil-Blatt */
export function previewOf(
  content: InvitationDraftContent,
  input: { buyer: string; sender: string },
  locale: UserLocale,
): InvitationPreview {
  const validUntil = validUntilToday();
  return {
    name: content.name,
    email: content.email,
    function: content.function,
    teamRole: content.teamRole,
    validUntil,
    mail: mailPreview(content, { ...input, validUntil }, locale),
  };
}

/** Text der Erinnerung am Vortag (E-K2-50), vor der persönlichen Nachricht */
export function reminderMessage(original: string | null, locale: UserLocale): string {
  const lead =
    locale === 'en'
      ? 'A reminder: the invitation expires tomorrow.'
      : 'Zur Erinnerung: Die Einladung läuft morgen ab.';
  return (original ? `${lead} ${original}` : lead).slice(0, 500);
}
