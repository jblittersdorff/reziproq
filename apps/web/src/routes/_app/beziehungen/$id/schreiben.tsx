import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ComposeSheet } from '@/features/postfach/compose-sheet';

// AK-01 (K2-d.6b): Blatt Schreiben über der Akte, Mail-Entwurf von Reziproq an den Lieferanten.
// `?an=<Adresse>` wählt den Empfänger vor, etwa aus „Doch eine Mail“ (K2-d.7b).
export const Route = createFileRoute('/_app/beziehungen/$id/schreiben')({
  validateSearch: z.object({ an: z.string().optional().catch(undefined) }),
  component: function Write() {
    const { id } = Route.useParams();
    const { an } = Route.useSearch();
    return <ComposeSheet relationshipId={id} {...(an ? { to: an } : {})} />;
  },
});
