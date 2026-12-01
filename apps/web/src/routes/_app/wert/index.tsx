import { valuePeriods } from '@reziproq/shared';
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ResultsPage } from '@/features/value/results-page';

// WK-01 (K4-b.3): Ergebnisse nach Vorlage Uebersicht; der Zeitraum steht in der Adresse
// (?zeitraum=quartal|jahr|seit-start, Standard Jahr).
export const Route = createFileRoute('/_app/wert/')({
  validateSearch: z.object({
    zeitraum: z.enum(valuePeriods).optional().catch(undefined),
  }),
  component: function Results() {
    return <ResultsPage period={Route.useSearch().zeitraum ?? 'jahr'} />;
  },
});
