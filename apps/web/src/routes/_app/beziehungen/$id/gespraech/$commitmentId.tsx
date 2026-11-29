import { createFileRoute } from '@tanstack/react-router';
import { CallSheet } from '@/features/akte/call-sheet';

// K2-d.7b (E-K2-16, AK-01): Blatt „Gesprächspunkte“ über der Akte, zu einer Zusage des Lieferanten
export const Route = createFileRoute('/_app/beziehungen/$id/gespraech/$commitmentId')({
  component: function Call() {
    const { id, commitmentId } = Route.useParams();
    return <CallSheet relationshipId={id} commitmentId={commitmentId} />;
  },
});
