import type { InvitationDraftContent, SupplierTeamRole } from './invitations.js';

// AK-01 (K2-f.4, E-K2-47): Texte des Entwurfs „Einladung“, für API und Seed. Der Code rechnet alles
// aus den Daten (G-6); ein Modell formuliert nichts.

type Locale = 'de' | 'en';

/** Vorgeschlagene Rolle aus der Funktion des Ansprechpartners; sonst Mitglied */
export function invitationRoleOf(fn: string | null): SupplierTeamRole {
  const text = (fn ?? '').toLocaleLowerCase('de');
  if (text.includes('key account')) return 'sro';
  if (/geschäftsf|geschäftsleitung|managing director|\bceo\b/.test(text)) return 'sponsor';
  return 'member';
}

const roleNames: Record<Locale, Record<SupplierTeamRole, string>> = {
  de: { sro: 'Key Account', sponsor: 'Sponsor', member: 'Mitglied' },
  en: { sro: 'Key account', sponsor: 'Sponsor', member: 'Member' },
};

export const invitationRoleName = (role: SupplierTeamRole, locale: Locale = 'de') =>
  roleNames[locale][role];

/** Tag und Monat, z. B. „05.11.“ */
const dayMonth = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.`;

const times = (count: number) =>
  count === 1 ? 'einmal' : count === 2 ? 'zweimal' : count === 3 ? 'dreimal' : `${count}-mal`;

/** Persönliche Nachricht in der Mail: warum ein Zugang hilft */
export function invitationMessage(
  commitments: InvitationDraftContent['commitments'],
  locale: Locale,
): string {
  const [first] = commitments;
  const more = commitments.length - 1;
  if (locale === 'en') {
    const what = first
      ? `You are responsible for “${first.title}”${more > 0 ? ` and ${more} more commitment${more === 1 ? '' : 's'}` : ''}. `
      : '';
    return `${what}In our shared file you see your commitments and confirm them there directly, without email.`;
  }
  const what = first
    ? `Du verantwortest „${first.title}“${more > 0 ? ` und ${more} weitere ${more === 1 ? 'Zusage' : 'Zusagen'}` : ''}. `
    : '';
  return `${what}In unserer gemeinsamen Akte siehst du deine Zusagen und bestätigst sie dort direkt, ohne Mail.`;
}

export interface InvitationClaim {
  key: string;
  text: string;
  source: { type: string; id: string; title: string };
}

/** Aussagen mit Quelle (KI-03): Anlass, Rolle, was die Person danach sieht */
export function invitationClaims(
  content: InvitationDraftContent,
  input: { relationshipId: string; supplier: string },
): InvitationClaim[] {
  const claims: InvitationClaim[] = content.commitments.slice(0, 3).map((entry, index) => ({
    key: `zusage-${index + 1}`,
    text: `${content.name} verantwortet „${entry.title}“, fällig ${dayMonth(entry.dueDate)}, ${times(entry.reminders)} erinnert`,
    source: { type: 'commitment', id: entry.id, title: `Zusage „${entry.title}“` },
  }));
  claims.push({
    key: 'rolle',
    text: `Rolle bei ${input.supplier}: ${invitationRoleName(content.teamRole)}${content.function ? ` (${content.function})` : ''}, beim Annehmen änderbar`,
    source: { type: 'supplier_contact', id: content.contactId, title: `Kontakt ${content.name}` },
  });
  claims.push({
    key: 'sicht',
    text: `${content.name} sieht danach Gemeinsam, nie Nur für dich`,
    source: { type: 'relationship', id: input.relationshipId, title: `Akte ${input.supplier}` },
  });
  return claims;
}
