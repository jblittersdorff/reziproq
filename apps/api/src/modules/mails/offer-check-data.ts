import { sql, type TenantTransaction } from '@reziproq/db';
import { type OfferAgreement, type OfferCheck, offerCheckOf } from '@reziproq/shared';

// PO-01 Ablauf 7 (K7-b.1, T7-12): Daten für die Prüfung eines Angebots aus der Session der Person,
// die die Mail abgelegt hat: Marktquellen mit Vertragsangaben der Beziehung (MS-01), offene Zusagen,
// Festgehaltenes aus Terminen und Notizen der Akte, die Monatsreihe des Index.

export async function offerCheckIn(
  tx: TenantTransaction,
  relationshipId: string,
  mailText: string,
): Promise<OfferCheck | null> {
  const sources = (
    await tx.execute<{
      source_id: string;
      name: string;
      material: string;
      volume_cents: string | number | null;
      cost_share_percent: string | number | null;
    }>(sql`
      select s.id as source_id, s.name, s.material, t.volume_cents,
        (select e.cost_share_percent from market_exposure e
          join relationship_material_group rg on rg.material_group_id = e.material_group_id
            and rg.relationship_id = ${relationshipId} and rg.is_primary
          where e.source_id = s.id order by e.base_period desc limit 1) as cost_share_percent
      from market_term t join market_source s on s.id = t.source_id
      where t.relationship_id = ${relationshipId}
      order by s.name`)
  ).rows;
  const text = mailText.toLowerCase();
  const relevant = sources.filter((source) => text.includes(source.material.toLowerCase()));
  if (relevant.length === 0) return null;
  const agreements: OfferAgreement[] = [
    ...(
      await tx.execute<{ id: string; title: string }>(sql`
        select id, title from commitment
        where relationship_id = ${relationshipId} and status = 'open'
        order by due_on`)
    ).rows.map((row) => ({
      kind: 'zusage' as const,
      id: row.id,
      title: row.title,
      text: row.title,
    })),
    ...(
      await tx.execute<{ id: string; text: string }>(sql`
        select id, text from capture_item
        where relationship_id = ${relationshipId} and accepted is true
        order by captured_at desc`)
    ).rows.map((row) => ({
      kind: 'protokoll' as const,
      id: row.id,
      title: row.text,
      text: row.text,
    })),
    ...(
      await tx.execute<{ id: string; text: string }>(sql`
        select id, text from note where relationship_id = ${relationshipId} and kind = 'note'
        order by pinned desc, created_at desc`)
    ).rows.map((row) => ({ kind: 'notiz' as const, id: row.id, title: row.text, text: row.text })),
  ];
  for (const source of relevant) {
    const series = (
      await tx.execute<{ period: string; value: string | number }>(sql`
        select period::text as period, value from market_series_point
        where source_id = ${source.source_id} order by period`)
    ).rows.map((row) => ({ period: row.period, value: Number(row.value) }));
    const check = offerCheckOf({
      mailText,
      material: source.material,
      agreements,
      series,
      costSharePercent:
        source.cost_share_percent === null ? null : Number(source.cost_share_percent),
      volumeCents: source.volume_cents === null ? null : Number(source.volume_cents),
      source: source.name,
    });
    if (check) return check;
  }
  return null;
}
