import { meetingPhases } from '@reziproq/shared';
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { MeetingPage } from '@/features/meetings/meeting-pages';

// LP-01 (Vorlage L5-Termin, Nachtrag K5 zu T5-11): Termin beim Lieferanten mit Kopf und Phasen;
// `?phase=` zeigt eine andere Phase als die nach der Uhr. Unbekannte Werte fallen still weg.
export const Route = createFileRoute('/_app/kunden/$id/umsetzung/termine/$meetingId/')({
  validateSearch: z.object({ phase: z.enum(meetingPhases).optional().catch(undefined) }),
  component: function Page() {
    const { id, meetingId } = Route.useParams();
    const { phase } = Route.useSearch();
    return (
      <MeetingPage
        key={meetingId}
        place={{ side: 'supplier', relationshipId: id }}
        meetingId={meetingId}
        phase={phase}
      />
    );
  },
});
