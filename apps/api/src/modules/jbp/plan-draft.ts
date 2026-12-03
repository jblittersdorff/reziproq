import {
  and,
  auditedChange,
  currentTime,
  desc,
  eq,
  schema,
  sql,
  type TenantTransaction,
} from '@reziproq/db';
import type { OpportunityTemplateKey } from '@reziproq/shared';
import { jbpAudit } from '../audit/audited-objects.js';
import { templateBenefits } from '../opportunities/templates.js';

// GP-01 (K4-e.5, E-K4-29, T4-GP2): Nach dem geteilten Protokoll eines JBP entwirft Reziproq die
// nächste Version des Gemeinsamen Plans (plan.draft_version), nach Regeln und ohne Modell:
// - Gilt der Plan, beginnt eine neue Version (Jahr + 1); liegt er gerade zur Freigabe, bleibt er.
// - Jede Entscheidung des Protokolls (geteilt, von einer Person festgehalten oder als Ergänzung
//   übernommen) wird eine Änderung „Neu“ mit der Entscheidung als Quelle.
// - Gehört sie zu einem Punkt der Agenda mit Ziel oder Thema, entsteht daraus eine Initiative des
//   neuen Jahres (Titel des Ziels oder Themas, Ziel „erreicht, wenn …“, Nutzen beider Seiten aus der
//   Vorlage des Hebels, Verantwortliche aus der Entscheidung und den Leitenden des Punktes).
// Jede Änderung nennt ihre Quelle; Werte stehen nie im Plan.

const reziproq = (organizationId: string) => ({
  userId: 'system:gemeinsamer-plan',
  name: 'Reziproq',
  organizationId,
});

type Decision = {
  id: string;
  text: string;
  people: { name?: string; side?: string }[] | null;
  leads: { name: string; side: 'buyer' | 'supplier' }[] | null;
  topic_title: string | null;
  goal_title: string | null;
  achieved_when: string | null;
  template_key: string | null;
};

const dayOf = (value: Date | string) =>
  new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(value instanceof Date ? value : new Date(value));

export async function draftPlanFromProtocol(
  tx: TenantTransaction,
  input: { orgId: string; relationshipId: string; meetingId: string },
): Promise<{ version: number; changes: number } | null> {
  const { orgId, relationshipId, meetingId } = input;
  const [meeting] = await tx
    .select({ type: schema.meeting.type, startsAt: schema.meeting.startsAt })
    .from(schema.meeting)
    .where(eq(schema.meeting.id, meetingId));
  if (meeting?.type !== 'jbp') return null;
  const [plan] = await tx
    .select()
    .from(schema.jbp)
    .where(eq(schema.jbp.relationshipId, relationshipId))
    .orderBy(desc(schema.jbp.version))
    .limit(1);
  if (!plan || plan.status === 'in_review') return null;
  const decisions = (
    await tx.execute<Decision>(sql`
      select c.id, c.text, c.people, a.leads, t.title as topic_title,
        g.title as goal_title, g.achieved_when, o.template_key
      from capture_item c
      left join meeting_agenda_item a on a.id = c.agenda_item_id
      left join jbp_topic t on t.id = a.topic_ref
      left join lateral (select mg.title, mg.achieved_when, mg.value_ref
          from meeting_agenda_goal ag join meeting_goal mg on mg.id = ag.goal_id
          where ag.agenda_item_id = a.id order by mg.position limit 1) g on true
      left join value_opportunity o on o.id = g.value_ref
      where c.meeting_id = ${meetingId} and c.kind = 'entscheidung' and not c.internal
        and (c.origin = 'human' or c.accepted is true)
      order by c.created_at, c.id`)
  ).rows;
  if (decisions.length === 0) return null;
  const meetingYear = Number(
    new Intl.DateTimeFormat('en-CA', { year: 'numeric', timeZone: 'Europe/Berlin' }).format(
      meeting.startsAt,
    ),
  );
  const draft = plan.status === 'approved';
  const year = draft
    ? Math.max((plan.year ?? meetingYear) + 1, meetingYear)
    : (plan.year ?? meetingYear);
  const actor = reziproq(orgId);
  if (draft) await tx.execute(sql`select app_jbp_transition(${plan.id}, 'new_version')`);
  const existing = new Set(
    (
      await tx
        .select({ title: schema.initiative.title })
        .from(schema.initiative)
        .where(
          and(eq(schema.initiative.jbpId, plan.id), eq(schema.initiative.visibility, 'shared')),
        )
    ).map((row) => row.title),
  );
  const label = `Entscheidung im JBP ${dayOf(meeting.startsAt)}`;
  const changes: schema.PlanChange[] = [];
  for (const decision of decisions) {
    const title = decision.goal_title ?? decision.topic_title;
    const person = (side: 'buyer' | 'supplier') =>
      (decision.people ?? []).find((entry) => entry.side === side)?.name ??
      (decision.leads ?? []).find((entry) => entry.side === side)?.name ??
      null;
    if (title && !existing.has(title)) {
      const benefits = decision.template_key
        ? templateBenefits[decision.template_key as OpportunityTemplateKey]
        : null;
      await auditedChange(tx, actor, jbpAudit, async () => {
        await tx.insert(schema.initiative).values({
          relationshipId,
          ownerOrgId: orgId,
          visibility: 'shared',
          jbpId: plan.id,
          title,
          goal: decision.achieved_when ?? decision.text,
          benefitBuyer: benefits?.buyer ?? decision.text,
          benefitSupplier: benefits?.supplier ?? decision.text,
          ownerBuyerName: person('buyer') ?? '–',
          ownerSupplierName: person('supplier') ?? '–',
          startsOn: `${year}-01-01`,
          endsOn: `${year}-12-31`,
          status: 'planned',
          source: 'jbp',
          createdBy: actor.userId,
          createdByName: actor.name,
        });
        return {
          objectId: plan.id,
          relationshipId,
          action: 'updated' as const,
          before: {},
          after: { initiative: title },
          result: undefined,
        };
      });
      existing.add(title);
      changes.push({
        kind: 'neu',
        title: `Initiative „${title}“`,
        detail: decision.text,
        source: { objectType: 'capture_item', objectId: decision.id, label },
      });
    } else {
      changes.push({
        kind: 'neu',
        title: decision.text,
        detail: null,
        source: { objectType: 'capture_item', objectId: decision.id, label },
      });
    }
  }
  await auditedChange(tx, actor, jbpAudit, async () => {
    await tx
      .update(schema.jbp)
      .set({
        year,
        meetingId,
        changes: [...(draft ? [] : plan.changes), ...changes],
        draftedBy: 'reziproq',
        draftedAt: currentTime(),
      })
      .where(eq(schema.jbp.id, plan.id));
    return {
      objectId: plan.id,
      relationshipId,
      action: 'updated' as const,
      before: { version: plan.version, status: plan.status },
      after: { version: draft ? plan.version + 1 : plan.version, status: 'draft', year },
      result: undefined,
    };
  });
  return { version: draft ? plan.version + 1 : plan.version, changes: changes.length };
}
