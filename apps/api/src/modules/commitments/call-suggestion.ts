import { Inject, Injectable } from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import type { DueItem } from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { berlinDate } from '../today/berlin.js';
import { recordDone } from '../today/erledigt.js';

// E-K2-16 (K2-d.7): „Ruf <Person> an“. Eine Zusage des Lieferanten ist seit mehr als 7 Tagen
// überfällig, und mindestens zwei Erinnerungen von Reziproq (ZQ-01 Regel 5) blieben ohne neuen
// Termin: Dann ist ein Gespräch der nächste Schritt, keine dritte Mail. Das Fokus-Thema gehört der
// Person, in deren Namen erinnert wurde. Bekommt die Zusage einen neuen Termin (Ersatz, etwa aus einer
// Mail), verschwindet es und steht mit dem Grund in Erledigt (T2-09).

/** Mehr als so viele Tage überfällig */
export const callAfterDays = 7;
/** So viele Erinnerungen zur selben Frist */
export const callAfterReminders = 2;

interface Candidate {
  id: string;
  title: string;
  owner_name: string;
  due_on: string;
  relationship_id: string;
  counterpart: string;
  reminders: number;
}

/** Zusagen, zu denen Reziproq dieser Person ein Gespräch vorschlägt */
async function candidates(
  tx: TenantTransaction,
  orgId: string,
  userId: string | null,
  today: string,
  commitmentId?: string,
): Promise<(Candidate & { acting_user_id: string })[]> {
  const rows = await tx.execute<Candidate & { acting_user_id: string } & Record<string, unknown>>(sql`
    select c.id, c.title, c.owner_name, c.due_on::text as due_on, c.relationship_id,
      coalesce(rs.display_name, o.name) as counterpart, r.acting_user_id,
      count(r.id)::int as reminders
    from commitment c
    join relationship rel on rel.id = c.relationship_id and rel.buyer_org_id = ${orgId}
    join organization o on o.id = rel.supplier_org_id
    left join relationship_side rs on rs.relationship_id = rel.id and rs.org_id = ${orgId}
    join agent_run r on r.org_id = ${orgId} and r.status = 'done'
      and r.undo_payload->>'kind' = 'commitment_remind'
      and r.undo_payload->>'commitmentId' = c.id::text
      and r.undo_payload->>'dueOn' = c.due_on::text
    where c.side = 'supplier' and c.status = 'open' and c.visibility = 'shared'
      and c.due_on < ${today}::date - ${callAfterDays}::int
      ${userId ? sql`and r.acting_user_id = ${userId}` : sql``}
      ${commitmentId ? sql`and c.id = ${commitmentId}` : sql``}
    group by c.id, c.title, c.owner_name, c.due_on, c.relationship_id, rs.display_name, o.name,
      r.acting_user_id
    having count(r.id) >= ${callAfterReminders}::int
    order by c.due_on, c.title`);
  return rows.rows;
}

/**
 * T2-09: Die Zusage bekommt einen neuen Termin (sie wird ersetzt). Stand ein Gespräch an, steht der
 * erledigte Vorschlag mit dem neuen Termin in Erledigt der Person, die ihn hatte. Aufrufen, bevor die
 * alte Zusage ihren Status verliert.
 */
export async function resolveCallSuggestion(
  tx: TenantTransaction,
  input: { orgId: string; commitmentId: string; newDueOn: string; workerKey: string },
): Promise<number> {
  const today = berlinDate(currentTime());
  const open = await candidates(tx, input.orgId, null, today, input.commitmentId);
  for (const entry of open) {
    await recordDone(tx, {
      orgId: input.orgId,
      userId: entry.acting_user_id,
      workerKey: input.workerKey,
      relationshipId: entry.relationship_id,
      contextType: 'commitment',
      contextId: entry.id,
      undo: {
        kind: 'call_resolved',
        commitmentId: entry.id,
        title: entry.title,
        person: entry.owner_name,
        relationshipId: entry.relationship_id,
        newDueOn: input.newDueOn,
      },
    });
  }
  return open.length;
}

@Injectable()
export class CallSuggestionService {
  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  /** Fokus-Themen „Ruf <Person> an“ der Person (HE-01, Art gespraech) */
  async dueItems(auth: AuthContext): Promise<DueItem[]> {
    const organization = auth.organization;
    if (!organization?.buyer) return [];
    const today = berlinDate(currentTime());
    const rows = await this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      (tx) => candidates(tx, organization.id, auth.userId, today),
      { readOnly: true },
    );
    return rows.map((row) => ({
      id: row.id,
      kind: 'call' as const,
      supplier: row.counterpart,
      detail: row.title,
      person: row.owner_name,
      reminders: row.reminders,
      dueDate: row.due_on,
      // Bis das Blatt „Gesprächspunkte“ über der Akte kommt (K2-d.7b): die Zusagen der Akte
      href: `/beziehungen/${row.relationship_id}#zusagen`,
      relationshipId: row.relationship_id,
    }));
  }
}
