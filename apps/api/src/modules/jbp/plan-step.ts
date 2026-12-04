import { and, desc, eq, schema, type TenantTransaction } from '@reziproq/db';

/**
 * GP-01 (E-K4-27): Der Käufer hat intern freigegeben, wenn seine jüngste Entscheidung zur Version
 * eine Freigabe ist und nach der letzten Rückgabe des Lieferanten kam (neueste zuerst).
 */
export function released(decisions: { side: string; decision: string }[]) {
  const buyer = decisions.findIndex((entry) => entry.side === 'buyer');
  const returned = decisions.findIndex(
    (entry) => entry.side === 'supplier' && entry.decision === 'returned',
  );
  return (
    buyer !== -1 &&
    decisions[buyer]?.decision === 'approved' &&
    (returned === -1 || buyer < returned)
  );
}

/**
 * LP-01 (K5-b.3a): Wartet der jüngste Gemeinsame Plan der Beziehung auf die Freigabe des
 * Lieferanten (Schritt „supplier“ wie in JbpApprovalService.view)? Für die Kundenliste, die den
 * Dienst nicht einbindet. Läuft in der Sitzung des Lieferanten mit dem Kunden im Kontext.
 */
export async function planAwaitsSupplier(
  tx: TenantTransaction,
  relationshipId: string,
): Promise<boolean> {
  const [plan] = await tx
    .select({ id: schema.jbp.id, status: schema.jbp.status, version: schema.jbp.version })
    .from(schema.jbp)
    .where(eq(schema.jbp.relationshipId, relationshipId))
    .orderBy(desc(schema.jbp.version))
    .limit(1);
  if (plan?.status !== 'in_review') return false;
  const decisions = await tx
    .select({ side: schema.jbpApproval.side, decision: schema.jbpApproval.decision })
    .from(schema.jbpApproval)
    .where(and(eq(schema.jbpApproval.jbpId, plan.id), eq(schema.jbpApproval.version, plan.version)))
    .orderBy(desc(schema.jbpApproval.decidedAt), desc(schema.jbpApproval.id));
  return released(decisions);
}
