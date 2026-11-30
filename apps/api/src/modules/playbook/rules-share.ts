import { and, currentTime, eq, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  type RuleChange,
  type RuleSet,
  type RuleSetProposalComment,
  type RulesShareContent,
  rulesShareContentSchema,
} from '@reziproq/shared';

// AK-01 (K2-f.3, E-K2-43, E-K2-46, T2-I27): Änderungen an den Spielregeln teilen. Der Code rechnet die
// Änderungen gegenüber der Fassung, die der Lieferant sieht (sonst der vorigen), und legt den Entwurf
// „Änderungen teilen“ beim SRO in Kurz prüfen an (G-6: jede Aussage aus den Daten, kein Modell).

type Item = RuleSet['items'][number];

/** Gleicher Eintrag in zwei Fassungen: Katalogeintrag, sonst eigener Eintrag mit gleichem Titel */
const keyOf = (item: Item) => item.catalogItemId ?? `custom:${item.title.de.trim().toLowerCase()}`;

/** Neu, entfällt oder geändert (Takt, Ebene, Gruppe, Beschreibung) gegenüber der Bezugsfassung */
export function ruleChanges(current: Item[], reference: Item[]): RuleChange[] {
  const before = new Map(reference.map((item) => [keyOf(item), item]));
  const after = new Map(current.map((item) => [keyOf(item), item]));
  const changes: RuleChange[] = [];
  for (const item of current) {
    const old = before.get(keyOf(item));
    if (!old) {
      changes.push({
        change: 'added',
        kind: item.kind,
        title: item.title,
        cadence: null,
        description: false,
      });
      continue;
    }
    const cadenceChanged = old.cadence !== item.cadence || old.level !== item.level;
    const descriptionChanged =
      old.description.de !== item.description.de || old.group !== item.group;
    if (cadenceChanged || descriptionChanged) {
      changes.push({
        change: 'changed',
        kind: item.kind,
        title: item.title,
        cadence: cadenceChanged ? { before: old.cadence, after: item.cadence } : null,
        description: descriptionChanged,
      });
    }
  }
  for (const item of reference) {
    if (!after.has(keyOf(item))) {
      changes.push({
        change: 'removed',
        kind: item.kind,
        title: item.title,
        cadence: null,
        description: false,
      });
    }
  }
  return changes;
}

const kindNames = { right: 'Recht', obligation: 'Pflicht', format: 'Format' } as const;
const cadenceNames: Record<string, string> = {
  monthly: 'monatlich',
  quarterly: 'quartalsweise',
  semiannual: 'halbjährlich',
  annual: 'jährlich',
  on_demand: 'nach Bedarf',
};

/** Eine Zeile je Änderung für Kurz prüfen, höchstens sechs und „N weitere“ */
export function changeLines(changes: RuleChange[]): string[] {
  const line = (change: RuleChange) => {
    const name = `${kindNames[change.kind]} „${change.title.de}“`;
    if (change.change === 'added') return `Neu: ${name}`;
    if (change.change === 'removed') return `Entfällt: ${name}`;
    if (change.cadence) {
      const before = change.cadence.before ? cadenceNames[change.cadence.before] : 'ohne Takt';
      const after = change.cadence.after ? cadenceNames[change.cadence.after] : 'ohne Takt';
      return `Geändert: ${name}, ${after} statt ${before}`;
    }
    return `Geändert: ${name}`;
  };
  const lines = changes.slice(0, 6).map(line);
  if (changes.length > 6) lines.push(`und ${changes.length - 6} weitere Änderungen`);
  return lines;
}

/**
 * E-K2-43: Entwurf „Änderungen an den Spielregeln mit <Lieferant> teilen“ für die Person, die die
 * Fassung gespeichert hat. Offene Entwürfe derselben Beziehung ersetzt er.
 */
