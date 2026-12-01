import { createFileRoute } from '@tanstack/react-router';
import { AccountPage } from '@/features/value/account-page';

// WK-01 (K4-b.4, Vorlage W-Initiative): Wertkonto der Beziehung als eigene Seite, nicht als Blatt
// über der Akte (`$id_` löst sie aus der Akte).
export const Route = createFileRoute('/_app/beziehungen/$id_/wert')({
  component: function Account() {
    const { id } = Route.useParams();
    return <AccountPage key={id} relationshipId={id} />;
  },
});
