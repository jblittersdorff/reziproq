import { sql, type TenantTransaction } from '@reziproq/db';
import type { MarketProposal, StrategySource } from '@reziproq/shared';

// MS-01 (K6-e, E-K6-17): Übernommene Marktsignale schreibt Reziproq in die Version im Entwurf: das
// Risiko in Teil 3 (SWOT, nächstes T), die Klausel als Prüffrage an die größte Vergabe in Teil 4.
// Die Übernahme im Blatt war schon die Entscheidung eines Menschen; die Aussagen stehen als
// übernommen mit Herkunft Signal. Ein bestätigter Teil wird dadurch wieder offen, die Teile danach
// auch. Plan, Mandat und Deal berührt das nie (T6-MS1).

export type AppliedSignal = {
  id: string;
  org_id: string;
  title: string;
  material: string | null;
  change_percent: number | string | null;
  proposals: MarketProposal[];
  sources: StrategySource[];
};

const monthYear = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const percent = (value: number) => String(value).replace('.', ',');

/** Version im Entwurf der Warengruppe (neuestes Jahr), sonst null */
export async function openVersionOf(tx: TenantTransaction, groupId: string) {
  const [row] = (
    await tx.execute<{ id: string; version: number }>(sql`
      select id, version from strategy_version
      where material_group_id = ${groupId} and status in ('entwurf', 'vorgelegt', 'wiedervorlage')
      order by year desc, version desc limit 1`)
  ).rows;
  return row ?? null;
}

/** Kürzel des nächsten Risikos in Teil 3 (T1, T2 → T3) */
export async function nextThreatCode(tx: TenantTransaction, versionId: string) {
  const [row] = (
    await tx.execute<{ next: number }>(sql`
      select coalesce(max(substring(i.code from 2)::int), 0) + 1 as next
      from strategy_item i
      join strategy_part p on p.id = i.part_id and p.version_id = ${versionId} and p.part = 3
      where i.kind = 'swot' and i.code ~ '^T[0-9]+$' and i.state <> 'verworfen'`)
  ).rows;
  return `T${row?.next ?? 1}`;
}

/** Größte Vergabe in Teil 4: in ihre Ausschreibung kommt die Klausel */
export async function largestAward(tx: TenantTransaction, versionId: string) {
  const [row] = (
    await tx.execute<{ id: string; title: string | null }>(sql`
      select i.id, i.body->>'title' as title from strategy_item i
      join strategy_part p on p.id = i.part_id and p.version_id = ${versionId} and p.part = 4
      where i.kind = 'vergabe' and i.state <> 'verworfen'
      order by (i.body->>'volumeCents')::bigint desc nulls last, i.position limit 1`)
  ).rows;
  return row ?? null;
}

/** Ein bestätigter Teil wird wieder offen (jetzt dran), die Teile danach zurück auf Entwurf */
async function reopen(tx: TenantTransaction, versionId: string, part: number) {
  await tx.execute(sql`
    update strategy_part set
      state = case when part = ${part} then 'jetzt' else 'entwurf' end,
      confirmed_by = null, confirmed_at = null
    where version_id = ${versionId} and part >= ${part} and state <> 'entwurf'
      and exists (select 1 from strategy_part t
        where t.version_id = ${versionId} and t.part = ${part} and t.state = 'bestaetigt')`);
}

export async function applySignal(
  tx: TenantTransaction,
  signal: AppliedSignal,
  versionId: string,
): Promise<void> {
  const material = signal.material ?? 'Rohstoff';
  const rising = Number(signal.change_percent ?? 0) >= 0;
  const sources = JSON.stringify(signal.sources);
  const note = `Marktsignal ${signal.title}`;
  for (const proposal of signal.proposals) {
    if (proposal.kind === 'teil3') {
      const code = await nextThreatCode(tx, versionId);
      const body = JSON.stringify({
        title: `${material} ${rising ? 'steigt' : 'fällt'}`,
        quadrant: 't',
      });
      await tx.execute(sql`
        insert into strategy_item (org_id, part_id, kind, code, position, body, origin, sources,
          state, changed_since_previous)
        select ${signal.org_id}, p.id, 'swot', ${code},
          coalesce((select max(position) + 1 from strategy_item where part_id = p.id), 0),
          ${body}::jsonb, 'signal', ${sources}::jsonb, 'gewaehlt', true
        from strategy_part p where p.version_id = ${versionId} and p.part = 3`);
      await reopen(tx, versionId, 3);
    }
    if (proposal.kind === 'teil4' && proposal.supplier) {
      const base = proposal.basePeriod ? `Basis ${monthYear(proposal.basePeriod)}` : null;
      const threshold =
        proposal.thresholdPercent !== null
          ? `Schwelle ${percent(proposal.thresholdPercent)} %`
          : null;
      const terms = [base, threshold].filter(Boolean).join(', ');
      const question = `${material}klausel für ${proposal.supplier}${terms ? ` mit ${terms}` : ''}?`;
      const check = JSON.stringify([{ dimension: 'kosten', question }]);
      const award = await largestAward(tx, versionId);
      if (award) {
        await tx.execute(sql`
          update strategy_item set
            body = jsonb_set(body, '{checks}', coalesce(body->'checks', '[]'::jsonb) || ${check}::jsonb),
            sources = sources || ${sources}::jsonb,
            changed_since_previous = true,
            change_note = ${`${material}klausel für ${proposal.supplier} ergänzt (${note})`}
          where id = ${award.id}`);
      } else {
        const body = JSON.stringify({
          title: `${material}klausel ${proposal.supplier}`,
          checks: [{ dimension: 'kosten', question }],
        });
        await tx.execute(sql`
          insert into strategy_item (org_id, part_id, kind, position, body, origin, sources, state,
            changed_since_previous)
          select ${signal.org_id}, p.id, 'vergabe',
            coalesce((select max(position) + 1 from strategy_item where part_id = p.id), 0),
            ${body}::jsonb, 'signal', ${sources}::jsonb, 'gewaehlt', true
          from strategy_part p where p.version_id = ${versionId} and p.part = 4`);
      }
      await reopen(tx, versionId, 4);
    }
  }
  await tx.execute(sql`
    update market_signal set applied_version_id = ${versionId} where id = ${signal.id}`);
}

/**
 * Der nächste Entwurf nimmt übernommene Signale mit, die noch in keiner Version stehen (E-K6-17,
 * „Entwurf fortschreiben“ und der Lauf im Hintergrund)
 */
export async function applyPendingSignals(
  tx: TenantTransaction,
  groupId: string,
  versionId: string,
): Promise<number> {
  const pending = (
    await tx.execute<AppliedSignal>(sql`
      select m.id, m.org_id, m.title, s.material, m.change_percent, m.proposals, m.sources
      from market_signal m left join market_source s on s.id = m.source_id
      where m.material_group_id = ${groupId} and m.state = 'uebernommen'
        and m.applied_version_id is null
      order by m.detected_at`)
  ).rows;
  for (const signal of pending) await applySignal(tx, signal, versionId);
  return pending.length;
}
