import { createFileRoute } from '@tanstack/react-router';
import { MandatePage } from '@/features/mandates/mandate-page';

// MD-01 (K2-g.2, Vorlage K2-Mandat): Mandat der Beziehung als eigene Seite, nicht als Blatt über der
// Akte (`$id_` löst sie aus der Akte).
export const Route = createFileRoute('/_app/beziehungen/$id_/mandat')({
  component: function Mandate() {
    const { id } = Route.useParams();
    return <MandatePage key={id} relationshipId={id} />;
  },
});
