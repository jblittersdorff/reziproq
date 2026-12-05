import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { StrategyPage } from '@/features/strategy/strategy-page';

// ST-01 (K6-a, Vorlage K6-Strategie): Strategie in vier Teilen; `?version=` zeigt eine frühere
// Version, `?teil=` einen anderen Teil als den, der jetzt dran ist. Unbekannte Werte fallen still weg.
export const Route = createFileRoute('/_app/warengruppen/$id/strategie/')({
  validateSearch: z.object({
    version: z.coerce.number().int().min(1).optional().catch(undefined),
    teil: z.coerce.number().int().min(1).max(4).optional().catch(undefined),
  }),
  component: function Strategy() {
    const { id } = Route.useParams();
    const { version, teil } = Route.useSearch();
    return <StrategyPage key={id} groupId={id} version={version} part={teil} />;
  },
});
