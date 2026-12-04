import { sql, type TenantTransaction } from '@reziproq/db';
import {
  checkDealTerms,
  type DealMandate,
  type DealMandateResult,
  type DealTerm,
  dealMandateSchema,
} from '@reziproq/shared';
import { mandateForCheck } from '../mandates/mandates.service.js';

// DL-01 Ablauf 2 (K5-d.1, E-K5-16): Prüfung jeder Fassung gegen das geltende Mandat, nur beim Käufer.
// Gespeichert wird je Fassung einmal, mit Mandat und Version (T5-DL4); außerhalb des Mandats sendet
// nur der Lead der Beziehung (E-K5-2, T5-16). Alle Funktionen laufen in einer Sitzung des Käufers.

const none: DealMandateResult = { checks: [], demands: [], untouched: [], outside: false };

/** Lead der Beziehung (E-K0-07): Lead der Haupt-Warengruppe; die Vertretung folgt mit ihrer Einstellung */
export async function relationshipLead(
  tx: TenantTransaction,
  relationshipId: string,
): Promise<{ id: string; name: string } | null> {
  const [row] = (
    await tx.execute<{ id: string; name: string }>(sql`
      select u.id, u.name from relationship_material_group rg
      join material_group g on g.id = rg.material_group_id
      join app_user u on u.id = g.lead_user_id
      where rg.relationship_id = ${relationshipId}
      order by rg.is_primary desc, g.name
      limit 1`)
  ).rows;
  return row ?? null;
}

/** Bedingungen gegen das geltende Mandat; ohne bestätigtes Mandat ist nichts außerhalb */
export async function checkAgainstMandate(
  tx: TenantTransaction,
  relationshipId: string,
  orgId: string,
  terms: DealTerm[],
): Promise<{ mandateId: string | null; version: number | null; result: DealMandateResult }> {
  const basis = await mandateForCheck(tx, relationshipId, orgId);
  return {
    mandateId: basis.id,
    version: basis.version,
    result: basis.version === null ? none : checkDealTerms(basis.limits, terms),
  };
}

/** Prüfung der jüngsten Fassung speichern, einmal je Fassung */
export async function recordCheck(
  tx: TenantTransaction,
  input: { orgId: string; relationshipId: string; dealId: string },
): Promise<void> {
  const [offer] = (
    await tx.execute<{ id: string; terms: DealTerm[] }>(sql`
      select o.id, o.terms from deal_offer o
      join relationship r on r.id = o.relationship_id and r.buyer_org_id = ${input.orgId}
      where o.deal_id = ${input.dealId} and o.relationship_id = ${input.relationshipId}
        and o.visibility = 'shared'
      order by o.version desc
      limit 1`)
  ).rows;
  if (!offer) return;
  const [done] = (
    await tx.execute<{ id: string }>(
      sql`select id from mandate_check where deal_offer_id = ${offer.id} limit 1`,
    )
  ).rows;
  if (done) return;
  const { mandateId, version, result } = await checkAgainstMandate(
    tx,
    input.relationshipId,
    input.orgId,
    offer.terms,
  );
  await tx.execute(sql`
    insert into mandate_check (relationship_id, deal_id, deal_offer_id, mandate_id, mandate_version,
      results, outside)
    values (${input.relationshipId}, ${input.dealId}, ${offer.id}, ${mandateId}, ${version},
      ${JSON.stringify(result)}::jsonb, ${result.outside})`);
}

/** Gespeicherte Prüfung einer Fassung für die Seite des Käufers; null, solange keine vorliegt */
export async function storedCheck(
  tx: TenantTransaction,
  offer: { id: string; version: number },
  lead: string | null,
): Promise<DealMandate | null> {
  const [row] = (
    await tx.execute<{
      mandate_version: number | null;
      results: DealMandateResult;
      outside: boolean;
      checked_at: Date | string;
    }>(sql`
      select mandate_version, results, outside, checked_at from mandate_check
      where deal_offer_id = ${offer.id}
      order by checked_at desc, id desc
      limit 1`)
  ).rows;
  if (!row) return null;
  return dealMandateSchema.parse({
    version: row.mandate_version,
    offerVersion: offer.version,
    checkedAt: new Date(row.checked_at).toISOString(),
    checks: row.results.checks ?? [],
    demands: row.results.demands ?? [],
    untouched: row.results.untouched ?? [],
    outside: row.outside,
    lead,
  });
}
