import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { DeckPage } from '@/features/meetings/deck-page';

// DK-01 (K3-d.3, Vorlage J-Deck): Deck zum Termin; ?folie= wählt die Folie
export const Route = createFileRoute('/_app/termine/$meetingId_/deck')({
  validateSearch: z.object({
    folie: z.coerce.number().int().min(1).optional().catch(undefined),
  }),
  component: function Page() {
    const { meetingId } = Route.useParams();
    const { folie } = Route.useSearch();
    return <DeckPage key={meetingId} meetingId={meetingId} slide={folie} />;
  },
});
