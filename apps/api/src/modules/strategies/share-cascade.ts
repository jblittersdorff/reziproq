import { ConflictException, NotFoundException } from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type CascadeKind,
  cascadeKinds,
  type DueItem,
  deriveMandateProposal,
  type MandatePointKey,
  mandateGoalSchema,
  mandateLimitSchema,
  type ReviewCascade,
  type ScenarioPath,
} from '@reziproq/shared';
import { z } from 'zod';
import { berlinDate } from '../today/berlin.js';
import { createDraftFrom } from './strategies.service.js';

// SZ-01 Weitergabe (K8-c.3, E-K8-16, KN-65; Vorlage K8-Weitergabe): Nach `share.decide` liegt je
// Folge ein Entwurf von Reziproq in Kurz prüfen bei der zuständigen Person, mit der Entscheidung als
// Herkunft. Erst „Übernehmen“ legt an, was er vorschlägt: den Mandatsvorschlag (MV-01; bindend erst
// mit der Bestätigung in der Mappe des Mandats), eine Aufgabe in der Akte (Lieferantenplan,
// JBP-Thema, Anfrage) oder den Entwurf der nächsten Strategie-Version. Nichts gilt automatisch (T8-05).

export const cascadeDraftKind = 'cascade_draft';

const contentSchema = z.object({
  kind: z.enum(cascadeKinds),
  runId: z.uuid(),
  decisionId: z.uuid(),
  option: z.string(),
  groupId: z.uuid(),
  group: z.string(),
  year: z.number().int(),
  supplier: z.string().nullable(),
  relationshipId: z.uuid().nullable(),
  versionId: z.uuid().nullable(),
  /** Was der Entwurf vorschlägt; Anpassen ändert diesen Text */
  text: z.string(),
  /** „Entscheidung B vom 06.12. (Anteile Leiterplatten 2028)“ */
  origin: z.string(),
  /** „Entscheidung B vom 06.12.: Rheintal überbrückt“ */
  reason: z.string(),
  decidedBy: z.string(),
  lead: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** Nach dem Übernehmen: wo es weitergeht */
  result: z.object({ href: z.string() }).optional(),
});
type CascadeContent = z.infer<typeof contentSchema>;

