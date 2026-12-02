import { createFileRoute } from '@tanstack/react-router';
import { AccountPage } from '@/features/value/account-page';

// WK-01 (K4-b.4, Vorlage W-Initiative): Wertkonto der Beziehung als eigene Seite, nicht als Blatt
// über der Akte (`$id_` löst sie aus der Akte). K4-d.3b: `?potenzial=<id>` öffnet ein Potenzial
// des Wertfinders als Blatt darüber (E-K0-01).
export const Route = createFileRoute('/_app/beziehungen/$id_/wert')({
  validateSearch: (search: Record<string, unknown>): { potenzial?: string } =>
    typeof search.potenzial === 'string' && search.potenzial !== ''
      ? { potenzial: search.potenzial }
      : {},
  component: function Account() {
    const { id } = Route.useParams();
    const { potenzial } = Route.useSearch();
    return <AccountPage key={id} relationshipId={id} potentialId={potenzial ?? null} />;
  },
});
