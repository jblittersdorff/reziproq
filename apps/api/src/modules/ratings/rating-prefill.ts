import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  needsRationale,
  pointsOf,
  type RatingPrefillContent,
  type ReviewRating,
  ratingPrefillContentSchema,
  reviewRatingSchema,
} from '@reziproq/shared';
import { berlinDate } from '../today/berlin.js';

// BZ-01 (K2-e.1, E-K2-19): Bewertung vorausfüllen. Reziproq legt je Bewerter einen Entwurf mit
// Wert 1 bis 5, Grund und Quellen je Kriterium an (ai_draft rating_prefill). In Kurz prüfen
// übernimmt die Person ihn (Herkunft reziproq) oder passt Werte an; dann braucht es einen Grund.
// Übernehmen gibt die Bewertung ab. Der Lieferant sieht nichts davon (buyer_private, T2-S04).

const notOpen = () => new ConflictException({ statusCode: 409, code: 'nicht_offen' });
const invalid = (code: string) => new UnprocessableEntityException({ statusCode: 422, code });

interface AssignmentRow {
  id: string;
  round_id: string;
  round_name: string;
  due_date: string;
  round_status: string;
  model_version: number | null;
  relationship_id: string;
  rater_user_id: string;
  status: string;
  supplier: string;
  country: string | null;
}

async function assignmentOf(
  tx: TenantTransaction,
  orgId: string,
  assignmentId: string,
): Promise<AssignmentRow | null> {
  const [row] = (
    await tx.execute<AssignmentRow & Record<string, unknown>>(sql`
      select a.id, a.round_id, r.name as round_name, r.due_date::text as due_date,
        r.status as round_status, r.model_version, a.relationship_id, a.rater_user_id, a.status,
        coalesce(rs.display_name, o.name) as supplier, o.country
      from rating_assignment a
      join segmentation_round r on r.id = a.round_id
      join relationship rel on rel.id = a.relationship_id
      join organization o on o.id = rel.supplier_org_id
      left join relationship_side rs on rs.relationship_id = rel.id and rs.org_id = ${orgId}
      where a.id = ${assignmentId} and r.org_id = ${orgId}`)
  ).rows;
  return row ?? null;
}

/** Kriterien des Modells der Runde, Achse für Achse wie im Segmentmodell */
async function criteriaOf(tx: TenantTransaction, orgId: string, version: number) {
  return (
    await tx.execute<{ key: string; name: string; description: string }>(sql`
      select c.key, c.name, c.description
      from segment_criterion c
      join segment_model m on m.id = c.model_id
      where m.org_id = ${orgId} and m.version = ${version}
      order by c.axis, c.position`)
  ).rows;
}

