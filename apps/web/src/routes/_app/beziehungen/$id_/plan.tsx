import { createFileRoute } from '@tanstack/react-router';
import { PlanPage } from '@/features/plan/plan-page';

// GP-01 (K4-e.3): Gemeinsamer Plan einer Beziehung, ohne Kopf der Akte (E-K0-25)
export const Route = createFileRoute('/_app/beziehungen/$id_/plan')({
  component: function Plan() {
    const { id } = Route.useParams();
    return <PlanPage key={id} relationshipId={id} />;
  },
});
