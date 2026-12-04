import { displayNameOf } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useMe } from '@/features/auth/use-me';
import { DealPage } from '@/features/deals/deal-page';
import { useToken } from '@/features/ratings/use-rating';
import { akteHeadQueryOptions } from '@/lib/api';

// DL-01 (K5-c.2): Deal als Objekt beim Käufer, neben der Akte (wie der Gemeinsame Plan)
export const Route = createFileRoute('/_app/beziehungen/$id_/deals/$dealId')({
  component: function Deal() {
    const { id, dealId } = Route.useParams();
    const accessToken = useToken();
    const head = useQuery({
      ...akteHeadQueryOptions(accessToken, id),
      enabled: accessToken !== '',
    });
    const me = useMe();
    return (
      <DealPage
        side="buyer"
        relationshipId={id}
        dealId={dealId}
        counterpart={displayNameOf(head.data?.name ?? '').name}
        ownName={displayNameOf(me.data?.organization?.name ?? '').name}
        back={`/beziehungen/${id}`}
      />
    );
  },
});
