import { createFileRoute } from '@tanstack/react-router';
import { CustomersPage } from '@/features/customers/customers-page';

// Kunden der Lieferantenseite (LIF-02, LP-01 nach Vorlage L5-Kunden); den Kunden wechselt man über
// die Liste oder „Andere Kunden“ in der Akte (E-K5-12).
export const Route = createFileRoute('/_app/kunden/')({
  component: CustomersPage,
});