function contentOf(raw: string | null): RatingPrefillContent | null {
  try {
    const parsed = ratingPrefillContentSchema.safeParse(JSON.parse(raw ?? ''));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Karte in Kurz prüfen (Vorlage K2-Bewertung): Runde, Lieferant mit Warengruppen, Land und Spend,
 * die vier Kriterien mit Wert, Grund und Quellen, die eigenen Bewertungen der Runde und wie viele
 * vorausgefüllte die Person bisher unverändert übernommen hat. null, wenn der Auftrag fehlt.
 */
export async function prefillReview(
  tx: TenantTransaction,
  orgId: string,
  userId: string,
  draft: { content: string | null },
): Promise<ReviewRating | null> {
  const content = contentOf(draft.content);
  if (!content) return null;
  const assignment = await assignmentOf(tx, orgId, content.assignmentId);
  if (!assignment || assignment.model_version === null) return null;
  const criteria = await criteriaOf(tx, orgId, assignment.model_version);
  const year = Number(berlinDate(currentTime()).slice(0, 4));
  const [facts] = (
    await tx.execute<{
      groups: string[];
      amount: string | null;
      currency: string | null;
    }>(sql`
      select coalesce((
          select array_agg(g.name order by rg.is_primary desc, g.name)
          from relationship_material_group rg
          join material_group g on g.id = rg.material_group_id
          where rg.relationship_id = ${assignment.relationship_id}
        ), '{}') as groups,
        (select sum(s.amount_cents)::text from relationship_spend s
          where s.relationship_id = ${assignment.relationship_id} and s.year = ${year}
            and s.kind = 'actual') as amount,
        (select min(s.currency) from relationship_spend s
          where s.relationship_id = ${assignment.relationship_id} and s.year = ${year}
            and s.kind = 'actual') as currency`)
  ).rows;
  const names = new Map(criteria.map((criterion) => [criterion.key, criterion.name]));
  const mine = (
    await tx.execute<{
      id: string;
      supplier: string;
      status: string;
      drafted: boolean;
      submitted_on: string | null;
      changed: string[];
    }>(sql`
      select a.id, coalesce(rs.display_name, o.name) as supplier, a.status,
        exists (
          select 1 from ai_draft d
          where d.org_id = ${orgId} and d.kind = 'rating_prefill' and d.status = 'draft'
            and d.object_id = a.id
        ) as drafted,
        (select (max(x.submitted_at) at time zone 'Europe/Berlin')::date::text from rating x
          where x.assignment_id = a.id) as submitted_on,
        coalesce((select array_agg(x.criterion_key order by x.criterion_key) from rating x
          where x.assignment_id = a.id and x.deviation_reason is not null), '{}') as changed
      from rating_assignment a
      join relationship rel on rel.id = a.relationship_id
      join organization o on o.id = rel.supplier_org_id
      left join relationship_side rs on rs.relationship_id = rel.id and rs.org_id = ${orgId}
      where a.round_id = ${assignment.round_id} and a.rater_user_id = ${userId}
      -- Abgegebene in der Reihenfolge der Abgabe, dann die offenen
      order by (a.status = 'submitted') desc,
        (select max(x.submitted_at) from rating x where x.assignment_id = a.id), a.id`)
  ).rows.map((row) => ({
    supplier: row.supplier,
    state: (row.status === 'submitted' ? 'done' : row.drafted ? 'draft' : 'open') as
      | 'done'
      | 'draft'
      | 'open',
    current: row.id === assignment.id,
    submittedOn: row.status === 'submitted' ? row.submitted_on : null,
    changed: row.changed.map((key) => names.get(key) ?? key),
  }));
  // Warum nicht leer? Vorausgefüllte dieser Runde, die die Person übernommen hat
  const [stats] = (
    await tx.execute<{ total: number; unchanged: number }>(sql`
      select count(*)::int as total,
        count(*) filter (where not exists (
          select 1 from rating x
          where x.assignment_id = d.object_id and x.deviation_reason is not null
        ))::int as unchanged
      from ai_draft d
      join rating_assignment a on a.id = d.object_id
      where d.org_id = ${orgId} and d.kind = 'rating_prefill' and d.created_by = ${userId}
        and d.status = 'accepted' and a.round_id = ${assignment.round_id}`)
  ).rows;
  const byKey = new Map(content.criteria.map((entry) => [entry.key, entry]));
  return reviewRatingSchema.parse({
    round: { id: assignment.round_id, name: assignment.round_name, dueDate: assignment.due_date },
    openCount: mine.filter((entry) => entry.state !== 'done').length,
    supplier: {
      name: assignment.supplier,
      groups: facts?.groups ?? [],
      country: assignment.country,
      spend:
        facts?.amount && facts.currency
          ? { amountCents: Number(facts.amount), currency: facts.currency }
          : null,
    },
    criteria: criteria.flatMap((criterion) => {
      const entry = byKey.get(criterion.key);
      return entry
        ? [
            {
              key: criterion.key,
              label: criterion.name,
              question: criterion.description,
              value: entry.value,
              reason: entry.reason,
              sources: entry.sources.map((source) => source.label),
            },
          ]
        : [];
    }),
    mine,
    prefilled: { total: stats?.total ?? 0, unchanged: stats?.unchanged ?? 0 },
  });
}

/** Offene Aufträge mit vorausgefüllter Bewertung: die Karte in Kurz prüfen ist ihr Ort */
export async function prefilledAssignments(
  tx: TenantTransaction,
  orgId: string,
  userId: string,
): Promise<Set<string>> {
  const rows = (
    await tx.execute<{ id: string }>(sql`
      select object_id as id from ai_draft
      where org_id = ${orgId} and kind = 'rating_prefill' and status = 'draft'
        and created_by = ${userId} and object_id is not null`)
  ).rows;
  return new Set(rows.map((row) => row.id));
}

export interface PrefillDecision {
  accept: boolean;
  /** Angepasste Werte 1 bis 5 je Kriterium */
  ratings?: { key: string; value: number }[] | undefined;
  /** Grund der Anpassung, Pflicht bei einer Abweichung vom Entwurf */
  reason?: string | undefined;
  /** Grund beim Verwerfen */
  discardReason?: string | undefined;
}

/**
 * T2-10: Übernehmen speichert die Werte mit Herkunft reziproq und gibt die Bewertung ab. Weicht
 * ein Wert vom Entwurf ab, braucht es einen Grund (deviation_reason); der Wert gilt dann als von
 * der Person (human). Bei 1 oder 5 braucht jeder Wert eine Begründung. Verwerfen lässt den
 * Auftrag offen.
 */
export async function decidePrefill(
  tx: TenantTransaction,
  input: { orgId: string; userId: string; draftId: string } & PrefillDecision,
): Promise<void> {
  const [draft] = (
    await tx.execute<{ id: string; content: string; run_id: string | null }>(sql`
      select id, content, run_id from ai_draft
      where id = ${input.draftId} and org_id = ${input.orgId} and kind = 'rating_prefill'
        and created_by = ${input.userId} and status = 'draft'
      for update`)
  ).rows;
  if (!draft) throw notOpen();
  const now = currentTime();
  if (!input.accept) {
    await tx.execute(sql`
      update ai_draft set status = 'discarded', dismiss_reason = ${input.discardReason ?? null},
        decided_by = ${input.userId}, decided_at = ${now.toISOString()}::timestamptz
      where id = ${draft.id}`);
    return;
  }
  const content = contentOf(draft.content);
  if (!content) throw invalid('entwurf_ungueltig');
  const assignment = await assignmentOf(tx, input.orgId, content.assignmentId);
  if (!assignment || assignment.rater_user_id !== input.userId) {
    throw new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
  }
  if (assignment.round_status !== 'open' || assignment.status === 'submitted') throw notOpen();
  if (assignment.model_version === null) throw invalid('entwurf_ungueltig');
  const criteria = await criteriaOf(tx, input.orgId, assignment.model_version);
  const proposed = new Map(content.criteria.map((entry) => [entry.key, entry]));
  const known = new Set(criteria.map((criterion) => criterion.key));
  for (const entry of input.ratings ?? []) {
    if (!known.has(entry.key)) throw invalid('kriterium_unbekannt');
  }
  const chosen = new Map((input.ratings ?? []).map((entry) => [entry.key, entry.value]));
  const values = criteria.map((criterion) => {
    const draftEntry = proposed.get(criterion.key);
    if (!draftEntry) throw invalid('entwurf_unvollstaendig');
    const value = chosen.get(criterion.key) ?? draftEntry.value;
    return { key: criterion.key, value, draft: draftEntry, changed: value !== draftEntry.value };
  });
  const reason = input.reason?.trim() || null;
  if (values.some((entry) => entry.changed) && !reason) throw invalid('grund_fehlt');
  for (const entry of values) {
    const rationale = entry.changed ? reason : entry.draft.reason;
    if (needsRationale(entry.value) && !rationale) throw invalid('begruendung_fehlt');
  }
  for (const entry of values) {
    const points = pointsOf(entry.value);
    const rationale = entry.changed ? reason : entry.draft.reason;
    const sources = entry.changed ? null : JSON.stringify(entry.draft.sources);
    // E-K2-19: Soll entfällt in der Karte; ein gespeichertes Soll bleibt, sonst gilt der Wert
    await tx.execute(sql`
      insert into rating (assignment_id, relationship_id, criterion_key, model_version, ist, soll,
        origin, origin_run_id, origin_user_id, rationale, sources, deviation_reason, updated_at,
        submitted_at)
      values (${assignment.id}, ${assignment.relationship_id}, ${entry.key},
        ${assignment.model_version}, ${points}, ${points},
        ${entry.changed ? 'human' : 'reziproq'}, ${entry.changed ? null : draft.run_id},
        ${input.userId}, ${rationale}, ${sources}::jsonb, ${entry.changed ? reason : null},
        ${now.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz)
      on conflict (assignment_id, criterion_key) do update set
        ist = excluded.ist, soll = coalesce(rating.soll, excluded.soll), origin = excluded.origin,
        origin_run_id = excluded.origin_run_id, origin_user_id = excluded.origin_user_id,
        rationale = excluded.rationale, sources = excluded.sources,
        deviation_reason = excluded.deviation_reason, updated_at = excluded.updated_at,
        submitted_at = excluded.submitted_at`);
  }
  await tx.execute(
    sql`update rating_assignment set status = 'submitted' where id = ${assignment.id}`,
  );
  // Angepasst zählt in Mein Agent nicht als unverändert übernommen (MA-01 Übernahmequote)
  const edited = values.some((entry) => entry.changed);
  await tx.execute(sql`
    update ai_draft set status = 'accepted', edited = ${edited}, decided_by = ${input.userId},
      decided_at = ${now.toISOString()}::timestamptz
    where id = ${draft.id}`);
}
