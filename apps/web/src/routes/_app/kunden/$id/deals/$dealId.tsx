import { displayNameOf } from '@reziproq/shared';
import { createFileRoute } from '@tanstack/react-router';
import { useMe } from '@/features/auth/use-me';
import { useCustomerWorkspace } from '@/features/customers/customer-workspace';
import { DealPage } from '@/features/deals/deal-page';

// DL-01 (K5-c.2): Deal als Objekt beim Lieferanten
export const Route = createFileRoute('/_app/kunden/$id/deals/$dealId')({
  component: function Deal() {
    const { id, dealId } = Route.useParams();
    const workspace = useCustomerWorkspace(id);
    const me = useMe();
    const customer = displayNameOf(workspace.data?.name ?? '').name;
    return (
      <DealPage
        side="supplier"
        relationshipId={id}
        dealId={dealId}
        counterpart={customer}
        ownName={displayNameOf(me.data?.organization?.name ?? '').name}
        back={`/kunden/${id}`}
      />
    );
  },
});
