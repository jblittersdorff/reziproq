import { displayNameOf } from '@reziproq/shared';
import { createFileRoute } from '@tanstack/react-router';
import { useCustomerWorkspace } from '@/features/customers/customer-workspace';
import { ProposeDealPage } from '@/features/deals/deal-propose-page';

// DL-01 (K5-c.2): Deal vorschlagen beim Lieferanten (Vorlage L5-Deal-Mappe)
export const Route = createFileRoute('/_app/kunden/$id/deals/neu')({
  component: function ProposeDeal() {
    const { id } = Route.useParams();
    const workspace = useCustomerWorkspace(id);
    return (
      <ProposeDealPage
        relationshipId={id}
        customer={displayNameOf(workspace.data?.name ?? '').name}
      />
    );
  },
});