export function cascadeContentOf(content: string | null | undefined): CascadeContent | null {
  try {
    const parsed = contentSchema.safeParse(JSON.parse(content ?? ''));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const labels: Record<CascadeKind, string> = {
  mandat: 'Mandat',
  plan: 'Lieferantenplan',
  jbp: 'JBP-Thema',
  anfrage: 'Anfrage',
  strategie: 'Strategie',
};
const pointLabels: Record<MandatePointKey, string> = {
  ziel: 'Ziel',
  menge: 'Menge',
  rohstoffe: 'Rohstoffe',
  preis: 'Preis',
  prognose: 'Prognose',
  laufzeit: 'Laufzeit',
  selbst: 'Selbst erledigen',
};

/** Das geltende Mandat der Beziehung (MD-01) */
async function currentMandate(tx: TenantTransaction, relationshipId: string) {
  const [row] = (
    await tx.execute<{ id: string; version: number; goals: unknown; limits: unknown }>(sql`
      select id, version, goals, limits from mandate
      where relationship_id = ${relationshipId} and status = 'confirmed'
      order by version desc limit 1`)
  ).rows;
  if (!row) return null;
  const goals = z.array(mandateGoalSchema).safeParse(row.goals);
  const limits = z.array(mandateLimitSchema).safeParse(row.limits);
  return {
    id: row.id,
    version: row.version,
    mandate: goals.success && limits.success ? { goals: goals.data, limits: limits.data } : null,
  };
}

/** Punkte des Mandatsvorschlags: die Menge nach der Entscheidung, alles andere bleibt */
function mandatePoints(
  mandate: Awaited<ReturnType<typeof currentMandate>>,
  content: Pick<CascadeContent, 'text' | 'reason' | 'lead'>,
) {
  const lead = content.lead?.name;
  return deriveMandateProposal(
    mandate?.mandate ?? null,
    [
      {
        key: 'menge',
        proposal: content.text,
        reason: content.reason,
        apply: {
          limits: [
            {
              key: 'volume_guarantee',
              label: lead ? `Nie ohne ${lead}` : 'Nie ohne Lead',
              kind: 'never_without',
              min: null,
              max: null,
              unit: null,
              source: 'strategy',
              text: content.text.slice(0, 300),
            },
          ],
        },
      },
    ],
    [],
  );
}

type Person = { id: string; name: string };

/**
 * `cascade.draft`: je Folge des gewählten Wegs ein Entwurf bei der zuständigen Person (Kurz prüfen),
 * mit Aussagen und Quellen; die Entscheidung ist die Herkunft
 */
export async function draftCascade(
  tx: TenantTransaction,
  input: {
    orgId: string;
    run: {
      id: string;
      material_group_id: string;
      group_name: string;
      version_id: string | null;
    };
    year: number;
    decisionId: string;
    option: string;
    path: ScenarioPath;
    decidedBy: string;
    lead: Person | null;
    suppliers: { key: string; name: string; relationshipId: string | null }[];
    personFor: (kind: CascadeKind, relationshipId: string | null) => Promise<Person | null>;
  },
): Promise<{ kind: CascadeKind; supplier: string | null; draftId: string }[]> {
  const now = currentTime();
  const day = `${now.toISOString().slice(8, 10)}.${now.toISOString().slice(5, 7)}.`;
  const origin = `Entscheidung ${input.option} vom ${day} (Anteile ${input.run.group_name} ${input.year})`;
  const reason = `Entscheidung ${input.option} vom ${day}: ${input.path.title}`;
  const [valid] = (
    await tx.execute<{ id: string; version: number }>(sql`
      select id, version from strategy_version
      where material_group_id = ${input.run.material_group_id} and status = 'freigegeben'
      limit 1`)
  ).rows;
  const drafts: { kind: CascadeKind; supplier: string | null; draftId: string }[] = [];
  for (const [index, hint] of input.path.cascade.entries()) {
    const supplier = hint.supplier
      ? (input.suppliers.find((entry) => entry.key === hint.supplier) ?? null)
      : null;
    const relationshipId = supplier?.relationshipId ?? null;
    // Ohne Beziehung gibt es nur die Strategie; ohne Person keinen Entwurf
    if (hint.kind !== 'strategie' && !relationshipId) continue;
    const person = await input.personFor(hint.kind, relationshipId);
    if (!person) continue;
    const mandate =
      hint.kind === 'mandat' && relationshipId ? await currentMandate(tx, relationshipId) : null;
    const text =
      hint.kind === 'mandat'
        ? `${hint.text}, danach wie bisher; nur gegen reservierte Kapazität`
        : hint.text;
    const content: CascadeContent = {
      kind: hint.kind,
      runId: input.run.id,
      decisionId: input.decisionId,
      option: input.option,
      groupId: input.run.material_group_id,
      group: input.run.group_name,
      year: input.year,
      supplier: supplier?.name ?? null,
      relationshipId,
      versionId: input.run.version_id,
      text,
      origin,
      reason,
      decidedBy: input.decidedBy,
      lead: input.lead,
    };
    const title =
      hint.kind === 'strategie'
        ? `Strategie ${input.run.group_name} Version ${(valid?.version ?? 0) + 1}: ${hint.text}`
        : `${labels[hint.kind]} ${supplier?.name ?? ''}: ${hint.text}`;
    const claims: { key: string; text: string }[] =
      hint.kind === 'mandat'
        ? (() => {
            const points = mandatePoints(mandate, content);
            const menge = points.find((point) => point.key === 'menge');
            const keeps = points
              .filter((point) => point.status === 'bleibt' && point.today)
              .map((point) => pointLabels[point.key]);
            return [
              { key: 'heute', text: `Menge heute: ${menge?.today ?? 'nicht geregelt'}` },
              { key: 'neu', text: `Menge neu: ${text}` },
              { key: 'grund', text: `Grund: ${reason}` },
              ...(keeps.length > 0 ? [{ key: 'bleibt', text: `Bleibt: ${keeps.join(', ')}` }] : []),
            ];
          })()
        : hint.kind === 'strategie'
          ? [
              {
                key: 'neu',
                text: `Entwurf der Version ${(valid?.version ?? 0) + 1}: ${hint.text}`,
              },
              { key: 'grund', text: `Grund: ${reason}` },
              {
                key: 'gilt',
                text: `Version ${valid?.version ?? ''} gilt weiter, bis die neue freigegeben ist`,
              },
            ]
          : [
              { key: 'neu', text: `${labels[hint.kind]} ${supplier?.name ?? ''}: ${hint.text}` },
              { key: 'grund', text: `Grund: ${reason}` },
            ];
    const [draft] = (
      await tx.execute<{ id: string }>(sql`
        insert into ai_draft (org_id, relationship_id, kind, object_type, object_id, subject,
          content, claims, model, status, created_by, created_at, review_seconds, review_order,
          author_kind)
        values (${input.orgId}, ${relationshipId}, ${cascadeDraftKind}, 'scenario_run',
          ${input.run.id}, ${title.slice(0, 200)}, ${JSON.stringify(content)},
          ${JSON.stringify(claims)}::jsonb, 'share_cascade', 'draft', ${person.id}, ${now},
          ${hint.kind === 'mandat' ? 90 : 40}, ${index}, 'reziproq')
        returning id`)
    ).rows;
    if (!draft) continue;
    // Quellen: die Mappe der Entscheidung, dazu das Mandat oder die geltende Strategie
    const sources = [
      {
        key: 'grund',
        objectType: 'scenario_run',
        objectId: input.run.id,
        title: `Mappe Anteile ${day}`,
      },
      ...(hint.kind === 'mandat' && mandate
        ? [
            {
              key: 'heute',
              objectType: 'mandate',
              objectId: mandate.id,
              title: `Mandat Version ${mandate.version}`,
            },
          ]
        : []),
      ...(valid
        ? [
            {
              key: 'neu',
              objectType: 'strategy_version',
              objectId: valid.id,
              title: `Strategie V${valid.version}`,
            },
          ]
        : []),
    ];
    for (const source of sources) {
      await tx.execute(sql`
        insert into ai_source (org_id, draft_id, claim_key, object_type, object_id, target_type,
          target_id, kind, title)
        values (${input.orgId}, ${draft.id}, ${source.key}, ${source.objectType},
          ${source.objectId}, ${source.objectType}, ${source.objectId}, 'own_data',
          ${source.title})`);
    }
    drafts.push({ kind: hint.kind, supplier: hint.supplier, draftId: draft.id });
  }
  return drafts;
}

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });

