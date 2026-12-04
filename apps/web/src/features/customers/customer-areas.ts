import { type CustomerArea, customerAreas } from '@reziproq/shared';

/**
 * Adresse eines Bereichs beim Kunden; ohne Bereich die Akte (LIF-02, LP-01). Die Bereiche sind seit
 * K5-b.2 keine Reiter mehr; sie bleiben als Adressteil der Seiten unter der Akte.
 */
export function customerPath(relationshipId: string, area?: CustomerArea): string {
  const segment = customerAreas.find((entry) => entry.key === area)?.segment;
  return segment ? `/kunden/${relationshipId}/${segment}` : `/kunden/${relationshipId}`;
}
