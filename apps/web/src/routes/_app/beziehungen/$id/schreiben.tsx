import { createFileRoute } from '@tanstack/react-router';
import { ComposeSheet } from '@/features/postfach/compose-sheet';

// AK-01 (K2-d.6b): Blatt Schreiben über der Akte, Mail-Entwurf von Reziproq an den Lieferanten
export const Route = createFileRoute('/_app/beziehungen/$id/schreiben')({
  component: function Write() {
    const { id } = Route.useParams();
    return <ComposeSheet relationshipId={id} />;
  },
});
