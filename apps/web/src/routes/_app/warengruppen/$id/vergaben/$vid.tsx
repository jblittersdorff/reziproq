import { createFileRoute } from '@tanstack/react-router';
import { SourcingPage } from '@/features/strategy/sourcing-page';

// VG-01 (K8-d.2, Vorlage K8-Vergabe): eine Vergabe der Warengruppe, nur für den Käufer
export const Route = createFileRoute('/_app/warengruppen/$id/vergaben/$vid')({
  component: function Sourcing() {
    const { id, vid } = Route.useParams();
    return <SourcingPage key={`${id}-${vid}`} groupId={id} eventId={vid} />;
  },
});
