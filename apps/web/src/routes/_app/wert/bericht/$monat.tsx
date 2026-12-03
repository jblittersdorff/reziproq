import { createFileRoute } from '@tanstack/react-router';
import { ValueReportPage } from '@/features/value/report-page';

// WB-01 (K4-f.2): Wertbericht eines Monats (`/wert/bericht/2026-10`), Entwurf oder gesendete Fassung
export const Route = createFileRoute('/_app/wert/bericht/$monat')({
  component: function Report() {
    const { monat } = Route.useParams();
    return <ValueReportPage slug={monat} />;
  },
});
