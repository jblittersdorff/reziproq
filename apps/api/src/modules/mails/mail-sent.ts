import { randomUUID } from 'node:crypto';
import { and, eq, schema, type TenantTransaction } from '@reziproq/db';
import type { AuthContext } from '../auth/auth.guard.js';
import { can } from '../auth/can.js';

// K2-d.4 und K2-d.6: Rechte und Ablage für Mails, die Reziproq im Namen der Person an den
// Lieferanten sendet (E-K2-15).

/**
 * Wer im Namen der eigenen Seite Zusagen freigibt oder dem Lieferanten schreibt: Recht
 * „massnahmen.bearbeiten“ mit Teamrolle, Admin oder im Team, Beziehung nicht beendet (wie ZQ-01).
 */
export async function canActForSide(
  tx: TenantTransaction,
  auth: AuthContext,
  relationshipId: string,
): Promise<boolean> {
  const [relationship] = await tx
    .select({ status: schema.relationship.status })
    .from(schema.relationship)
    .where(eq(schema.relationship.id, relationshipId));
  const [member] = await tx
    .select({ teamRole: schema.relationshipMember.teamRole })
    .from(schema.relationshipMember)
    .where(
      and(
        eq(schema.relationshipMember.relationshipId, relationshipId),
        eq(schema.relationshipMember.userId, auth.userId),
      ),
    );
  return (
    relationship !== undefined &&
    relationship.status !== 'ended' &&
    can(auth, 'massnahmen.bearbeiten', { teamRole: member?.teamRole ?? null }) &&
    (auth.orgRole === 'admin' || member !== undefined)
  );
}

/**
 * Die gesendete Mail steht im Verlauf der Akte wie eine abgelegte (Quelle sent), nur beim Käufer und
 * für das Team. Liefert ihre ID für den Sprung in den Verlauf.
 */
export async function fileSentMail(
  tx: TenantTransaction,
  input: {
    orgId: string;
    relationshipId: string;
    userId: string;
    fromName: string;
    fromEmail: string;
    to: string;
    subject: string;
    text: string;
    sentAt: Date;
  },
): Promise<string> {
  const [row] = await tx
    .insert(schema.filedMail)
    .values({
      orgId: input.orgId,
      relationshipId: input.relationshipId,
      filedBy: input.userId,
      visibility: 'team',
      messageId: `<${randomUUID()}@reziproq.de>`,
      fromEmail: input.fromEmail,
      fromName: input.fromName,
      toEmails: [input.to],
      sentAt: input.sentAt,
      subject: input.subject || '–',
      bodyText: input.text,
      source: 'sent',
      assignedBy: 'human',
    })
    .returning({ id: schema.filedMail.id });
  if (!row) throw new Error('Gesendete Mail nicht abgelegt');
  return row.id;
}
