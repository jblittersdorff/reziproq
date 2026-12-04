import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import type { DealTerm, DealValueInputs } from '@reziproq/shared';
import { berlinDate } from '../today/berlin.js';
import { rushOrdersOf } from '../value/value-data.js';
import { dateOf } from './deal-state.js';

/**
 * Eingaben der Wert-Engine für einen Deal beim Käufer (DL-01 Ablauf 3, K5-d.2, E-K5-17): Volumen aus
 * dem Spend des letzten Jahres mit Ist-Werten (alle Teile), Kosten der Eilabrufe beim Lieferanten
 * aus den Eilabrufen der letzten 12 Monate mal Kostensatz (Branchenwerte, E-K4-3), Startmonat aus
 * „ab“ der Preisbedingung. Ohne Spend gibt es keine Zahlen; die geteilte Spanne des Lieferanten
 * (Basis „spanne“) kommt mit K5-e.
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
  const rush = (await rushOrdersOf(tx, [relationshipId], today)).get(relationshipId);
  const price = terms.find((term) => /preis/iu.test(term.text));
  const start = dateOf(price?.from ?? null);
  return {
    volumeCents,
    supplierCost: {
      lowCents: rush?.lowCents ?? 0,
      highCents: rush?.highCents ?? 0,
      basis: 'branchenwerte',
    },
    startMonth: start ? Number(start.slice(5, 7)) : null,
  };
}
