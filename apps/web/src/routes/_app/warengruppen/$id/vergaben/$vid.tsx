import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { SourcingPage } from '@/features/strategy/sourcing-page';

// VG-01 (K8-d.2, Vorlage K8-Vergabe): eine Vergabe der Warengruppe, nur für den Käufer;
// `?verhandlung=<Beziehung>` öffnet das Blatt „Verhandlung der Agenten“ (K8-e.2)
export const Route = createFileRoute('/_app/warengruppen/$id/vergaben/$vid')({
  validateSearch: z.object({ verhandlung: z.uuid().optional().catch(undefined) }),
  component: function Sourcing() {
    const { id, vid } = Route.useParams();
    const { verhandlung } = Route.useSearch();
    return (
      <SourcingPage key={`${id}-${vid}`} groupId={id} eventId={vid} negotiation={verhandlung} />
    );
  },
});
