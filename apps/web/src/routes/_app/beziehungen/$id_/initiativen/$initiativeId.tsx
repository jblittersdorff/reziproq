import { createFileRoute } from '@tanstack/react-router';
import { InitiativePage } from '@/features/plan/initiative-page';

// GP-01 (K4-e.4): Initiative im Gemeinsamen Plan, ohne Kopf der Akte (E-K0-25)
export const Route = createFileRoute('/_app/beziehungen/$id_/initiativen/$initiativeId')({
  component: function Initiative() {
    const { id, initiativeId } = Route.useParams();
    return <InitiativePage key={initiativeId} relationshipId={id} initiativeId={initiativeId} />;
  },
});
