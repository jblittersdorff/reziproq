import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import type { DealTerm, DealValueInputs } from '@reziproq/shared';
import { berlinDate } from '../today/berlin.js';
import { rushOrdersOf } from '../value/value-data.js';
import { dateOf } from './deal-state.js';

/**
 * Jüngste Kostenspanne des Lieferanten in dieser Beziehung (K5-e.1): aktiv oder zurückgezogen.
 * Der Käufer liest sie als geteilte Zeile; Herleitung und Untergrenze sieht er nie.
 */
export async function costRangeOf(
  tx: TenantTransaction,
  relationshipId: string,
): Promise<{
  active: { lowCents: number; highCents: number } | null;
  withdrawnAt: string | null;
}> {
  const [row] = (
    await tx.execute<{
      low_cents: string | number;
      high_cents: string | number;
      withdrawn_at: Date | string | null;
    }>(sql`
      select low_cents, high_cents, withdrawn_at from cost_range
      where relationship_id = ${relationshipId} and visibility = 'shared'
      order by shared_at desc, id desc
      limit 1`)
  ).rows;
  if (!row) return { active: null, withdrawnAt: null };
  if (row.withdrawn_at) {
    return { active: null, withdrawnAt: new Date(row.withdrawn_at).toISOString() };
  }
  return {
    active: { lowCents: Number(row.low_cents), highCents: Number(row.high_cents) },
    withdrawnAt: null,
  };
}

/**
 * Eingaben der Wert-Engine für einen Deal beim Käufer (DL-01 Ablauf 3, K5-d.2, E-K5-17): Volumen aus
 * dem Spend des letzten Jahres mit Ist-Werten (alle Teile), Kosten der Eilabrufe beim Lieferanten
 * aus seiner geteilten Spanne (Basis „spanne“, K5-e.1) oder aus den Eilabrufen der letzten 12 Monate
 * mal Kostensatz (Branchenwerte, E-K4-3), Startmonat aus „ab“ der Preisbedingung. Ohne Spend gibt es
 * keine Zahlen.
 */
export async function dealValueInputs(
  tx: TenantTransaction,
  relationshipId: string,
  terms: DealTerm[],
): Promise<DealValueInputs | null> {
  const [spend] = (
    await tx.execute<{ cents: string | number | null }>(sql`
      select sum(amount_cents) as cents from relationship_spend
      where relationship_id = ${relationshipId} and kind = 'actual'
        and year = (select max(year) from relationship_spend
          where relationship_id = ${relationshipId} and kind = 'actual')`)
  ).rows;
  const volumeCents = Number(spend?.cents ?? 0);
  if (!Number.isFinite(volumeCents) || volumeCents <= 0) return null;
  const today = berlinDate(currentTime());
  const price = terms.find((term) => /preis/iu.test(term.text));
  const start = dateOf(price?.from ?? null);
  // K5-e.1 (E-K5-4): Hat der Lieferant seine Spanne geteilt, rechnet die Engine mit ihr
  const range = await costRangeOf(tx, relationshipId);
  const rush = range.active
    ? null
    : (await rushOrdersOf(tx, [relationshipId], today)).get(relationshipId);
  return {
    volumeCents,
    supplierCost: range.active
      ? { ...range.active, basis: 'spanne' }
      : {
          lowCents: rush?.lowCents ?? 0,
          highCents: rush?.highCents ?? 0,
          basis: 'branchenwerte',
        },
    startMonth: start ? Number(start.slice(5, 7)) : null,
  };
}
