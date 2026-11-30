import { meetingPhases } from '@reziproq/shared';
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { MeetingObjectPage } from '@/features/meetings/meeting-object-page';

// TE-01 (K3-a.2, E-K3-9): der Termin als Objekt. Ohne `?phase=` zeigt die Seite die Phase nach der
// Uhr des Mandanten. Alte Links mit `?reiter=` (vor K3-a) öffnen die passende Phase (E-K3-10).
const fromTab = { vorbereitung: 'vorbereiten', agenda: 'im_termin', ergebnisse: 'danach' } as const;

export const Route = createFileRoute('/_app/termine/$meetingId')({
  validateSearch: z.object({
    phase: z.enum(meetingPhases).optional().catch(undefined),
    reiter: z.enum(['vorbereitung', 'agenda', 'ergebnisse']).optional().catch(undefined),
  }),
  component: function Page() {
    const { meetingId } = Route.useParams();
    const { phase, reiter } = Route.useSearch();
    return (
      <MeetingObjectPage
        key={meetingId}
        meetingId={meetingId}
        phase={phase ?? (reiter ? fromTab[reiter] : undefined)}
      />
    );
  },
});