/**
 * „Übernehmen“ in Kurz prüfen: legt an, was der Entwurf vorschlägt, und gibt den Ort zurück, an dem
 * es weitergeht. Nur eigene, offene Entwürfe.
 */
export async function acceptCascadeDraft(
  tx: TenantTransaction,
  input: { orgId: string; userId: string; draftId: string; text?: string | undefined },
): Promise<string> {
  const [draft] = (
    await tx.execute<{ id: string; content: string; status: string }>(sql`
      select id, content, status from ai_draft
      where id = ${input.draftId} and kind = ${cascadeDraftKind} and created_by = ${input.userId}`)
  ).rows;
  const parsed = cascadeContentOf(draft?.content);
  if (!draft || !parsed) throw notFound();
  if (draft.status !== 'draft') {
    throw new ConflictException({ statusCode: 409, code: 'nicht_offen' });
  }
  const content = { ...parsed, text: input.text?.trim() || parsed.text };
  const [user] = (
    await tx.execute<{ name: string }>(sql`select name from app_user where id = ${input.userId}`)
  ).rows;
  const now = currentTime();
  let href: string;
  if (content.kind === 'mandat') {
    if (!content.relationshipId || !content.versionId) throw notFound();
    const mandate = await currentMandate(tx, content.relationshipId);
    const [proposal] = (
      await tx.execute<{ id: string }>(sql`
        insert into mandate_proposal (relationship_id, mandate_id, strategy_version_id, points,
          owner_user_id, from_share_decision, created_at)
        values (${content.relationshipId}, ${mandate?.id ?? null}, ${content.versionId},
          ${JSON.stringify(mandatePoints(mandate, content))}::jsonb, ${input.userId},
          ${content.decisionId}, ${now})
        on conflict on constraint mandate_proposal_once do nothing
        returning id`)
    ).rows;
    if (!proposal) throw new ConflictException({ statusCode: 409, code: 'schon_angelegt' });
    href = `/mappe/mandat/${proposal.id}`;
  } else if (content.kind === 'strategie') {
    const [valid] = (
      await tx.execute<{ id: string; org_id: string; year: number; version: number }>(sql`
        select id, org_id, year, version from strategy_version
        where material_group_id = ${content.groupId} and status = 'freigegeben' limit 1`)
    ).rows;
    if (!valid) throw notFound();
    await createDraftFrom(
      tx,
      content.groupId,
      valid,
      input.userId,
      `${content.origin}: ${content.text}`,
    );
    href = `/warengruppen/${content.groupId}/strategie`;
  } else {
    if (!content.relationshipId) throw notFound();
    const due = new Date(now.getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
    const [task] = (
      await tx.execute<{ id: string }>(sql`
        insert into task (relationship_id, org_id, space, title, description, owner_user_id,
          owner_name, due_date, status, source_type, created_by, created_by_name, origin,
          origin_user_id)
        values (${content.relationshipId}, ${input.orgId}, 'buyer_private',
          ${`${labels[content.kind]} ${content.supplier ?? ''}: ${content.text}`.slice(0, 200)},
          ${`Aus der ${content.origin}, entworfen von Reziproq.`}, ${input.userId},
          ${user?.name ?? ''}, ${due}, 'open', 'manual', ${input.userId}, ${user?.name ?? ''},
          'reziproq', ${input.userId})
        returning id`)
    ).rows;
    if (!task) throw notFound();
    href = `/lieferanten/${content.relationshipId}/umsetzung/massnahmen`;
  }
  await tx.execute(sql`
    update ai_draft set status = 'accepted', decided_by = ${input.userId}, decided_at = ${now},
      edited = ${content.text !== parsed.text},
      content = ${JSON.stringify({ ...content, result: { href } })}
    where id = ${draft.id}`);
  return href;
}

const states = { draft: 'offen', accepted: 'uebernommen', discarded: 'verworfen' } as const;

/** Alle Entwürfe einer Entscheidung mit Person und Stand (Mappe und Kurz prüfen) */
export async function cascadeDraftsOf(tx: TenantTransaction, runId: string) {
  const rows = (
    await tx.execute<{
      id: string;
      subject: string | null;
      status: 'draft' | 'accepted' | 'discarded';
      content: string;
      created_by: string;
      name: string;
      review_order: number | null;
    }>(sql`
      select d.id, d.subject, d.status, d.content, d.created_by, u.name, d.review_order
      from ai_draft d join app_user u on u.id = d.created_by
      where d.kind = ${cascadeDraftKind} and d.object_type = 'scenario_run'
        and d.object_id = ${runId}
      order by d.review_order nulls last, d.created_at, d.id`)
  ).rows;
  return rows.map((row) => {
    const content = cascadeContentOf(row.content);
    return {
      id: row.id,
      kind: content?.kind ?? null,
      title: row.subject ?? '',
      supplier: content?.supplier ?? null,
      person: { id: row.created_by, name: row.name },
      state: states[row.status],
      result: content?.result?.href ?? null,
      content,
    };
  });
}

/** Rechte Spalte in Kurz prüfen (Vorlage K8-Weitergabe): alle Entwürfe der Entscheidung */
export async function reviewCascadeOf(
  tx: TenantTransaction,
  userId: string,
  draftId: string,
  content: CascadeContent,
): Promise<ReviewCascade> {
  const all = await cascadeDraftsOf(tx, content.runId);
  return {
    title: `Anteile ${content.group} ${content.year}`,
    by: content.decidedBy,
    option: content.option,
    runId: content.runId,
    lead: content.lead?.name ?? null,
    supplier: content.supplier,
    kind: content.kind,
    entries: all.map((entry) => ({
      id: entry.id,
      title: entry.title,
      supplier: entry.supplier,
      person: entry.person.name,
      mine: entry.person.id === userId,
      current: entry.id === draftId,
      state: entry.state,
    })),
  };
}

/** E-K8-16 (wie E-K6-3): Erinnerung nach 5 Arbeitstagen (eine Woche), Hinweis an den Lead nach 10 Tagen */
const remindAfterDays = 7;
const leadAfterDays = 10;

/**
 * Entwürfe der Weitergabe, die liegen bleiben: der eigene nach einer Woche (führt in Kurz prüfen),
 * beim Lead der Warengruppe die der anderen nach 10 Tagen (führt in die Mappe). Bis dahin gilt, was
 * heute gilt.
 */
export async function cascadeReminders(tx: TenantTransaction, userId: string): Promise<DueItem[]> {
  const now = currentTime().getTime();
  const rows = (
    await tx.execute<{
      id: string;
      subject: string | null;
      created_by: string;
      name: string;
      created_at: Date | string;
      run_id: string;
      relationship_id: string | null;
      content: string;
    }>(sql`
      select d.id, d.subject, d.created_by, u.name, d.created_at, d.object_id as run_id,
        d.relationship_id, d.content
      from ai_draft d
      join app_user u on u.id = d.created_by
      join scenario_run r on r.id = d.object_id
      join material_group g on g.id = r.material_group_id
      where d.kind = ${cascadeDraftKind} and d.object_type = 'scenario_run' and d.status = 'draft'
        and ((d.created_by = ${userId}
            and d.created_at <= ${new Date(now - remindAfterDays * 86_400_000)})
          or (g.lead_user_id = ${userId} and d.created_by <> ${userId}
            and d.created_at <= ${new Date(now - leadAfterDays * 86_400_000)}))
      order by d.created_at, d.id`)
  ).rows;
  return rows.map((row): DueItem => {
    const own = row.created_by === userId;
    const created = new Date(row.created_at).getTime();
    return {
      id: row.id,
      kind: 'cascade_open',
      supplier: cascadeContentOf(row.content)?.supplier ?? '',
      detail: row.subject ?? '',
      dueDate: berlinDate(new Date(created + (own ? remindAfterDays : leadAfterDays) * 86_400_000)),
      href: own ? `/kurz-pruefen?entwurf=${row.id}` : `/mappe/anteile/${row.run_id}`,
      ...(row.relationship_id ? { relationshipId: row.relationship_id } : {}),
      ...(own ? {} : { holder: row.name }),
    };
  });
}
