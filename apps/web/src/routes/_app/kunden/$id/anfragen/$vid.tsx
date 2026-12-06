import { createFileRoute } from '@tanstack/react-router';
import { InquiryPage } from '@/features/customers/inquiry-page';

// VG-01 (K8-e.3, Vorlage L8-Angebot): Anfrage eines Kunden beim Lieferanten, nur die eigene
export const Route = createFileRoute('/_app/kunden/$id/anfragen/$vid')({
  component: function Inquiry() {
    const { id, vid } = Route.useParams();
    return <InquiryPage key={`${id}-${vid}`} relationshipId={id} inviteId={vid} />;
  },
});
