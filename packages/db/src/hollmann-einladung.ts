import { createHash } from 'node:crypto';
import {
  type InvitationDraftContent,
  invitationClaims,
  invitationDraftContentSchema,
  invitationMessage,
  invitationRoleOf,
} from '@reziproq/shared';
import { aiDraft, aiSource, invitation } from './schema/index.js';
import type { TenantTransaction } from './tenant.js';

// AK-01 (K2-f.4, E-K2-50, Vorlagen K2-Akte-Geteilt und K2-Profil): Rheintal in Reziproq. Kim Kaiser
// ist geteilt im Team (hollmann.ts). Lea Brandt hat seit Di 17.11. eine Einladung von Jan-Luka, die am
// Di 24.11. abläuft; Reziproq hat sie am Mo 23.11. um 06:00 erinnert („Reziproq erinnert heute“). Für
// Nils Ott liegt ein Entwurf in Kurz prüfen von Jan-Luka: Er verantwortet den 8D-Bericht Charge 4711,
// an den Reziproq zweimal erinnert hat (hollmann-morgen.ts). Kurz prüfen zeigt damit 6 Entwürfe.
//
// Die beiden Links von Lea Brandt sind feste Werte der Demo, damit /einladung/<token> in der Vorschau
// zu öffnen ist; gespeichert ist wie immer nur der SHA-256.

export const demoInvitationTokens = {
  leaBrandt: 'demo-einladung-lea-brandt-rheintal',
  leaBrandtReminder: 'demo-erinnerung-lea-brandt-rheintal',
} as const;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

type Person = { id: string; name: string };
type Contact = { id: string; name: string; email: string; function: string | null };

export interface InvitationRefs {
  nid: (n: number) => string;
  hollmannOrgId: string;
  rheintal: { relationshipId: string; name: string };
  janLuka: Person;
  leaBrandt: Contact;
  nilsOtt: Contact;
  /** 8D-Bericht Charge 4711 (hollmann-zusagen.ts, nid 840), zweimal erinnert */
  commitment: { id: string; title: string; dueDate: string; reminders: number };
}

export async function seedInvitations(tx: TenantTransaction, refs: InvitationRefs) {
  const { nid } = refs;
  await tx.insert(invitation).values({
    id: nid(2300),
    relationshipId: refs.rheintal.relationshipId,
    orgId: refs.hollmannOrgId,
    email: refs.leaBrandt.email,
    role: 'member',
    message: null,
    tokenHash: sha256(demoInvitationTokens.leaBrandt),
    invitedBy: refs.janLuka.id,
    // Di 17.11. 09:12 in Berlin, gültig sieben Tage
    createdAt: new Date('2026-11-17T08:12:00.000Z'),
    expiresAt: new Date('2026-11-24T08:12:00.000Z'),
    teamRoleSuggested: invitationRoleOf(refs.leaBrandt.function),
    // Erinnerung im Lauf um 06:00 am Tag vor dem Ablauf (E-K2-50)
    reminderTokenHash: sha256(demoInvitationTokens.leaBrandtReminder),
    remindedAt: new Date('2026-11-23T05:00:00.000Z'),
  });

  const content: InvitationDraftContent = invitationDraftContentSchema.parse({
    contactId: refs.nilsOtt.id,
    name: refs.nilsOtt.name,
    email: refs.nilsOtt.email,
    function: refs.nilsOtt.function,
    teamRole: invitationRoleOf(refs.nilsOtt.function),
    commitments: [refs.commitment],
    message: invitationMessage([refs.commitment], 'de'),
    locale: 'de',
  });
  const claims = invitationClaims(content, {
    relationshipId: refs.rheintal.relationshipId,
    supplier: refs.rheintal.name,
  });
  await tx.insert(aiDraft).values({
    id: nid(2301),
    orgId: refs.hollmannOrgId,
    relationshipId: refs.rheintal.relationshipId,
    kind: 'invitation',
    objectType: 'supplier_contact',
    objectId: refs.nilsOtt.id,
    subject: `${content.name} in Reziproq einladen`,
    content: JSON.stringify(content),
    claims: claims.map(({ key, text }) => ({ key, text })),
    model: 'invitation',
    createdBy: refs.janLuka.id,
    // Lauf „Einladen“ um 06:00 am Mo 23.11.
    createdAt: new Date('2026-11-23T05:00:00.000Z'),
    reviewOrder: 6,
    reviewSeconds: 20,
  });
  // Jede Aussage mit Quelle (KI-03)
  await tx.insert(aiSource).values(
    claims.map((claim, index) => ({
      id: nid(2302 + index),
      orgId: refs.hollmannOrgId,
      draftId: nid(2301),
      claimKey: claim.key,
      objectType: claim.source.type,
      objectId: claim.source.id,
      excerpt: null,
      targetType: claim.source.type,
      targetId: claim.source.id,
      kind: 'own_data' as const,
      title: claim.source.title,
    })),
  );
}
