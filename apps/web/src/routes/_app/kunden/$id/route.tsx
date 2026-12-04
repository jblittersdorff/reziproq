import { createFileRoute } from '@tanstack/react-router';
import { CustomerWorkspaceLayout } from '@/features/customers/customer-workspace';

// Rahmen der Seiten eines Kunden (LIF-02) mit Lade-, Fehler- und Nicht-gefunden-Zustand; ohne
// Unterpfad ist es die Akte mit drei Sichten (LP-01, K5-b.2), die lokale Leiste entfällt.
export const Route = createFileRoute('/_app/kunden/$id')({
  component: function Workspace() {
    const { id } = Route.useParams();
    return <CustomerWorkspaceLayout key={id} relationshipId={id} />;
  },
});
