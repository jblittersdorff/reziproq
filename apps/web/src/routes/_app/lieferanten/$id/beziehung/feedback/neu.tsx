import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { NewWavePage } from '@/features/feedback/wave-pages';

export const Route = createFileRoute('/_app/lieferanten/$id/beziehung/feedback/neu')({
  // K2-f.2 (E-K2-41): nur noch für „Im Ablauf anpassen“ mit ?entwurf=<Entwurf von Reziproq>
  validateSearch: z.object({
    schritt: z.coerce.number().int().min(1).max(3).optional(),
    entwurf: z.uuid().optional().catch(undefined),
  }),
  component: function Page() {
    const { id } = Route.useParams();
    const { schritt, entwurf } = Route.useSearch();
    return <NewWavePage relationshipId={id} step={schritt ?? 1} draftId={entwurf} />;
  },
});