export async function prepareRulesShare(
  tx: TenantTransaction,
  input: {
    orgId: string;
    userId: string;
    relationshipId: string;
    supplier: string;
    current: RuleSet;
    reference: { set: RuleSet; shared: boolean } | null;
  },
): Promise<string> {
  const now = currentTime();
  await tx
    .update(schema.aiDraft)
    .set({ status: 'discarded', dismissReason: 'Neue Fassung', decidedAt: now })
    .where(
      and(
        eq(schema.aiDraft.orgId, input.orgId),
        eq(schema.aiDraft.relationshipId, input.relationshipId),
        eq(schema.aiDraft.kind, 'rules_share'),
        eq(schema.aiDraft.status, 'draft'),
      ),
    );
  const changes = ruleChanges(input.current.items, input.reference?.set.items ?? []);
  const content: RulesShareContent = rulesShareContentSchema.parse({
    ruleSetId: input.current.id,
    version: input.current.version,
    sharedVersion: input.reference?.shared ? input.reference.set.version : null,
    changes,
  });
  const lines = changes.length > 0 ? changeLines(changes) : ['Keine Änderung am Inhalt'];
  const reference = input.reference;
  const claims = [
    ...lines.map((text, index) => ({ key: `change-${index}`, text })),
    {
      key: 'shared',
      text: reference?.shared
        ? `${input.supplier} sieht bisher Fassung ${reference.set.version}`
        : `${input.supplier} sieht bisher keine Spielregeln`,
    },
  ];
  const [draft] = await tx
    .insert(schema.aiDraft)
    .values({
      orgId: input.orgId,
      relationshipId: input.relationshipId,
      kind: 'rules_share',
      objectType: 'rule_set',
      objectId: input.current.id,
      subject: `Änderungen an den Spielregeln mit ${input.supplier} teilen: Fassung ${input.current.version}`,
      content: JSON.stringify(content),
      claims,
      model: 'rules_share',
      createdBy: input.userId,
      createdAt: now,
      reviewSeconds: 30,
    })
    .returning({ id: schema.aiDraft.id });
  if (!draft) throw new Error('Entwurf nicht angelegt');
  await tx.insert(schema.aiSource).values(
    claims.map((claim) => ({
      orgId: input.orgId,
      draftId: draft.id,
      claimKey: claim.key,
      objectType: 'rule_set',
      objectId: claim.key === 'shared' && reference ? reference.set.id : input.current.id,
      targetType: 'rule_set',
      targetId: claim.key === 'shared' && reference ? reference.set.id : input.current.id,
      kind: 'own_data' as const,
      title:
        claim.key === 'shared'
          ? reference
            ? `Spielregeln Fassung ${reference.set.version}${reference.shared ? ' (geteilt)' : ''}`
            : 'Spielregeln'
          : `Spielregeln Fassung ${input.current.version}`,
    })),
  );
  return draft.id;
}

/** Offener Entwurf „Änderungen teilen“ zu einer Fassung; mit Person nur ihr eigener */
export async function openRulesShare(
  tx: TenantTransaction,
  input: { orgId: string; relationshipId: string; ruleSetId: string; userId?: string },
): Promise<{ id: string; created_by: string } | null> {
  const [row] = (
    await tx.execute<{ id: string; created_by: string }>(sql`
      select d.id, d.created_by from ai_draft d
      where d.org_id = ${input.orgId} and d.relationship_id = ${input.relationshipId}
        and d.kind = 'rules_share' and d.status = 'draft' and d.object_id = ${input.ruleSetId}
        and (${input.userId ?? null}::text is null or d.created_by = ${input.userId ?? null})
      order by d.created_at desc limit 1`)
  ).rows;
  return row ?? null;
}

/**
 * E-K2-46: Kommentare des Lieferanten zu den Spielregeln (QS-02) als „Vorschläge von <Lieferant>“,
 * neueste zuerst, mit der Fassung, zu der sie gehören.
 */
export async function ruleSetProposals(
  tx: TenantTransaction,
  input: { orgId: string; relationshipId: string },
): Promise<RuleSetProposalComment[]> {
  const rows = (
    await tx.execute<{
      id: string;
      author_name: string;
      body: string;
      created_at: Date | string;
      version: number;
    }>(sql`
      select c.id, c.author_name, c.body, c.created_at, s.version
      from comment c join rule_set s on s.id = c.object_id
      where c.object_type = 'rule_set' and c.relationship_id = ${input.relationshipId}
        and c.owner_org_id <> ${input.orgId} and c.visibility = 'shared'
        and c.deleted_at is null
      order by c.created_at desc, c.id`)
  ).rows;
  return rows.map((row) => ({
    id: row.id,
    authorName: row.author_name,
    body: row.body,
    createdAt: new Date(row.created_at).toISOString(),
    version: row.version,
  }));
}
