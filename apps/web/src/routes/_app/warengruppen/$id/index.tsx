import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { CategoryPage } from '@/features/strategy/category-pages';

// ST-01 (K6-f, Vorlage WG-Start): eine Warengruppe mit Supplier Map, Zielen, Wert, Team, Terminen.
// MS-01 (K6-e.2, Vorlage K6-Signal): `?signal=` öffnet das Blatt „Marktsignal“ über der Warengruppe.
export const Route = createFileRoute('/_app/warengruppen/$id/')({
  validateSearch: z.object({
    signal: z.uuid().optional().catch(undefined),
    // WZ-01 (K8-b.2): Blatt „Soll-Kosten“ einer Teilefamilie
    soll: z
      .string()
      .regex(/^[a-z0-9_-]{1,40}$/)
      .optional()
      .catch(undefined),
  }),
  component: function Category() {
    const { id } = Route.useParams();
    const { signal, soll } = Route.useSearch();
    return (
      <CategoryPage key={id} groupId={id} signalId={signal ?? null} costFamily={soll ?? null} />
    );
  },
});
