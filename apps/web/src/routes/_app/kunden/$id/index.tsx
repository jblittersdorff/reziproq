import { createFileRoute } from '@tanstack/react-router';
import { akteSearchSchema } from '@/features/akte/akte-view';
import { CustomerAktePage } from '@/features/customers/customer-akte-page';

// LP-01 (K5-b.2): Akte eines Kunden beim Lieferanten mit drei Sichten; ohne Parameter Gemeinsam,
// `?sicht=privat` und `?sicht=geteilt` die anderen (T5-06), wie beim Käufer (AK-01).
export const Route = createFileRoute('/_app/kunden/$id/')({
  validateSearch: akteSearchSchema,
  component: function Akte() {
    const { id } = Route.useParams();
    return <CustomerAktePage key={id} relationshipId={id} />;
  },
});
