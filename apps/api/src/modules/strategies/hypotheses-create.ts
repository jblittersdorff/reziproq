import { sql, type TenantTransaction } from '@reziproq/db';
import {
  type AssumptionDraft,
  type HypothesisCertainty,
  type HypothesisEffect,
  hypothesisStateOf,
  strategyItemBodySchema,
  strategyValueLine,
} from '@reziproq/shared';

// WT-01 (K8-a, E-K8-8): Die festgehaltene Freigabe einer Strategie macht jede gewählte Initiative
// aus Teil 4 zur Hypothese, dazu jeden gewählten Hebel aus Teil 3 mit eigenen Angaben. Wert aus der
// Wert-Engine (G-6), Sicherheit aus der Aussage, verantwortlich die Person aus der Aussage, sonst
// der Lead. Ohne Annahmen setzt Reziproq eine, damit keine Hypothese ohne Annahme entsteht (T8-01).

type ItemRow = {
  id: string;
  kind: string;
  part: number;
  body: unknown;
};

const germanDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

/** Standard-Annahme ohne eigene Angaben: Initiative bis Ende des ersten Quartals beschlossen */
export function defaultAssumption(title: string, year: number): AssumptionDraft {
  const dueOn = `${year}-03-31`;
  return {
    code: 'A1',
    text: `Initiative „${title}“ bis ${germanDate(dueOn)} beschlossen (R3)`,
    rule: { source: 'initiative', label: 'Wert-Engine', op: '>=', value: 3 },
    dueOn,
  };
}

export async function createHypotheses(
  tx: TenantTransaction,
  input: {
    orgId: string;
    groupId: string;
    versionId: string;
    year: number;
    leadId: string;
    releasedAt: Date;
  },
): Promise<number> {
  const items = (
    await tx.execute<ItemRow>(sql`
      select i.id, i.kind, p.part, i.body
      from strategy_item i join strategy_part p on p.id = i.part_id
      where p.version_id = ${input.versionId}
        and i.kind in ('ziel', 'hebel', 'initiative') and i.state in ('gewaehlt', 'bestaetigt')
      order by p.part, i.position, i.created_at, i.id`)
  ).rows;
  const already = (
    await tx.execute<{ n: number }>(sql`
      select count(*)::int as n from hypothesis where version_id = ${input.versionId}`)
  ).rows[0]?.n;
  if (already) return 0;
  const goals = new Map<string, string>();
  const candidates: { item: ItemRow; body: NonNullable<ReturnType<typeof parse>> }[] = [];
  function parse(raw: unknown) {
    return strategyItemBodySchema.safeParse(raw).data ?? null;
  }
  for (const item of items) {
    const body = parse(item.body);
    if (!body) continue;
    if (item.kind === 'ziel') goals.set(body.title, item.id);
    else if (item.kind === 'initiative' || body.hypothesis) candidates.push({ item, body });
  }
  const used = new Set(
    candidates.flatMap(({ body }) => (body.hypothesis?.code ? [body.hypothesis.code] : [])),
  );
  let next = 1;
  const nextCode = () => {
    while (used.has(`H${next}`)) next += 1;
    used.add(`H${next}`);
    return `H${next}`;
  };
  // Personen der Organisation: eine verantwortliche Person außerhalb fällt auf den Lead zurück
  const members = new Set(
    (
      await tx.execute<{ id: string }>(sql`
        select id from app_user where organization_id = ${input.orgId}`)
    ).rows.map((row) => row.id),
  );
  let created = 0;
  for (const { item, body } of candidates) {
    const draft = body.hypothesis ?? {};
    const certainty: HypothesisCertainty = draft.certainty ?? body.certainty ?? 'mittel';
    const euro: HypothesisEffect[] =
      body.valueType && body.basis && body.valueType !== 'versorgung'
        ? (() => {
            const line = strategyValueLine({
              title: body.title,
              valueType: body.valueType,
              certainty,
              basis: body.basis,
            });
            return [
              {
                kind: body.valueType,
                lowCents: line.lowCents,
                highCents: line.highCents,
                basis: body.basis,
              },
            ];
          })()
        : [];
    const effects = [...euro, ...(draft.effects ?? [])];
    const assumptions =
      draft.assumptions && draft.assumptions.length > 0
        ? draft.assumptions
        : [defaultAssumption(body.title, input.year)];
    const owner =
      draft.ownerUserId && members.has(draft.ownerUserId) ? draft.ownerUserId : input.leadId;
    const links = {
      items: [item.id],
      goals: (draft.goals ?? []).flatMap((title) => goals.get(title) ?? []),
    };
    const state = hypothesisStateOf({
      certainty,
      states: assumptions.map(() => 'offen' as const),
    });
    const [row] = (
      await tx.execute<{ id: string }>(sql`
        insert into hypothesis (org_id, material_group_id, version_id, item_id, code, claim,
          effects, certainty, state, maturity, owner_user_id, breaks_if, links, created_at)
        values (${input.orgId}, ${input.groupId}, ${input.versionId}, ${item.id},
          ${draft.code ?? nextCode()}, ${draft.claim ?? body.title}, ${JSON.stringify(effects)}::jsonb,
          ${certainty}, ${state}, ${draft.maturity ?? 2}, ${owner}, ${draft.breaksIf ?? null},
          ${JSON.stringify(links)}::jsonb, ${input.releasedAt})
        returning id`)
    ).rows;
    if (!row) continue;
    for (const assumption of assumptions) {
      await tx.execute(sql`
        insert into assumption (org_id, hypothesis_id, code, text, rule, due_on, created_at)
        values (${input.orgId}, ${row.id}, ${assumption.code}, ${assumption.text},
          ${JSON.stringify(assumption.rule)}::jsonb, ${assumption.dueOn}, ${input.releasedAt})`);
    }
    await tx.execute(sql`
      insert into certainty_change (org_id, hypothesis_id, from_level, to_level, reason, changed_at)
      values (${input.orgId}, ${row.id}, null, ${certainty}, 'freigabe', ${input.releasedAt})`);
    created += 1;
  }
  return created;
}
